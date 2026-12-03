import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { loadDataset, netUnits, type Dataset } from "../src/findings/dataset";
import { computeBrief, type Brief } from "../src/findings/engine";
import type { Finding, FindingType } from "../src/findings/types";
import { generate } from "../src/seed/generate";
import { writeSeed } from "../src/seed/write";
import { CROISSANT_DAILY_ORDER, DEMO_AS_OF, OAT, PASTRY_COST, PROMO } from "../src/seed/cafe";
import { localParts, addDays } from "../src/lib/time";
import { freshDb } from "./support/db";
import { templateExplanation } from "../src/ai/template";
import { explanationInput } from "../src/ai/explain";
import { validateExplanation } from "../src/ai/validate";

// Every planted problem is found with an exact dollar amount. Each amount is
// also recomputed here, independently, from the raw generated rows.

const g = generate();
const tz = g.business.timezone;
let db: Db;
let ds: Dataset;
let brief: Brief;
const find = (t: FindingType): Finding => {
  const r = brief.results.find((x) => x.status === "finding" && x.finding.type === t);
  if (!r || r.status !== "finding") throw new Error(`no ${t} finding`);
  return r.finding;
};

// Raw helpers, independent of the engine.
const orderOf = new Map(g.orders.map((o) => [o.id, o]));
const refunded = new Map(g.refunds.map((r) => [r.line_item_id, r]));
const rawLines = g.lines.filter((l) => orderOf.get(l.order_id)!.state === "completed").map((l) => ({
  ...l, date: localParts(orderOf.get(l.order_id)!.closed_at, tz).date,
  units: l.quantity - (refunded.get(l.id)?.quantity ?? 0), net: l.net_cents - (refunded.get(l.id)?.amount_cents ?? 0),
}));
const itemId = (name: string) => g.catalog.find((c) => c.name === name)!.id;
const openDates = new Set(rawLines.map((l) => l.date));
const between = (d: string, a: string, b: string) => d >= a && d <= b;

beforeAll(async () => {
  db = await freshDb();
  await writeSeed(db, g);
  ds = await loadDataset(db, g.business.id);
  brief = computeBrief(ds, DEMO_AS_OF);
}, 120_000);
afterAll(async () => db?.close());

