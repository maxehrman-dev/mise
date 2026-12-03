import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { loadDataset, type Dataset } from "../src/findings/dataset";
import { computeBrief, type Brief } from "../src/findings/engine";
import { computeForecast } from "../src/forecast/engine";
import type { Finding, FindingType } from "../src/findings/types";
import { generateCards, playerPrice } from "../src/seed/generateCards";
import { writeCardSeed } from "../src/seed/write";
import { CARDS_LAPSED, CARDS_OVERSTAFF, OVERBOUGHT, SOLD_OUT_FAST, TOPLOADER } from "../src/seed/cards";
import { DEMO_AS_OF } from "../src/seed/cafe";
import { dropsView } from "../src/collectibles/drops";
import { inventoryView, UNDERPRICED_BY } from "../src/collectibles/inventory";
import { priceOn, tagPrice } from "../src/collectibles/market";
import { templateExplanation } from "../src/ai/template";
import { buildSetupPlan, parseProfile, VERTICALS, type PlanState } from "../src/verticals";
import { freshDb } from "./support/db";

// The sample card shop: every planted story is found from the data, and the
// drops and inventory numbers match a recount from the raw generated rows.

const g = generateCards();
const END = "2026-11-29";
let db: Db;
let ds: Dataset;
let brief: Brief;
const find = (t: FindingType): Finding => {
  const r = brief.results.find((x) => x.status === "finding" && x.finding.type === t);
  if (!r || r.status !== "finding") throw new Error(`no ${t} finding`);
  return r.finding;
};

beforeAll(async () => {
  db = await freshDb();
  await writeCardSeed(db, g);
  ds = await loadDataset(db, g.business.id);
  brief = computeBrief(ds, DEMO_AS_OF);
}, 120_000);
afterAll(async () => db?.close());

describe("seed: Dugout Cards & Collectibles", () => {
  it("is deterministic", () => {
    const again = generateCards();
    expect(again.orders.length).toBe(g.orders.length);
    expect(again.cards.singles.map((s) => s.list_price_cents)).toEqual(g.cards.singles.map((s) => s.list_price_cents));
  });

  it("never stocks a 2026 card before its set came out, or a rookie before his first set", () => {
    const release: Record<string, string> = { "Gridiron Prestige": "2026-09-30", "Apex Chrome": "2026-11-04", "Hardwood Flagship": "2026-10-21", "Gridiron Flagship": "2026-09-02" };
    for (const s of g.cards.singles) {
      for (const [set, day] of Object.entries(release)) if (s.title.startsWith(`2026 ${set} `)) expect(s.acquired_on >= day, s.title).toBe(true);
      if (s.subject_key === "cole-brennan") expect(s.acquired_on >= "2026-09-02", s.title).toBe(true);
    }
  });

  it("market prices tell the story: Brennan up after Detroit, Hale down after the injury", () => {
    expect(playerPrice("cole-brennan", "2026-11-29")).toBeGreaterThan(playerPrice("cole-brennan", "2026-10-01") * 2.5);
    expect(playerPrice("marcus-hale", "2026-11-29")).toBeLessThan(playerPrice("marcus-hale", "2026-11-10") * 0.6);
  });

  it("loads collectibles into the dataset and marks the business as a card shop", () => {
    expect(ds.kind).toBe("collectibles");
    expect(ds.collect?.products.length).toBe(13);
    expect(ds.collect?.singles.length).toBe(g.cards.singles.length);
  });
});

