import { addDays, daysBetween, localParts } from "@/lib/time";
import type { Dataset } from "@/findings/dataset";
import type { Collect, Product } from "./data";
import { change, ledger, priceOn, tagPrice } from "./market";

// Drops: how past releases actually went at this shop, and what that says about
// the next ones. The recommendation is arithmetic on the shop's own history:
// demand per preorder from comparable releases, the headliner's market trend,
// and whether a leftover box is likely to end up worth less than it cost.

export const SELL_WINDOW = 42; // a release's useful life on the shelf, in days
export const EARLY_WINDOW = 14;
/** The action key for an approved case count. */
export const dropKey = (productKey: string) => `drop:${productKey}`;
export const DECIDE_DAYS = 2; // the distributor wants a final case count this many days before release

export interface ReleaseResult {
  product: Product;
  received: number; soldDay1: number; sold14: number; sold42: number; broken42: number; broken: number; sold: number; onHand: number;
  turnedAway: number; sellOutDays: number | null; daysOut: number;
  marketAtRelease: number | null; marketNow: number | null; market42: number | null;
  /** Gross profit on boxes sold, before breaks: (tag - cost) x sold. */
  boxProfit: number;
  /** What the boxes still on the shelf would lose at today's market, if below cost. */
  underwater: number;
  /** Sold + opened + turned away in the first 6 weeks, per preorder. */
  demandPerPreorder: number | null;
  verdict: { tone: "good" | "bad" | "neutral"; text: string };
  releaseDay: { orders: number; staff: number };
}

export interface Recommendation {
  product: Product;
  decideBy: string;
  presale: number | null; presaleChange: number | null;
  comps: ReleaseResult[];
  demandPerPreorder: number;
  headliner: { name: string; change12w: number | null; factor: number; news: string | null } | null;
  demand6w: number;
  /** Median market 6 weeks after release vs release day, across the comps. */
  drift: number;
  expectedMarket42: number | null;
  sellWindow: "six_weeks" | "two_weeks";
  earlyShare: number;
  target: number;
  cases: number;
  boxes: number;
  price: number | null;
  /** Expected gross profit on the recommendation, and on taking every offered case. */
  profitRecommended: number;
  profitAll: number;
  releaseDay: { boxes: number; staff: number; compOrders: number; compName: string } | null;
  reasons: string[];
}

export interface DropsView { asOf: string; upcoming: Recommendation[]; past: ReleaseResult[] }

