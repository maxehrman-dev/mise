import { zonedTime, addDays, weekdayOf } from "@/lib/time";
import { CAFE_TZ, CLOSED_DAYS, DAY_FACTOR, DEMO_TODAY } from "./cafe";

// Four weeks of supply counts and deliveries for the sample café, simulated so
// that every count agrees with the deliveries and the use in between. Use
// follows the café's weekday pattern and stops on closed days. Deliveries land
// at 7:30 am, use happens during the day, counts are taken at 6 pm on
// Wednesdays and Sundays.
//
// What the demo shows on Monday, November 30:
// - Oat milk usually comes Monday; this week Prairie Oat moved it to Friday,
//   so it runs out before the delivery (short).
// - 12 oz cups have about 4 days left and nothing ordered (order).
// - Espresso beans arrive this morning, not yet marked received.
// - Pumpkin syrup was counted once (learning). Holiday cups were never counted.

export interface SeedSupply {
  key: string; name: string; unit: string; supplier: string;
  perDay: number | null; // in the unit; null when there is no history to simulate
  schedule: Array<{ weekday: number; qty: number }>; // 0 = Monday
  lastCount: number | null; // on hand at the last count (Sunday 6 pm)
  oneCountOn?: string; onlyCount?: number;
  oneOff?: Array<{ date: string; qty: number }>;
  thisWeek?: Array<{ weekday: number; qty: number }>; // the coming week, when it differs from the usual schedule
}

export const SEED_SUPPLIES: SeedSupply[] = [
  { key: "milk", name: "Whole milk", unit: "gal", supplier: "Heartland Dairy", perDay: 9, schedule: [{ weekday: 1, qty: 32 }, { weekday: 4, qty: 32 }], lastCount: 20 },
  { key: "butter", name: "Butter", unit: "lb", supplier: "Heartland Dairy", perDay: 1.5, schedule: [{ weekday: 1, qty: 5.5 }, { weekday: 4, qty: 5.5 }], lastCount: 7 },
  { key: "oat", name: "Oat milk", unit: "cartons", supplier: "Prairie Oat Co.", perDay: 5, schedule: [{ weekday: 0, qty: 34 }], thisWeek: [{ weekday: 4, qty: 34 }], lastCount: 13 },
  { key: "beans", name: "Espresso beans", unit: "lb", supplier: "Two Rivers Roasting", perDay: 4, schedule: [{ weekday: 0, qty: 28 }], lastCount: 9 },
  { key: "cups12", name: "12 oz cups", unit: "sleeves", supplier: "Lakeshore Paper", perDay: 5.5, schedule: [], lastCount: 26, oneOff: [{ date: "2026-11-16", qty: 60 }] },
  { key: "pumpkin", name: "Pumpkin syrup", unit: "bottles", supplier: "Two Rivers Roasting", perDay: null, schedule: [], lastCount: null, oneCountOn: "2026-11-28", onlyCount: 6 },
  { key: "holiday", name: "Holiday cups", unit: "sleeves", supplier: "Lakeshore Paper", perDay: null, schedule: [], lastCount: null },
];

/** Made-up contacts: .example addresses and 555-01 numbers reach nobody. */
export const SEED_CONTACTS: Record<string, { email: string; phone: string }> = {
  "Heartland Dairy": { email: "orders@heartlanddairy.example", phone: "(312) 555-0118" },
  "Prairie Oat Co.": { email: "orders@prairieoat.example", phone: "(312) 555-0127" },
  "Two Rivers Roasting": { email: "wholesale@tworivers.example", phone: "(312) 555-0135" },
  "Lakeshore Paper": { email: "orders@lakeshorepaper.example", phone: "(312) 555-0142" },
};

const START = addDays(DEMO_TODAY, -28); // Monday, November 2
const COUNT_DAYS = new Set([2, 6]); // Wednesday, Sunday

export interface SeedRows {
  supplies: Array<{ key: string; name: string; unit: string; supplier: string }>;
  counts: Array<{ key: string; at: Date; qty: number }>;
  deliveries: Array<{ supplier: string; expectedOn: string; window: string; status: "expected" | "received"; receivedAt: Date | null; items: Array<{ key: string; qty: number }> }>;
}

export function seedSupplies(): SeedRows {
  const rows: SeedRows = { supplies: [], counts: [], deliveries: [] };
  const byDay = new Map<string, Map<string, Array<{ key: string; qty: number }>>>(); // date -> supplier -> items

  const deliver = (date: string, supplier: string, key: string, qty: number) => {
    const m = byDay.get(date) ?? new Map();
    m.set(supplier, [...(m.get(supplier) ?? []), { key, qty }]);
    byDay.set(date, m);
  };

  for (const s of SEED_SUPPLIES) {
    rows.supplies.push({ key: s.key, name: s.name, unit: s.unit, supplier: s.supplier });
    if (s.oneCountOn) rows.counts.push({ key: s.key, at: zonedTime(s.oneCountOn, 18, 0, CAFE_TZ), qty: s.onlyCount! });
    if (s.perDay === null || s.lastCount === null) continue;

    // Simulate from zero, then shift so the last count lands on the planned number.
    const trace: Array<{ date: string; q: number }> = [];
    let q = 0;
    for (let date = START; date < DEMO_TODAY; date = addDays(date, 1)) {
      const wd = weekdayOf(date);
      for (const d of s.schedule) if (d.weekday === wd) { q += d.qty; deliver(date, s.supplier, s.key, d.qty); }
      for (const o of s.oneOff ?? []) if (o.date === date) { q += o.qty; deliver(date, s.supplier, s.key, o.qty); }
      if (!CLOSED_DAYS.has(date)) q -= s.perDay * DAY_FACTOR[wd]!;
      if (COUNT_DAYS.has(wd)) trace.push({ date, q });
    }
    const shift = s.lastCount - trace.at(-1)!.q;
    for (const t of trace) {
      const value = Math.round((t.q + shift) * 10) / 10;
      if (value < 0) throw new Error(`seed supply ${s.key} goes below zero on ${t.date}`);
      rows.counts.push({ key: s.key, at: zonedTime(t.date, 18, 0, CAFE_TZ), qty: value });
    }
  }

  for (const [date, suppliers] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
    for (const [supplier, items] of suppliers) {
      rows.deliveries.push({ supplier, expectedOn: date, window: "7 to 9 am", status: "received", receivedAt: zonedTime(date, 7, 30, CAFE_TZ), items });
    }
  }

  // The week ahead: today's beans (not marked received yet), then the regular drops.
  for (let i = 0; i < 7; i++) {
    const date = addDays(DEMO_TODAY, i);
    const wd = weekdayOf(date);
    const bySupplier = new Map<string, Array<{ key: string; qty: number }>>();
    for (const s of SEED_SUPPLIES) for (const d of s.thisWeek ?? s.schedule) if (d.weekday === wd) bySupplier.set(s.supplier, [...(bySupplier.get(s.supplier) ?? []), { key: s.key, qty: d.qty }]);
    for (const [supplier, items] of bySupplier) rows.deliveries.push({ supplier, expectedOn: date, window: supplier === "Two Rivers Roasting" ? "7 to 9 am" : "6 to 8 am", status: "expected", receivedAt: null, items });
  }
  return rows;
}
