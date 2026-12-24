import "server-only";
import { db } from "@/db";
import type { Session } from "@/auth/session";
import { getBrief } from "@/brief/service";
import { localParts } from "@/lib/time";
import { busyFactor, computeSupplies, type Busy, type SuppliesResult } from "./engine";
import { loadSupplies, type SupplierContact } from "./store";

/** Supplies for the signed-in business, adjusted for how busy the sales forecast says next week is. */
export async function getSupplies(session: Session): Promise<SuppliesResult & { today: string; busy: Busy | null; contacts: SupplierContact[] }> {
  const today = localParts(session.now, session.timezone).date;
  const [data, brief] = await Promise.all([
    (await db()).asUser(session.userId, (sql) => loadSupplies(sql, session.businessId)),
    getBrief(session),
  ]);
  let busy: Busy | null = null;
  if (brief.forecast.status === "ready") {
    const perDate = new Map<string, Set<string>>();
    for (const l of brief.ds.lines) {
      const s = perDate.get(l.date) ?? new Set<string>();
      s.add(l.orderId);
      perDate.set(l.date, s);
    }
    busy = busyFactor(brief.forecast.days.map((d) => (d.closed ? 0 : d.orders)), new Map([...perDate].map(([d, s]) => [d, s.size])), today);
  }
  return { ...computeSupplies({ ...data, now: session.now, today, timezone: session.timezone, busyFactor: busy?.factor ?? null }), today, busy, contacts: data.contacts };
}
