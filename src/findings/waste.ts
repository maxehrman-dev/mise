import { formatMoney, formatPercent } from "@/lib/money";
import { formatDate, weekStart, addDays } from "@/lib/time";
import type { Ctx } from "./context";
import { inRange, window } from "./context";
import { itemName, netUnits } from "./dataset";
import { finishedGoodCost } from "./costs";
import { q, mul, round, toNumber } from "./ratio";
import type { Finding, FindingResult } from "./types";

// Waste from over-ordering, for perishable items bought ready to sell.
// Last 4 weeks: purchased (invoices dated in the window) vs sold (net of refunds).
// An allowance (15% of purchased by default) is normal. Items above the flag
// rate (25%) are reported. Weekly cost = (waste - allowance) x unit cost / 4.

const WEEKS = 4;
const MIN_WEEKLY_CENTS = 1000;

export function waste(ctx: Ctx): FindingResult {
  const { ds } = ctx;
  const type = "waste" as const;
  const label = "Over-ordering";
  const goods = ds.mappings.filter((m) => m.kind === "finished_good" && m.perishable && m.itemId);
  if (!goods.length) return { status: "not_enough_data", type, label, missing: "Needs at least one item matched as sold as is and going stale the same day." };
  const win = window(ctx, WEEKS);
  const openDays = [...ds.openDates].filter((d) => inRange(d, win)).length;
  const allowance = ds.settings.wasteAllowance;
  const flag = ds.settings.wasteFlag;

  const out: Finding[] = [];
  let checked = 0;
  for (const m of goods) {
    const bought = ds.invoices.filter((l) => l.supplierId === m.supplierId && l.sku === m.sku && inRange(l.date, win) && (l.unit === "each" || l.unit === "dozen"));
    if (!bought.length) continue;
    checked++;
    const purchased = bought.reduce((s, l) => s + (l.quantityMilli / 1000) * (l.unit === "dozen" ? 12 : 1), 0);
    const soldLines = ds.lines.filter((l) => l.itemId === m.itemId && inRange(l.date, win));
    const sold = soldLines.reduce((s, l) => s + netUnits(l), 0);
    const wasted = purchased - sold;
    if (purchased <= 0 || wasted / purchased <= flag) continue;
    const cost = finishedGoodCost(ds, m.itemId!, win.end);
    if (!cost) continue;
    // weekly = (wasted - allowance x purchased) x cost / weeks, exact
    const excess = q(Math.round(wasted * 100 - allowance * 100 * purchased), 100);
    const weekly = round(mul(mul(excess, cost), q(1, WEEKS)));
    if (weekly < MIN_WEEKLY_CENTS) continue;
    const item = itemName(ds, m.itemId, bought[0]!.description);
    const perDayBought = Math.round(purchased / openDays);
    const perDaySold = sold / openDays;
    const recommended = Math.ceil(perDaySold / (1 - allowance));

    const weeks = new Map<string, { bought: number; sold: number }>();
    for (let w = weekStart(win.start); w <= win.end; w = addDays(w, 7)) weeks.set(w, { bought: 0, sold: 0 });
    for (const l of bought) { const w = weekStart(addDays(l.date, -6)); const x = weeks.get(w) ?? weeks.get(weekStart(l.date)); if (x) x.bought += (l.quantityMilli / 1000) * (l.unit === "dozen" ? 12 : 1); }
    for (const l of soldLines) { const x = weeks.get(weekStart(l.date)); if (x) x.sold += netUnits(l); }

    out.push({
      key: `waste:${bought[0]!.supplier.toLowerCase()}:${m.sku}`,
      type,
      title: `You buy ${perDayBought} ${item.toLowerCase()}s a day and sell about ${Math.round(perDaySold)}. ${formatPercent(wasted / purchased)} go in the bin.`,
      impactCents: weekly,
      impactKind: "cost",
      period: "a week, average of the last 4 weeks",
      total: { cents: weekly * WEEKS, label: "over the last 4 weeks" },
      confidence: { level: bought.length >= 4 ? "high" : "medium", reason: `${bought.length} invoices and ${soldLines.length} sale lines over ${WEEKS} weeks.` },
      assumption: `Counts ${formatPercent(allowance)} waste as normal for fresh pastry. Only waste above that is counted.`,
      facts: {
        item, bought_per_day: perDayBought, sold_per_day: Math.round(perDaySold), waste_rate: formatPercent(wasted / purchased),
        normal_waste: formatPercent(allowance), unit_cost: formatMoney(round(cost), { cents: true }), weekly_cost: formatMoney(weekly),
        recommended_order_per_day: recommended,
      },
      fix: {
        kind: "order_change",
        label: `Order ${recommended} ${item.toLowerCase()}s a day instead of ${perDayBought}`,
        detail: `That covers what sold plus a ${formatPercent(allowance)} buffer. Mise records the change; you tell ${bought[0]!.supplier}.`,
        savesCents: weekly,
      },
      chart: {
        kind: "bar", title: `${item}s bought vs sold, by week`, unit: "count", x: "week",
        series: [{ key: "bought", label: "Bought", role: "context" }, { key: "sold", label: "Sold", role: "primary" }],
        points: [...weeks.entries()].map(([w, v]) => ({ week: `Week of ${formatDate(w)}`, bought: v.bought, sold: v.sold })),
      },
      evidence: [{
        title: `${item}s bought and sold`,
        columns: [{ key: "week", label: "Week" }, { key: "bought", label: "Bought", numeric: true }, { key: "sold", label: "Sold", numeric: true }, { key: "wasted", label: "Not sold", numeric: true }],
        rows: [...weeks.entries()].map(([w, v]) => ({ week: `Week of ${formatDate(w)}`, bought: v.bought, sold: v.sold, wasted: v.bought - v.sold })),
        sourceCount: bought.length + soldLines.length,
        sourceLabel: `${bought.length} invoice lines and ${soldLines.length.toLocaleString("en-US")} sale lines`,
        sourceIds: { table: "invoice_lines", ids: bought.map((l) => l.id) },
      }],
      payload: { recommendedPerDay: recommended, currentPerDay: perDayBought, lineIds: soldLines.map((l) => l.id), unitCost: toNumber(cost) },
    });
  }
  if (!out.length) {
    return checked ? { status: "none", type, label, note: "Fresh items are ordered close to what sells." }
      : { status: "not_enough_data", type, label, missing: "Needs 4 weeks of invoices for items sold as is." };
  }
  out.sort((a, b) => b.impactCents - a.impactCents);
  return { status: "finding", finding: out[0]! };
}
