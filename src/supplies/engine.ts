import { addDays, daysBetween, formatDate, localParts } from "@/lib/time";

// How long each supply will last, worked out from the owner's own counts and
// the deliveries they marked received. No guessing: until two counts at least
// MIN_LEARN_DAYS apart exist, Mise says it is still learning.
//
//   used between two counts = earlier count + received in between - later count
//   daily use               = total used / total days covered (last LOOKBACK_DAYS)
//   on hand now             = last count + received since - daily use x days since
//   days left               = on hand now / (daily use x how busy the coming week looks)
//
// Quantities are thousandths of the supply's unit.

export const MIN_LEARN_DAYS = 6;
export const LOOKBACK_DAYS = 42;
export const REORDER_DAYS = 14;
const DAY_MS = 86_400_000;

export interface Supply { id: string; name: string; unit: string; supplier: string | null }
export interface Count { supplyId: string; at: Date; qty: number }
export interface DeliveryItem { supplyId: string; qty: number; receivedQty: number | null }
export interface Delivery {
  id: string; supplier: string; expectedOn: string; window: string | null;
  status: "expected" | "received" | "missed"; receivedAt: Date | null; items: DeliveryItem[];
}

export type SupplyStatus = "short" | "order" | "ok" | "learning" | "uncounted";
export interface SupplyView {
  id: string; name: string; unit: string; supplier: string | null;
  status: SupplyStatus;
  lastCount: { at: Date; qty: number } | null;
  dailyUse: number | null; // per day, before the busy-week adjustment
  onHandNow: number | null;
  daysLeft: number | null;
  runsOutOn: string | null;
  next: { date: string; supplier: string; qty: number } | null;
  shortBy: number | null; // how much more the next delivery needs to cover the gap
  orderQty: number | null; // nothing planned: about two weeks of use, in whole units
  learnOn: string | null; // when a second count would let Mise learn the rate
  basisDays: number; // days of counts behind the rate
  inconsistent: number; // count windows skipped because a delivery was probably not recorded
}

export interface DeliveryView extends Delivery { late: boolean; lines: Array<DeliveryItem & { name: string; unit: string }> }

export interface SuppliesResult {
  supplies: SupplyView[]; // short first, then order soon, learning, uncounted, ok
  upcoming: DeliveryView[]; // expected in the next 7 days, plus any not marked received
  settled: DeliveryView[]; // marked received or not delivered in the last 7 days, newest first
  busyFactor: number | null;
}

const ORDER: Record<SupplyStatus, number> = { short: 0, order: 1, learning: 2, uncounted: 3, ok: 4 };

function receivedBetween(deliveries: Delivery[], supplyId: string, from: Date, to: Date): number {
  let total = 0;
  for (const d of deliveries) {
    if (d.status !== "received" || !d.receivedAt) continue;
    if (d.receivedAt <= from || d.receivedAt > to) continue;
    for (const it of d.items) if (it.supplyId === supplyId) total += it.receivedQty ?? it.qty;
  }
  return total;
}

