import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { e164, mapOrder, mapReturns } from "../src/connectors/square/mapping";
import { syncSquare, type SquarePort } from "../src/connectors/square/sync";
import { handleSquareEvent, verifySquareSignature } from "../src/connectors/square/webhook";
import { freshDb, makeBusiness } from "./support/db";

const USER = "00000000-0000-4000-8000-0000000000d1";
const money = (amount: number) => ({ amount: BigInt(amount), currency: "USD" });

const ORDERS = [
  { id: "o1", locationId: "L1", state: "COMPLETED", closedAt: "2026-11-23T14:05:00Z", customerId: "C1",
    discounts: [{ uid: "d1", name: "20% off pastries" }],
    lineItems: [
      { uid: "a", catalogObjectId: "V-LATTE", name: "Latte", quantity: "1", basePriceMoney: money(525), grossSalesMoney: money(525), totalDiscountMoney: money(0) },
      { uid: "b", catalogObjectId: "V-CRS", name: "Butter Croissant", quantity: "2", basePriceMoney: money(375), grossSalesMoney: money(750), totalDiscountMoney: money(150), appliedDiscounts: [{ discountUid: "d1" }] },
    ],
    totalTaxMoney: money(93), totalTipMoney: money(100) },
  { id: "o2", locationId: "L1", state: "CANCELED", closedAt: "2026-11-23T15:00:00Z", lineItems: [{ uid: "a", catalogObjectId: "V-LATTE", name: "Latte", quantity: "1", basePriceMoney: money(525) }] },
  { id: "o3", locationId: "L1", state: "OPEN", createdAt: "2026-11-23T16:00:00Z", lineItems: [] },
  // A return issued weeks later against o1's latte.
  { id: "r1", locationId: "L1", state: "COMPLETED", closedAt: "2026-12-20T10:00:00Z",
    returns: [{ sourceOrderId: "o1", returnLineItems: [{ uid: "ra", sourceLineItemUid: "a", quantity: "1", totalMoney: money(568), totalTaxMoney: money(43) }] }] },
];

function fakePort(opts: { onOrdersPage?: (page: number) => Promise<void> } = {}): SquarePort {
  return {
    locations: async () => [{ id: "L1", name: "Elm Street" }],
    catalog: async () => ({ items: [
      { type: "CATEGORY", id: "CAT1", categoryData: { name: "Pastries" } },
      { type: "ITEM", id: "I-LATTE", itemData: { name: "Latte", variations: [{ id: "V-LATTE", itemVariationData: { priceMoney: money(525) } }] } },
      { type: "ITEM", id: "I-CRS", itemData: { name: "Butter Croissant", categories: [{ id: "CAT1" }], variations: [{ id: "V-CRS", itemVariationData: { priceMoney: money(375) } }] } },
    ] }),
    customers: async () => ({ items: [{ id: "C1", givenName: "Maria", familyName: "Garcia", phoneNumber: "(312) 555-0142" }] }),
    teamMembers: async () => ({ items: [{ id: "T1", givenName: "Jordan", familyName: "Park" }] }),
    timecards: async () => ({ items: [
      { id: "TC1", teamMemberId: "T1", locationId: "L1", startAt: "2026-11-24T20:00:00Z", endAt: "2026-11-24T23:00:00Z", status: "CLOSED", wage: { hourlyRate: money(1800) } },
      { id: "TC2", teamMemberId: "T1", locationId: "L1", startAt: "2026-11-25T20:00:00Z", status: "OPEN" },
    ] }),
    orders: async (_l, _s, cursor) => {
      const page = cursor ? 1 : 0;
      await opts.onOrdersPage?.(page);
      return page === 0 ? { items: ORDERS.slice(0, 2), cursor: "p2" } : { items: ORDERS.slice(2) };
    },
  };
}

let db: Db;
let biz: string;
let connId: string;
beforeAll(async () => {
  db = await freshDb();
  biz = await makeBusiness(db, "Square Café", USER);
  const [c] = await db.query<{ id: string }>(`insert into connections(business_id, provider, status, external_merchant_id) values ($1,'square','connected','M1') returning id`, [biz]);
  connId = c!.id;
  await db.query(`insert into connection_secrets(connection_id, business_id, access_token_enc) values ($1,$2,'sealed')`, [connId, biz]);
});
afterAll(async () => db?.close());

const counts = async () => (await db.query<Record<string, number>>(
  `select (select count(*)::int from orders where business_id = $1) as orders,
          (select count(*)::int from order_line_items where business_id = $1) as lines,
          (select count(*)::int from refunds where business_id = $1) as refunds,
          (select count(*)::int from shifts where business_id = $1) as shifts,
          (select count(*)::int from catalog_items where business_id = $1) as items,
          (select count(*)::int from customers where business_id = $1) as customers`, [biz]))[0];

