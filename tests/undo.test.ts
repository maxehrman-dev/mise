import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { dismissFinding, restoreFinding, undoApprovals } from "../src/actions/undo";
import { describe as describeActivity, loadActivity } from "../src/actions/activity";
import { measure } from "../src/actions/measure";
import { leakKey, loadSetAside } from "../src/findings/setAside";
import { withoutSetAside, type Brief } from "../src/findings/engine";
import { guessColumnMap, parseCsv } from "../src/connectors/invoices/columns";
import { importInvoiceCsv } from "../src/connectors/invoices/importer";
import { sampleInvoice } from "../src/seed/sampleInvoice";
import { DISTRIBUTOR } from "../src/seed/cards";
import { setSupplierContact, unsettleDelivery } from "../src/supplies/store";
import type { Finding, FindingResult } from "../src/findings/types";
import { freshDb, makeBusiness } from "./support/db";

const A = "00000000-0000-4000-8000-0000000000f1";
const B = "00000000-0000-4000-8000-0000000000f2";
const NOW = new Date("2026-11-30T14:00:00Z");
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
let db: Db, biz: string, other: string;

const approve = (key: string, kind = "schedule_change") => db.query(
  `insert into actions(business_id, kind, finding_key, finding_snapshot, status, payload, approved_by, approved_at) values ($1,$2,$3,'{}','approved','{"instruction":"Do it"}',$4,$5)`, [biz, kind, key, A, NOW]);

beforeAll(async () => {
  db = await freshDb();
  biz = await makeBusiness(db, "Undo Café", A);
  other = await makeBusiness(db, "Other Café", B);
});
afterAll(async () => db?.close());

describe("undo", () => {
  it("cancels an approval, keeps the record, and lets it be approved again", async () => {
    await approve("overstaffing:1:14-17");
    const undo = () => db.asUser(A, (sql) => undoApprovals(sql, { businessId: biz, userId: A, keys: ["overstaffing:1:14-17"], now: NOW }));
    expect(await undo()).toBe(1);
    expect(await undo()).toBe(0);
    await approve("overstaffing:1:14-17");
    const rows = await db.query<{ status: string }>(`select status from actions where business_id = $1 order by status`, [biz]);
    expect(rows.map((r) => r.status)).toEqual(["approved", "cancelled"]);
  });

  it("never takes back texts that were sent, or another business's approval", async () => {
    await approve("lapsed_regulars:2026-11-29", "winback");
    expect(await db.asUser(A, (sql) => undoApprovals(sql, { businessId: biz, userId: A, keys: ["lapsed_regulars:2026-11-29"], now: NOW }))).toBe(0);
    expect(await db.asUser(B, (sql) => undoApprovals(sql, { businessId: biz, userId: B, keys: ["overstaffing:1:14-17"], now: NOW }))).toBe(0);
  });

  it("reopens a delivery and clears what was received", async () => {
    const [sup] = await db.query<{ id: string }>(`insert into suppliers(business_id, name) values ($1,'Dairy') returning id`, [biz]);
    const [s] = await db.query<{ id: string }>(`insert into supplies(business_id, name, unit) values ($1,'Milk','gal') returning id`, [biz]);
    const [d] = await db.query<{ id: string }>(`insert into deliveries(business_id, supplier_id, expected_on, status, received_at) values ($1,$2,'2026-11-30','received',$3) returning id`, [biz, sup!.id, NOW]);
    await db.query(`insert into delivery_items(business_id, delivery_id, supply_id, quantity_milli, received_milli) values ($1,$2,$3,1000,1000)`, [biz, d!.id, s!.id]);
    expect(await db.asUser(B, (sql) => unsettleDelivery(sql, { businessId: biz, userId: B, id: d!.id, now: NOW }).catch(() => false))).toBe(false);
    expect(await db.asUser(A, (sql) => unsettleDelivery(sql, { businessId: biz, userId: A, id: d!.id, now: NOW }))).toBe(true);
    const [row] = await db.query(`select d.status, d.received_at, i.received_milli from deliveries d join delivery_items i on i.delivery_id = d.id where d.id = $1`, [d!.id]);
    expect(row).toMatchObject({ status: "expected", received_at: null, received_milli: null });
  });

  it("saves a supplier's contact only inside its own business", async () => {
    const save = (user: string) => db.asUser(user, (sql) => setSupplierContact(sql, { businessId: biz, userId: user, name: "dairy", email: "orders@dairy.example", phone: null, now: NOW }).catch(() => false));
    expect(await save(B)).toBe(false);
    expect(await save(A)).toBe(true);
  });

  it("writes every one of those to the activity record in plain words", async () => {
    const rows = await db.asUser(A, (sql) => loadActivity(sql, biz));
    const words = rows.map((r) => describeActivity(r));
    expect(words).toContainEqual({ what: "Undid an approval", detail: "Do it" });
    expect(words).toContainEqual({ what: "Undid a delivery", detail: "Dairy due Mon, Nov 30" });
    expect(words.every((w) => !/undefined|null|NaN/.test(w.what + w.detail))).toBe(true);
    expect(await db.asUser(B, (sql) => loadActivity(sql, biz))).toEqual([]);
  });
});

