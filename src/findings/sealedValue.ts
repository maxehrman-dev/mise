import { formatMoney } from "@/lib/money";
import { addDays, formatDate } from "@/lib/time";
import { ledger, priceOn, tagPrice } from "@/collectibles/market";
import type { Ctx } from "./context";
import type { FindingResult } from "./types";

// Sealed boxes losing value. A release still on the shelf whose market price is
// under what the shop paid. Weekly cost = how much the boxes on hand lost in
// market value per week over the last 6 weeks. The total is what they are under
// cost today. The fix uses the shop's own break results to show a better exit.

const WEEKS = 6;

export function sealedValue(ctx: Ctx): FindingResult {
  const { ds } = ctx;
  const type = "sealed_value" as const;
  const label = "Sealed boxes losing value";
  const c = ds.collect;
  if (!c || !c.products.length) return { status: "not_enough_data", type, label, missing: "Needs your sealed products with case counts and what each box cost." };

  const rows = c.products.filter((p) => p.releaseOn <= ctx.end && p.taken !== null).flatMap((p) => {
    const l = ledger(ds, c, p, ctx.end);
    const now = priceOn(c, "product", p.key, ctx.end);
    if (l.onHand <= 0 || now === null || now >= p.boxCost) return [];
    const then = priceOn(c, "product", p.key, addDays(ctx.end, -WEEKS * 7)) ?? priceOn(c, "product", p.key, p.releaseOn) ?? now;
    return [{ p, l, now, then, under: (p.boxCost - now) * l.onHand, weekly: Math.max(0, Math.round(((then - now) * l.onHand) / WEEKS)) }];
  }).sort((a, b) => b.under - a.under);
  if (!rows.length) return { status: "none", type, label, note: "Every sealed box on your shelf is worth more than you paid." };

  const { p, l, now, then, under, weekly } = rows[0]!;
  const short = p.name.replace(/ Hobby$/, "");
  const sold4w = l.sold - l.soldBy(addDays(ctx.end, -28));
  // What a box of this release brought in break spots, from the shop's own Friday breaks.
  const spots = ds.lines.filter((x) => x.category === "Breaks" && x.name === `Break spot: ${short}`);
  const breakRevenue = spots.reduce((s, x) => s + x.net - x.refundCents, 0);
  const perBox = l.broken > 0 ? Math.round(breakRevenue / l.broken) : null;
  const newTag = tagPrice(now);
  const salesLines = p.itemId ? ds.lines.filter((x) => x.itemId === p.itemId) : [];

  // Chart: weekly market price against cost.
  const pts = (c.prices.get(`product:${p.key}`) ?? []).filter((x) => x.date <= ctx.end);
  return {
    status: "finding",
    finding: {
      key: `sealed_value:${p.key}:${ctx.end}`,
      type,
      title: `${l.onHand} boxes of ${short} are worth ${formatMoney(now, { cents: false })} each now. You paid ${formatMoney(p.boxCost, { cents: false })}, and ${sold4w} sold in 4 weeks at ${formatMoney(p.list ?? 0)}.`,
      impactCents: weekly,
      impactKind: "cost",
      period: `a week in lost value, over the last ${WEEKS} weeks`,
      total: { cents: under, label: "under what you paid, at today's market" },
      confidence: { level: pts.length >= 6 ? "high" : "medium", reason: `${pts.length} weeks of sold listings for this box, ${pts.reduce((s, x) => s + x.sales, 0)} sales in all.` },
      assumption: "Values boxes at the median sold listing. A box sold in the shop may fetch a little more than that.",
      facts: {
        product: short, boxes_on_hand: l.onHand, received: l.received, sold: l.sold, opened_for_breaks: l.broken, cost_per_box: formatMoney(p.boxCost),
        market_now: formatMoney(now), market_six_weeks_ago: formatMoney(then), shelf_price: formatMoney(p.list ?? 0), sold_last_4_weeks: sold4w,
        break_revenue_per_box: perBox === null ? "none yet" : formatMoney(perBox), other_releases_under_cost: rows.length - 1,
      },
      fix: {
        kind: "order_change",
        label: perBox !== null && perBox > now ? `Break the ${l.onHand} boxes on Friday streams; retag the rest at ${formatMoney(newTag)}` : `Retag the ${l.onHand} boxes at ${formatMoney(newTag)}`,
        detail: (perBox !== null && perBox > now ? `Your breaks of this box brought ${formatMoney(perBox)} a box in spots, more than the ${formatMoney(now)} a box sells for. ` : "")
          + `For the next mid-tier release, Drops sizes the order from your preorders so this does not repeat.`,
        savesCents: weekly,
      },
      chart: {
        kind: "line", title: `${short}: market price per box`, unit: "cents", x: "week",
        series: [{ key: "market", label: "Market", role: "primary" }, { key: "cost", label: "What you paid", role: "context" }],
        points: pts.map((x) => ({ week: formatDate(x.date), market: x.cents, cost: p.boxCost })),
      },
      evidence: [{
        title: `${short} sales`,
        columns: [{ key: "date", label: "Date" }, { key: "boxes", label: "Boxes", numeric: true }, { key: "price", label: "Price", numeric: true, money: true }],
        rows: salesLines.map((x) => ({ date: formatDate(x.date), boxes: x.qty - x.refundQty, price: x.net })),
        sourceCount: salesLines.length,
        sourceLabel: `${salesLines.length} sales of this box`,
        sourceIds: { table: "order_line_items", ids: salesLines.map((x) => x.id) },
      }],
    },
  };
}