export function computeSupplies(args: {
  supplies: Supply[]; counts: Count[]; deliveries: Delivery[]; now: Date; today: string; timezone?: string;
  /** Orders expected next week divided by a usual week, when the sales forecast is ready. */
  busyFactor?: number | null;
}): SuppliesResult {
  const { now, today, deliveries } = args;
  const busy = args.busyFactor && Number.isFinite(args.busyFactor) ? Math.min(1.5, Math.max(0.6, args.busyFactor)) : null;
  const names = new Map(args.supplies.map((s) => [s.id, s]));

  const supplies = args.supplies.map((s): SupplyView => {
    const counts = args.counts.filter((c) => c.supplyId === s.id).sort((a, b) => a.at.getTime() - b.at.getTime());
    const last = counts.at(-1) ?? null;
    const next = deliveries
      .filter((d) => d.status === "expected" && d.expectedOn >= today && d.items.some((i) => i.supplyId === s.id))
      .sort((a, b) => a.expectedOn.localeCompare(b.expectedOn))[0];
    const nextView = next ? { date: next.expectedOn, supplier: next.supplier, qty: next.items.filter((i) => i.supplyId === s.id).reduce((n, i) => n + i.qty, 0) } : null;
    const base: SupplyView = {
      id: s.id, name: s.name, unit: s.unit, supplier: s.supplier, status: "uncounted",
      lastCount: last ? { at: last.at, qty: last.qty } : null, dailyUse: null, onHandNow: null, daysLeft: null, runsOutOn: null,
      next: nextView, shortBy: null, orderQty: null, learnOn: null, basisDays: 0, inconsistent: 0,
    };
    if (!last) return base;

    const since = now.getTime() - LOOKBACK_DAYS * DAY_MS;
    let used = 0, days = 0, inconsistent = 0;
    for (let i = 1; i < counts.length; i++) {
      const a = counts[i - 1]!, b = counts[i]!;
      if (b.at.getTime() < since) continue;
      const span = (b.at.getTime() - a.at.getTime()) / DAY_MS;
      if (span <= 0) continue;
      const u = a.qty + receivedBetween(deliveries, s.id, a.at, b.at) - b.qty;
      if (u < 0) { inconsistent++; continue; } // more on the shelf than possible: a delivery was not marked received
      used += u; days += span;
    }
    if (days < MIN_LEARN_DAYS) {
      const first = counts.find((c) => c.at.getTime() >= since) ?? counts[0]!;
      const firstDay = localParts(new Date(first.at.getTime() + MIN_LEARN_DAYS * DAY_MS), args.timezone ?? "UTC").date;
      return { ...base, status: "learning", learnOn: firstDay > today ? firstDay : today, basisDays: Math.round(days), inconsistent,
        onHandNow: last.qty + receivedBetween(deliveries, s.id, last.at, now) };
    }

    const daily = used / days;
    const sinceLast = (now.getTime() - last.at.getTime()) / DAY_MS;
    const onHand = Math.max(0, last.qty + receivedBetween(deliveries, s.id, last.at, now) - daily * sinceLast);
    const rate = daily * (busy ?? 1);
    const daysLeft = rate > 0 ? onHand / rate : null;
    const runsOutOn = daysLeft === null ? null : localParts(new Date(now.getTime() + daysLeft * DAY_MS), args.timezone ?? "UTC").date;
    let status: SupplyStatus = "ok";
    let shortBy: number | null = null;
    if (daysLeft !== null) {
      if (nextView) {
        const until = daysBetween(today, nextView.date);
        if (daysLeft < until) { status = "short"; shortBy = Math.ceil((rate * until - onHand) / 1000) * 1000; } // whole units: nobody orders 9.4 cartons
      } else if (daysLeft < 7) status = "order";
    }
    const orderQty = status === "order" ? Math.ceil((rate * REORDER_DAYS) / 1000) * 1000 : null;
    return { ...base, status, dailyUse: daily, onHandNow: onHand, daysLeft, runsOutOn, shortBy, orderQty, basisDays: Math.round(days), inconsistent };
  }).sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9) || a.name.localeCompare(b.name));

  const horizon = addDays(today, 6);
  const upcoming = deliveries
    .filter((d) => d.status === "expected" && d.expectedOn <= horizon)
    .sort((a, b) => a.expectedOn.localeCompare(b.expectedOn))
    .map((d) => ({
      ...d, late: d.expectedOn < today,
      lines: d.items.map((i) => ({ ...i, name: names.get(i.supplyId)?.name ?? "Removed supply", unit: names.get(i.supplyId)?.unit ?? "" })),
    }));

  const settled = deliveries
    .filter((d) => d.status !== "expected" && d.expectedOn >= addDays(today, -7))
    .sort((a, b) => (b.receivedAt?.getTime() ?? 0) - (a.receivedAt?.getTime() ?? 0) || b.expectedOn.localeCompare(a.expectedOn))
    .slice(0, 5)
    .map((d) => ({
      ...d, late: false,
      lines: d.items.map((i) => ({ ...i, name: names.get(i.supplyId)?.name ?? "Removed supply", unit: names.get(i.supplyId)?.unit ?? "" })),
    }));

  return { supplies, upcoming, settled, busyFactor: busy };
}

