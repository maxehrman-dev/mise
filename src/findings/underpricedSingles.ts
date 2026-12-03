import { formatMoney } from "@/lib/money";
import { addDays, daysBetween, formatDate, weekStart } from "@/lib/time";
import { inventoryView } from "@/collectibles/inventory";
import { priceOn, salesBetween } from "@/collectibles/market";
import type { Ctx } from "./context";
import { window } from "./context";
import type { FindingResult } from "./types";

// Singles sold under market. Each card's market value is its player's reference
// price on the day it sold (median of sold listings) times the card's variant and
// grade multiple. A card counts when it sold at least 20% under that value and at
// least $5 under. Weekly sales lost = the gap over the last 4 complete weeks / 4.
// The fix is the list of cards still on the shelf with stale tags.

const WEEKS = 4;
const UNDER = 0.8;
const MIN_GAP = 500;

export function underpricedSingles(ctx: Ctx): FindingResult {
  const { ds } = ctx;
  const type = "underpriced_singles" as const;
  const label = "Singles priced under market";
  const c = ds.collect;
  if (!c || !c.singles.length) return { status: "not_enough_data", type, label, missing: "Needs your singles with what each one cost and its tag price." };
  if (!c.prices.size) return { status: "not_enough_data", type, label, missing: "Needs market prices from sold listings for the players you stock." };

  const win = window(ctx, WEEKS);
  const valued = (date: string, s: (typeof c.singles)[number]) => {
    const p = s.subjectKey ? priceOn(c, "player", s.subjectKey, date) : null;
    return p === null ? null : Math.round(p * s.multiple);
  };
  const soldUnder = c.singles.flatMap((s) => {
    if (!s.soldOn || s.soldCents === null || s.soldOn < win.start || s.soldOn > win.end) return [];
    const m = valued(s.soldOn, s);
    if (m === null || s.soldCents > m * UNDER || m - s.soldCents < MIN_GAP) return [];
    return [{ s, market: m, gap: m - s.soldCents, tagAge: daysBetween(s.pricedOn, s.soldOn) }];
  });
  if (!soldUnder.length) return { status: "none", type, label, note: "No single sold well under market in the last 4 weeks." };

  const gap = soldUnder.reduce((a, x) => a + x.gap, 0);
  const weekly = Math.round(gap / WEEKS);
  const inv = inventoryView(ds, ctx.end)!;
  const shelfGap = inv.underpriced.reduce((a, x) => a + x.gap, 0);
  const avgAge = Math.round(soldUnder.reduce((a, x) => a + x.tagAge, 0) / soldUnder.length);
  const byPlayer = new Map<string, number>();
  for (const x of soldUnder) byPlayer.set(x.s.subjectKey!, (byPlayer.get(x.s.subjectKey!) ?? 0) + x.gap);
  const [topKey, topGap] = [...byPlayer].sort((a, b) => b[1] - a[1])[0]!;
  const top = c.subjects.get(topKey)?.name ?? topKey;
  const listings = [...byPlayer.keys()].reduce((a, k) => a + salesBetween(c, "player", k, win.start, win.end), 0);

  // Chart: dollars under market by week, 12 weeks, so the owner sees it grow with the market.
  const weeks = new Map<string, number>();
  const first = weekStart(addDays(ctx.end, -12 * 7 + 1));
  for (let w = first; w <= ctx.end; w = addDays(w, 7)) weeks.set(w, 0);
  for (const s of c.singles) {
    if (!s.soldOn || s.soldCents === null || s.soldOn < first || s.soldOn > ctx.end) continue;
    const m = valued(s.soldOn, s);
    if (m === null || s.soldCents > m * UNDER || m - s.soldCents < MIN_GAP) continue;
    const w = weekStart(s.soldOn);
    weeks.set(w, (weeks.get(w) ?? 0) + m - s.soldCents);
  }

  soldUnder.sort((a, b) => b.gap - a.gap);
  return {
    status: "finding",
    finding: {
      key: `underpriced_singles:${ctx.end}`,
      type,
      title: `${soldUnder.length} singles sold for ${formatMoney(gap, { cents: false })} under market in 4 weeks, on tags set ${avgAge} days before they sold.`,
      impactCents: weekly,
      impactKind: "sales",
      period: "a week, from the last 4 weeks",
      total: shelfGap > 0 ? { cents: shelfGap, label: `under market on ${inv.underpriced.length} cards still on your shelf` } : undefined,
      confidence: listings >= 40
        ? { level: "high", reason: `Market prices come from ${listings.toLocaleString("en-US")} sold listings for these players in the same 4 weeks.` }
        : { level: "medium", reason: `Only ${listings} sold listings for these players in the same 4 weeks, so market values are rougher.` },
      assumption: "Market is the median of recent sold listings for each player's reference card, times the card's variant and grade. A walk-in may not have paid full market.",
      facts: {
        cards_sold_under_market: soldUnder.length, dollars_under_market: formatMoney(gap), average_tag_age_days: avgAge,
        biggest_player: top, biggest_player_gap: formatMoney(topGap), cards_still_underpriced: inv.underpriced.length, shelf_gap: formatMoney(shelfGap),
      },
      fix: {
        kind: "price_change",
        label: `Retag ${inv.underpriced.length} cards to just under market`,
        detail: `Mise lists each card with a new tag at 95% of its market value today. You change the tags in the case and in Square; Mise does not edit either.`,
        savesCents: weekly,
      },
      chart: {
        kind: "bar", title: "Dollars sold under market, by week", unit: "cents", x: "week",
        series: [{ key: "gap", label: "Under market", role: "primary" }],
        points: [...weeks].map(([w, g]) => ({ week: formatDate(w), gap: g })),
        highlight: [...weeks.keys()].filter((w) => w >= win.start).map((w) => formatDate(w)),
      },
      evidence: [
        {
          title: "Sold under market",
          columns: [{ key: "card", label: "Card" }, { key: "sold", label: "Sold" }, { key: "tagged", label: "Tagged" },
            { key: "soldFor", label: "Sold for", numeric: true, money: true }, { key: "market", label: "Market that day", numeric: true, money: true }, { key: "gap", label: "Under", numeric: true, money: true }],
          rows: soldUnder.map((x) => ({ card: x.s.title, sold: formatDate(x.s.soldOn!), tagged: formatDate(x.s.pricedOn), soldFor: x.s.soldCents!, market: x.market, gap: x.gap })),
          sourceCount: soldUnder.length,
          sourceLabel: `${soldUnder.length} sales of singles in the last 4 weeks`,
          sourceIds: { table: "order_line_items", ids: soldUnder.map((x) => x.s.soldLineId).filter((x): x is string => Boolean(x)) },
        },
        {
          title: "Still on your shelf, tagged under market",
          columns: [{ key: "card", label: "Card" }, { key: "tag", label: "Tag", numeric: true, money: true }, { key: "market", label: "Market", numeric: true, money: true },
            { key: "suggest", label: "New tag", numeric: true, money: true }],
          rows: inv.underpriced.map((x) => ({ card: x.title, tag: x.list, market: x.market, suggest: x.suggest })),
          sourceCount: inv.underpriced.length,
          sourceLabel: `${inv.underpriced.length} cards in your inventory`,
          sourceIds: { table: "inventory_items", ids: inv.underpriced.map((x) => x.id) },
        },
      ],
      payload: { retag: inv.underpriced.map((x) => ({ id: x.id, from: x.list, to: x.suggest })) },
    },
  };
}