describe("findings for a card shop", () => {
  it("runs the card checks and skips waste", () => {
    const types = brief.results.map((r) => (r.status === "finding" ? r.finding.type : r.type));
    expect(types).not.toContain("waste");
    expect(types).toEqual(expect.arrayContaining(["underpriced_singles", "sealed_value"]));
  });

  it("finds the planted overstaffing on Tuesdays 11 to 3", () => {
    const f = find("overstaffing");
    expect(f.title).toMatch(/Tuesdays 11am to 3pm/);
    expect(f.facts.people_on_clock).toBe(CARDS_OVERSTAFF.staff);
  });

  it("finds the toploader price rise from Keystone", () => {
    const f = find("supplier_cost");
    expect(f.title).toMatch(/Keystone Card Supply raised toploaders/);
    expect(f.facts.price_increase_percent).toBe(`${Math.round((TOPLOADER.priceAfter / TOPLOADER.priceBefore - 1) * 100)}%`);
  });

  it("finds the regulars who stopped coming", () => {
    expect(find("lapsed_regulars").facts.lapsed_regulars).toBe(CARDS_LAPSED);
  });

  it("underpriced singles: the gap is recomputed from raw rows", () => {
    const f = find("underpriced_singles");
    const start = "2026-11-02";
    const c = ds.collect!;
    let gap = 0, n = 0;
    for (const s of g.cards.singles) {
      if (!s.sold_on || s.sold_on < start || s.sold_on > END || !s.subject_key) continue;
      const m = Math.round(priceOn(c, "player", s.subject_key, s.sold_on)! * s.value_multiple);
      if (s.sold_cents! <= m * 0.8 && m - s.sold_cents! >= 500) { gap += m - s.sold_cents!; n++; }
    }
    expect(f.facts.cards_sold_under_market).toBe(n);
    expect(f.impactCents).toBe(Math.round(gap / 4));
    expect(f.evidence[1]!.sourceIds.table).toBe("inventory_items");
    expect(templateExplanation(f)).toContain(String(n));
  });

  it("sealed value: Gridiron Prestige is the over-order, boxes counted from moves and sales", () => {
    const f = find("sealed_value");
    expect(f.key).toContain(OVERBOUGHT);
    const moves = g.cards.sealedMoves.filter((m) => m.product_key === OVERBOUGHT);
    const item = g.catalog.find((x) => x.external_id === `sq-item-box-${OVERBOUGHT}`)!;
    const sold = g.lines.filter((l) => l.catalog_item_id === item.id).reduce((s, l) => s + l.quantity, 0);
    const onHand = moves.filter((m) => m.kind === "received").reduce((s, m) => s + m.boxes, 0) - moves.filter((m) => m.kind === "broken").reduce((s, m) => s + m.boxes, 0) - sold;
    expect(f.facts.boxes_on_hand).toBe(onHand);
    expect(onHand).toBeGreaterThanOrEqual(20);
    expect(f.total!.cents).toBeGreaterThan(0);
  });
});

describe("drops", () => {
  it("scores past releases: Apex Chrome sold out fast with buyers turned away", () => {
    const v = dropsView(ds, END)!;
    const apex = v.past.find((r) => r.product.key === SOLD_OUT_FAST)!;
    expect(apex.onHand).toBe(0);
    expect(apex.sellOutDays).toBeLessThanOrEqual(4);
    expect(apex.turnedAway).toBeGreaterThan(20);
    expect(apex.verdict.tone).toBe("bad");
    expect(v.past.find((r) => r.product.key === OVERBOUGHT)!.verdict.text).toMatch(/worth less than cost/);
  });

  it("recommends fewer cases of Hardwood Select than offered, and every case of Obsidian", () => {
    const v = dropsView(ds, END)!;
    const select = v.upcoming.find((u) => u.product.key === "hardwood-select")!;
    expect(select.decideBy).toBe("2026-11-30");
    expect(select.cases).toBeLessThan(select.product.offered);
    expect(select.sellWindow).toBe("two_weeks"); // the box is expected to fall under cost
    expect(select.profitRecommended).toBeGreaterThan(select.profitAll);
    expect(select.headliner?.factor).toBeLessThan(1); // Jalen Price is falling
    const obsidian = v.upcoming.find((u) => u.product.key === "gridiron-obsidian")!;
    expect(obsidian.cases).toBe(obsidian.product.offered);
    expect(obsidian.demand6w).toBeGreaterThan(obsidian.boxes);
  });

  it("the forecast learns release days from past drops", () => {
    const f = computeForecast(ds, DEMO_AS_OF);
    const drop = f.factors.find((x) => x.key === "drops")!;
    expect(drop.status).toBe("learned");
    expect(drop.effect!).toBeGreaterThan(1);
  });
});

