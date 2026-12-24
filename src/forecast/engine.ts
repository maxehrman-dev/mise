import type { Dataset } from "@/findings/dataset";
import { netCents } from "@/findings/dataset";
import { addDays, daysBetween, localParts, weekdayName, weekdayOf } from "@/lib/time";
import { holidayOn } from "@/signals/holidays";
import { RAINY_TENTHS_MM } from "@/signals/weather";

// Demand forecast. Deterministic and conservative by design:
// - No forecast at all until there are 56 open days of history (8 of each weekday).
// - A factor (rain, cold, holidays, launches, promos) only moves a forecast once
//   Mise has seen enough days of it AND the effect is consistent. Otherwise it is
//   listed as "learning" or "no clear effect" and the forecast ignores it.
// - Something Mise has never seen (a first collab, an unseen holiday) is flagged,
//   never guessed.
// - Ranges come from how wrong past forecasts were, measured on weeks the
//   model did not see when it was made.

export const MIN_HISTORY_DAYS = 56;
export const MIN_FACTOR_DAYS = 8;
const COLD_TENTHS_C = 50; // daily high under 5 C
const HOT_TENTHS_C = 300; // daily high over 30 C
const HORIZON = 7;

export type FactorStatus = "learned" | "learning" | "no_effect" | "not_connected" | "first_time" | "seen";
export interface Factor {
  key: string;
  label: string;
  status: FactorStatus;
  effect: number | null; // multiplier on orders, e.g. 0.88 = 12% fewer
  evidence: string; // what it learned from, in plain words
  have: number; // days of evidence so far
  need: number; // days needed before it is used
}

export interface HourForecast { hour: number; orders: number; low: number; high: number; staffNeeded: number; staffUsual: number }
export interface DayForecast {
  date: string;
  weekday: string;
  closed: boolean;
  orders: number;
  low: number;
  high: number;
  salesCents: number;
  avgSpendCents: number;
  weather: { rainy: boolean; precipMm: number; highC: number; kind: "actual" | "forecast"; source: string } | null;
  reasons: Array<{ label: string; effect: number | null }>; // what moved this day, and by how much
  unknowns: Array<{ title: string; note: string }>; // things Mise has not seen before, so it did not adjust for them
  hours: HourForecast[];
}
export interface StaffingChange { date: string; weekday: string; from: number; to: number; usual: number; needed: number; deltaHours: number; deltaCents: number }

export interface Calibrating {
  status: "calibrating";
  openDays: number;
  needDays: number;
  progress: number; // 0..1
  readyOn: string | null; // estimated date the forecast becomes available, if the business keeps its usual days
  factors: Factor[];
}
export interface Ready {
  status: "ready";
  openDays: number;
  days: DayForecast[];
  factors: Factor[];
  accuracy: { averageMissPct: number; inRangePct: number; days: number; band: { low: number; high: number } };
  staffing: StaffingChange[];
  avgSpendCents: number;
  avgSpendTrendPct: number | null;
  avgSpendPriorCents: number | null;
  /** The biggest reason the average order moved, from the same sale lines. */
  avgSpendWhy: string | null;
}
export type Forecast = Calibrating | Ready;

// ---------------------------------------------------------------------------- helpers
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo]! + (s[hi]! - s[lo]!) * (i - lo);
};
const pct = (f: number) => `${f >= 1 ? "+" : "−"}${Math.round(Math.abs(f - 1) * 100)}%`;

interface DayStat { date: string; orders: number; sales: number; hours: Map<number, number> }

function dailyStats(ds: Dataset, until: string): Map<string, DayStat> {
  const out = new Map<string, DayStat>();
  const seen = new Set<string>();
  for (const l of ds.lines) {
    if (l.date > until) continue;
    let d = out.get(l.date);
    if (!d) { d = { date: l.date, orders: 0, sales: 0, hours: new Map() }; out.set(l.date, d); }
    d.sales += netCents(l);
    if (!seen.has(l.orderId)) {
      seen.add(l.orderId);
      d.orders++;
      d.hours.set(l.hour, (d.hours.get(l.hour) ?? 0) + 1);
    }
  }
  return out;
}