const finding = (key: string, impactCents = 10_000) => ({ key, type: key.split(":")[0], impactCents, impactKind: "cost" }) as unknown as Finding;

describe("setting a leak aside", () => {
  it("lasts across weekly keys, comes back on request, and expires after 60 days", async () => {
    const key = leakKey(finding("underpriced_singles:2026-11-29"));
    expect(key).toBe(leakKey(finding("underpriced_singles:2026-12-06")));
    const aside = () => db.asUser(A, (sql) => dismissFinding(sql, { businessId: biz, userId: A, key, title: "Cards under market", reason: "handled", now: NOW }));
    expect(await aside()).toBe(true);
    expect(await aside()).toBe(false);
    expect((await db.asUser(A, (sql) => loadSetAside(sql, biz, later(59)))).get(key)).toBe("handled");
    expect((await db.asUser(A, (sql) => loadSetAside(sql, biz, later(61)))).size).toBe(0);
    expect((await db.asUser(B, (sql) => loadSetAside(sql, biz, NOW))).size).toBe(0);
    expect(await db.asUser(A, (sql) => restoreFinding(sql, { businessId: biz, userId: A, key, title: "x", now: NOW }))).toBe(true);
    expect(await aside()).toBe(true);
  });

  it("refuses a row for a business the person does not belong to", async () => {
    await expect(db.asUser(B, (sql) => dismissFinding(sql, { businessId: biz, userId: B, key: "waste:x:1", title: "x", reason: "wrong", now: NOW }))).rejects.toThrow();
    expect(other).not.toBe(biz);
  });

  it("leaves the lists and the totals", () => {
    const [a, b] = [finding("waste:bakery:1", 5000), finding("supplier_cost:oat:2", 7000)];
    const brief = { findings: [a, b], costFindings: [a, b], salesFindings: [], weeklyCostCents: 12000, weeklySalesCents: 0, results: [] } as unknown as Brief;
    const out = withoutSetAside(brief, new Set(["waste:bakery:1"]));
    expect(out.findings).toEqual([b]);
    expect(out.weeklyCostCents).toBe(7000);
  });
});

describe("what happened after a fix", () => {
  const action = { finding_key: "overstaffing:1:14-17", approved_at: NOW, impactCents: 20_000 };
  const still = [{ status: "finding", finding: finding("overstaffing:1:15-17", 8_000) }] as FindingResult[];
  it("waits for 14 days, then runs the same check again", () => {
    expect(measure(action, still, later(3))).toBe("Measuring. Needs 11 more days of sales");
    expect(measure(action, still, later(13))).toContain("1 more day of");
    expect(measure(action, still, later(20))).toBe("Now $80 a week, $200 when you approved it");
    expect(measure(action, [], later(20))).toBe("This leak no longer shows in your numbers");
    expect(measure(action, [{ status: "not_enough_data", type: "overstaffing", label: "", missing: "" }], later(20))).toBe("Not enough data to check yet");
  });
});

describe("the sample invoice", () => {
  it.each(["Two Rivers Roasting", DISTRIBUTOR])("from %s maps itself and imports cleanly", async (supplier) => {
    const s = sampleInvoice([supplier], "2026-11-29")!;
    const map = guessColumnMap(parseCsv(s.text).headers);
    const res = await db.asUser(A, (sql) => importInvoiceCsv(sql, { businessId: biz, uploadedBy: A, supplierName: s.supplier, fileName: s.name, text: s.text, map: map as never }));
    expect(res.status).toBe("imported");
  });
});
