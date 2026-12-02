import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { loadDataset, type Dataset } from "../src/findings/dataset";
import { computeForecast, signTestP, type Ready } from "../src/forecast/engine";
import { generate } from "../src/seed/generate";
import { writeSeed } from "../src/seed/write";
import { DEMO_AS_OF, RAIN_EFFECT, UPCOMING_COLLAB } from "../src/seed/cafe";
import { parseOpenMeteo } from "../src/signals/weather";
import { usHolidays } from "../src/signals/holidays";
import { freshDb } from "./support/db";

let db: Db;
let ds: Dataset;
let f: Ready;
const factor = (key: string) => f.factors.find((x) => x.key === key)!;

beforeAll(async () => {
  db = await freshDb();
  const g = generate();
  await writeSeed(db, g);
  ds = await loadDataset(db, g.business.id);
  const out = computeForecast(ds, DEMO_AS_OF);
  if (out.status !== "ready") throw new Error("expected a ready forecast");
  f = out;
}, 120_000);
afterAll(async () => db?.close());

describe("the forecast learns only what the data supports", () => {
  it("finds the planted rain effect from the data alone", () => {
    expect(factor("rain").status).toBe("learned");
    expect(factor("rain").effect!).toBeGreaterThan(RAIN_EFFECT - 0.03);
    expect(factor("rain").effect!).toBeLessThan(RAIN_EFFECT + 0.03);
  });
  it("does not invent effects that were not planted", () => {
    expect(factor("hot").status).toBe("no_effect");
    expect(factor("promo").status).toBe("no_effect");
    expect(factor("holidays").evidence).toContain("Juneteenth like a normal day");
    expect(factor("holidays").evidence).toMatch(/Labor Day −\d+%/);
  });
  it("says what it is still waiting for", () => {
    expect(factor("cold")).toMatchObject({ status: "learning", have: 0, need: 8 });
    expect(factor("traffic").status).toBe("not_connected");
    expect(factor("tourism").status).toBe("not_connected");
  });
  it("never guesses a first-time collab: no adjustment, flagged, and a wider range", () => {
    expect(factor("collabs").status).toBe("first_time");
    const sat = f.days.find((d) => d.date === UPCOMING_COLLAB.date)!;
    expect(sat.unknowns.map((u) => u.note).join(" ")).toContain("A first for Mise");
    const width = (d: { low: number; high: number; orders: number }) => (d.high - d.low) / d.orders;
    const others = f.days.filter((d) => d.date !== UPCOMING_COLLAB.date && !d.closed);
    expect(width(sat)).toBeGreaterThan(Math.max(...others.map(width)));
  });
  it("applies rain only on days with rain in the forecast", () => {
    for (const d of f.days) {
      const rained = d.reasons.some((r) => r.label === "Rain expected");
      expect(rained).toBe(Boolean(d.weather?.rainy));
    }
  });
  it("reports its accuracy measured on weeks it did not see", () => {
    expect(f.accuracy.days).toBeGreaterThanOrEqual(40);
    expect(f.accuracy.band.low).toBeLessThan(1);
    expect(f.accuracy.band.high).toBeGreaterThan(1);
    expect(f.accuracy.inRangePct).toBeGreaterThan(60);
    expect(f.accuracy.averageMissPct).toBeLessThan(15);
  });
  it("suggests staffing changes only where the whole range agrees, including the Tuesday cut", () => {
    const tue = f.staffing.find((s) => s.weekday === "Tuesday" && s.from === 14)!;
    expect(tue).toMatchObject({ to: 17, usual: 3, needed: 1 });
    expect(f.staffing.length).toBeLessThanOrEqual(6);
  });
});

describe("calibration: no forecast without enough history", () => {
  it("a café with 30 days of data gets progress and what is missing, not numbers", () => {
    const from = "2026-10-31";
    const lines = ds.lines.filter((l) => l.date >= from);
    const young: Dataset = { ...ds, lines, openDates: new Set(lines.map((l) => l.date)), shifts: ds.shifts.filter((s) => s.start >= new Date(`${from}T12:00:00Z`)) };
    const out = computeForecast(young, DEMO_AS_OF);
    expect(out.status).toBe("calibrating");
    if (out.status !== "calibrating") return;
    expect(out.openDays).toBeLessThan(56);
    expect(out.progress).toBeGreaterThan(0.4);
    expect(out.progress).toBeLessThan(0.6);
    expect(out.readyOn! > "2026-11-30").toBe(true);
    expect(out.factors.find((x) => x.key === "weekday")!.status).toBe("learning");
    expect("days" in out).toBe(false);
  });
  it("without weather, rain is 'not connected', never assumed", () => {
    const out = computeForecast({ ...ds, weather: new Map() }, DEMO_AS_OF) as Ready;
    expect(out.factors.find((x) => x.key === "rain")!.status).toBe("not_connected");
    expect(out.days.every((d) => !d.reasons.some((r) => r.label === "Rain expected"))).toBe(true);
  });
  it("a day the owner marks closed forecasts zero", () => {
    const out = computeForecast({ ...ds, events: [...ds.events, { id: "test-closed", kind: "closed", title: "Closed for repairs", startsOn: "2026-12-02", endsOn: "2026-12-02" }] }, DEMO_AS_OF) as Ready;
    expect(out.days.find((d) => d.date === "2026-12-02")).toMatchObject({ closed: true, orders: 0, high: 0 });
  });
});

describe("statistics and signals", () => {
  it("sign test: 20 of 23 agreeing is significant, 14 of 20 is not", () => {
    expect(signTestP(20, 23)).toBeLessThan(0.01);
    expect(signTestP(14, 20)).toBeGreaterThan(0.05);
  });
  it("holiday dates are computed correctly", () => {
    const h = Object.fromEntries(usHolidays(2026).map((x) => [x.name, x.date]));
    expect(h).toMatchObject({ "Labor Day": "2026-09-07", Thanksgiving: "2026-11-26", "Memorial Day": "2026-05-25", "Martin Luther King Jr. Day": "2026-01-19" });
  });
  it("Open-Meteo responses are validated and missing values are skipped, never filled in", () => {
    const days = parseOpenMeteo({ daily: { time: ["2026-12-01", "2026-12-02"], precipitation_sum: [4.2, null], temperature_2m_max: [3.1, 2.0], temperature_2m_min: [-1.5, -3] } });
    expect(days).toEqual([{ date: "2026-12-01", precipTenthsMm: 42, maxTenthsC: 31, minTenthsC: -15 }]);
    expect(() => parseOpenMeteo({ daily: { time: ["bad"] } })).toThrow();
  });
});