const isRainy = (ds: Dataset, date: string) => (ds.weather.get(date)?.precipTenthsMm ?? 0) >= RAINY_TENTHS_MM;
const inEvent = (ds: Dataset, date: string, kinds: string[]) => ds.events.find((e) => kinds.includes(e.kind) && date >= e.startsOn && date <= e.endsOn) ?? null;

// ---------------------------------------------------------------------------- factor learning
interface Learned { factors: Factor[]; rain: number | null; cold: number | null; hot: number | null; drop: number | null; launch: Map<string, number>; holidays: Map<string, number> }

/** Ratio of each flagged day to the median of comparable "plain" days of the same weekday within 3 weeks. */
function ratios(stats: Map<string, DayStat>, flagged: (d: string) => boolean, plain: (d: string) => boolean): number[] {
  const out: number[] = [];
  for (const d of stats.keys()) {
    if (!flagged(d)) continue;
    const peers: number[] = [];
    for (let k = -3; k <= 3; k++) {
      if (!k) continue;
      const p = addDays(d, 7 * k);
      const s = stats.get(p);
      if (s && plain(p)) peers.push(s.orders);
    }
    if (peers.length >= 2) out.push(stats.get(d)!.orders / median(peers));
  }
  return out;
}

/** Two-sided exact sign test: how likely this many days agree by chance if there were no effect. */
export function signTestP(agree: number, n: number): number {
  let tail = 0;
  const choose = (n_: number, k: number) => { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n_ - k + i)) / i; return c; };
  const k = Math.max(agree, n - agree);
  for (let i = k; i <= n; i++) tail += choose(n, i) / 2 ** n;
  return Math.min(1, 2 * tail);
}

/** An effect is used only with enough days, a size of at least 5%, and a sign test under 5%. */
function judge(rs: number[]): { status: FactorStatus; effect: number | null } {
  if (rs.length < MIN_FACTOR_DAYS) return { status: "learning", effect: null };
  const m = median(rs);
  const agree = rs.filter((r) => (m < 1 ? r < 1 : r > 1)).length;
  return Math.abs(m - 1) >= 0.05 && signTestP(agree, rs.length) < 0.05 ? { status: "learned", effect: m } : { status: "no_effect", effect: null };
}

