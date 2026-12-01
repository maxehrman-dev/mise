import type { Db, Sql } from "@/db/client";
import { log } from "@/lib/log";
import type { SyncResult } from "../types";
import {
  displayName, e164, mapCatalog, mapOrder, mapReturns, mapTimecard,
  type SqCatalogObject, type SqCustomer, type SqOrder, type SqTeamMember, type SqTimecard,
} from "./mapping";

// Square sync. Every row is upserted on (business_id, source, external_id), so
// running a sync twice never duplicates anything. Each page commits on its own;
// the business's data_complete_through only moves when the whole run succeeds,
// so findings never read a half-finished sync. The connection status is checked
// before every page: if the owner disconnects mid-sync, the run stops cleanly.

const SOURCE = "square";
export const OVERLAP_MS = 3 * 86_400_000; // re-read 3 days to catch late edits and refunds

export interface Paged<T> { items: T[]; cursor?: string | null }

/** The Square calls sync needs. The real one wraps the SDK; tests pass a fake. */
export interface SquarePort {
  locations(): Promise<Array<{ id?: string | null; name?: string | null }>>;
  catalog(cursor?: string): Promise<Paged<SqCatalogObject>>;
  customers(cursor?: string): Promise<Paged<SqCustomer>>;
  teamMembers(cursor?: string): Promise<Paged<SqTeamMember>>;
  timecards(since: Date, cursor?: string): Promise<Paged<SqTimecard>>;
  orders(locationIds: string[], since: Date, cursor?: string): Promise<Paged<SqOrder>>;
}

class Cancelled extends Error {}

async function stillConnected(db: Db, connectionId: string) {
  const [c] = await db.query<{ status: string }>(`select status from connections where id = $1`, [connectionId]);
  if (c?.status !== "connected") throw new Cancelled("connection is no longer active");
}

async function eachPage<T>(db: Db, connectionId: string, fetch: (cursor?: string) => Promise<Paged<T>>, handle: (sql: Sql, items: T[]) => Promise<void>) {
  let cursor: string | undefined;
  let pages = 0;
  do {
    await stillConnected(db, connectionId);
    const page = await fetch(cursor);
    await db.tx((sql) => handle(sql, page.items));
    cursor = page.cursor ?? undefined;
    if (++pages > 10_000) throw new Error("too many pages");
  } while (cursor);
}

