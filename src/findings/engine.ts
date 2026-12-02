import type { Dataset } from "./dataset";
import { makeCtx } from "./context";
import { overstaffing } from "./overstaffing";
import { supplierCost } from "./supplierCost";
import { promoLoss } from "./promoLoss";
import { lapsedRegulars } from "./lapsedRegulars";
import { waste } from "./waste";
import type { Finding, FindingResult } from "./types";

export const MODULES = [supplierCost, promoLoss, waste, overstaffing, lapsedRegulars];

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
  const results = MODULES.map((m) => m(ctx));
  const findings = results.flatMap((r) => (r.status === "finding" ? [r.finding] : [])).sort((a, b) => b.impactCents - a.impactCents);
  const costFindings = findings.filter((f) => f.impactKind === "cost");
  const salesFindings = findings.filter((f) => f.impactKind === "sales");
  return {
    end: ctx.end, results, findings, costFindings, salesFindings,
    weeklyCostCents: costFindings.reduce((s, f) => s + f.impactCents, 0),
    weeklySalesCents: salesFindings.reduce((s, f) => s + f.impactCents, 0),
  };
}
