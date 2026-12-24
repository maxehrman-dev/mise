import type { FindingResult } from "@/findings/types";
import { formatWhole } from "@/lib/money";
import { leakKey } from "@/findings/setAside";

// What happened to a leak after its fix was approved. Mise runs the same check again
// once there are 14 more days of sales, and reports what it finds. It never claims the
// fix caused the change, and nothing here is added to "Recovered".

export const MEASURE_DAYS = 14;

/** Same leak, later: overstaffing keeps its weekday even if the hours move. */
const sameLeak = (key: string) => (key.startsWith("overstaffing:") ? key.split(":").slice(0, 2).join(":") : leakKey({ key }));

export function measure(a: { finding_key: string; approved_at: Date; impactCents: number | null }, results: FindingResult[], now: Date): string {
  const days = Math.floor((now.getTime() - a.approved_at.getTime()) / 86_400_000);
  if (days < MEASURE_DAYS) return `Measuring. Needs ${MEASURE_DAYS - days} more ${MEASURE_DAYS - days === 1 ? "day" : "days"} of sales`;
  const type = a.finding_key.split(":")[0]!;
  const again = results.find((r) => r.status === "finding" && sameLeak(r.finding.key) === sameLeak(a.finding_key));
  if (again?.status === "finding") {
    const now$ = formatWhole(again.finding.impactCents);
    return a.impactCents ? `Now ${now$} a week, ${formatWhole(a.impactCents)} when you approved it` : `Still there, ${now$} a week`;
  }
  if (results.some((r) => r.status === "not_enough_data" && r.type === type)) return "Not enough data to check yet";
  return "This leak no longer shows in your numbers";
}
