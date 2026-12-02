import { addDays, lastCompleteWeek, localParts } from "@/lib/time";
import type { Dataset } from "./dataset";

export interface Ctx {
  ds: Dataset;
  asOf: Date;
  /** Last complete Monday-to-Sunday week, capped at the last complete sync. */
  end: string; // inclusive local date
  weekStart: string;
}

export function makeCtx(ds: Dataset, asOf: Date): Ctx {
  const wk = lastCompleteWeek(asOf, ds.timezone);
  let end = wk.end;
  if (ds.completeThrough) {
    const lastFull = addDays(localParts(ds.completeThrough, ds.timezone).date, -1);
    if (lastFull < end) end = lastFull;
  }
  return { ds, asOf, end, weekStart: wk.start };
}

/** The n complete weeks ending on ctx.end: [start, end] inclusive. */
export function window(ctx: Ctx, weeks: number) {
  return { start: addDays(ctx.end, -(weeks * 7) + 1), end: ctx.end };
}

export const inRange = (d: string, r: { start: string; end: string }) => d >= r.start && d <= r.end;
export const dollars = (cents: number) => (cents / 100).toFixed(2);
