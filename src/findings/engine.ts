import { leakKey } from "./setAside";
import type { Dataset } from "./dataset";
import { makeCtx } from "./context";
import { overstaffing } from "./overstaffing";
import { supplierCost } from "./supplierCost";
import { promoLoss } from "./promoLoss";
import { lapsedRegulars } from "./lapsedRegulars";
import { waste } from "./waste";
import { underpricedSingles } from "./underpricedSingles";
import { sealedValue } from "./sealedValue";
import type { Finding, FindingResult } from "./types";

export const MODULES = [supplierCost, promoLoss, waste, overstaffing, lapsedRegulars];
/** Checks that only make sense for businesses that keep singles and sealed product. */
export const COLLECTIBLE_MODULES = [underpricedSingles, sealedValue];

/** Which checks run for a business. A card shop never throws out stale stock, so waste is off. */
export function modulesFor(ds: Dataset) {
  if (ds.collect) return [supplierCost, promoLoss, overstaffing, lapsedRegulars, ...COLLECTIBLE_MODULES];
  return MODULES;
}

export interface Brief {
  end: string; // last day of data used
  results: FindingResult[];
  findings: Finding[]; // ranked by weekly impact
  costFindings: Finding[];
  salesFindings: Finding[];
  weeklyCostCents: number;
  weeklySalesCents: number;
}

export function computeBrief(ds: Dataset, asOf: Date): Brief {
  const ctx = makeCtx(ds, asOf);
  const results = modulesFor(ds).map((m) => m(ctx));
  const findings = results.flatMap((r) => (r.status === "finding" ? [r.finding] : [])).sort((a, b) => b.impactCents - a.impactCents);
  const costFindings = findings.filter((f) => f.impactKind === "cost");
  const salesFindings = findings.filter((f) => f.impactKind === "sales");
  return {
    end: ctx.end, results, findings, costFindings, salesFindings,
    weeklyCostCents: costFindings.reduce((s, f) => s + f.impactCents, 0),
    weeklySalesCents: salesFindings.reduce((s, f) => s + f.impactCents, 0),
  };
}

/** The same brief without the leaks the owner set aside: gone from the lists and the totals, still in `results`. */
export function withoutSetAside(b: Brief, keys: { has(key: string): boolean }): Brief {
  const keep = (xs: Finding[]) => xs.filter((f) => !keys.has(leakKey(f)));
  const [costFindings, salesFindings] = [keep(b.costFindings), keep(b.salesFindings)];
  const sum = (xs: Finding[]) => xs.reduce((s, f) => s + f.impactCents, 0);
  return { ...b, findings: keep(b.findings), costFindings, salesFindings, weeklyCostCents: sum(costFindings), weeklySalesCents: sum(salesFindings) };
}
