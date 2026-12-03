import type { Db, Sql } from "@/db/client";
import { importInvoiceCsv } from "@/connectors/invoices/importer";
import { attributeRecoveries } from "@/actions/attribution";
import { zonedTime } from "@/lib/time";
import { DEMO_AS_OF, DEMO_TODAY } from "./cafe";
import { generate, type GenData } from "./generate";
import { stableUuid } from "./random";
import { seedSupplies } from "./supplies";

export const DEMO_USER_ID = stableUuid("demo-owner", "Corner Table Café");
const SOURCE = "seed";

async function insertMany(sql: Sql, table: string, cols: string[], rows: unknown[][], batch = 400) {
  for (let i = 0; i < rows.length; i += batch) {
    const chunk = rows.slice(i, i + batch);
    const params: unknown[] = [];
    const values = chunk.map((row) => `(${row.map((v) => { params.push(v); return `$${params.length}`; }).join(",")})`).join(",");
    await sql.query(`insert into ${table} (${cols.join(",")}) values ${values}`, params);
  }
}

export async function writeSeed(db: Db, data: GenData = generate()): Promise<{ businessId: string; userId: string }> {
  const b = data.business;
  await db.tx(async (sql) => {
    await sql.query(`delete from businesses where id = $1`, [b.id]); // cascades: a clean reseed
    await sql.query(
      `insert into businesses(id, name, timezone, settings, is_sample, data_complete_through) values ($1,$2,$3,$4,true,$5)`,
      [b.id, b.name, b.timezone, JSON.stringify(b.settings), zonedTime(DEMO_TODAY, 0, 0, b.timezone)],
    );
    await sql.query(`insert into auth.users(id) values ($1) on conflict do nothing`, [DEMO_USER_ID]).catch(() => undefined);
    await sql.query(`insert into memberships(business_id, user_id, role) values ($1,$2,'owner')`, [b.id, DEMO_USER_ID]);
    await sql.query(`insert into locations(id, business_id, source, external_id, name) values ($1,$2,$3,$4,$5)`,
      [data.location.id, b.id, SOURCE, data.location.external_id, data.location.name]);

    const syncedAt = new Date(DEMO_AS_OF.getTime() - 5 * 3600_000); // nightly sync ran at 3:00 am
    const [conn] = await sql.query<{ id: string }>(
      `insert into connections(business_id, provider, status, external_merchant_id, last_synced_at) values ($1,'square','connected','sample-merchant',$2) returning id`,
      [b.id, syncedAt],
    );
    await sql.query(`insert into sync_runs(business_id, connection_id, provider, status, started_at, finished_at, watermark, counts)
                     values ($1,$2,'square','succeeded',$3,$4,$5,$6)`,
      [b.id, conn!.id, syncedAt, new Date(syncedAt.getTime() + 94_000), zonedTime(DEMO_TODAY, 0, 0, b.timezone),
        JSON.stringify({ orders: data.orders.length, customers: data.customers.length, shifts: data.shifts.length })]);

    await insertMany(sql, "catalog_items", ["id", "business_id", "source", "external_id", "name", "category", "current_price_cents", "is_deleted"],
      data.catalog.map((c) => [c.id, b.id, SOURCE, c.external_id, c.name, c.category, c.current_price_cents, c.is_deleted]));
    await insertMany(sql, "customers", ["id", "business_id", "source", "external_id", "display_name", "phone_e164", "sms_consent", "sms_consent_at", "sms_consent_source"],
      data.customers.map((c) => [c.id, b.id, SOURCE, c.external_id, c.display_name, c.phone_e164, c.sms_consent, c.sms_consent_at, c.sms_consent_source]));
    await insertMany(sql, "orders", ["id", "business_id", "location_id", "source", "external_id", "state", "closed_at", "customer_id", "tax_cents", "tip_cents"],
      data.orders.map((o) => [o.id, b.id, data.location.id, SOURCE, o.external_id, o.state, o.closed_at, o.customer_id, o.tax_cents, o.tip_cents]));
    await insertMany(sql, "order_line_items", ["id", "business_id", "order_id", "external_uid", "catalog_item_id", "name_at_sale", "category_at_sale", "quantity", "base_price_cents", "gross_cents", "discount_cents", "discount_name", "net_cents"],
      data.lines.map((l) => [l.id, b.id, l.order_id, l.external_uid, l.catalog_item_id, l.name_at_sale, l.category_at_sale, l.quantity, l.base_price_cents, l.gross_cents, l.discount_cents, l.discount_name, l.net_cents]), 300);
    await insertMany(sql, "refunds", ["id", "business_id", "order_id", "line_item_id", "source", "external_id", "quantity", "amount_cents", "refunded_at"],
      data.refunds.map((r) => [r.id, b.id, r.order_id, r.line_item_id, SOURCE, r.external_id, r.quantity, r.amount_cents, r.refunded_at]));
    await insertMany(sql, "team_members", ["id", "business_id", "source", "external_id", "display_name"],
      data.team.map((t) => [t.id, b.id, SOURCE, t.external_id, t.display_name]));
    await insertMany(sql, "shifts", ["id", "business_id", "location_id", "team_member_id", "source", "external_id", "start_at", "end_at", "hourly_wage_cents"],
      data.shifts.map((s) => [s.id, b.id, data.location.id, s.team_member_id, SOURCE, s.external_id, s.start_at, s.end_at, s.hourly_wage_cents]));

    // Invoices go through the same importer a real upload uses.
    for (const f of data.invoices) {
      const month = f.fileName.match(/(\d{4}-\d{2})/)?.[1] ?? "2026-06";
      const res = await importInvoiceCsv(sql, { businessId: b.id, supplierName: f.supplier, fileName: f.fileName, text: f.text, map: f.map,
        uploadedBy: DEMO_USER_ID, at: zonedTime(`${month}-28`, 16, 0, b.timezone) });
      if (res.status !== "imported") throw new Error(`seed invoice ${f.fileName}: ${res.status} ${JSON.stringify(res.errors.slice(0, 3))}`);
    }
    await sql.query(`insert into connections(business_id, provider, status, last_synced_at) values ($1,'invoices_csv','connected',$2)`,
      [b.id, zonedTime("2026-11-28", 16, 0, b.timezone)]);

    // The matches an owner made on the Connections screen.
    for (const m of data.mappings) {
      const [sup] = await sql.query<{ id: string }>(`select id from suppliers where business_id = $1 and name = $2`, [b.id, m.supplier]);
      await sql.query(`insert into ingredient_mappings(business_id, supplier_id, supplier_sku, kind, catalog_item_id, usage_milli, usage_unit, perishable, created_by)
                       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [b.id, sup!.id, m.supplier_sku, m.kind, m.item_ext ? stableUuid(b.id, "item", m.item_ext) : null, m.usage_milli, m.usage_unit, m.perishable, DEMO_USER_ID]);
    }

    // The earlier win-back campaign (2 November). Sent in demo mode, so the messages are stubbed.
    const sentAt = data.earlierWinback.sentAt;
    const [action] = await sql.query<{ id: string }>(
      `insert into actions(business_id, kind, finding_key, finding_snapshot, status, payload, approved_by, approved_at)
       values ($1,'winback','winback:2026-11-02',$2,'sent',$3,$4,$5) returning id`,
      [b.id, JSON.stringify({ type: "lapsed_regulars", customers: data.earlierWinback.customerIds.length }),
        JSON.stringify({ template: "Hi {first}, we have missed you at Corner Table. Your next drink is on us this week. Reply STOP to opt out." }),
        DEMO_USER_ID, sentAt],
    );
    for (const cid of data.earlierWinback.customerIds) {
      const [c] = await sql.query<{ display_name: string }>(`select display_name from customers where id = $1`, [cid]);
      const first = c!.display_name.split(" ")[0];
      await sql.query(`insert into action_messages(business_id, action_id, customer_id, body, status, sent_at) values ($1,$2,$3,$4,'stubbed',$5)`,
        [b.id, action!.id, cid, `Hi ${first}, we have missed you at Corner Table. Your next drink is on us this week. Reply STOP to opt out.`, sentAt]);
    }
    await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'winback.approved',$3,$4)`,
      [b.id, DEMO_USER_ID, JSON.stringify({ action_id: action!.id, recipients: data.earlierWinback.customerIds.length, mode: "demo (texts stubbed)" }), sentAt]);
    await attributeRecoveries(sql, b.id, DEMO_AS_OF);
    await insertMany(sql, "weather_days", ["business_id", "date", "kind", "precip_tenths_mm", "temp_max_tenths_c", "temp_min_tenths_c", "source"],
      data.weather.map((w) => [b.id, w.date, w.kind, w.precipTenthsMm, w.maxTenthsC, w.minTenthsC, "sample"]));
    await insertMany(sql, "planned_events", ["business_id", "kind", "title", "starts_on", "ends_on", "created_by"],
      data.events.map((e) => [b.id, e.kind, e.title, e.starts_on, e.ends_on, DEMO_USER_ID]));

    // Supplies on hand and deliveries (src/seed/supplies.ts).
    const sup = seedSupplies();
    const supplierIds = new Map<string, string>();
    const supplierOf = async (name: string) => {
      if (!supplierIds.has(name)) {
        const [r] = await sql.query<{ id: string }>(`insert into suppliers(business_id, name) values ($1,$2) on conflict (business_id, lower(name)) do update set name = suppliers.name returning id`, [b.id, name]);
        supplierIds.set(name, r!.id);
      }
      return supplierIds.get(name)!;
    };
    const supplyIds = new Map<string, string>();
    for (const s of sup.supplies) {
      const id = stableUuid(b.id, "supply", s.key);
      supplyIds.set(s.key, id);
      await sql.query(`insert into supplies(id, business_id, name, unit, supplier_id, created_at) values ($1,$2,$3,$4,$5,$6)`,
        [id, b.id, s.name, s.unit, await supplierOf(s.supplier), zonedTime("2026-10-30", 12, 0, b.timezone)]);
    }
    await insertMany(sql, "supply_counts", ["business_id", "supply_id", "counted_at", "on_hand_milli", "counted_by"],
      sup.counts.map((c) => [b.id, supplyIds.get(c.key), c.at, Math.round(c.qty * 1000), DEMO_USER_ID]));
    for (const d of sup.deliveries) {
      const [row] = await sql.query<{ id: string }>(
        `insert into deliveries(business_id, supplier_id, expected_on, arrival_window, status, received_at, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
        [b.id, await supplierOf(d.supplier), d.expectedOn, d.window, d.status, d.receivedAt, DEMO_USER_ID]);
      await insertMany(sql, "delivery_items", ["business_id", "delivery_id", "supply_id", "quantity_milli", "received_milli"],
        d.items.map((i) => [b.id, row!.id, supplyIds.get(i.key), Math.round(i.qty * 1000), d.status === "received" ? Math.round(i.qty * 1000) : null]));
    }
  });
  return { businessId: b.id, userId: DEMO_USER_ID };
}