describe("the five planted problems", () => {
  it("analyses the last complete week, ending Sunday 29 November", () => {
    expect(brief.end).toBe("2026-11-29");
    expect(brief.findings.map((f) => f.type).sort()).toEqual(["lapsed_regulars", "overstaffing", "promo_loss", "supplier_cost", "waste"]);
  });

  it("1. Tuesdays 2pm to 5pm are overstaffed: exactly $107.00 a week", () => {
    const f = find("overstaffing");
    expect(f.impactCents).toBe(10700);
    // Independent: Priya, Luis and Sam ($18.00, $18.00, $17.50) on the clock for 3 hours; 2 of 3 are not needed.
    expect(((1800 + 1800 + 1750) * 3 * 2) / 3).toBe(10700);
    expect(f.title).toBe("Tuesdays 2pm to 5pm have 3 people on for sales that need 1.");
    expect(f.key).toBe("overstaffing:1:14-17");
  });

  it("2. oat milk up 12% while the latte price stayed: exactly $42.30 a week", () => {
    const f = find("supplier_cost");
    expect(f.impactCents).toBe(4230);
    // Independent: 12 fl oz x (3360 - 3000) / 192 = 22.5 cents per latte, times lattes sold Nov 2 to 29, over 4 weeks.
    const units = rawLines.filter((l) => l.catalog_item_id === itemId("Oat Milk Latte") && between(l.date, "2026-11-02", "2026-11-29")).reduce((s, l) => s + l.units, 0);
    expect(Math.round((units * OAT.usageOz * (OAT.priceAfter - OAT.priceBefore)) / (OAT.packCount * OAT.packSizeOz) / 4)).toBe(4230);
    expect(f.facts.price_increase_percent).toBe("12%");
    expect(f.fix.label).toBe("Raise the Oat Milk Latte to $6.25");
  });

  it("3. the 20% pastry promo lifted units only 3% and loses exactly $362.28 a week", () => {
    const f = find("promo_loss");
    expect(f.impactCents).toBe(36228);
    // Independent: gross margin per open day, 28 days before vs the 28 days of the promo.
    const pastries = new Set(Object.keys(PASTRY_COST).map((ext) => g.catalog.find((c) => c.external_id === `sq-item-${ext}`)!.id));
    const costById = new Map(Object.entries(PASTRY_COST).map(([ext, c]) => [g.catalog.find((x) => x.external_id === `sq-item-${ext}`)!.id, c]));
    const period = (a: string, b: string) => {
      const ls = rawLines.filter((l) => pastries.has(l.catalog_item_id) && between(l.date, a, b));
      const margin = ls.reduce((s, l) => s + l.net - l.units * costById.get(l.catalog_item_id)!, 0);
      const days = [...openDates].filter((d) => between(d, a, b)).length;
      return { margin, days, units: ls.reduce((s, l) => s + l.units, 0) };
    };
    const before = period("2026-10-05", "2026-11-01");
    const during = period(PROMO.start, "2026-11-29");
    expect(Math.round((before.margin / before.days - during.margin / during.days) * 7)).toBe(36228);
    const lift = during.units / during.days / (before.units / before.days) - 1;
    expect(lift).toBeGreaterThan(0.02);
    expect(lift).toBeLessThan(0.04);
    expect(f.facts.units_change).toBe("3%");
  });

  it("4. exactly the 14 planted regulars have lapsed: $557.84 a week in sales", () => {
    const f = find("lapsed_regulars");
    expect(f.impactKind).toBe("sales");
    expect(f.impactCents).toBe(55784);
    expect(new Set(f.payload!.allCustomerIds as string[])).toEqual(new Set(g.facts.lapsedCustomerIds));
    // Independent: each one's spend in the 8 weeks up to their last visit, divided by 8.
    let total = 0;
    for (const id of g.facts.lapsedCustomerIds) {
      const mine = rawLines.filter((l) => orderOf.get(l.order_id)!.customer_id === id);
      const last = mine.map((l) => l.date).sort().at(-1)!;
      total += mine.filter((l) => between(l.date, addDays(last, -55), last)).reduce((s, l) => s + l.net, 0) / 8;
    }
    expect(Math.round(total)).toBe(55784);
  });

  it("5. croissant over-ordering wastes exactly $104.51 a week", () => {
    const f = find("waste");
    expect(f.impactCents).toBe(10451);
    // Independent: 48 bought per open day, sold from the rows, 15% allowance, $1.40 each, over 4 weeks.
    const days = [...openDates].filter((d) => between(d, "2026-11-02", "2026-11-29")).length;
    const bought = CROISSANT_DAILY_ORDER * days;
    const sold = rawLines.filter((l) => l.catalog_item_id === itemId("Butter Croissant") && between(l.date, "2026-11-02", "2026-11-29")).reduce((s, l) => s + l.units, 0);
    expect(Math.round(((bought - sold - 0.15 * bought) * PASTRY_COST["butter-croissant"]!) / 4)).toBe(10451);
  });

  it("the headline adds only cost findings; lost sales are shown separately", () => {
    expect(brief.weeklyCostCents).toBe(10700 + 4230 + 36228 + 10451);
    expect(brief.weeklySalesCents).toBe(55784);
  });

  it("every finding carries its source rows, confidence, assumption and a fix", () => {
    for (const f of brief.findings) {
      expect(f.evidence[0]!.sourceIds.ids.length).toBeGreaterThan(0);
      expect(f.confidence.reason.length).toBeGreaterThan(10);
      expect(f.assumption).toMatch(/^Assumes|^Counts/);
      expect(f.fix.label.length).toBeGreaterThan(5);
      expect(f.title).not.toMatch(/—/);
    }
  });
});

describe("plain-language explanations", () => {
  it("every fallback template passes the same number check the AI must pass", () => {
    for (const f of brief.findings) {
      const text = templateExplanation(f);
      expect(validateExplanation(text, explanationInput(f)), `${f.type}: ${text}`).toEqual({ ok: true });
    }
  });
});

