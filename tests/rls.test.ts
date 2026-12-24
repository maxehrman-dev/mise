import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { freshDb, makeBusiness } from "./support/db";

const USER_A = "00000000-0000-4000-8000-00000000000a";
const USER_B = "00000000-0000-4000-8000-00000000000b";

let db: Db;
let bizA: string;
let bizB: string;

const TABLES = [
  "businesses", "memberships", "locations", "connections", "sync_runs", "catalog_items", "customers", "orders",
  "order_line_items", "refunds", "team_members", "shifts", "suppliers", "invoice_uploads", "invoice_lines",
  "ingredient_mappings", "dismissals", "actions", "action_messages", "recoveries", "explanations", "audit_log",
];

async function seedOne(biz: string, user: string, tag: string) {
  await db.tx(async (sql) => {
    const [loc] = await sql.query<{ id: string }>(`insert into locations(business_id, source, external_id, name) values ($1,'seed',$2,'Main') returning id`, [biz, `loc-${tag}`]);
    const [conn] = await sql.query<{ id: string }>(`insert into connections(business_id, provider, status) values ($1,'square','connected') returning id`, [biz]);
    await sql.query(`insert into connection_secrets(connection_id, business_id, access_token_enc) values ($1,$2,'sealed')`, [conn!.id, biz]);
    await sql.query(`insert into sync_runs(business_id, connection_id, provider, status) values ($1,$2,'square','succeeded')`, [biz, conn!.id]);
    const [item] = await sql.query<{ id: string }>(`insert into catalog_items(business_id, source, external_id, name) values ($1,'seed',$2,'Latte') returning id`, [biz, `item-${tag}`]);
    const [cust] = await sql.query<{ id: string }>(`insert into customers(business_id, source, external_id, display_name) values ($1,'seed',$2,'Pat') returning id`, [biz, `c-${tag}`]);
    const [order] = await sql.query<{ id: string }>(`insert into orders(business_id, location_id, source, external_id, state, closed_at, customer_id) values ($1,$2,'seed',$3,'completed',now(),$4) returning id`, [biz, loc!.id, `o-${tag}`, cust!.id]);
    const [line] = await sql.query<{ id: string }>(`insert into order_line_items(business_id, order_id, external_uid, catalog_item_id, name_at_sale, quantity, base_price_cents, gross_cents, net_cents) values ($1,$2,'l1',$3,'Latte',1,525,525,525) returning id`, [biz, order!.id, item!.id]);
    await sql.query(`insert into refunds(business_id, order_id, line_item_id, source, external_id, quantity, amount_cents, refunded_at) values ($1,$2,$3,'seed',$4,1,525,now())`, [biz, order!.id, line!.id, `r-${tag}`]);
    const [tm] = await sql.query<{ id: string }>(`insert into team_members(business_id, source, external_id, display_name) values ($1,'seed',$2,'Jo') returning id`, [biz, `tm-${tag}`]);
    await sql.query(`insert into shifts(business_id, location_id, team_member_id, source, external_id, start_at, end_at, hourly_wage_cents) values ($1,$2,$3,'seed',$4,now(),now()+interval '1 hour',1800)`, [biz, loc!.id, tm!.id, `s-${tag}`]);
    const [sup] = await sql.query<{ id: string }>(`insert into suppliers(business_id, name) values ($1,'Dairy') returning id`, [biz]);
    const [up] = await sql.query<{ id: string }>(`insert into invoice_uploads(business_id, supplier_id, file_name, file_sha256, row_count, column_map) values ($1,$2,'a.csv',$3,1,'{}') returning id`, [biz, sup!.id, `sha-${tag}`]);
    await sql.query(`insert into invoice_lines(business_id, upload_id, supplier_id, invoice_number, invoice_date, supplier_sku, description, quantity_milli, unit, line_total_cents, fingerprint) values ($1,$2,$3,'1','2026-11-01','SKU','Milk',1000,'each',100,$4)`, [biz, up!.id, sup!.id, `fp-${tag}`]);
    await sql.query(`insert into ingredient_mappings(business_id, supplier_id, supplier_sku, kind) values ($1,$2,'X','not_menu')`, [biz, sup!.id]);
    const [act] = await sql.query<{ id: string }>(`insert into actions(business_id, kind, finding_key, finding_snapshot, status, approved_by, approved_at) values ($1,'winback','k','{}','approved',$2,now()) returning id`, [biz, user]);
    await sql.query(`insert into action_messages(business_id, action_id, customer_id, status) values ($1,$2,$3,'stubbed')`, [biz, act!.id, cust!.id]);
    await sql.query(`insert into recoveries(business_id, action_id, customer_id, order_id, amount_cents, visited_at) values ($1,$2,$3,$4,525,now())`, [biz, act!.id, cust!.id, order!.id]);
    await sql.query(`insert into dismissals(business_id, finding_key, reason, created_by) values ($1,'k','wrong',$2)`, [biz, user]);
    await sql.query(`insert into explanations(business_id, finding_hash, text, source) values ($1,'h','t','template')`, [biz]);
    await sql.query(`insert into audit_log(business_id, actor_kind, event) values ($1,'system','seeded')`, [biz]);
  });
}

beforeAll(async () => {
  db = await freshDb();
  bizA = await makeBusiness(db, "Business A", USER_A);
  bizB = await makeBusiness(db, "Business B", USER_B);
  await seedOne(bizA, USER_A, "a");
  await seedOne(bizB, USER_B, "b");
});
afterAll(async () => db?.close());

describe("row-level security", () => {
  it.each(TABLES)("owner of A sees only A's rows in %s", async (table) => {
    const col = table === "businesses" ? "id" : "business_id";
    const rows = await db.asUser(USER_A, (sql) => sql.query<{ b: string }>(`select ${col} as b from ${table}`));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.b === bizA)).toBe(true);
  });

  it("system role sees both businesses (control)", async () => {
    const rows = await db.query<{ n: number }>(`select count(*)::int as n from orders`);
    expect(rows[0]!.n).toBe(2);
  });

  it("A cannot insert rows into B", async () => {
    await expect(
      db.asUser(USER_A, (sql) => sql.query(`insert into suppliers(business_id, name) values ($1, 'Sneaky')`, [bizB])),
    ).rejects.toThrow(/row-level security/);
  });

  it("A cannot update B's rows (zero rows affected)", async () => {
    const rows = await db.asUser(USER_A, (sql) =>
      sql.query(`update customers set display_name = 'x' where business_id = $1 returning id`, [bizB]),
    );
    expect(rows).toEqual([]);
  });

  it("nobody signed in can read encrypted OAuth tokens", async () => {
    await expect(db.asUser(USER_A, (sql) => sql.query(`select * from connection_secrets`))).rejects.toThrow(/permission denied/);
  });

  it("the audit log is append-only", async () => {
    await expect(db.asUser(USER_A, (sql) => sql.query(`update audit_log set event = 'x'`))).rejects.toThrow(/permission denied/);
    await expect(db.asUser(USER_A, (sql) => sql.query(`delete from audit_log`))).rejects.toThrow(/permission denied/);
  });

  it("signed-in users cannot truncate tables (TRUNCATE ignores RLS)", async () => {
    await expect(db.asUser(USER_A, (sql) => sql.query(`truncate orders`))).rejects.toThrow(/permission denied/);
  });

  it("an anonymous request sees nothing", async () => {
    const rows = await db.tx(async (sql) => {
      await sql.query(`set local role authenticated`);
      return sql.query(`select id from orders`);
    });
    expect(rows).toEqual([]);
  });
});
