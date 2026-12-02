import type { Dataset } from "./dataset";
import { q, type Q } from "./ratio";

/** Latest unit cost (cents per item) of a menu item bought as a finished good, from invoices up to a date. */
export function finishedGoodCost(ds: Dataset, itemId: string, upTo: string): Q | null {
  const maps = ds.mappings.filter((m) => m.kind === "finished_good" && m.itemId === itemId);
  let best: { date: string; cost: Q } | null = null;
  for (const m of maps) {
    for (const l of ds.invoices) {
      if (l.supplierId !== m.supplierId || l.sku !== m.sku || l.date > upTo) continue;
      const each = l.unit === "dozen" ? 12000 : l.unit === "each" ? 1000 : null;
      if (!each) continue;
      const cost = q(BigInt(l.totalCents) * 1000n, BigInt(l.quantityMilli) * BigInt(each / 1000));
      if (!best || l.date >= best.date) best = { date: l.date, cost };
    }
  }
  return best?.cost ?? null;
}