describe("edge cases", () => {
  it("a brand-new business with 2 weeks of data gets 'not enough data', not guesses", () => {
    const from = "2026-11-16";
    const lines = ds.lines.filter((l) => l.date >= from);
    const young: Dataset = { ...ds, lines, openDates: new Set(lines.map((l) => l.date)),
      shifts: ds.shifts.filter((s) => localParts(s.start, tz).date >= from), invoices: ds.invoices.filter((i) => i.date >= from) };
    const b = computeBrief(young, DEMO_AS_OF);
    const status = Object.fromEntries(b.results.map((r) => [r.status === "finding" ? r.finding.type : r.type, r.status]));
    expect(status).toMatchObject({ overstaffing: "not_enough_data", lapsed_regulars: "not_enough_data", supplier_cost: "not_enough_data" });
    for (const r of b.results) if (r.status === "not_enough_data") expect(r.missing).toMatch(/Needs/);
  });

  it("a second location is analysed on its own and named in the finding", () => {
    const loc2 = { id: "00000000-0000-4000-8000-00000000b002", name: "River Street" };
    const copy = ds.lines.filter((l) => l.date >= "2026-10-05").map((l) => ({ ...l, id: `${l.id}-b`, locationId: loc2.id }));
    // River Street is staffed to match its sales: one person per needed hour, every open hour.
    const shifts2 = [...new Set(copy.map((l) => l.date))].map((d, i) => ({ id: `s2-${i}`, locationId: loc2.id, member: "Sky", wage: 1700,
      start: ds.shifts.find((s) => localParts(s.start, tz).date === d)!.start, end: new Date(ds.shifts.find((s) => localParts(s.start, tz).date === d)!.start.getTime() + 3600_000) }));
    const multi: Dataset = { ...ds, locations: [...ds.locations, loc2], lines: [...ds.lines, ...copy], shifts: [...ds.shifts, ...shifts2] };
    const f = computeBrief(multi, DEMO_AS_OF).findings.find((x) => x.type === "overstaffing")!;
    expect(f.impactCents).toBe(10700);
    expect(f.title.startsWith(`${ds.locations[0]!.name}: `)).toBe(true);
  });

  it("closed days (Thanksgiving) count as closed, not as a loss", () => {
    expect(ds.openDates.has("2026-11-26")).toBe(false);
    expect(find("promo_loss").evidence[0]!.rows[1]!.days).toBe(27);
  });

  it("a renamed item keeps one history; a deleted item keeps its sales", () => {
    const roll = ds.lines.filter((l) => l.itemId === itemId("Cinnamon Roll"));
    expect(new Set(roll.map((l) => l.name))).toEqual(new Set(["Morning Bun", "Cinnamon Roll"]));
    expect(ds.items.get(itemId("Pumpkin Spice Latte"))!.deleted).toBe(true);
    expect(ds.lines.some((l) => l.itemId === itemId("Pumpkin Spice Latte"))).toBe(true);
  });

  it("a refund issued four weeks later comes off the original sale", () => {
    const line = ds.lines.find((l) => l.orderId === g.facts.lateRefund!.orderId && l.itemId === itemId("Latte"))!;
    expect(line.date).toBe("2026-09-03");
    expect(netUnits(line)).toBe(0);
  });

  it("orders after the last complete sync are ignored (partial syncs never produce findings)", async () => {
    await db.query(`update businesses set data_complete_through = $2 where id = $1`, [g.business.id, new Date("2026-11-16T06:00:00Z")]);
    const partial = await loadDataset(db, g.business.id);
    expect(partial.lines.every((l) => l.closedAt < new Date("2026-11-16T06:00:00Z"))).toBe(true);
    expect(computeBrief(partial, DEMO_AS_OF).end).toBe("2026-11-15");
    await db.query(`update businesses set data_complete_through = $2 where id = $1`, [g.business.id, ds.completeThrough]);
  });

  it("voided orders are never counted", () => {
    const voided = new Set(g.orders.filter((o) => o.state === "canceled").map((o) => o.id));
    expect(voided.size).toBeGreaterThan(0);
    expect(ds.lines.some((l) => voided.has(l.orderId))).toBe(false);
  });
});
