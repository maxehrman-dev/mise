import { z } from "zod";
import type { Sql } from "@/db/client";

// Weather from Open-Meteo (free, no key). Past days from the archive API so Mise
// can learn how weather moves your sales; the next 7 days from the forecast API.
// Every response is validated; a bad or partial response stores nothing.

export const RAINY_TENTHS_MM = 20; // 2 mm or more counts as a rainy day

const daily = z.object({
  daily: z.object({
    time: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    precipitation_sum: z.array(z.number().nullable()),
    temperature_2m_max: z.array(z.number().nullable()),
    temperature_2m_min: z.array(z.number().nullable()),
  }),
});

export interface WeatherDay { date: string; precipTenthsMm: number; maxTenthsC: number; minTenthsC: number }

export function parseOpenMeteo(json: unknown): WeatherDay[] {
  const d = daily.parse(json).daily;
  const out: WeatherDay[] = [];
  d.time.forEach((date, i) => {
    const p = d.precipitation_sum[i], hi = d.temperature_2m_max[i], lo = d.temperature_2m_min[i];
    if (p == null || hi == null || lo == null) return; // missing values are skipped, never filled in
    out.push({ date, precipTenthsMm: Math.round(p * 10), maxTenthsC: Math.round(hi * 10), minTenthsC: Math.round(lo * 10) });
  });
  return out;
}

const FIELDS = "precipitation_sum,temperature_2m_max,temperature_2m_min";

export async function fetchWeather(opts: { lat: number; lng: number; tz: string; start: string; end: string; kind: "actual" | "forecast" }): Promise<WeatherDay[]> {
  const base = opts.kind === "actual" ? "https://archive-api.open-meteo.com/v1/archive" : "https://api.open-meteo.com/v1/forecast";
  const u = new URL(base);
  u.searchParams.set("latitude", opts.lat.toFixed(4));
  u.searchParams.set("longitude", opts.lng.toFixed(4));
  u.searchParams.set("daily", FIELDS);
  u.searchParams.set("timezone", opts.tz);
  if (opts.kind === "actual") { u.searchParams.set("start_date", opts.start); u.searchParams.set("end_date", opts.end); }
  else u.searchParams.set("forecast_days", "8");
  const res = await fetch(u, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  return parseOpenMeteo(await res.json());
}

export async function storeWeather(sql: Sql, businessId: string, kind: "actual" | "forecast", days: WeatherDay[], source: string) {
  for (const w of days) {
    await sql.query(
      `insert into weather_days(business_id, date, kind, precip_tenths_mm, temp_max_tenths_c, temp_min_tenths_c, source, fetched_at)
       values ($1,$2,$3,$4,$5,$6,$7,now())
       on conflict (business_id, date, kind) do update set precip_tenths_mm = excluded.precip_tenths_mm,
         temp_max_tenths_c = excluded.temp_max_tenths_c, temp_min_tenths_c = excluded.temp_min_tenths_c, source = excluded.source, fetched_at = now()`,
      [businessId, w.date, kind, w.precipTenthsMm, w.maxTenthsC, w.minTenthsC, source]);
  }
}
