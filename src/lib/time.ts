// Business time zone math. Everything local (hours, weekdays, weeks) goes through
// Intl so daylight saving changes are handled by the platform's tz database.

export interface LocalParts {
  date: string; // YYYY-MM-DD in the business time zone
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Monday ... 6 = Sunday
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
    });
    formatters.set(tz, f);
  }
  return f;
}

const WEEKDAYS: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

export function localParts(instant: Date, tz: string): LocalParts {
  const parts: Record<string, string> = {};
  for (const p of fmt(tz).formatToParts(instant)) parts[p.type] = p.value;
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    year,
    month,
    day,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: WEEKDAYS[parts.weekday ?? "Mon"] ?? 0,
  };
}

/** Offset in minutes of tz from UTC at an instant (Chicago in winter is -360). */
export function tzOffsetMinutes(instant: Date, tz: string): number {
  const p = localParts(instant, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(instant.getTime() / 60000) * 60000) / 60000);
}

/** The UTC instant for a wall-clock time in tz. Nonexistent times (spring forward) move forward an hour. */
export function zonedTime(date: string, hour: number, minute: number, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  let instant = new Date(guess - tzOffsetMinutes(new Date(guess), tz) * 60000);
  const check = localParts(instant, tz);
  if (check.hour !== hour) instant = new Date(guess - tzOffsetMinutes(instant, tz) * 60000);
  return instant;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  return Math.round((tb - ta) / 86_400_000);
}

export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Monday of the week containing date. */
export function weekStart(date: string): string {
  return addDays(date, -weekdayOf(date));
}

/** The last complete Monday to Sunday week before the local date of asOf. */
export function lastCompleteWeek(asOf: Date, tz: string): { start: string; end: string } {
  const today = localParts(asOf, tz).date;
  const start = addDays(weekStart(today), -7);
  return { start, end: addDays(start, 6) };
}

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export function weekdayName(i: number): string {
  return DAY_NAMES[i] ?? "";
}

export function hourLabel(h: number): string {
  const hh = ((h + 11) % 12) + 1;
  return `${hh}${h < 12 ? "am" : "pm"}`;
}

export function formatDate(date: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatRange(start: string, end: string): string {
  const s = formatDate(start);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const e = sameMonth ? String(Number(end.slice(8, 10))) : formatDate(end);
  return `${s} to ${e}`;
}

/** "Today, 3:00 am", "Yesterday, 4:10 pm" or "Nov 28, 4:00 pm", in the business time zone. */
export function formatWhen(instant: Date, tz: string, now: Date): string {
  const p = localParts(instant, tz);
  const today = localParts(now, tz).date;
  const time = `${((p.hour + 11) % 12) + 1}:${String(p.minute).padStart(2, "0")} ${p.hour < 12 ? "am" : "pm"}`;
  if (p.date === today) return `Today, ${time}`;
  if (p.date === addDays(today, -1)) return `Yesterday, ${time}`;
  return `${formatDate(p.date)}, ${time}`;
}

export function hoursBetween(a: Date, b: Date): number {
  return Math.floor(Math.abs(b.getTime() - a.getTime()) / 3600_000);
}
