// The shape every finding module returns. Numbers are computed in code;
// the AI only ever receives a finding to explain, never to calculate.

export type FindingType = "overstaffing" | "supplier_cost" | "promo_loss" | "lapsed_regulars" | "waste" | "underpriced_singles" | "sealed_value";
export type ActionKind = "schedule_change" | "price_change" | "end_promo" | "winback" | "order_change";

export interface ChartSeries { key: string; label: string; role: "primary" | "context" }
export interface ChartSpec {
  kind: "bar" | "line";
  title: string;
  unit: "cents" | "count" | "people" | "cents_per_unit";
  x: string; // key of the x value in each point
  series: ChartSeries[];
  points: Array<Record<string, string | number>>;
  highlight?: string[]; // x values to emphasize
}

export interface EvidenceTable {
  title: string;
  columns: Array<{ key: string; label: string; numeric?: boolean; money?: boolean }>;
  rows: Array<Record<string, string | number>>;
  /** Total source rows behind this finding (orders, line items, shifts or invoice lines). */
  sourceCount: number;
  sourceLabel: string;
  /** Ids of every source row, so "See why" and the CSV export can trace them. */
  sourceIds: { table: "order_line_items" | "shifts" | "invoice_lines" | "orders" | "customers" | "inventory_items"; ids: string[] };
}

export interface Finding {
  key: string;
  type: FindingType;
  title: string; // the plain sentence shown in the brief
  impactCents: number; // per week
  impactKind: "cost" | "sales";
  period: string; // what the weekly figure is based on
  total?: { cents: number; label: string };
  confidence: { level: "high" | "medium" | "low"; reason: string };
  assumption: string;
  facts: Record<string, string | number>; // every number the explanation may use
  fix: { kind: ActionKind; label: string; detail: string; savesCents: number };
  chart: ChartSpec;
  evidence: EvidenceTable[];
  /** Extra data a fix needs (for example the customers to win back). */
  payload?: Record<string, unknown>;
}

export type FindingResult =
  | { status: "finding"; finding: Finding }
  | { status: "not_enough_data"; type: FindingType; label: string; missing: string }
  | { status: "none"; type: FindingType; label: string; note: string };

export const FINDING_LABELS: Record<FindingType, string> = {
  overstaffing: "Overstaffed hours",
  supplier_cost: "Supplier price increases",
  promo_loss: "Promotions",
  lapsed_regulars: "Regulars who stopped coming",
  waste: "Over-ordering",
  underpriced_singles: "Singles priced under market",
  sealed_value: "Sealed boxes losing value",
};
