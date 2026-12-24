import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { busyFactor, computeSupplies, supplyNote, type Delivery } from "../src/supplies/engine";
import { addDelivery, addSupply, loadSupplies, recordCount, settleDelivery } from "../src/supplies/store";
import { seedSupplies } from "../src/seed/supplies";
import { DEMO_AS_OF, DEMO_TODAY } from "../src/seed/cafe";
import { freshDb, makeBusiness } from "./support/db";

const at = (date: string, hour = 18) => new Date(`${date}T${String(hour).padStart(2, "0")}:00:00Z`);
const milk = { id: "milk", name: "Whole milk", unit: "gal", supplier: "Dairy" };

describe("supply math", () => {
  it("learns daily use from two counts and the delivery received between them", () => {
    // 20 on Monday, 30 delivered Wednesday, 14 the next Monday: used 36 in 7 days.
    const deliveries: Delivery[] = [{ id: "d1", supplier: "Dairy", expectedOn: "2026-11-04", window: null, status: "received", receivedAt: at("2026-11-04", 8), items: [{ supplyId: "milk", qty: 30_000, receivedQty: 30_000 }] }];
    const r = computeSupplies({ supplies: [milk], counts: [{ supplyId: "milk", at: at("2026-11-02"), qty: 20_000 }, { supplyId: "milk", at: at("2026-11-09"), qty: 14_000 }], deliveries, now: at("2026-11-09"), today: "2026-11-09" });
    const s = r.supplies[0]!;
    expect(s.dailyUse).toBeCloseTo(36_000 / 7, 0);
    expect(s.onHandNow).toBe(14_000);
    expect(s.status).toBe("order"); // under 7 days left and nothing coming
  });

  it("says it is still learning until counts cover enough days, and never guesses a rate", () => {
    const r = computeSupplies({ supplies: [milk], counts: [{ supplyId: "milk", at: at("2026-11-08"), qty: 10_000 }, { supplyId: "milk", at: at("2026-11-09"), qty: 9_000 }], deliveries: [], now: at("2026-11-09"), today: "2026-11-09" });
    expect(r.supplies[0]!.status).toBe("learning");
    expect(r.supplies[0]!.dailyUse).toBeNull();
    expect(supplyNote(r.supplies[0]!, "2026-11-09")).toMatch(/^Count again/);
  });

  it("skips a stretch where the shelf grew without a recorded delivery", () => {
    const counts = [
      { supplyId: "milk", at: at("2026-11-01"), qty: 10_000 }, { supplyId: "milk", at: at("2026-11-04"), qty: 40_000 }, // unrecorded delivery
      { supplyId: "milk", at: at("2026-11-11"), qty: 26_000 },
    ];
    const s = computeSupplies({ supplies: [milk], counts, deliveries: [], now: at("2026-11-11"), today: "2026-11-11" }).supplies[0]!;
    expect(s.inconsistent).toBe(1);
    expect(s.dailyUse).toBeCloseTo(2_000, 0); // only the clean week counts
  });

  it("flags a supply that runs out before its next delivery, with a whole-unit amount to add", () => {
    const counts = [{ supplyId: "milk", at: at("2026-11-02"), qty: 40_000 }, { supplyId: "milk", at: at("2026-11-09"), qty: 12_500 }];
    const next: Delivery = { id: "d2", supplier: "Dairy", expectedOn: "2026-11-14", window: null, status: "expected", receivedAt: null, items: [{ supplyId: "milk", qty: 30_000, receivedQty: null }] };
    const s = computeSupplies({ supplies: [milk], counts, deliveries: [next], now: at("2026-11-09"), today: "2026-11-09" }).supplies[0]!;
    expect(s.status).toBe("short");
    expect(s.shortBy! % 1000).toBe(0);
    expect(supplyNote(s, "2026-11-09")).toMatch(/before the Dairy delivery/);
  });

  it("scales use by how busy the coming week looks, within limits", () => {
    const usual = new Map(Array.from({ length: 28 }, (_, i) => [new Date(Date.UTC(2026, 10, 9 - 1 - i)).toISOString().slice(0, 10), 100]));
    expect(busyFactor([110, 110, 110, 110, 110, 110, 110], usual, "2026-11-09")).toMatchObject({ nextOrders: 770, usualOrders: 700, factor: expect.closeTo(1.1, 5) });
    expect(busyFactor([], usual, "2026-11-09")).toBeNull();
  });
});

