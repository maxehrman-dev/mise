import { formatMoney, formatPercent } from "@/lib/money";
import { addDays, daysBetween, formatDate, formatRange, weekStart } from "@/lib/time";
import type { Ctx } from "./context";
import { netCents, netUnits, type Line } from "./dataset";
import { finishedGoodCost } from "./costs";
import { q, add, sub, mul, round, toNumber, cmp, type Q } from "./ratio";
import type { Finding, FindingResult } from "./types";

// Promo that lost money. For each discount name active in the latest week:
// promo period = its first day to the end of the analysis week. Baseline = the
// same number of days immediately before. Compare gross margin (net revenue
// minus cost of goods) per open day for the discounted items. Weekly loss =
// (baseline margin per day - promo margin per day) x 7.

const MIN_PROMO_DAYS = 14;
const MIN_WEEKLY_CENTS = 1000;

export function promoLoss(ctx: Ctx): FindingResult {
  const { ds } = ctx;
  const type = "promo_loss" as const;
  const label = "Promotions";
  const names = new Map<string, Line[]>();
  for (const l of ds.lines) if (l.discountName && l.date <= ctx.end) {
    const list = names.get(l.discountName) ?? [];
    list.push(l);
    names.set(l.discountName, list);
  }
  const active = [...names.entries()].filter(([, ls]) => ls.some((l) => l.date >= ctx.weekStart));
  if (!active.length) return { status: "none", type, label, note: "No discount ran in the last week." };

  const out: Finding[] = [];
  let tooNew: string | null = null;
  for (const [name, promoLines] of active) {
    const start = promoLines.reduce((m, l) => (l.date < m ? l.date : m), ctx.end);
    const promoDays = daysBetween(start, ctx.end) + 1;
    if (promoDays < MIN_PROMO_DAYS) { tooNew = name; continue; }
    const baseStart = addDays(start, -promoDays);
    const baseEnd = addDays(start, -1);
    const itemIds = new Set(promoLines.map((l) => l.itemId).filter((x): x is string => Boolean(x)));
    const inPeriod = (a: string, b: string) => ds.lines.filter((l) => l.itemId && itemIds.has(l.itemId) && l.date >= a && l.date <= b);
    const P = inPeriod(start, ctx.end);
    const B = inPeriod(baseStart, baseEnd);
    const openP = [...ds.openDates].filter((d) => d >= start && d <= ctx.end).length;
    const openB = [...ds.openDates].filter((d) => d >= baseStart && d <= baseEnd).length;
    if (!openB || B.length === 0) continue;

    const costs = new Map<string, Q | null>();
    for (const id of itemIds) costs.set(id, finishedGoodCost(ds, id, ctx.end));
    const margin = (ls: Line[]) => {
      let revenue = 0, units = 0, costed = 0;
      let cogs = q(0);
      for (const l of ls) {
        const u = netUnits(l);
        revenue += netCents(l);
        units += u;
        const c = costs.get(l.itemId!);
        if (c) { cogs = add(cogs, mul(c, q(u))); costed += u; }
      }
      return { revenue, units, costed, cogs, margin: sub(q(revenue), cogs) };
    };
    const mp = margin(P);
    const mb = margin(B);
    if (mp.units === 0 || mp.costed / mp.units < 0.8 || mb.costed / Math.max(1, mb.units) < 0.8) continue;

    const perDayP = mul(mp.margin, q(1, openP));
    const perDayB = mul(mb.margin, q(1, openB));
    const weeklyLoss = mul(sub(perDayB, perDayP), q(7));
    if (cmp(weeklyLoss, q(MIN_WEEKLY_CENTS)) < 0) continue;
    const weekly = round(weeklyLoss);
    const unitsChange = (mp.units / openP) / (mb.units / openB) - 1;
    const totalSoFar = round(mul(sub(perDayB, perDayP), q(openP)));
    const marginPctB = toNumber(mb.margin) / mb.revenue;
    const marginPctP = toNumber(mp.margin) / mp.revenue;
    const category = [...new Set(P.map((l) => l.category))].join(" and ").toLowerCase();
    const weeklyMargins: Array<{ week: string; margin: number; promo: number }> = [];
    for (let w = weekStart(baseStart); w <= ctx.end; w = addDays(w, 7)) {
      const m = margin(inPeriod(w, addDays(w, 6)));
      weeklyMargins.push({ week: formatDate(w), margin: round(m.margin), promo: w >= weekStart(start) ? 1 : 0 });
    }

    out.push({
      key: `promo_loss:${name}:${start}`,
      type,
      title: `"${name}" sold ${formatPercent(unitsChange)} more ${category} but earns less on each one, so it loses money.`,
      impactCents: weekly,
      impactKind: "cost",
      period: `a week, since the promo started ${formatDate(start)}`,
      total: { cents: totalSoFar, label: `since ${formatDate(start)}` },
      confidence: promoDays >= 28
        ? { level: "high", reason: `${promoDays} days of the promo compared with the ${promoDays} days before it.` }
        : { level: "medium", reason: `Only ${promoDays} days of the promo so far.` },
      assumption: "Assumes the weeks before the promo are a fair comparison (no big seasonal change).",
      facts: {
        promo: name, started: formatDate(start), units_change: formatPercent(unitsChange),
        units_per_day_before: Math.round(mb.units / openB), units_per_day_during: Math.round(mp.units / openP),
        margin_per_day_before: formatMoney(round(perDayB)), margin_per_day_during: formatMoney(round(perDayP)),
        margin_rate_before: formatPercent(marginPctB), margin_rate_during: formatPercent(marginPctP),
        weekly_loss: formatMoney(weekly), loss_so_far: formatMoney(totalSoFar),
      },
      fix: {
        kind: "end_promo", label: `End "${name}"`,
        detail: `Turn the discount off in Square. Mise records the date and checks pastry margin over the next 2 weeks.`,
        savesCents: weekly,
      },
      chart: {
        kind: "bar", title: `${category[0]!.toUpperCase()}${category.slice(1)}: gross margin by week`, unit: "cents", x: "week",
        series: [{ key: "margin", label: "Gross margin", role: "primary" }],
        points: weeklyMargins,
        highlight: weeklyMargins.filter((w) => w.promo === 1).map((w) => String(w.week)),
      },
      evidence: [{
        title: "Before and during the promo",
        columns: [{ key: "period", label: "Period" }, { key: "days", label: "Open days", numeric: true }, { key: "units", label: "Units sold", numeric: true },
          { key: "revenue", label: "Revenue", numeric: true, money: true }, { key: "cogs", label: "Cost of goods", numeric: true, money: true },
          { key: "margin", label: "Gross margin", numeric: true, money: true }],
        rows: [
          { period: formatRange(baseStart, baseEnd), days: openB, units: mb.units, revenue: mb.revenue, cogs: round(mb.cogs), margin: round(mb.margin) },
          { period: formatRange(start, ctx.end), days: openP, units: mp.units, revenue: mp.revenue, cogs: round(mp.cogs), margin: round(mp.margin) },
        ],
        sourceCount: P.length + B.length,
        sourceLabel: `${(P.length + B.length).toLocaleString("en-US")} sale lines`,
        sourceIds: { table: "order_line_items", ids: [...B, ...P].map((l) => l.id) },
      }],
      payload: { discountName: name, start },
    });
  }
  if (!out.length) {
    return tooNew
      ? { status: "not_enough_data", type, label, missing: `"${tooNew}" started less than 2 weeks ago. Mise compares it once it has 2 weeks.` }
      : { status: "none", type, label, note: "Your current promotions earn at least as much as before." };
  }
  out.sort((a, b) => b.impactCents - a.impactCents);
  return { status: "finding", finding: out[0]! };
}
