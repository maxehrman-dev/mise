import { addDays, daysBetween } from "@/lib/time";
import type { Dataset } from "@/findings/dataset";
import type { Collect, Product } from "./data";
import { change, isOpen, ledger, priceOn, salesBetween, singleMarket, tagPrice } from "./market";

// Inventory for a collectibles shop: what is on the shelf, what it cost, what it
// is worth today, and which tags are out of date. Every number comes from the
// shop's own records and the market price series; nothing is guessed.

export const UNDERPRICED_BY = 1.25; // market at least 25% over the tag
export const MIN_GAP_CENTS = 500; // and at least $5, so penny cards stay quiet
export const AGING_DAYS = 120;
export const SELL_AT = 0.95; // suggested tag: just under market, so it moves

export interface PlayerMove {
  key: string; name: string; team: string | null; sport: string | null; detail: string | null;
  now: number; change4w: number | null; change12w: number | null;
  news: { date: string; title: string } | null;
  onHand: number; valueNow: number; value4wAgo: number;
  series: Array<{ week: string; cents: number }>;
  sales4w: number;
}

export interface SealedRow {
  product: Product; onHand: number; costEach: number; list: number | null; market: number | null;
  soldLast4w: number; weeksOfStock: number | null; underwaterCents: number;
}

export interface InventoryView {
  asOf: string;
  singles: { open: number; cost: number; list: number; market: number; priced: number };
  sealedCost: number;
  sealedMarket: number;
  underpriced: Array<{ id: string; title: string; grade: string; player: string; list: number; market: number; suggest: number; pricedOn: string; gap: number }>;
  aging: Array<{ id: string; title: string; days: number; cost: number; list: number; market: number | null; suggest: number }>;
  agingCost: number;
  movers: PlayerMove[];
  sealed: SealedRow[];
}

export function inventoryView(ds: Dataset, asOf: string): InventoryView | null {
  const c = ds.collect;
  if (!c) return null;
  const open = c.singles.filter((s) => isOpen(s, asOf));
  let cost = 0, list = 0, market = 0, priced = 0;
  const underpriced: InventoryView["underpriced"] = [];
  const aging: InventoryView["aging"] = [];
  for (const s of open) {
    cost += s.cost; list += s.list;
    const m = singleMarket(c, s, asOf);
    if (m !== null) { market += m; priced++; }
    if (m !== null && m >= s.list * UNDERPRICED_BY && m - s.list >= MIN_GAP_CENTS) {
      underpriced.push({ id: s.id, title: s.title, grade: s.grade, player: c.subjects.get(s.subjectKey!)?.name ?? s.subjectKey!, list: s.list, market: m,
        suggest: tagPrice(m * SELL_AT), pricedOn: s.pricedOn, gap: m - s.list });
    }
    const days = daysBetween(s.acquiredOn, asOf);
    if (days > AGING_DAYS && (m === null || s.list >= m * UNDERPRICED_BY)) {
      aging.push({ id: s.id, title: s.title, days, cost: s.cost, list: s.list, market: m, suggest: m !== null ? tagPrice(m * SELL_AT) : tagPrice(s.list * 0.8) });
    }
  }
  underpriced.sort((a, b) => b.gap - a.gap);
  aging.sort((a, b) => b.cost - a.cost);

  // Players: how the market moved and what that did to the cards on the shelf.
  const movers: PlayerMove[] = [];
  for (const sub of c.subjects.values()) {
    const now = priceOn(c, "player", sub.key, asOf);
    if (now === null) continue;
    const mine = open.filter((s) => s.subjectKey === sub.key);
    const then = priceOn(c, "player", sub.key, addDays(asOf, -28)) ?? now;
    const news = [...c.events].reverse().find((e) => e.subjectKey === sub.key && e.date <= asOf && e.date >= addDays(asOf, -84)) ?? null;
    movers.push({
      key: sub.key, name: sub.name, team: sub.team, sport: sub.sport, detail: sub.detail, now,
      change4w: change(c, "player", sub.key, asOf, 28), change12w: change(c, "player", sub.key, asOf, 84),
      news: news ? { date: news.date, title: news.title } : null,
      onHand: mine.length,
      valueNow: mine.reduce((s, x) => s + Math.round(now * x.multiple), 0),
      value4wAgo: mine.reduce((s, x) => s + Math.round(then * x.multiple), 0),
      series: (c.prices.get(`player:${sub.key}`) ?? []).filter((p) => p.date <= asOf && p.date >= addDays(asOf, -7 * 26)).map((p) => ({ week: p.date, cents: p.cents })),
      sales4w: salesBetween(c, "player", sub.key, addDays(asOf, -27), asOf),
    });
  }
  movers.sort((a, b) => Math.abs(b.valueNow - b.value4wAgo) - Math.abs(a.valueNow - a.value4wAgo));

  const sealed: SealedRow[] = [];
  for (const p of c.products.filter((x) => x.releaseOn <= asOf && x.taken !== null)) {
    const l = ledger(ds, c, p, asOf);
    if (l.onHand <= 0) continue;
    const m = priceOn(c, "product", p.key, asOf);
    const soldLast4w = l.sold - l.soldBy(addDays(asOf, -28));
    sealed.push({
      product: p, onHand: l.onHand, costEach: p.boxCost, list: p.list, market: m, soldLast4w,
      weeksOfStock: soldLast4w > 0 ? Math.round((l.onHand / (soldLast4w / 4)) * 10) / 10 : null,
      underwaterCents: m !== null && m < p.boxCost ? (p.boxCost - m) * l.onHand : 0,
    });
  }
  sealed.sort((a, b) => b.onHand * b.costEach - a.onHand * a.costEach);

  return {
    asOf, singles: { open: open.length, cost, list, market, priced },
    sealedCost: sealed.reduce((s, x) => s + x.onHand * x.costEach, 0),
    sealedMarket: sealed.reduce((s, x) => s + x.onHand * (x.market ?? x.costEach), 0),
    underpriced, aging, agingCost: aging.reduce((s, x) => s + x.cost, 0), movers, sealed,
  };
}