/** 2500 -> "2.5", 12000 -> "12". Supplies are counted by hand, so one decimal is plenty. */
export function qty(milli: number): string {
  const v = Math.round(milli / 100) / 10;
  return v.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** A plain sentence for one supply, the same on screen and in the Excel download. */
export function supplyNote(s: SupplyView, today: string): string {
  const day = (d: string) => d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : formatDate(d, { weekday: "long", month: "short", day: "numeric" });
  const left = (n: number) => n < 1 ? "Less than a day left" : `About ${Math.floor(n)} ${Math.floor(n) === 1 ? "day" : "days"} left`;
  switch (s.status) {
    case "uncounted": return "Not counted yet. Count it once to start.";
    case "learning": return `Count again ${s.learnOn === today ? "today" : `on ${day(s.learnOn!)}`} or later. Two counts a few days apart show how fast it goes.`;
    case "short": return `Runs out around ${day(s.runsOutOn!)}, before the ${s.next!.supplier} delivery ${day(s.next!.date)}. Order about ${qty(s.shortBy!)} more ${s.unit}, or ask ${s.next!.supplier} to come sooner.`;
    case "order": return `${left(s.daysLeft!)} and no delivery planned. Order about ${qty(s.orderQty!)} ${s.unit} this week, enough for ${REORDER_DAYS} days.`;
    case "ok": return s.next
      ? `${left(s.daysLeft!)}. Next delivery ${day(s.next.date)} from ${s.next.supplier}.`
      : `${left(s.daysLeft!)}.`;
  }
}

/** The one-line version for the full list, where the long note would repeat "Needs you". */
export function supplyShort(s: SupplyView, today: string): string {
  const day = (d: string) => d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : formatDate(d, { weekday: "long" });
  const left = (n: number) => n < 1 ? "Less than a day left" : `About ${Math.floor(n)} ${Math.floor(n) === 1 ? "day" : "days"} left`;
  switch (s.status) {
    case "uncounted": return "Count it once to start.";
    case "learning": return `Count again ${s.learnOn === today ? "today" : day(s.learnOn!)} to learn how fast it goes.`;
    case "short": return `Runs out around ${day(s.runsOutOn!)}, before the ${day(s.next!.date)} delivery.`;
    case "order": return `${left(s.daysLeft!)}, nothing ordered.`;
    case "ok": return s.next ? `${left(s.daysLeft!)}. Delivery ${day(s.next.date)}.` : `${left(s.daysLeft!)}.`;
  }
}

export interface Busy { factor: number; nextOrders: number; usualOrders: number }

/** Next week's expected orders against the average of the last four weeks; null without a forecast. */
export function busyFactor(forecastOrders: number[], ordersPerDate: Map<string, number>, today: string): Busy | null {
  if (!forecastOrders.length) return null;
  let past = 0;
  for (let i = 1; i <= 28; i++) past += ordersPerDate.get(addDays(today, -i)) ?? 0;
  if (past <= 0) return null;
  const week = forecastOrders.reduce((a, b) => a + b, 0) * (7 / forecastOrders.length);
  return { factor: week / (past / 4), nextOrders: Math.round(week), usualOrders: Math.round(past / 4) };
}

/** The order, ready to send: the owner reads it and presses send in their own email. Mise orders nothing. */
export function orderEmail(s: SupplyView, business: string, today: string): { subject: string; body: string } | null {
  const day = (d: string) => (d === today ? "today" : formatDate(d, { weekday: "long", month: "long", day: "numeric" }));
  const item = `${s.name.toLowerCase()}`;
  if (s.status === "short" && s.next && s.shortBy) {
    return { subject: `Order change from ${business}`, body: `Hi,\n\nPlease add ${qty(s.shortBy)} ${s.unit} of ${item} for us, and send it before our delivery on ${day(s.next.date)} if you can. We run out around ${day(s.runsOutOn!)}.\n\nThank you,\n${business}` };
  }
  if (s.status === "order" && s.orderQty) {
    return { subject: `Order from ${business}`, body: `Hi,\n\nPlease send ${qty(s.orderQty)} ${s.unit} of ${item} this week, and tell us which day it will arrive.\n\nThank you,\n${business}` };
  }
  return null;
}