function learn(ds: Dataset, stats: Map<string, DayStat>, horizon: string[]): Learned {
  const holiday = (d: string) => Boolean(holidayOn(d));
  const plainBase = (d: string) => !holiday(d) && !inEvent(ds, d, ["promo", "product_launch", "collab", "event", "drop"]);
  const hasWeather = [...stats.keys()].some((d) => ds.weather.get(d)?.kind === "actual");
  const factors: Factor[] = [];

  // Rain
  let rain: number | null = null;
  if (!hasWeather) factors.push({ key: "rain", label: "Rain", status: "not_connected", effect: null, evidence: "Weather is not connected yet.", have: 0, need: MIN_FACTOR_DAYS });
  else {
    const rs = ratios(stats, (d) => isRainy(ds, d) && !holiday(d), (d) => !isRainy(ds, d) && plainBase(d));
    const j = judge(rs);
    rain = j.effect;
    factors.push({ key: "rain", label: "Rain", status: j.status, effect: j.effect, have: rs.length, need: MIN_FACTOR_DAYS,
      evidence: j.status === "learning" ? `Seen ${rs.length} of ${MIN_FACTOR_DAYS} rainy days needed.`
        : j.status === "learned" ? `${pct(j.effect!)} orders on rainy days, from ${rs.length} rainy days.`
          : `No clear effect across ${rs.length} rainy days, so forecasts ignore rain.` });
  }

  // Temperature, cold and hot separately
  const temp = (key: "cold" | "hot", label: string, test: (t: number) => boolean) => {
    if (!hasWeather) { factors.push({ key, label, status: "not_connected", effect: null, evidence: "Weather is not connected yet.", have: 0, need: MIN_FACTOR_DAYS }); return null; }
    const flagged = (d: string) => { const w = ds.weather.get(d); return Boolean(w && test(w.maxTenthsC)) && !isRainy(ds, d) && !holiday(d); };
    const rs = ratios(stats, flagged, (d) => { const w = ds.weather.get(d); return Boolean(w && !test(w.maxTenthsC)) && !isRainy(ds, d) && plainBase(d); });
    const j = judge(rs);
    factors.push({ key, label, status: j.status, effect: j.effect, have: rs.length, need: MIN_FACTOR_DAYS,
      evidence: j.status === "learning" ? `Seen ${rs.length} of ${MIN_FACTOR_DAYS} ${key} days needed.`
        : j.status === "learned" ? `${pct(j.effect!)} orders on ${key} days, from ${rs.length} days.`
          : `No clear effect across ${rs.length} ${key} days, so forecasts ignore it.` });
    return j.effect;
  };
  const cold = temp("cold", "Cold days", (t) => t < COLD_TENTHS_C);
  const hot = temp("hot", "Hot days", (t) => t > HOT_TENTHS_C);

  // Holidays: each holiday is seen at most once a year, so one clean observation is used, and labeled as such.
  const holidays = new Map<string, number>();
  const seenHolidays: string[] = [];
  // How much an ordinary day differs from its usual weekday: a single holiday must fall outside this.
  const ordinary = ratios(stats, (x) => plainBase(x) && !isRainy(ds, x), (x) => plainBase(x) && !isRainy(ds, x));
  const lo = quantile(ordinary, 0.05), hi = quantile(ordinary, 0.95);
  for (const d of stats.keys()) {
    const h = holidayOn(d);
    if (!h) continue;
    const r = ratios(stats, (x) => x === d, (x) => plainBase(x) && !isRainy(ds, x))[0];
    if (r === undefined) continue;
    if (r < lo || r > hi) { holidays.set(h.name, r); seenHolidays.push(`${h.name} ${pct(r)}`); }
    else seenHolidays.push(`${h.name} like a normal day`);
  }
  const upcomingHolidays = horizon.map(holidayOn).filter(Boolean).map((h) => h!.name);
  const unseenUpcoming = upcomingHolidays.filter((n) => !holidays.has(n));
  factors.push({ key: "holidays", label: "Holidays", status: seenHolidays.length ? "seen" : "learning", effect: null, have: seenHolidays.length, need: 1,
    evidence: (seenHolidays.length ? `Seen: ${seenHolidays.join(", ")}.` : "No holidays in your history yet.")
      + (unseenUpcoming.length ? ` First ${unseenUpcoming.join(" and ")} coming up: no adjustment.` : "") });

  // Product launches and promotions: orders per day during vs the same number of days before,
  // compared with how much ordinary periods of that length vary (the noise band).
  const launch = new Map<string, number>();
  const periodEffect = (start: string, end: string) => {
    const days = Math.min(daysBetween(start, end) + 1, 28);
    const mean = (a: string, b: string) => {
      const xs = [...stats.values()].filter((s) => s.date >= a && s.date <= b && !isRainy(ds, s.date) && !holiday(s.date)).map((s) => s.orders);
      return xs.length >= 10 ? xs.reduce((x, y) => x + y, 0) / xs.length : NaN;
    };
    return mean(start, addDays(start, days - 1)) / mean(addDays(start, -days), addDays(start, -1));
  };
  const allDates = [...stats.keys()].sort();
  const noise: number[] = [];
  for (let i = 56; i + 28 <= allDates.length; i += 7) {
    const s = allDates[i]!;
    if (!inEvent(ds, s, ["promo", "product_launch"]) && !inEvent(ds, addDays(s, 27), ["promo", "product_launch"])) {
      const r = periodEffect(s, addDays(s, 27));
      if (Number.isFinite(r)) noise.push(r);
    }
  }
  const band = noise.length >= 4 ? { lo: quantile(noise, 0.1), hi: quantile(noise, 0.9) } : null;
  for (const kind of ["product_launch", "promo"] as const) {
    const label = kind === "product_launch" ? "New products" : "Promotions";
    const evs = ds.events.filter((e) => e.kind === kind && e.startsOn <= horizon[0]!);
    if (!evs.length) { factors.push({ key: kind, label, status: "learning", effect: null, evidence: `No ${label.toLowerCase()} in your history yet.`, have: 0, need: 1 }); continue; }
    const parts: string[] = [];
    let used = false;
    for (const e of evs) {
      const r = periodEffect(e.startsOn, e.endsOn < horizon[0]! ? e.endsOn : addDays(horizon[0]!, -1));
      if (!Number.isFinite(r)) { parts.push(`${e.title}: too new to measure`); continue; }
      const clear = band && (r < band.lo || r > band.hi) && Math.abs(r - 1) >= 0.03;
      if (clear) { launch.set(e.title, r); used = true; }
      parts.push(clear ? `${e.title}: ${pct(r)} orders` : `${e.title}: no clear change in orders`);
    }
    factors.push({ key: kind, label, status: used ? "learned" : "no_effect", effect: null, have: evs.length, need: 1, evidence: `${parts.join(". ")}.` });
  }

  // Drops and release days: a one-day spike, learned from every past drop against plain days of the same weekday.
  let drop: number | null = null;
  const dropDays = ds.events.filter((e) => e.kind === "drop");
  if (dropDays.length) {
    const rs = ratios(stats, (d) => !holiday(d) && Boolean(inEvent(ds, d, ["drop"])), plainBase);
    const j = judge(rs);
    drop = j.effect;
    factors.push({ key: "drops", label: "Drops and release days", status: j.status, effect: j.effect, have: rs.length, need: MIN_FACTOR_DAYS,
      evidence: j.status === "learning" ? `Seen ${rs.length} of ${MIN_FACTOR_DAYS} release days needed.`
        : j.status === "learned" ? `${pct(j.effect!)} orders on release days, from ${rs.length} past drops.`
          : `No clear effect across ${rs.length} release days, so forecasts ignore them.` });
  }

  // Collabs and local events: if a first one is coming up, say so.
  const pastCollabs = ds.events.filter((e) => (e.kind === "collab" || e.kind === "event") && e.endsOn < horizon[0]!);
  const upcomingCollab = ds.events.find((e) => (e.kind === "collab" || e.kind === "event") && e.startsOn <= horizon.at(-1)! && e.endsOn >= horizon[0]!);
  factors.push({ key: "collabs", label: "Collabs and events", status: pastCollabs.length ? "seen" : upcomingCollab ? "first_time" : "learning", effect: null,
    have: pastCollabs.length, need: 1,
    evidence: pastCollabs.length ? `Seen ${pastCollabs.length}.` : upcomingCollab ? `"${upcomingCollab.title}" is your first. Mise will not guess its effect and will learn from it.` : "None yet." });

  factors.push({ key: "traffic", label: "Street traffic", status: "not_connected", effect: null, evidence: "Not connected. Needs a traffic data feed.", have: 0, need: 0 });
  factors.push({ key: "tourism", label: "Tourism", status: "not_connected", effect: null, evidence: "Not connected. Needs a tourism data feed.", have: 0, need: 0 });
  return { factors, rain, cold, hot, drop, launch, holidays };
}

