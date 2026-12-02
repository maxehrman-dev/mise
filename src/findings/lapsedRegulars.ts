import { formatMoney } from "@/lib/money";
import { addDays, formatDate, localParts, weekStart } from "@/lib/time";
import type { Ctx } from "./context";
import { netCents } from "./dataset";
import { q, add, round, type Q } from "./ratio";
import type { FindingResult } from "./types";

// Lapsed regulars. A regular visited in at least 6 of the 8 weeks from 13 to 5
// weeks ago. Lapsed = no visit in the last 35 days. Weekly sales at risk = each
// lapsed regular's spend in the 8 weeks before their last visit, divided by 8.
// This is sales, not cost, so it never adds to the brief's cost headline.

const LAPSE_DAYS = 35;

export function lapsedRegulars(ctx: Ctx): FindingResult {
  const { ds } = ctx;
  const type = "lapsed_regulars" as const;
  const label = "Regulars who stopped coming";
  const today = addDays(ctx.end, 1);
  const refStart = addDays(today, -13 * 7);
  const refEnd = addDays(today, -LAPSE_DAYS); // exclusive
  const withCustomers = ds.lines.filter((l) => l.customerId);
  const first = withCustomers[0]?.date;
  if (!first || first > refStart) {
    return { status: "not_enough_data", type, label, missing: "Needs 13 weeks of orders linked to customers. Square links them through loyalty, receipts and saved cards." };
  }

  interface Visits { dates: Set<string>; spendByDate: Map<string, number> }
  const byCustomer = new Map<string, Visits>();
  for (const l of withCustomers) {
    if (l.date > ctx.end) continue;
    const v = byCustomer.get(l.customerId!) ?? { dates: new Set(), spendByDate: new Map() };
    v.dates.add(l.date);
    v.spendByDate.set(l.date, (v.spendByDate.get(l.date) ?? 0) + netCents(l));
    byCustomer.set(l.customerId!, v);
  }

  const lapsed: Array<{ id: string; last: string; weeklySpend: Q; visitsPerWeek: number; visits: number }> = [];
  for (const [id, v] of byCustomer) {
    const weeks = new Set([...v.dates].filter((d) => d >= refStart && d < refEnd).map((d) => weekStart(d)));
    if (weeks.size < 6) continue;
    const last = [...v.dates].sort().at(-1)!;
    if (last >= refEnd) continue;
    const from = addDays(last, -55);
    let spend = 0, visits = 0;
    for (const [d, c] of v.spendByDate) if (d >= from && d <= last) { spend += c; visits++; }
    lapsed.push({ id, last, weeklySpend: q(spend, 8), visitsPerWeek: Math.round((visits / 8) * 10) / 10, visits });
  }
  if (lapsed.length === 0) return { status: "none", type, label, note: "Every regular has been in during the last 5 weeks." };

  lapsed.sort((a, b) => b.last.localeCompare(a.last));
  const weekly = round(lapsed.reduce((s, x) => add(s, x.weeklySpend), q(0)));
  // Customers already sent a win-back in the last 30 days stay in the finding but are not texted again.
  const textedRecently = (id: string) => { const t = ds.winbackCustomers.get(id); return Boolean(t && localParts(t, ds.timezone).date >= addDays(today, -30)); };
  const toText = lapsed.filter((x) => !textedRecently(x.id));
  const canText = toText.filter((x) => { const c = ds.customers.get(x.id); return c?.phone && c.consent === "granted"; }).length;
  const waiting = lapsed.length - toText.length;

  // Chart: weekly visits by these customers over the last 16 weeks.
  const ids = new Set(lapsed.map((x) => x.id));
  const startWeek = weekStart(addDays(today, -16 * 7));
  const weekly16 = new Map<string, number>();
  for (let w = startWeek; w < today; w = addDays(w, 7)) weekly16.set(w, 0);
  for (const id of ids) for (const d of byCustomer.get(id)!.dates) { const w = weekStart(d); if (weekly16.has(w)) weekly16.set(w, weekly16.get(w)! + 1); }

  const rows = lapsed.map((x) => {
    const c = ds.customers.get(x.id)!;
    return {
      customer: c.name, lastVisit: x.last, visitsPerWeek: x.visitsPerWeek, weeklySpend: round(x.weeklySpend),
      canText: textedRecently(x.id) ? "Texted, waiting" : !c.phone ? "No phone" : c.consent === "granted" ? "Agreed" : c.consent === "revoked" ? "Opted out" : "Not asked",
    };
  });

  return {
    status: "finding",
    finding: {
      key: `lapsed_regulars:${ctx.end}`,
      type,
      title: `${lapsed.length} regulars who came in every week have not been back in over 5 weeks.`,
      impactCents: weekly,
      impactKind: "sales",
      period: "a week in sales, from their spending before they stopped",
      confidence: { level: "high", reason: `Each came in at least 6 of 8 weeks, then not once in ${LAPSE_DAYS} days.` },
      assumption: "Assumes they would spend what they spent before. Some may have moved away.",
      facts: {
        lapsed_regulars: lapsed.length, weekly_sales_at_risk: formatMoney(weekly), can_be_texted: canText,
        cannot_be_texted: toText.length - canText, already_texted: waiting, last_visits_between: `${formatDate(lapsed.at(-1)!.last)} and ${formatDate(lapsed[0]!.last)}`,
      },
      fix: {
        kind: "winback",
        label: waiting && !toText.length ? `Wait for the ${waiting} regulars you texted` : `Text ${canText} regulars a welcome-back offer`,
        detail: `Mise drafts a short, personal text. You edit and approve it. Only customers who agreed to texts get one; a customer counts as back only if they visit within 30 days.`,
        savesCents: weekly,
      },
      chart: {
        kind: "bar", title: `Visits per week by these ${lapsed.length} customers`, unit: "count", x: "week",
        series: [{ key: "visits", label: "Visits", role: "primary" }],
        points: [...weekly16.entries()].map(([w, n]) => ({ week: formatDate(w), visits: n })),
      },
      evidence: [{
        title: "Regulars who stopped coming",
        columns: [{ key: "customer", label: "Customer" }, { key: "lastVisit", label: "Last visit" }, { key: "visitsPerWeek", label: "Weekly visits", numeric: true },
          { key: "weeklySpend", label: "Weekly spend", numeric: true, money: true }, { key: "canText", label: "Texts" }],
        rows,
        sourceCount: lapsed.reduce((s, x) => s + byCustomer.get(x.id)!.dates.size, 0),
        sourceLabel: `${lapsed.reduce((s, x) => s + byCustomer.get(x.id)!.dates.size, 0).toLocaleString("en-US")} visits by ${lapsed.length} customers, before they stopped`,
        sourceIds: { table: "customers", ids: lapsed.map((x) => x.id) },
      }],
      payload: { customerIds: toText.map((x) => x.id), allCustomerIds: lapsed.map((x) => x.id), waiting },
    },
  };
}