describe("inventory", () => {
  it("values the case and lists stale tags", () => {
    const iv = inventoryView(ds, END)!;
    const open = g.cards.singles.filter((s) => s.acquired_on <= END && (!s.sold_on || s.sold_on > END));
    expect(iv.singles.open).toBe(open.length);
    expect(iv.singles.cost).toBe(open.reduce((a, s) => a + s.cost_cents, 0));
    for (const x of iv.underpriced) {
      expect(x.market).toBeGreaterThanOrEqual(x.list * UNDERPRICED_BY);
      expect(x.suggest).toBeLessThan(x.market);
      expect(x.suggest % 100).toBe(99);
    }
    expect(iv.underpriced.length).toBeGreaterThan(10);
    expect(iv.sealed.find((s) => s.product.key === OVERBOUGHT)!.underwaterCents).toBeGreaterThan(0);
  });

  it("tags like a shop: whole dollars minus a cent", () => {
    expect(tagPrice(12345)).toBe(12299);
    expect(tagPrice(40)).toBe(99);
  });
});

describe("business types and onboarding", () => {
  const empty: PlanState = { squareConnected: false, invoiceLines: 0, supplies: 0, products: 0, singles: 0, plans: 0 };

  it("each type gets its own screens", () => {
    expect(VERTICALS.collectibles.modules).toEqual(["drops", "inventory"]);
    expect(VERTICALS.cafe.modules).toEqual(["supplies"]);
  });

  it("parses loose input safely and caps goals at two", () => {
    const p = parseProfile({ kind: "nonsense", name: "  Joe's  ", zip: "60614-1234", goals: ["staffing", "stock", "margins"], channels: ["delivery", "bogus"] });
    expect(p.kind).toBe("cafe");
    expect(p.zip).toBe("60614");
    expect(p.goals).toHaveLength(2);
    expect(p.channels).toEqual(["delivery"]);
  });

  it("a card shop on Square starts with Square, then invoices, then drops; nothing not built is marked live", () => {
    const plan = buildSetupPlan(parseProfile({ kind: "collectibles", name: "X", pos: "square", staff: "small", scheduler: "pos", goals: ["drops", "cash"], channels: ["breaks"] }), empty);
    expect(plan[0]!.id).toBe("sales");
    expect(plan.map((s) => s.id)).toEqual(expect.arrayContaining(["costs", "drops", "singles", "market", "channel-breaks"]));
    for (const s of plan.filter((x) => x.status === "not_yet")) { expect(s.how).toBe("wait"); expect(s.meanwhile).toBeTruthy(); }
  });

  it("a mechanic on Clover is told Clover is not connected yet, and gets jobs and parts", () => {
    const plan = buildSetupPlan(parseProfile({ kind: "service", name: "Y", pos: "clover", staff: "medium", scheduler: "paper", goals: ["jobs"] }), empty);
    const sales = plan.find((s) => s.id === "sales")!;
    expect(sales.status).toBe("not_yet");
    expect(sales.meanwhile).toMatch(/Clover/);
    expect(plan.find((s) => s.id === "costs")!.title).toMatch(/parts invoices/);
    expect(plan.some((s) => s.id === "bookings")).toBe(true);
    expect(plan.some((s) => s.id === "drops")).toBe(false);
  });

  it("the profile function never writes to a sample business", async () => {
    const [r] = await db.query<{ ok: boolean }>(`select set_business_profile($1, 'retail', '{}'::jsonb) as ok`, [g.business.id]);
    expect(r!.ok).toBe(false);
  });
});
