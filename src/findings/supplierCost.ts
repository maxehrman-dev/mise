import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/time";
import { lineBaseUnits, usageBase } from "@/connectors/invoices/units";
import type { Ctx } from "./context";
import { inRange, window } from "./context";
import { itemName, netCents, netUnits, type InvoiceLine } from "./dataset";
import { q, sub, mul, div, round, cmp, toNumber, type Q } from "./ratio";
import type { Finding, FindingResult } from "./types";

// Supplier cost increase not passed through to price. Per ingredient mapping:
// cost per base unit (fl oz, oz, each) from every invoice line, exact. A price
// change is a move of 5% or more, held on every invoice since, with at least 2
// invoices before and 2 after. Cost added per menu item = usage x change.
// Weekly impact = (cost added - price added) x average weekly units, last 4 weeks.

const MIN_CHANGE = q(105, 100);
const MIN_WEEKLY_CENTS = 1000;

function unitCost(l: InvoiceLine): { dim: string; cost: Q } | null {
  const base = lineBaseUnits({ quantity_milli: l.quantityMilli, unit: l.unit, pack_count: l.packCount, pack_size_milli: l.packSizeMilli, pack_unit: l.packUnit });
  if (!base || base.amount.num === 0n) return null;
  return { dim: base.dim, cost: q(BigInt(l.totalCents) * base.amount.den, base.amount.num) };
}

function median(xs: Q[]): Q {
  const s = [...xs].sort(cmp);
  return s[Math.floor((s.length - 1) / 2)]!;
}