// ---------------------------------------------------------------------------- the model
interface Model { predict: (date: string) => { orders: number; reasons: DayForecast["reasons"]; unknowns: DayForecast["unknowns"]; closed: boolean } }

function buildModel(ds: Dataset, stats: Map<string, DayStat>, learned: Learned, until: string): Model {
  const normalize = (d: string, orders: number) => {
    let o = orders;
    if (learned.rain && isRainy(ds, d)) o /= learned.rain;
    if (learned.drop && inEvent(ds, d, ["drop"])) o /= learned.drop;
    for (const [title, r] of learned.launch) {
      const e = ds.events.find((x) => x.title === title);
      if (e && d >= e.startsOn && d <= e.endsOn) o /= r;
    }
    return o;
  };
  return {
    predict(date) {
      const reasons: DayForecast["reasons"] = [];
      const unknowns: DayForecast["unknowns"] = [];
      const closedEvent = ds.events.find((e) => e.kind === "closed" && date >= e.startsOn && date <= e.endsOn);
      if (closedEvent) return { orders: 0, reasons: [{ label: closedEvent.title, effect: 0 }], unknowns, closed: true };
      // Clean baseline: the last 6 open, non-holiday days of the same weekday, adjusted back to a normal day.
      const peers: number[] = [];
      for (let k = 1; peers.length < 6 && k <= 16; k++) {
        const p = addDays(date, -7 * k);
        if (p > until) continue;
        const s = stats.get(p);
        if (s && !holidayOn(p)) peers.push(normalize(p, s.orders));
      }
      let orders = median(peers);
      reasons.push({ label: `Usual ${weekdayName(weekdayOf(date))}`, effect: null });
      const w = ds.weather.get(date);
      if (w && w.precipTenthsMm >= RAINY_TENTHS_MM) {
        if (learned.rain) { orders *= learned.rain; reasons.push({ label: "Rain expected", effect: learned.rain }); }
        else reasons.push({ label: "Rain expected (no clear effect on your sales)", effect: null });
      }
      if (w && learned.cold && w.maxTenthsC < COLD_TENTHS_C) { orders *= learned.cold; reasons.push({ label: "Cold day", effect: learned.cold }); }
      if (w && learned.hot && w.maxTenthsC > HOT_TENTHS_C) { orders *= learned.hot; reasons.push({ label: "Hot day", effect: learned.hot }); }
      const h = holidayOn(date);
      if (h) {
        const r = learned.holidays.get(h.name);
        if (r !== undefined) { orders *= r; reasons.push({ label: `${h.name} (seen once)`, effect: r }); }
        else unknowns.push({ title: h.name, note: "Mise has not seen this holiday at your business yet, so it did not adjust for it." });
      }
      for (const [title, r] of learned.launch) {
        const e = ds.events.find((x) => x.title === title);
        if (e && date >= e.startsOn && date <= e.endsOn) { orders *= r; reasons.push({ label: title, effect: r }); }
      }
      const dropDay = ds.events.find((e) => e.kind === "drop" && date >= e.startsOn && date <= e.endsOn);
      if (dropDay && learned.drop) { orders *= learned.drop; reasons.push({ label: dropDay.title, effect: learned.drop }); }
      else if (dropDay) unknowns.push({ title: dropDay.title, note: "Mise has not seen enough release days here to adjust for it yet." });
      const collab = ds.events.find((e) => (e.kind === "collab" || e.kind === "event") && date >= e.startsOn && date <= e.endsOn);
      if (collab) unknowns.push({ title: collab.title, note: "A first for Mise, so it did not adjust for it. The range is wider and it will learn from the day." });
      return { orders: Number.isFinite(orders) ? orders : 0, reasons, unknowns, closed: false };
    },
  };
}

