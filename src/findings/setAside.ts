import type { Sql } from "@/db/client";
import type { Finding } from "./types";
import type { DismissReason } from "./steps";

// Which leak a finding is, across weeks. Some keys end in the week they were computed
// for; setting a leak aside has to outlast that. A leak comes back after 60 days if it
// is still in the numbers, because prices, staff and stock change.

export const ASIDE_DAYS = 60;

export function leakKey(f: Pick<Finding, "key" | "type"> | { key: string }): string {
  return /^(lapsed_regulars|underpriced_singles|sealed_value):/.test(f.key) ? f.key.replace(/:\d{4}-\d{2}-\d{2}$/, "") : f.key;
}

export async function loadSetAside(sql: Sql, businessId: string, now: Date): Promise<Map<string, DismissReason>> {
  const rows = await sql.query<{ finding_key: string; reason: DismissReason }>(
    `select finding_key, reason from dismissals where business_id = $1 and created_at > $2::timestamptz - make_interval(days => $3)`, [businessId, now, ASIDE_DAYS]);
  return new Map(rows.map((r) => [r.finding_key, r.reason]));
}
