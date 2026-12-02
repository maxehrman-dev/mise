import { hourLabel, localParts, weekdayName } from "@/lib/time";
import { formatMoney } from "@/lib/money";
import type { Ctx } from "./context";
import { inRange, window } from "./context";
import { netCents } from "./dataset";
import { q, add, round, type Q } from "./ratio";
import type { FindingResult } from "./types";

// Overstaffed hours: for each weekday and hour over the last 8 complete weeks,
// compare the people on the clock with the people the sales need.
// Needed = max(1, ceil(average sales / sales-per-labor-hour target)).
// Weekly cost of a block = wage cost on the clock x (excess / on clock), per week.

const WEEKS = 8;
const MIN_WEEKS = 4;
const MIN_WEEKLY_CENTS = 2500;

interface Cell { salesCents: number; staffMinutes: number; wageMinuteCents: number; shiftIds: Set<string>; byWeek: Map<string, { staffMinutes: number; sales: number }> }

function overstaffingAt(ctx: Ctx): FindingResult {
  const { ds } = ctx;
  const type = "overstaffing" as const;
  const label = "Overstaffed hours";
  const win = window(ctx, WEEKS);
  const openDays = [...ds.openDates].filter((d) => inRange(d, win));
  const shiftsIn = ds.shifts.filter((s) => inRange(localParts(s.start, ds.timezone).date, win));
  const weeksWithData = new Set(openDays.map((d) => d.slice(0, 10)).map((d) => Math.floor((Date.parse(d) - Date.parse(win.start)) / (7 * 86_400_000)))).size;
  if (shiftsIn.length === 0 || weeksWithData < MIN_WEEKS) {
    return { status: "not_enough_data", type, label, missing: `Needs ${MIN_WEEKS} weeks of sales and staff hours from Square. Mise has ${weeksWithData} so far.` };
  }

  const locId = ds.locations[0]?.id; // called once per location by overstaffing()
  const cells = new Map<string, Cell>();
  const openByWeekday = new Map<number, number>();
  for (const d of openDays) {
    const wd = (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7;
    openByWeekday.set(wd, (openByWeekday.get(wd) ?? 0) + 1);
  }
  const cell = (wd: number, h: number) => {
    const k = `${wd}:${h}`;
    let c = cells.get(k);
    if (!c) { c = { salesCents: 0, staffMinutes: 0, wageMinuteCents: 0, shiftIds: new Set(), byWeek: new Map() }; cells.set(k, c); }
    return c;
  };

  for (const l of ds.lines) {
    if (!inRange(l.date, win) || (locId && l.locationId !== locId)) continue;
    const c = cell(l.weekday, l.hour);
    c.salesCents += netCents(l);
    const wk = c.byWeek.get(l.date) ?? { staffMinutes: 0, sales: 0 };
    wk.sales += netCents(l);
    c.byWeek.set(l.date, wk);
  }
  for (const s of shiftsIn) {
    if (locId && s.locationId !== locId) continue;
    // Walk the shift in local hour slots so DST days bucket correctly.
    for (let t = s.start.getTime(); t < s.end.getTime();) {
      const p = localParts(new Date(t), ds.timezone);
      const slotEnd = Math.min(s.end.getTime(), t + (60 - p.minute) * 60_000);
      const minutes = Math.round((slotEnd - t) / 60_000);
      const c = cell(p.weekday, p.hour);
      c.staffMinutes += minutes;
      c.wageMinuteCents += minutes * s.wage;
      c.shiftIds.add(s.id);
      const wk = c.byWeek.get(p.date) ?? { staffMinutes: 0, sales: 0 };
      wk.staffMinutes += minutes;
      c.byWeek.set(p.date, wk);
      t = slotEnd;
    }
  }

  const target = ds.settings.salesPerLaborHourCents;
  interface Hour { wd: number; h: number; onClock: number; needed: number; excess: Q; weekly: Q; days: number; cell: Cell }
  const excessHours: Hour[] = [];
  for (const [k, c] of cells) {
    const [wd, h] = k.split(":").map(Number) as [number, number];
    const days = openByWeekday.get(wd) ?? 0;
    if (!days || c.staffMinutes === 0) continue;
    const needed = Math.max(1, Math.ceil(c.salesCents / days / target));
    const extraMinutes = c.staffMinutes - needed * 60 * days; // minutes on the clock beyond what sales need
    if (extraMinutes < 0.75 * 60 * days) continue; // less than three quarters of a person: not a pattern
    // weekly cost = (wageMinuteCents / 60 / days) x (extraMinutes / staffMinutes)
    const weekly = q(BigInt(c.wageMinuteCents) * BigInt(extraMinutes), BigInt(60 * days) * BigInt(c.staffMinutes));
    excessHours.push({ wd, h, onClock: c.staffMinutes / 60 / days, needed, excess: q(extraMinutes, 60 * days), weekly, days, cell: c });
  }

  // Group contiguous hours on the same weekday into blocks.
  excessHours.sort((a, b) => a.wd - b.wd || a.h - b.h);
  const blocks: Hour[][] = [];
  for (const x of excessHours) {
    const last = blocks.at(-1);
    if (last && last.at(-1)!.wd === x.wd && last.at(-1)!.h === x.h - 1) last.push(x);
    else blocks.push([x]);
  }
  const scored = blocks.map((b) => ({ b, weekly: round(b.reduce((s, x) => add(s, x.weekly), q(0))) })).filter((x) => x.weekly >= MIN_WEEKLY_CENTS)
    .sort((a, b) => b.weekly - a.weekly);
  if (!scored.length) return { status: "none", type, label, note: "Staffing matches sales in every hour over the last 8 weeks." };

  const { b, weekly } = scored[0]!;
  const wd = b[0]!.wd;
  const from = b[0]!.h;
  const to = b.at(-1)!.h + 1;
  const dayName = weekdayName(wd);
  const onClock = Math.round(b.reduce((s, x) => s + x.onClock, 0) / b.length);
  const needed = Math.max(...b.map((x) => x.needed));
  const avgSales = Math.round(b.reduce((s, x) => s + x.cell.salesCents / x.days, 0) / b.length);
  const range = `${hourLabel(from)} to ${hourLabel(to)}`;

  // Consistency: in how many of the weeks was the block overstaffed?
  const dates = [...new Set(b.flatMap((x) => [...x.cell.byWeek.keys()]))].sort();
  const overDays = dates.filter((d) => b.every((x) => {
    const w = x.cell.byWeek.get(d);
    return w && w.staffMinutes / 60 >= Math.max(1, Math.ceil(w.sales / target)) + 1;
  })).length;
  const confidence = overDays >= 6
    ? { level: "high" as const, reason: `${dayName} ${range} was overstaffed on ${overDays} of the last ${dates.length} ${dayName}s.` }
    : { level: "medium" as const, reason: `${dayName} ${range} was overstaffed on ${overDays} of the last ${dates.length} ${dayName}s.` };

  // Chart: the whole day, people on the clock vs people the sales need.
  const dayHours = [...cells.keys()].filter((k) => k.startsWith(`${wd}:`)).map((k) => Number(k.split(":")[1])).sort((a, c) => a - c);
  const points = dayHours.map((h) => {
    const c = cells.get(`${wd}:${h}`)!;
    const days = openByWeekday.get(wd) ?? 1;
    return { hour: hourLabel(h), onClock: Math.round((c.staffMinutes / 60 / days) * 10) / 10, needed: Math.max(1, Math.ceil(c.salesCents / days / target)), sales: Math.round(c.salesCents / days) };
  }).filter((p) => p.onClock > 0);

  const shiftIds = [...new Set(b.flatMap((x) => [...x.cell.shiftIds]))];
  const lineIds = ds.lines.filter((l) => inRange(l.date, win) && l.weekday === wd && l.hour >= from && l.hour < to).map((l) => l.id);
  const blockRows = dates.map((d) => {
    const people = b.reduce((s, x) => s + (x.cell.byWeek.get(d)?.staffMinutes ?? 0), 0) / 60 / b.length;
    const sales = b.reduce((s, x) => s + (x.cell.byWeek.get(d)?.sales ?? 0), 0);
    return { date: d, people: Math.round(people * 10) / 10, salesPerHour: Math.round(sales / b.length) };
  });

  return {
    status: "finding",
    finding: {
      key: `overstaffing:${wd}:${from}-${to}`,
      type,
      title: `${dayName}s ${range} have ${onClock} people on for sales that need ${needed}.`,
      impactCents: weekly,
      impactKind: "cost",
      period: "a week, average of the last 8 weeks",
      total: { cents: weekly * WEEKS, label: "over the last 8 weeks" },
      confidence,
      assumption: `Assumes one person can handle ${formatMoney(target)} of sales an hour.`,
      facts: {
        weekday: dayName, hours: range, people_on_clock: onClock, people_needed: needed,
        average_sales_per_hour: formatMoney(avgSales), weekly_cost: formatMoney(weekly), weeks_analyzed: WEEKS,
        sales_per_labor_hour_target: formatMoney(target),
      },
      fix: {
        kind: "schedule_change",
        label: `Schedule ${needed} ${needed === 1 ? "person" : "people"} on ${dayName}s ${range}`,
        detail: `Move ${onClock - needed} ${onClock - needed === 1 ? "shift" : "shifts"} off ${dayName} ${range}. Mise records the change; you update the schedule in Square.`,
        savesCents: weekly,
      },
      chart: {
        kind: "bar", title: `People on the clock vs people needed, average ${dayName}`, unit: "people", x: "hour",
        series: [{ key: "onClock", label: "On the clock", role: "primary" }, { key: "needed", label: "Needed for sales", role: "context" }],
        points, highlight: b.map((x) => hourLabel(x.h)),
      },
      evidence: [{
        title: `${dayName} ${range}, each week`,
        columns: [{ key: "date", label: "Date" }, { key: "people", label: "People on the clock", numeric: true }, { key: "salesPerHour", label: "Sales per hour", numeric: true, money: true }],
        rows: blockRows,
        sourceCount: shiftIds.length + lineIds.length,
        sourceLabel: `${shiftIds.length} shifts and ${lineIds.length} sale lines`,
        sourceIds: { table: "shifts", ids: shiftIds },
      }],
      payload: { weekday: wd, from, to, lineIds },
    },
  };
}

/** Runs per location (labor is scheduled per site) and reports the costliest block. */
export function overstaffing(ctx: Ctx): FindingResult {
  const { ds } = ctx;
  if (ds.locations.length <= 1) return overstaffingAt(ctx);
  const results = ds.locations.map((loc) => {
    const lines = ds.lines.filter((l) => l.locationId === loc.id);
    const sub = { ...ds, locations: [loc], lines, shifts: ds.shifts.filter((s) => s.locationId === loc.id), openDates: new Set(lines.map((l) => l.date)) };
    const r = overstaffingAt({ ...ctx, ds: sub });
    if (r.status === "finding") {
      r.finding.key = `${r.finding.key}:${loc.id}`;
      r.finding.title = `${loc.name}: ${r.finding.title}`;
    }
    return r;
  });
  const found = results.flatMap((r) => (r.status === "finding" ? [r] : [])).sort((a, b) => b.finding.impactCents - a.finding.impactCents);
  return found[0] ?? results[0]!;
}