// ---------------------------------------------------------------------------- forecast
export function computeForecast(ds: Dataset, asOf: Date): Forecast {
  const today = localParts(asOf, ds.timezone).date;
  const until = addDays(today, -1);
  const stats = dailyStats(ds, until);
  const openDays = stats.size;
  const horizon = Array.from({ length: HORIZON }, (_, i) => addDays(today, i));
  const learned = learn(ds, stats, horizon);

  // Rhythm factors, always shown so the owner sees what is being learned.
  const perWeekday = Array.from({ length: 7 }, (_, w) => [...stats.keys()].filter((d) => weekdayOf(d) === w).length);
  const minWeekday = Math.min(...perWeekday.filter((n, w) => n > 0 || w < 5));
  learned.factors.unshift(
    { key: "weekday", label: "Weekday rhythm", status: minWeekday >= 8 ? "learned" : "learning", effect: null, have: Math.min(minWeekday, 8), need: 8,
      evidence: minWeekday >= 8 ? `Learned from ${openDays} open days.` : `Seen ${minWeekday} of 8 of each weekday.` },
    { key: "hours", label: "Busy hours", status: minWeekday >= 8 ? "learned" : "learning", effect: null, have: Math.min(minWeekday, 8), need: 8,
      evidence: minWeekday >= 8 ? "Learned the morning rush and afternoon lull for each weekday." : "Needs 8 of each weekday." },
  );

  if (openDays < MIN_HISTORY_DAYS || minWeekday < 8) {
    const perWeek = openDays ? Math.max(1, Math.round((openDays / Math.max(1, daysBetween([...stats.keys()].sort()[0]!, until) + 1)) * 7)) : 6;
    const daysLeft = Math.max(MIN_HISTORY_DAYS - openDays, (8 - minWeekday) * 7);
    return {
      status: "calibrating", openDays, needDays: MIN_HISTORY_DAYS, progress: Math.min(0.99, openDays / MIN_HISTORY_DAYS),
      readyOn: openDays ? addDays(today, Math.ceil((daysLeft / perWeek) * 7)) : null, factors: learned.factors,
    };
  }

  // Backtest: forecasts made as of each past Monday, using only data before it.
  const sorted = [...stats.keys()].sort();
  const errors: Array<{ date: string; ratio: number }> = [];
  for (let wk = 16; wk >= 1; wk--) {
    const start = addDays(today, -7 * wk);
    const cut = addDays(start, -1);
    const pastStats = new Map([...stats].filter(([d]) => d <= cut));
    if (pastStats.size < MIN_HISTORY_DAYS) continue;
    const m = buildModel(ds, pastStats, learned, cut);
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      const actual = stats.get(d);
      if (!actual || holidayOn(d)) continue;
      const p = m.predict(d).orders;
      if (p > 0) errors.push({ date: d, ratio: actual.orders / p });
    }
  }
  const splitDate = addDays(today, -56);
  const calib = errors.filter((e) => e.date < splitDate).map((e) => e.ratio);
  const test = errors.filter((e) => e.date >= splitDate);
  const bandFrom = calib.length >= 14 ? calib : errors.map((e) => e.ratio);
  const band = { low: quantile(bandFrom, 0.05), high: quantile(bandFrom, 0.95) };
  const inRange = test.filter((e) => e.ratio >= band.low && e.ratio <= band.high).length;
  const accuracy = {
    averageMissPct: Math.round((test.reduce((s, e) => s + Math.abs(1 - 1 / e.ratio), 0) / Math.max(1, test.length)) * 100),
    inRangePct: Math.round((inRange / Math.max(1, test.length)) * 100),
    days: test.length,
    band,
  };

  const model = buildModel(ds, stats, learned, until);
  const recent = sorted.filter((d) => d > addDays(until, -28));
  const prior = sorted.filter((d) => d <= addDays(until, -28) && d > addDays(until, -56));
  const spend = (ds_: string[]) => { const o = ds_.reduce((s, d) => s + stats.get(d)!.orders, 0); return o ? ds_.reduce((s, d) => s + stats.get(d)!.sales, 0) / o : 0; };
  const avgSpend = spend(recent);
  const avgSpendTrendPct = prior.length ? Math.round((avgSpend / spend(prior) - 1) * 1000) / 10 : null;
  const avgSpendWhy = prior.length && avgSpendTrendPct && Math.abs(avgSpendTrendPct) >= 1 ? spendWhy(ds, new Set(prior), new Set(recent), avgSpendTrendPct > 0) : null;
  const target = ds.settings.salesPerLaborHourCents;

  // Usual staffing per weekday and hour (last 4 weeks of shifts).
  const usualStaff = (date: string, hour: number) => {
    const counts: number[] = [];
    for (let k = 1; k <= 4; k++) {
      const p = addDays(date, -7 * k);
      if (!stats.has(p)) continue;
      let minutes = 0;
      for (const s of ds.shifts) {
        const sp = localParts(s.start, ds.timezone);
        if (sp.date !== p) continue;
        const ep = localParts(s.end, ds.timezone);
        const a = Math.max(sp.hour * 60 + sp.minute, hour * 60), b = Math.min(ep.hour * 60 + ep.minute, hour * 60 + 60);
        if (b > a) minutes += b - a;
      }
      counts.push(minutes / 60);
    }
    return counts.length ? Math.round(median(counts)) : 0;
  };

  const days: DayForecast[] = horizon.map((date) => {
    const p = model.predict(date);
    const wd = weekdayOf(date);
    const peers = sorted.filter((d) => weekdayOf(d) === wd).slice(-8);
    const hourShare = new Map<number, number>();
    let total = 0;
    for (const d of peers) for (const [h, n] of stats.get(d)!.hours) { hourShare.set(h, (hourShare.get(h) ?? 0) + n); total += n; }
    const spendWd = spend(peers.slice(-4));
    const w = ds.weather.get(date);
    const widen = p.unknowns.length ? 1.15 : 1; // something new this day: the range is wider, and says so
    const lowF = p.closed ? 0 : band.low / widen, highF = p.closed ? 0 : band.high * widen;
    const hours: HourForecast[] = p.closed ? [] : [...hourShare.entries()].sort((a, b) => a[0] - b[0]).map(([hour, n]) => {
      const share = n / total;
      const o = p.orders * share;
      const usual = usualStaff(date, hour);
      // Add people only if even the quiet end of the range needs them; cut only if even the busy end does not.
      const needLow = Math.max(1, Math.ceil((o * lowF * spendWd) / target));
      const needHigh = Math.max(1, Math.ceil((o * highF * spendWd) / target));
      const staffNeeded = usual < needLow ? needLow : usual > needHigh ? needHigh : usual;
      return { hour, orders: o, low: Math.round(o * lowF), high: Math.round(o * highF), staffNeeded, staffUsual: usual };
    });
    // Whole orders per hour that add up to the day's total (largest remainder), so the table and the headline agree.
    const want = Math.round(p.orders);
    const floors = hours.map((h) => Math.floor(h.orders));
    let left = want - floors.reduce((a, b) => a + b, 0);
    const order = hours.map((h, i) => ({ i, r: h.orders - floors[i]! })).sort((a, b) => b.r - a.r || a.i - b.i);
    for (const { i } of order) { if (left <= 0) break; floors[i]!++; left--; }
    hours.forEach((h, i) => { h.orders = floors[i]!; });
    const shown = hours.filter((h) => h.orders > 0 || h.staffUsual > 0);
    return {
      date, weekday: weekdayName(wd), closed: p.closed, orders: Math.round(p.orders), low: Math.round(p.orders * lowF), high: Math.round(p.orders * highF),
      salesCents: Math.round(p.orders * spendWd), avgSpendCents: Math.round(spendWd),
      weather: w ? { rainy: w.precipTenthsMm >= RAINY_TENTHS_MM, precipMm: w.precipTenthsMm / 10, highC: w.maxTenthsC / 10, kind: w.kind, source: w.source } : null,
      reasons: p.reasons, unknowns: p.unknowns, hours: shown,
    };
  });

  // Staffing changes: contiguous hours where the plan differs from the usual schedule.
  const avgWage = ds.shifts.length ? ds.shifts.slice(-60).reduce((s, x) => s + x.wage, 0) / Math.min(60, ds.shifts.length) : 0;
  const staffing: StaffingChange[] = [];
  for (const d of days) {
    let run: StaffingChange | null = null;
    for (const h of d.hours) {
      const diff = h.staffNeeded - h.staffUsual;
      if (diff !== 0 && run && run.needed === h.staffNeeded && run.usual === h.staffUsual && h.hour === run.to) {
        run.to = h.hour + 1; run.deltaHours += diff; run.deltaCents = Math.round(run.deltaHours * avgWage);
      } else {
        if (run) staffing.push(run);
        run = diff !== 0 ? { date: d.date, weekday: d.weekday, from: h.hour, to: h.hour + 1, usual: h.staffUsual, needed: h.staffNeeded, deltaHours: diff, deltaCents: Math.round(diff * avgWage) } : null;
      }
    }
    if (run) staffing.push(run);
  }

  return { status: "ready", openDays, days, factors: learned.factors, accuracy, staffing, avgSpendCents: Math.round(avgSpend), avgSpendTrendPct, avgSpendPriorCents: prior.length ? Math.round(spend(prior)) : null, avgSpendWhy };
}