export function supplierCost(ctx: Ctx): FindingResult {
  const { ds } = ctx;
  const type = "supplier_cost" as const;
  const label = "Supplier price increases";
  const ingredients = ds.mappings.filter((m) => m.kind === "ingredient" && m.itemId && m.usageMilli && m.usageUnit);
  if (!ingredients.length) return { status: "not_enough_data", type, label, missing: "Needs at least one invoice item matched to a menu item as an ingredient." };

  const last4 = window(ctx, 4);
  const candidates: Finding[] = [];
  let enoughHistory = false;

  for (const m of ingredients) {
    const lines = ds.invoices.filter((l) => l.supplierId === m.supplierId && l.sku === m.sku && l.date <= ctx.end);
    const costs = lines.map((l) => ({ l, u: unitCost(l) })).filter((x): x is { l: InvoiceLine; u: { dim: string; cost: Q } } => Boolean(x.u));
    if (costs.length < 4) continue;
    // A verdict needs at least 8 weeks of invoices for the item; less is "not enough data".
    if ((Date.parse(costs.at(-1)!.l.date) - Date.parse(costs[0]!.l.date)) / 86_400_000 < 56) continue;
    enoughHistory = true;
    const dim = costs[0]!.u.dim as "volume" | "weight" | "count";
    const usage = usageBase(m.usageMilli!, m.usageUnit!, dim);
    if (!usage) continue; // unit cannot convert; shown on Connections
    const usageQ = q(usage.num, usage.den);

    let split = -1;
    for (let i = 2; i <= costs.length - 2; i++) {
      const before = median(costs.slice(0, i).map((x) => x.u.cost));
      if (costs.slice(i).every((x) => cmp(x.u.cost, mul(before, MIN_CHANGE)) >= 0)) { split = i; break; }
    }
    if (split < 0) continue;
    const oldCost = median(costs.slice(0, split).map((x) => x.u.cost));
    const newCost = median(costs.slice(split).map((x) => x.u.cost));
    const changeDate = costs[split]!.l.date;
    const costAdded = mul(usageQ, sub(newCost, oldCost)); // cents per menu item

    const itemLines = ds.lines.filter((l) => l.itemId === m.itemId);
    const priceOf = (ls: typeof itemLines) => {
      const units = ls.reduce((s, l) => s + netUnits(l), 0);
      return units ? q(ls.reduce((s, l) => s + netCents(l), 0), units) : null;
    };
    const before = priceOf(itemLines.filter((l) => l.date < changeDate));
    const recent = itemLines.filter((l) => inRange(l.date, last4));
    const after = priceOf(recent);
    if (!before || !after) continue;
    const priceAdded = sub(after, before);
    const gap = sub(costAdded, priceAdded);
    if (cmp(gap, q(0)) <= 0) continue; // the menu price kept up

    const weeklyUnits = q(recent.reduce((s, l) => s + netUnits(l), 0), 4);
    const weekly = round(mul(gap, weeklyUnits));
    if (weekly < MIN_WEEKLY_CENTS) continue;
    const sinceLines = itemLines.filter((l) => l.date >= changeDate && l.date <= ctx.end);
    const sinceUnits = sinceLines.reduce((s, l) => s + netUnits(l), 0);
    const total = round(mul(gap, q(sinceUnits)));

    const item = itemName(ds, m.itemId, "this item");
    const pct = Math.round((toNumber(div(newCost, oldCost)) - 1) * 100);
    const costAddedCents = round(mul(costAdded, q(100))) / 100; // exact to a hundredth of a cent for display
    const raise = Math.ceil(toNumber(gap) / 25) * 25;
    const priceNow = round(after);
    const supplier = lines[0]!.supplier;
    const ingredient = lines.at(-1)!.description.split(",")[0]!;
    const unitWord = dim === "volume" ? "fl oz" : dim === "weight" ? "oz" : "each";
    const perUnitCents = (x: Q) => (toNumber(x)).toFixed(2);

    // Chart: cost of the ingredient in one menu item, per invoice.
    const points = costs.map((x) => ({ date: formatDate(x.l.date), costPerItem: Math.round(toNumber(mul(usageQ, x.u.cost)) * 100) / 100 }));

    candidates.push({
      key: `supplier_cost:${lines[0]!.supplier.toLowerCase()}:${m.sku}`,
      type,
      title: `${supplier} raised ${ingredient.toLowerCase()} ${pct}% in ${formatDate(changeDate, { month: "long" })}. The ${item} price did not change.`,
      impactCents: weekly,
      impactKind: "cost",
      period: "a week, based on the last 4 weeks of sales",
      total: { cents: total, label: `since ${formatDate(changeDate, { month: "long", day: "numeric" })}` },
      confidence: split >= 3 && costs.length - split >= 3
        ? { level: "high", reason: `${split} invoices before the change and ${costs.length - split} after, all at the new price.` }
        : { level: "medium", reason: `Only ${Math.min(split, costs.length - split)} invoices on one side of the change.` },
      assumption: `Assumes ${m.usageMilli! / 1000} ${m.usageUnit!.replace("_", " ")} of ${ingredient.toLowerCase()} in each ${item}, as matched on Connections.`,
      facts: {
        supplier, ingredient, menu_item: item, price_increase_percent: `${pct}%`, change_month: formatDate(changeDate, { month: "long" }),
        old_cost_per_unit: `${perUnitCents(oldCost)} cents per ${unitWord}`, new_cost_per_unit: `${perUnitCents(newCost)} cents per ${unitWord}`,
        cost_added_per_item: `${costAddedCents.toFixed(2)} cents`, menu_price: formatMoney(priceNow, { cents: true }),
        weekly_units: Math.round(toNumber(weeklyUnits)), weekly_cost: formatMoney(weekly), total_since_change: formatMoney(total),
      },
      fix: {
        kind: "price_change",
        label: `Raise the ${item} to ${formatMoney(priceNow + raise, { cents: true })}`,
        detail: `${formatMoney(raise, { cents: true })} more per ${item} covers the ${costAddedCents.toFixed(2)} cents the new ${ingredient.toLowerCase()} price adds. Mise records the change; you update the price in Square.`,
        savesCents: weekly,
      },
      chart: {
        kind: "line", title: `${ingredient} cost in one ${item}, by invoice`, unit: "cents_per_unit", x: "date",
        series: [{ key: "costPerItem", label: `Cost in one ${item}`, role: "primary" }], points,
      },
      evidence: [{
        title: `${supplier} invoices for ${ingredient.toLowerCase()}`,
        columns: [{ key: "date", label: "Invoice date" }, { key: "invoice", label: "Invoice" }, { key: "qty", label: "Quantity", numeric: true },
          { key: "total", label: "Line total", numeric: true, money: true }, { key: "perUnit", label: `Cents per ${unitWord}`, numeric: true }],
        rows: costs.map((x) => ({ date: x.l.date, invoice: x.l.invoiceNumber, qty: `${x.l.quantityMilli / 1000} ${x.l.unit}`, total: x.l.totalCents, perUnit: perUnitCents(x.u.cost) })),
        sourceCount: costs.length + sinceLines.length,
        sourceLabel: `${costs.length} invoice lines and ${sinceLines.length} ${item} sales`,
        sourceIds: { table: "invoice_lines", ids: costs.map((x) => x.l.id) },
      }],
      payload: { itemId: m.itemId, newPriceCents: priceNow + raise, lineIds: sinceLines.map((l) => l.id) },
    });
  }

  if (!candidates.length) {
    return enoughHistory
      ? { status: "none", type, label, note: "No supplier price increase is going unrecovered on your menu." }
      : { status: "not_enough_data", type, label, missing: "Needs 8 weeks of invoices for at least one matched ingredient." };
  }
  candidates.sort((a, b) => b.impactCents - a.impactCents);
  return { status: "finding", finding: candidates[0]! };
}