export async function syncSquare(db: Db, args: { businessId: string; connectionId: string; port: SquarePort; now: Date }): Promise<SyncResult> {
  const { businessId, connectionId, port } = args;
  const [biz] = await db.query<{ data_complete_through: Date | null }>(`select data_complete_through from businesses where id = $1`, [businessId]);
  const since = biz?.data_complete_through ? new Date(biz.data_complete_through.getTime() - OVERLAP_MS) : new Date(args.now.getTime() - 183 * 86_400_000);
  const [run] = await db.query<{ id: string }>(
    `insert into sync_runs(business_id, connection_id, provider, status, started_at) values ($1,$2,'square','running',$3) returning id`,
    [businessId, connectionId, args.now],
  );
  const counts: Record<string, number> = { locations: 0, items: 0, customers: 0, team: 0, shifts: 0, orders: 0, refunds: 0 };

  try {
    await stillConnected(db, connectionId);
    const locs = (await port.locations()).filter((l) => l.id);
    await db.tx(async (sql) => {
      for (const l of locs) {
        await sql.query(`insert into locations(business_id, source, external_id, name) values ($1,$2,$3,$4)
                         on conflict (business_id, source, external_id) do update set name = excluded.name`,
          [businessId, SOURCE, l.id, (l.name ?? "Location").slice(0, 120)]);
        counts.locations!++;
      }
    });

    await eachPage(db, connectionId, (c) => port.catalog(c), async (sql, objs) => {
      for (const item of mapCatalog(objs)) {
        await sql.query(
          `insert into catalog_items(business_id, source, external_id, name, category, current_price_cents, variation_ids, is_deleted, updated_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,now())
           on conflict (business_id, source, external_id) do update set name = excluded.name, category = excluded.category,
             current_price_cents = excluded.current_price_cents, variation_ids = excluded.variation_ids, is_deleted = excluded.is_deleted, updated_at = now()`,
          [businessId, SOURCE, item.external_id, item.name, item.category, item.current_price_cents, item.variation_ids, item.is_deleted]);
        counts.items!++;
      }
    });

    await eachPage(db, connectionId, (c) => port.customers(c), async (sql, list) => {
      for (const c of list) {
        if (!c.id) continue;
        // SMS consent is not exposed by Square's Customers API; it stays as recorded in Mise.
        await sql.query(
          `insert into customers(business_id, source, external_id, display_name, phone_e164) values ($1,$2,$3,$4,$5)
           on conflict (business_id, source, external_id) do update set display_name = excluded.display_name, phone_e164 = excluded.phone_e164`,
          [businessId, SOURCE, c.id, displayName(c), e164(c.phoneNumber)]);
        counts.customers!++;
      }
    });

    await eachPage(db, connectionId, (c) => port.teamMembers(c), async (sql, list) => {
      for (const t of list) {
        if (!t.id) continue;
        await sql.query(`insert into team_members(business_id, source, external_id, display_name) values ($1,$2,$3,$4)
                         on conflict (business_id, source, external_id) do update set display_name = excluded.display_name`,
          [businessId, SOURCE, t.id, displayName(t) || "Team member"]);
        counts.team!++;
      }
    });

    await eachPage(db, connectionId, (c) => port.timecards(since, c), async (sql, list) => {
      for (const raw of list) {
        const t = mapTimecard(raw);
        if (!t) continue;
        const [ids] = await sql.query<{ loc: string | null; tm: string | null }>(
          `select (select id from locations where business_id = $1 and source = $2 and external_id = $3) as loc,
                  (select id from team_members where business_id = $1 and source = $2 and external_id = $4) as tm`,
          [businessId, SOURCE, t.location_external_id, t.team_member_external_id]);
        if (!ids?.loc || !ids.tm) continue;
        await sql.query(
          `insert into shifts(business_id, location_id, team_member_id, source, external_id, start_at, end_at, hourly_wage_cents)
           values ($1,$2,$3,$4,$5,$6,$7,$8)
           on conflict (business_id, source, external_id) do update set start_at = excluded.start_at, end_at = excluded.end_at, hourly_wage_cents = excluded.hourly_wage_cents`,
          [businessId, ids.loc, ids.tm, SOURCE, t.external_id, t.start_at, t.end_at, t.hourly_wage_cents]);
        counts.shifts!++;
      }
    });

    const locationIds = locs.map((l) => l.id!);
    await eachPage(db, connectionId, (c) => port.orders(locationIds, since, c), async (sql, list) => {
      for (const raw of list) {
        const o = mapOrder(raw);
        if (o) {
          const [loc] = await sql.query<{ id: string }>(`select id from locations where business_id = $1 and source = $2 and external_id = $3`, [businessId, SOURCE, o.location_external_id]);
          if (!loc) continue;
          let customerId: string | null = null;
          if (o.customer_external_id) {
            const [c] = await sql.query<{ id: string }>(
              `insert into customers(business_id, source, external_id) values ($1,$2,$3)
               on conflict (business_id, source, external_id) do update set external_id = excluded.external_id returning id`,
              [businessId, SOURCE, o.customer_external_id]);
            customerId = c!.id;
          }
          const [order] = await sql.query<{ id: string }>(
            `insert into orders(business_id, location_id, source, external_id, state, closed_at, customer_id, tax_cents, tip_cents, sync_run_id)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             on conflict (business_id, source, external_id) do update set state = excluded.state, closed_at = excluded.closed_at,
               customer_id = excluded.customer_id, tax_cents = excluded.tax_cents, tip_cents = excluded.tip_cents, sync_run_id = excluded.sync_run_id
             returning id`,
            [businessId, loc.id, SOURCE, o.external_id, o.state, o.closed_at, customerId, o.tax_cents, o.tip_cents, run!.id]);
          for (const l of o.lines) {
            const [item] = l.variation_id
              ? await sql.query<{ id: string; category: string }>(`select id, category from catalog_items where business_id = $1 and $2 = any(variation_ids)`, [businessId, l.variation_id])
              : [];
            await sql.query(
              `insert into order_line_items(business_id, order_id, external_uid, catalog_item_id, name_at_sale, category_at_sale, quantity,
                 base_price_cents, gross_cents, discount_cents, discount_name, net_cents)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
               on conflict (order_id, external_uid) do update set catalog_item_id = excluded.catalog_item_id, name_at_sale = excluded.name_at_sale,
                 quantity = excluded.quantity, base_price_cents = excluded.base_price_cents, gross_cents = excluded.gross_cents,
                 discount_cents = excluded.discount_cents, discount_name = excluded.discount_name, net_cents = excluded.net_cents`,
              [businessId, order!.id, l.external_uid, item?.id ?? null, l.name_at_sale, item?.category ?? "Other", l.quantity,
                l.base_price_cents, l.gross_cents, l.discount_cents, l.discount_name, l.net_cents]);
          }
          counts.orders!++;
        }
        for (const r of mapReturns(raw)) {
          const [src] = await sql.query<{ order_id: string; line_id: string | null }>(
            `select o.id as order_id, (select li.id from order_line_items li where li.order_id = o.id and li.external_uid = $4) as line_id
               from orders o where o.business_id = $1 and o.source = $2 and o.external_id = $3`,
            [businessId, SOURCE, r.source_order_id, r.source_line_uid]);
          if (!src) continue; // source sale is older than the sync window
          await sql.query(
            `insert into refunds(business_id, order_id, line_item_id, source, external_id, quantity, amount_cents, refunded_at)
             values ($1,$2,$3,$4,$5,$6,$7,$8)
             on conflict (business_id, source, external_id) do update set amount_cents = excluded.amount_cents, quantity = excluded.quantity`,
            [businessId, src.order_id, src.line_id, SOURCE, r.external_id, r.quantity, r.amount_cents, r.refunded_at]);
          counts.refunds!++;
        }
      }
    });

    await db.tx(async (sql) => {
      await sql.query(`update sync_runs set status = 'succeeded', finished_at = now(), counts = $2, watermark = $3 where id = $1`, [run!.id, JSON.stringify(counts), args.now]);
      await sql.query(`update businesses set data_complete_through = $2 where id = $1`, [businessId, args.now]);
      await sql.query(`update connections set last_synced_at = $2, last_error = null, updated_at = now() where id = $1`, [connectionId, args.now]);
    });
    return { status: "succeeded", counts };
  } catch (err) {
    const cancelled = err instanceof Cancelled;
    const status = cancelled ? "cancelled" : "failed";
    const message = cancelled ? "Square was disconnected during the sync." : "Square sync failed. Mise will try again tonight.";
    log.error("square.sync." + status, { businessId, runId: run!.id, error: err instanceof Error ? err.message : String(err) });
    await db.query(`update sync_runs set status = $2, finished_at = now(), counts = $3, error = $4 where id = $1`, [run!.id, status, JSON.stringify(counts), message]);
    if (!cancelled) await db.query(`update connections set last_error = $2, updated_at = now() where id = $1`, [connectionId, message]);
    return { status, counts, error: message };
  }
}