/** Splits a change in the average order into discounts, items per order and price per item, and names the largest. */
function spendWhy(ds: Dataset, before: Set<string>, after: Set<string>, up: boolean): string | null {
  const part = (dates: Set<string>) => {
    const orders = new Set<string>();
    let qty = 0, gross = 0, discount = 0;
    for (const l of ds.lines) if (dates.has(l.date)) { orders.add(l.orderId); qty += l.qty; gross += l.gross; discount += l.discount; }
    return orders.size && qty ? { items: qty / orders.size, price: gross / qty, discount: discount / orders.size } : null;
  };
  const [a, b] = [part(before), part(after)];
  if (!a || !b) return null;
  const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
  const causes = [
    { cents: a.discount - b.discount, text: `discounts: ${usd(b.discount)} an order, from ${a.discount < 0.5 ? "none" : usd(a.discount)}` },
    { cents: (b.items - a.items) * a.price, text: `items per order: ${b.items.toFixed(2)}, from ${a.items.toFixed(2)}` },
    { cents: (b.price - a.price) * b.items, text: `price per item: ${usd(b.price)}, from ${usd(a.price)}` },
  ].filter((c) => (up ? c.cents > 0 : c.cents < 0)).sort((x, y) => Math.abs(y.cents) - Math.abs(x.cents));
  return causes[0] ? `Mostly ${causes[0].text}.` : null;
}