describe("the sample business", () => {
  it("tells the story the demo promises", () => {
    const r = seedSupplies();
    const supplies = r.supplies.map((s) => ({ id: s.key, name: s.name, unit: s.unit, supplier: s.supplier }));
    const counts = r.counts.map((c) => ({ supplyId: c.key, at: c.at, qty: Math.round(c.qty * 1000) }));
    const deliveries: Delivery[] = r.deliveries.map((d, i) => ({ id: String(i), supplier: d.supplier, expectedOn: d.expectedOn, window: d.window, status: d.status, receivedAt: d.receivedAt,
      items: d.items.map((it) => ({ supplyId: it.key, qty: Math.round(it.qty * 1000), receivedQty: d.status === "received" ? Math.round(it.qty * 1000) : null })) }));
    const out = computeSupplies({ supplies, counts, deliveries, now: DEMO_AS_OF, today: DEMO_TODAY, busyFactor: 1.05 });
    const status = Object.fromEntries(out.supplies.map((s) => [s.id, s.status]));
    expect(status).toMatchObject({ oat: "short", cups12: "order", pumpkin: "learning", holiday: "uncounted", milk: "ok", beans: "ok", butter: "ok" });
    expect(out.supplies.every((s) => s.inconsistent === 0)).toBe(true);
    expect(out.upcoming[0]).toMatchObject({ supplier: "Two Rivers Roasting", expectedOn: DEMO_TODAY });
  });
});

describe("supplies in the database", () => {
  const OWNER = "00000000-0000-4000-8000-0000000000c1";
  const OTHER = "00000000-0000-4000-8000-0000000000c2";
  const NOW = new Date("2026-11-30T14:00:00Z");
  let db: Db;
  let biz: string;
  let otherBiz: string;
  beforeAll(async () => {
    db = await freshDb();
    biz = await makeBusiness(db, "Hem & Thread Tailors", OWNER);
    otherBiz = await makeBusiness(db, "Other Shop", OTHER);
  });
  afterAll(async () => db?.close());

  it("adds a supply with a first count, then a delivery that counts once received", async () => {
    const res = await db.asUser(OWNER, (sql) => addSupply(sql, { businessId: biz, userId: OWNER, name: "Navy thread", unit: "spools", supplier: "Notions Direct", onHand: 12_000, now: NOW }));
    if (!("id" in res)) throw new Error("expected a new supply");
    expect(await db.asUser(OWNER, (sql) => addSupply(sql, { businessId: biz, userId: OWNER, name: "navy THREAD", unit: "spools", supplier: null, onHand: null, now: NOW }))).toEqual({ duplicate: true });
    const del = await db.asUser(OWNER, (sql) => addDelivery(sql, { businessId: biz, userId: OWNER, supplier: "notions direct", expectedOn: "2026-12-02", window: null, items: [{ supplyId: res.id, qty: 24_000 }], now: NOW }));
    if (!("id" in del)) throw new Error("expected a delivery");
    expect(await db.asUser(OWNER, (sql) => settleDelivery(sql, { businessId: biz, userId: OWNER, id: del.id, outcome: "received", now: NOW }))).toBe(true);
    expect(await db.asUser(OWNER, (sql) => settleDelivery(sql, { businessId: biz, userId: OWNER, id: del.id, outcome: "missed", now: NOW }))).toBe(false);
    expect(await db.asUser(OWNER, (sql) => recordCount(sql, { businessId: biz, userId: OWNER, supplyId: res.id, onHand: 30_000, now: new Date(NOW.getTime() + 3600_000) }))).toBe(true);
    const data = await db.asUser(OWNER, (sql) => loadSupplies(sql, biz));
    expect(data.supplies).toHaveLength(1);
    expect(data.counts.map((c) => c.qty)).toEqual([12_000, 30_000]);
    expect(data.deliveries[0]).toMatchObject({ supplier: "Notions Direct", status: "received" });
    const suppliers = await db.query(`select 1 from suppliers where business_id = $1`, [biz]);
    expect(suppliers).toHaveLength(1); // "notions direct" matched the existing supplier
    const events = await db.query<{ event: string }>(`select event from audit_log where business_id = $1 and event like 'supply.%' or business_id = $1 and event like 'delivery.%'`, [biz]);
    expect(events.map((e) => e.event).sort()).toEqual(["delivery.added", "delivery.received", "supply.added", "supply.counted"]);
  });

  it("cannot see, count or add deliveries for another business's supplies", async () => {
    const theirs = await db.asUser(OTHER, (sql) => addSupply(sql, { businessId: otherBiz, userId: OTHER, name: "Boxes", unit: "boxes", supplier: null, onHand: 5_000, now: NOW }));
    if (!("id" in theirs)) throw new Error("expected a supply");
    expect((await db.asUser(OWNER, (sql) => loadSupplies(sql, otherBiz))).supplies).toHaveLength(0);
    expect(await db.asUser(OWNER, (sql) => recordCount(sql, { businessId: otherBiz, userId: OWNER, supplyId: theirs.id, onHand: 1, now: NOW }))).toBe(false);
    expect(await db.asUser(OWNER, (sql) => addDelivery(sql, { businessId: biz, userId: OWNER, supplier: "X", expectedOn: "2026-12-03", window: null, items: [{ supplyId: theirs.id, qty: 1_000 }], now: NOW }))).toEqual({ unknownSupply: true });
  });
});