const median = (xs: number[]) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.round(Math.abs(x) * 100)}%`;

export function releaseResult(ds: Dataset, c: Collect, p: Product, asOf: string): ReleaseResult {
  const l = ledger(ds, c, p, asOf);
  const at = (d: number) => addDays(p.releaseOn, d);
  const brokenBy = (d: string) => c.moves.filter((m) => m.productId === p.id && m.kind === "broken" && m.date <= d).reduce((s, m) => s + m.boxes, 0);
  const daysOut = daysBetween(p.releaseOn, asOf);
  const turnedAway = c.turnedAway[p.key] ?? 0;
  const sold42 = l.soldBy(at(SELL_WINDOW - 1)), broken42 = brokenBy(at(SELL_WINDOW - 1));
  const marketNow = priceOn(c, "product", p.key, asOf);
  const sellOutDays = l.sellOutDate ? daysBetween(p.releaseOn, l.sellOutDate) + 1 : null;
  const underwater = marketNow !== null && marketNow < p.boxCost ? (p.boxCost - marketNow) * l.onHand : 0;
  const complete = daysOut >= SELL_WINDOW || l.onHand <= 0;
  const releaseOrders = new Set(ds.lines.filter((x) => x.date === p.releaseOn).map((x) => x.orderId)).size;
  const releaseStaff = new Set(ds.shifts.filter((s) => localParts(s.start, ds.timezone).date === p.releaseOn).map((s) => s.member)).size;
  let verdict: ReleaseResult["verdict"];
  if (sellOutDays !== null && sellOutDays <= 7) verdict = { tone: "bad", text: `Sold out in ${sellOutDays} ${sellOutDays === 1 ? "day" : "days"}${turnedAway ? `; ${turnedAway} more asked for` : ""}` };
  else if (underwater > 0 && l.onHand >= l.received * 0.15) verdict = { tone: "bad", text: `${l.onHand} left, worth less than cost` };
  else if (l.onHand <= 0) verdict = { tone: "good", text: `Sold through in ${Math.ceil((sellOutDays ?? daysOut) / 7)} weeks` };
  else if (l.onHand <= Math.max(2, l.received * 0.05)) verdict = { tone: "good", text: `Nearly sold through: ${l.onHand} left` };
  else verdict = { tone: "neutral", text: `${l.onHand} left, ${daysOut} days in` };
  return {
    product: p, received: l.received, soldDay1: l.soldBy(p.releaseOn), sold14: l.soldBy(at(EARLY_WINDOW - 1)), sold42, broken42, broken: l.broken, sold: l.sold, onHand: l.onHand,
    turnedAway, sellOutDays, daysOut,
    marketAtRelease: priceOn(c, "product", p.key, p.releaseOn), marketNow, market42: daysOut >= SELL_WINDOW ? priceOn(c, "product", p.key, at(SELL_WINDOW)) : null,
    boxProfit: (p.list ?? 0) * l.sold - p.boxCost * l.sold, underwater,
    demandPerPreorder: complete && p.preorders > 0 ? (sold42 + broken42 + turnedAway) / p.preorders : null,
    verdict, releaseDay: { orders: releaseOrders, staff: releaseStaff },
  };
}

export function recommend(ds: Dataset, c: Collect, p: Product, past: ReleaseResult[], asOf: string): Recommendation {
  const reasons: string[] = [];
  // Retail boxes (blasters, megas) have no preorders: compare with the last retail release's demand so far.
  const retail = (x: Product) => x.format !== "hobby" && x.format !== "case";
  if (retail(p)) {
    const rc = past.filter((r) => retail(r.product));
    const d6 = median(rc.map((r) => r.sold + r.broken + r.turnedAway));
    const demand = Number.isFinite(d6) ? d6 : 0;
    const presale = priceOn(c, "product", p.key, asOf);
    const cases = clamp(Math.round(demand / p.perCase), 0, p.offered);
    const price = presale !== null ? tagPrice(presale) : null;
    const prof = (take: number) => (price === null ? 0 : Math.round(Math.min(take, demand) * (price - p.boxCost)));
    const last = rc[0];
    return {
      product: p, decideBy: addDays(p.releaseOn, -DECIDE_DAYS), presale, presaleChange: null, comps: rc, demandPerPreorder: 0, headliner: null, demand6w: Math.round(demand),
      drift: 1, expectedMarket42: presale, sellWindow: "six_weeks", earlyShare: 1, target: Math.round(demand), cases, boxes: cases * p.perCase, price,
      profitRecommended: prof(cases * p.perCase), profitAll: prof(p.offered * p.perCase),
      releaseDay: null,
      reasons: last ? [`${last.product.name.replace(/ Blaster$| Mega Box$/, "")} boxes, your last retail release, sold ${last.sold} in ${last.daysOut} days with no preorders.`,
        cases === p.offered ? "That is more than you were offered, so take every case." : `${cases} ${cases === 1 ? "case covers" : "cases cover"} that pace.`] : ["No retail release here to compare with yet."],
    };
  }
  // Comparables: same tier first, same sport preferred; fall back to every past hobby release.
  let comps = past.filter((r) => r.product.tier === p.tier && r.demandPerPreorder !== null);
  if (comps.length < 2) comps = past.filter((r) => r.product.format === p.format && r.demandPerPreorder !== null);
  const dpp = median(comps.map((r) => r.demandPerPreorder!));
  const demandPerPreorder = Number.isFinite(dpp) ? dpp : 6;

  let headliner: Recommendation["headliner"] = null;
  let factor = 1;
  if (p.headliner) {
    const sub = c.subjects.get(p.headliner);
    const ch = change(c, "player", p.headliner, asOf, 84);
    factor = ch === null ? 1 : clamp(1 + ch * 0.5, 0.7, 1.3);
    const news = [...c.events].reverse().find((e) => e.subjectKey === p.headliner && e.date <= asOf);
    headliner = { name: sub?.name ?? p.headliner, change12w: ch, factor, news: news?.title ?? null };
  }
  const demand6w = p.preorders * demandPerPreorder * factor;

  const drifts = comps.filter((r) => r.marketAtRelease && r.market42).map((r) => r.market42! / r.marketAtRelease!);
  const drift = drifts.length ? median(drifts) : 1;
  const presale = priceOn(c, "product", p.key, asOf);
  const firstPresale = c.prices.get(`product:${p.key}`)?.[0]?.cents ?? null;
  const presaleChange = presale !== null && firstPresale ? presale / firstPresale - 1 : null;
  const expectedMarket42 = presale !== null ? Math.round(presale * drift) : null;
  const shares = comps.filter((r) => r.sold42 + r.broken42 > 0 && !(r.sellOutDays !== null && r.sellOutDays <= EARLY_WINDOW)).map((r) => (r.sold14) / (r.sold42 + r.broken42));
  const earlyShare = shares.length ? median(shares) : 0.75;
  const losesLater = expectedMarket42 !== null && expectedMarket42 < p.boxCost;
  const target = losesLater ? demand6w * earlyShare : demand6w;
  const cases = clamp(Math.round(target / p.perCase), 0, p.offered);
  const boxes = cases * p.perCase;
  const price = presale !== null ? tagPrice(presale) : null;

  // Expected gross profit. Boxes that sell while the release is new earn the tag; when the
  // market is heading under cost, later and leftover boxes are valued at the 6-week market.
  const profit = (take: number) => {
    if (price === null) return 0;
    const later = expectedMarket42 ?? p.boxCost;
    if (!losesLater) return Math.round(Math.min(take, demand6w) * (price - p.boxCost) + Math.max(0, take - demand6w) * (later - p.boxCost));
    const early = Math.min(take, demand6w * earlyShare);
    return Math.round(early * (price - p.boxCost) + (take - early) * (later - p.boxCost));
  };

  reasons.push(`${comps.length} comparable ${comps.length === 1 ? "release" : "releases"} here sold ${demandPerPreorder.toFixed(1)} boxes for every preorder in the first 6 weeks, counting buyers turned away.`);
  if (headliner && headliner.change12w !== null && Math.abs(headliner.change12w) >= 0.1) {
    reasons.push(`${headliner.name} is ${pct(headliner.change12w)} over 12 weeks${headliner.news ? ` (${headliner.news.toLowerCase()})` : ""}, so Mise ${factor < 1 ? "lowers" : "raises"} demand ${Math.round(Math.abs(factor - 1) * 100)}%.`);
  }
  if (expectedMarket42 !== null) {
    reasons.push(losesLater
      ? `Comparable boxes were worth ${pct(drift - 1)} after 6 weeks. At that rate a box left over would be worth about $${Math.round(expectedMarket42 / 100)}, under your $${Math.round(p.boxCost / 100)} cost, so Mise only counts what sells in the first 2 weeks.`
      : `Comparable boxes held ${pct(drift - 1)} after 6 weeks, above your $${Math.round(p.boxCost / 100)} cost, so leftovers keep their value.`);
  }
  if (cases === p.offered && demand6w > boxes) reasons.push(`Demand is above what ${p.supplier ?? "the distributor"} offered, so take every case.`);

  // Release day: the last comparable release's day one, scaled by preorders.
  const last = [...comps].sort((a, b) => b.product.releaseOn.localeCompare(a.product.releaseOn))[0];
  const day1Rate = median(comps.filter((r) => r.product.preorders > 0).map((r) => r.soldDay1 / r.product.preorders));
  const releaseDay = last ? {
    boxes: Math.min(boxes, Math.round(p.preorders * (Number.isFinite(day1Rate) ? day1Rate : 1.5))),
    staff: Math.max(2, last.releaseDay.staff + (p.preorders > last.product.preorders * 1.2 ? 1 : 0)),
    compOrders: last.releaseDay.orders, compName: last.product.name,
  } : null;

  return {
    product: p, decideBy: addDays(p.releaseOn, -DECIDE_DAYS), presale, presaleChange, comps, demandPerPreorder, headliner, demand6w: Math.round(demand6w),
    drift, expectedMarket42, sellWindow: losesLater ? "two_weeks" : "six_weeks", earlyShare, target: Math.round(target), cases, boxes, price,
    profitRecommended: profit(boxes), profitAll: profit(p.offered * p.perCase), releaseDay, reasons,
  };
}

export function dropsView(ds: Dataset, asOf: string): DropsView | null {
  const c = ds.collect;
  if (!c || !c.products.length) return null;
  const past = c.products.filter((p) => p.releaseOn <= asOf && p.taken !== null).map((p) => releaseResult(ds, c, p, asOf)).sort((a, b) => b.product.releaseOn.localeCompare(a.product.releaseOn));
  const upcoming = c.products.filter((p) => p.releaseOn > asOf && p.taken === null).map((p) => recommend(ds, c, p, past, asOf));
  return { asOf, upcoming, past };
}
