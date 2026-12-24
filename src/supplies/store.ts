import type { Sql } from "@/db/client";
import type { Count, Delivery, Supply } from "./engine";

// Reads and writes for supplies, counts and deliveries. Every write runs as the
// signed-in user (row level security applies) and leaves an audit entry.

export interface SupplierContact { name: string; email: string | null; phone: string | null }

export async function loadSupplies(sql: Sql, businessId: string): Promise<{ supplies: Supply[]; counts: Count[]; deliveries: Delivery[]; contacts: SupplierContact[] }> {
  const supplies = await sql.query<{ id: string; name: string; unit: string; supplier: string | null }>(
    `select s.id, s.name, s.unit, sp.name as supplier from supplies s left join suppliers sp on sp.id = s.supplier_id
      where s.business_id = $1 and not s.archived order by s.name`, [businessId]);
  const counts = await sql.query<{ supply_id: string; counted_at: Date; on_hand_milli: string | number }>(
    `select supply_id, counted_at, on_hand_milli from supply_counts where business_id = $1 and counted_at > now() - interval '120 days' order by counted_at`, [businessId]);
  const ds = await sql.query<{ id: string; supplier: string; expected_on: string; arrival_window: string | null; status: Delivery["status"]; received_at: Date | null }>(
    `select d.id, sp.name as supplier, d.expected_on::text, d.arrival_window, d.status, d.received_at
       from deliveries d join suppliers sp on sp.id = d.supplier_id
      where d.business_id = $1 and d.expected_on > current_date - 120 order by d.expected_on`, [businessId]);
  const items = await sql.query<{ delivery_id: string; supply_id: string; quantity_milli: string | number; received_milli: string | number | null }>(
    `select delivery_id, supply_id, quantity_milli, received_milli from delivery_items where business_id = $1`, [businessId]);
  // Only suppliers this business orders supplies from.
  const contacts = await sql.query<SupplierContact>(
    `select sp.name, sp.order_email as email, sp.order_phone as phone from suppliers sp
      where sp.business_id = $1 and (exists (select 1 from supplies s where s.supplier_id = sp.id and not s.archived) or exists (select 1 from deliveries d where d.supplier_id = sp.id))
      order by sp.name`, [businessId]);
  const byDelivery = new Map<string, Delivery["items"]>();
  for (const i of items) {
    const list = byDelivery.get(i.delivery_id) ?? [];
    list.push({ supplyId: i.supply_id, qty: Number(i.quantity_milli), receivedQty: i.received_milli === null ? null : Number(i.received_milli) });
    byDelivery.set(i.delivery_id, list);
  }
  return {
    supplies, contacts,
    counts: counts.map((c) => ({ supplyId: c.supply_id, at: c.counted_at, qty: Number(c.on_hand_milli) })),
    deliveries: ds.map((d) => ({ id: d.id, supplier: d.supplier, expectedOn: d.expected_on, window: d.arrival_window, status: d.status, receivedAt: d.received_at, items: byDelivery.get(d.id) ?? [] })),
  };
}