describe("Square mapping", () => {
  it("keeps tax and tips out of revenue and uses Square's per-line discount", () => {
    const o = mapOrder(ORDERS[0]!)!;
    expect(o.tax_cents).toBe(93);
    expect(o.tip_cents).toBe(100);
    expect(o.lines.map((l) => l.net_cents)).toEqual([525, 600]);
    expect(o.lines[1]!.discount_name).toBe("20% off pastries");
  });
  it("skips open orders, keeps voided ones as canceled", () => {
    expect(mapOrder(ORDERS[2]!)).toBeNull();
    expect(mapOrder(ORDERS[1]!)!.state).toBe("canceled");
  });
  it("refund amounts exclude tax", () => {
    expect(mapReturns(ORDERS[3]!)[0]).toMatchObject({ source_order_id: "o1", source_line_uid: "a", amount_cents: 525 });
  });
  it("normalizes US phone numbers to E.164", () => {
    expect(e164("(312) 555-0142")).toBe("+13125550142");
    expect(e164("1-312-555-0142")).toBe("+13125550142");
    expect(e164("555-0142")).toBeNull();
  });
});

describe("Square sync", () => {
  it("is idempotent: running it twice creates no duplicates", async () => {
    const now = new Date("2026-11-30T09:00:00Z");
    const first = await syncSquare(db, { businessId: biz, connectionId: connId, port: fakePort(), now });
    expect(first.status).toBe("succeeded");
    const after1 = await counts();
    expect(after1).toEqual({ orders: 3, lines: 3, refunds: 1, shifts: 1, items: 2, customers: 1 });
    const second = await syncSquare(db, { businessId: biz, connectionId: connId, port: fakePort(), now });
    expect(second.status).toBe("succeeded");
    expect(await counts()).toEqual(after1);
    const [b] = await db.query<{ data_complete_through: Date }>(`select data_complete_through from businesses where id = $1`, [biz]);
    expect(b!.data_complete_through.toISOString()).toBe(now.toISOString());
  });

  it("links a late refund to the original line, and line items to menu items through variations", async () => {
    const [r] = await db.query<{ external_uid: string; name: string }>(
      `select li.external_uid, ci.name from refunds r join order_line_items li on li.id = r.line_item_id join catalog_items ci on ci.id = li.catalog_item_id where r.business_id = $1`, [biz]);
    expect(r).toEqual({ external_uid: "a", name: "Latte" });
  });

  it("stops cleanly when the owner disconnects mid-sync, without moving the watermark", async () => {
    const before = (await db.query<{ d: Date }>(`select data_complete_through as d from businesses where id = $1`, [biz]))[0]!.d;
    const res = await syncSquare(db, {
      businessId: biz, connectionId: connId, now: new Date("2026-12-01T09:00:00Z"),
      port: fakePort({ onOrdersPage: async (page) => { if (page === 0) await db.query(`update connections set status = 'disconnected' where id = $1`, [connId]); } }),
    });
    expect(res.status).toBe("cancelled");
    const after = (await db.query<{ d: Date }>(`select data_complete_through as d from businesses where id = $1`, [biz]))[0]!.d;
    expect(after.toISOString()).toBe(before.toISOString());
    const [run] = await db.query<{ status: string }>(`select status from sync_runs where business_id = $1 order by started_at desc limit 1`, [biz]);
    expect(run!.status).toBe("cancelled");
    await db.query(`update connections set status = 'connected' where id = $1`, [connId]);
  });
});

describe("Square webhooks", () => {
  it("verifies Square's HMAC signature and rejects a tampered body", async () => {
    const key = "test-signature-key";
    const url = "https://mise.example/api/webhooks/square";
    const body = JSON.stringify({ type: "oauth.authorization.revoked", merchant_id: "M1" });
    const sig = createHmac("sha256", key).update(url + body).digest("base64");
    expect(await verifySquareSignature(body, sig, key, url)).toBe(true);
    expect(await verifySquareSignature(body.replace("M1", "M2"), sig, key, url)).toBe(false);
    expect(await verifySquareSignature(body, null, key, url)).toBe(false);
  });

  it("oauth.authorization.revoked stops syncing, deletes tokens and writes the audit log", async () => {
    const res = await handleSquareEvent(db, { type: "oauth.authorization.revoked", merchant_id: "M1", event_id: "evt-1" });
    expect(res).toEqual({ handled: true, connections: 1 });
    const [c] = await db.query<{ status: string }>(`select status from connections where id = $1`, [connId]);
    expect(c!.status).toBe("revoked");
    expect(await db.query(`select 1 from connection_secrets where connection_id = $1`, [connId])).toEqual([]);
    const sync = await syncSquare(db, { businessId: biz, connectionId: connId, port: fakePort(), now: new Date() });
    expect(sync.status).toBe("cancelled");
    const [a] = await db.query<{ event: string }>(`select event from audit_log where business_id = $1 and event = 'square.revoked'`, [biz]);
    expect(a?.event).toBe("square.revoked");
  });
});