async function audit(sql: Sql, businessId: string, userId: string, event: string, details: Record<string, unknown>, now: Date) {
  await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,$3,$4,$5)`,
    [businessId, userId, event, JSON.stringify(details), now]);
}

async function supplierId(sql: Sql, businessId: string, name: string): Promise<string> {
  const [row] = await sql.query<{ id: string }>(
    `insert into suppliers(business_id, name) values ($1, $2)
     on conflict (business_id, lower(name)) do update set name = suppliers.name returning id`, [businessId, name.trim()]);
  return row!.id;
}

export async function addSupply(sql: Sql, a: { businessId: string; userId: string; name: string; unit: string; supplier: string | null; onHand: number | null; now: Date; id?: string }): Promise<{ id: string } | { duplicate: true }> {
  const [dupe] = await sql.query(`select 1 from supplies where business_id = $1 and lower(name) = lower($2)`, [a.businessId, a.name.trim()]);
  if (dupe) return { duplicate: true };
  const sid = a.supplier ? await supplierId(sql, a.businessId, a.supplier) : null;
  const [row] = await sql.query<{ id: string }>(`insert into supplies(id, business_id, name, unit, supplier_id) values (coalesce($5::uuid, gen_random_uuid()),$1,$2,$3,$4) returning id`,
    [a.businessId, a.name.trim(), a.unit.trim(), sid, a.id ?? null]);
  if (a.onHand !== null) await sql.query(`insert into supply_counts(business_id, supply_id, counted_at, on_hand_milli, counted_by) values ($1,$2,$3,$4,$5)`,
    [a.businessId, row!.id, a.now, a.onHand, a.userId]);
  await audit(sql, a.businessId, a.userId, "supply.added", { supply_id: row!.id, name: a.name.trim(), unit: a.unit.trim() }, a.now);
  return row!;
}

export async function recordCount(sql: Sql, a: { businessId: string; userId: string; supplyId: string; onHand: number; now: Date; id?: string }): Promise<boolean> {
  const [s] = await sql.query<{ name: string }>(`select name from supplies where id = $1 and business_id = $2`, [a.supplyId, a.businessId]);
  if (!s) return false;
  const [row] = await sql.query(`insert into supply_counts(id, business_id, supply_id, counted_at, on_hand_milli, counted_by) values (coalesce($6::uuid, gen_random_uuid()),$1,$2,$3,$4,$5)
     on conflict (id) do nothing returning id`, [a.businessId, a.supplyId, a.now, a.onHand, a.userId, a.id ?? null]);
  if (!row) return true; // already recorded (a sandbox replay)
  await audit(sql, a.businessId, a.userId, "supply.counted", { supply_id: a.supplyId, on_hand_milli: a.onHand }, a.now);
  return true;
}

export async function addDelivery(sql: Sql, a: { businessId: string; userId: string; supplier: string; expectedOn: string; window: string | null; items: Array<{ supplyId: string; qty: number }>; now: Date; id?: string }): Promise<{ id: string } | { unknownSupply: true }> {
  const ids = [...new Set(a.items.map((i) => i.supplyId))];
  const found = await sql.query(`select id from supplies where business_id = $1 and id = any($2::uuid[])`, [a.businessId, ids]);
  if (found.length !== ids.length) return { unknownSupply: true };
  if (a.id) {
    const [had] = await sql.query<{ id: string }>(`select id from deliveries where id = $1 and business_id = $2`, [a.id, a.businessId]);
    if (had) return had; // already added (a sandbox replay)
  }
  const sid = await supplierId(sql, a.businessId, a.supplier);
  const [row] = await sql.query<{ id: string }>(
    `insert into deliveries(id, business_id, supplier_id, expected_on, arrival_window, created_by) values (coalesce($6::uuid, gen_random_uuid()),$1,$2,$3,$4,$5) returning id`,
    [a.businessId, sid, a.expectedOn, a.window, a.userId, a.id ?? null]);
  for (const it of a.items) {
    await sql.query(`insert into delivery_items(business_id, delivery_id, supply_id, quantity_milli) values ($1,$2,$3,$4)`, [a.businessId, row!.id, it.supplyId, it.qty]);
  }
  await audit(sql, a.businessId, a.userId, "delivery.added", { delivery_id: row!.id, supplier: a.supplier, expected_on: a.expectedOn, items: a.items.length }, a.now);
  return row!;
}

/** Received: every line counts as delivered in full (the owner can correct with a count). Missed: nothing arrived. */
export async function settleDelivery(sql: Sql, a: { businessId: string; userId: string; id: string; outcome: "received" | "missed"; now: Date }): Promise<boolean> {
  const rows = await sql.query<{ id: string }>(
    `update deliveries set status = $3, received_at = case when $3 = 'received' then $4::timestamptz else null end
      where id = $1 and business_id = $2 and status = 'expected' returning id`, [a.id, a.businessId, a.outcome, a.now]);
  if (!rows.length) return false;
  if (a.outcome === "received") await sql.query(`update delivery_items set received_milli = quantity_milli where delivery_id = $1 and business_id = $2`, [a.id, a.businessId]);
  await audit(sql, a.businessId, a.userId, `delivery.${a.outcome}`, { delivery_id: a.id }, a.now);
  return true;
}

/** Puts a delivery back on the to-do list, as if it had never been marked. */
export async function unsettleDelivery(sql: Sql, a: { businessId: string; userId: string; id: string; now: Date }): Promise<boolean> {
  const rows = await sql.query(
    `update deliveries set status = 'expected', received_at = null where id = $1 and business_id = $2 and status <> 'expected' returning id`, [a.id, a.businessId]);
  if (!rows.length) return false;
  await sql.query(`update delivery_items set received_milli = null where delivery_id = $1 and business_id = $2`, [a.id, a.businessId]);
  await audit(sql, a.businessId, a.userId, "delivery.reopened", { delivery_id: a.id }, a.now);
  return true;
}

export async function setSupplierContact(sql: Sql, a: { businessId: string; userId: string; name: string; email: string | null; phone: string | null; now: Date }): Promise<boolean> {
  const rows = await sql.query(
    `update suppliers set order_email = $3, order_phone = $4 where business_id = $1 and lower(name) = lower($2) returning id`, [a.businessId, a.name, a.email, a.phone]);
  if (!rows.length) return false;
  await audit(sql, a.businessId, a.userId, "supplier.contact", { name: a.name }, a.now);
  return true;
}
