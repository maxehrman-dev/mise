import { addDays, daysBetween, weekdayOf, zonedTime } from "@/lib/time";
import type { ColumnMap } from "@/connectors/invoices/importer";
import {
  CAFE_LOCATION, CLIMATE, FORECAST_END, LABOR_DAY_EFFECT, PSL_LIFT, RAIN_EFFECT, UPCOMING_COLLAB,
  CAFE_NAME, CAFE_TZ, CLOSED_DAYS, CROISSANT_DAILY_ORDER, DAY_FACTOR, EARLIER_WINBACK, LAPSED_COUNT, MENU, OAT,
  OVERSTAFF, PASTRY_ATTACH, PASTRY_COST, PASTRY_SHARE, PASTRY_SKU, PROMO, SALES_PER_LABOR_HOUR_CENTS,
  SECOND_PASTRY, SEED_END, SEED_NUMBER, SEED_START, TAX_BPS, TEAM, WASTE_ALLOWANCE, WASTE_FLAG,
  WEEKDAY_CURVE, WEEKEND_CURVE, type MenuItem,
} from "./cafe";
import { rng, stableUuid, type Rng } from "./random";

// Generates six months of Corner Table Café: orders, line items, refunds, voids,
// customers with SMS consent, team members and shifts, supplier invoices as CSV
// files, and the ingredient mappings an owner would have made. Deterministic.

const SOURCE = "seed";

export interface GenOrder {
  id: string; external_id: string; state: "completed" | "canceled"; closed_at: Date;
  customer_id: string | null; tax_cents: number; tip_cents: number;
}
export interface GenLine {
  id: string; order_id: string; external_uid: string; catalog_item_id: string; name_at_sale: string;
  category_at_sale: string; quantity: number; base_price_cents: number; gross_cents: number;
  discount_cents: number; discount_name: string | null; net_cents: number;
}
export interface GenRefund { id: string; order_id: string; line_item_id: string; external_id: string; quantity: number; amount_cents: number; refunded_at: Date }
export interface GenCustomer {
  id: string; external_id: string; display_name: string; phone_e164: string | null;
  sms_consent: "granted" | "none" | "revoked"; sms_consent_at: Date | null; sms_consent_source: string | null;
  role: "regular" | "lapsed" | "earlier-winback" | "occasional" | "one-time";
}
export interface GenShift { id: string; team_member_id: string; external_id: string; start_at: Date; end_at: Date; hourly_wage_cents: number }
export interface InvoiceFile { supplier: string; fileName: string; text: string; map: ColumnMap }
export interface GenMapping {
  supplier: string; supplier_sku: string; kind: "ingredient" | "finished_good" | "not_menu";
  item_ext: string | null; usage_milli: number | null; usage_unit: string | null; perishable: boolean;
}

export interface GenData {
  business: { id: string; name: string; timezone: string; settings: Record<string, unknown> };
  location: { id: string; external_id: string; name: string };
  catalog: Array<{ id: string; external_id: string; name: string; category: string; current_price_cents: number; is_deleted: boolean }>;
  customers: GenCustomer[];
  orders: GenOrder[];
  lines: GenLine[];
  refunds: GenRefund[];
  team: Array<{ id: string; external_id: string; display_name: string }>;
  shifts: GenShift[];
  invoices: InvoiceFile[];
  mappings: GenMapping[];
  earlierWinback: { sentAt: Date; customerIds: string[] } | null;
  /** The win-back text this business sends, with {first} for the first name. */
  winbackTemplate: string;
  weather: SampleWeather[];
  events: Array<{ kind: "promo" | "collab" | "product_launch" | "event" | "drop"; title: string; starts_on: string; ends_on: string }>;
  facts: {
    lapsedCustomerIds: string[];
    lateRefund: { orderId: string; refundedAt: Date } | null;
  };
}

const FIRST = ["Maria", "James", "Aisha", "Daniel", "Sofia", "Marcus", "Emily", "Kenji", "Olivia", "Diego", "Hannah", "Omar", "Grace",
  "Theo", "Leila", "Samuel", "Nora", "Isaac", "Priya", "Lucas", "Chloe", "Andre", "Mei", "Elijah", "Rosa", "Caleb", "Zoe", "Mateo",
  "Ruth", "Felix", "Imani", "Henry", "Talia", "Owen", "Yara", "Gabriel", "Lena", "Victor", "Amara", "Julian"];
const INITIALS = "ABCDEFGHJKLMNPRSTVW".split("");
const AREA_CODES = ["312", "773", "872", "708", "630", "847"];

function itemId(businessId: string, ext: string) {
  return stableUuid(businessId, "item", ext);
}

export interface SampleWeather { date: string; kind: "actual" | "forecast"; precipTenthsMm: number; maxTenthsC: number; minTenthsC: number }

/** Deterministic sample weather from typical Chicago climate. Its own random stream, separate from orders. */
export function sampleWeather(seed = SEED_NUMBER): SampleWeather[] {
  const r = rng(seed + 7);
  const out: SampleWeather[] = [];
  for (let d = SEED_START; d <= FORECAST_END; d = addDays(d, 1)) {
    const c = CLIMATE[Number(d.slice(5, 7))]!;
    const rainy = r.chance(c.rain);
    const precip = rainy ? 20 + Math.round(r.next() * 180) : Math.round(r.next() * 15);
    // Rain needs a high above freezing; a cold wet day would be snow, which the sample does not model.
    const raw = Math.round((c.hi + (r.next() - 0.5) * 10) * 10);
    const hi = precip >= 20 ? Math.max(raw, 30) : raw;
    out.push({ date: d, kind: d > SEED_END ? "forecast" : "actual", precipTenthsMm: precip, maxTenthsC: hi, minTenthsC: hi - 60 - Math.round(r.next() * 40) });
  }
  // The demo week ahead: rain on Thursday Dec 3.
  const thu = out.find((w) => w.date === "2026-12-03")!;
  thu.precipTenthsMm = 92;
  thu.maxTenthsC = Math.max(thu.maxTenthsC, 40);
  return out;
}
const WEATHER = new Map(sampleWeather().map((w) => [w.date, w]));

/** Demand multiplier for a day from the planted signals (rain, Labor Day, PSL season). */
function dayEffect(date: string): number {
  let f = 1;
  if ((WEATHER.get(date)?.precipTenthsMm ?? 0) >= 20) f *= RAIN_EFFECT;
  if (date === "2026-09-07") f *= LABOR_DAY_EFFECT;
  if (date >= "2026-09-15" && date <= "2026-11-15") f *= PSL_LIFT;
  return f;
}

/** Expected orders before the day's effects: what an owner would plan staff around. */
function plannedOrders(date: string, hour: number): number {
  const wd = weekdayOf(date);
  const curve = wd >= 5 ? WEEKEND_CURVE : WEEKDAY_CURVE;
  const base = curve[hour] ?? 0;
  const trend = 0.95 + (0.1 * daysBetween(SEED_START, date)) / daysBetween(SEED_START, SEED_END);
  const july = date.startsWith("2026-07") ? 0.96 : 1;
  return base * DAY_FACTOR[wd]! * trend * july;
}

function expectedOrders(date: string, hour: number): number {
  return plannedOrders(date, hour) * dayEffect(date);
}

function openHours(date: string): number[] {
  return Object.keys(weekdayOf(date) >= 5 ? WEEKEND_CURVE : WEEKDAY_CURVE).map(Number);
}

function drinkWeights(date: string): Array<readonly [string, number]> {
  const m = Number(date.slice(5, 7));
  const coldBrew = m <= 8 ? 14 : m === 9 ? 8 : 4;
  const w: Array<readonly [string, number]> = [
    ["drip", 18], ["latte", 16], ["oat-latte", 17], ["cappuccino", 8], ["americano", 7],
    ["cold-brew", coldBrew], ["mocha", 5], ["chai", 6], ["tea", 4],
  ];
  if (date >= "2026-09-15" && date <= "2026-11-15") w.push(["psl", 9]);
  return w;
}

const PASTRIES = Object.entries(PASTRY_SHARE) as Array<[string, number]>;

/** Planned pastry units per item for a day: flat demand (no growth trend), times the promo lift. */
function pastryPlan(date: string): Map<string, number> {
  const wd = weekdayOf(date);
  const curve = wd >= 5 ? WEEKEND_CURVE : WEEKDAY_CURVE;
  const orders = Object.values(curve).reduce((s, x) => s + x, 0) * DAY_FACTOR[wd]!;
  const promo = date >= PROMO.start ? PROMO.uplift : 1;
  const total = Math.round(orders * PASTRY_ATTACH * (1 + SECOND_PASTRY) * promo);
  // Largest remainder, so the parts always add up to the total.
  const raw = PASTRIES.map(([ext, share]) => ({ ext, exact: total * share }));
  const out = new Map(raw.map((x) => [x.ext, Math.floor(x.exact)]));
  let rest = total - [...out.values()].reduce((s, x) => s + x, 0);
  for (const x of [...raw].sort((a, b) => (b.exact % 1) - (a.exact % 1))) { if (rest-- <= 0) break; out.set(x.ext, out.get(x.ext)! + 1); }
  return out;
}

function expectedOatLattesPerDay(date: string): number {
  const orders = openHours(date).reduce((s, h) => s + expectedOrders(date, h), 0);
  const w = drinkWeights(date);
  const total = w.reduce((s, [, x]) => s + x, 0);
  const oat = w.find(([k]) => k === "oat-latte")![1];
  return orders * 0.92 * 1.12 * (oat / total);
}

function dates(): string[] {
  const out: string[] = [];
  for (let d = SEED_START; d <= SEED_END; d = addDays(d, 1)) out.push(d);
  return out;
}

export function generate(seed = SEED_NUMBER): GenData {
  const r = rng(seed);
  const businessId = stableUuid("business", CAFE_NAME);
  const locationId = stableUuid(businessId, "location", "main");
  const menu = new Map(MENU.map((m) => [m.ext, m]));
  const catalog = MENU.map((m) => ({
    id: itemId(businessId, m.ext), external_id: `sq-item-${m.ext}`, name: m.name, category: m.category,
    current_price_cents: m.price, is_deleted: Boolean(m.deleted),
  }));

  // ---------------------------------------------------------------- customers
  const customers: GenCustomer[] = [];
  let phoneSeq = 0;
  const nextPhone = () => {
    const area = AREA_CODES[Math.floor(phoneSeq / 100) % AREA_CODES.length]!;
    const n = 100 + (phoneSeq % 100);
    phoneSeq++;
    return `+1${area}5550${String(n).slice(-3).padStart(3, "0")}`.replace(/5550(\d{3})$/, (_, x) => `555${String(100 + (Number(x) % 100)).padStart(4, "0")}`);
  };
  const name = () => `${r.pick(FIRST)} ${r.pick(INITIALS)}.`;
  const consentFor = (c: GenCustomer, firstVisit: string) => {
    c.sms_consent = "granted";
    c.sms_consent_at = zonedTime(firstVisit, 9, 0, CAFE_TZ);
    c.sms_consent_source = "Opted in at checkout (Square loyalty)";
  };
  const newCustomer = (role: GenCustomer["role"], key: string): GenCustomer => {
    const c: GenCustomer = {
      id: stableUuid(businessId, "customer", key), external_id: `sq-cust-${key}`, display_name: name(),
      phone_e164: null, sms_consent: "none", sms_consent_at: null, sms_consent_source: null, role,
    };
    customers.push(c);
    return c;
  };

  interface Regular { c: GenCustomer; perWeek: number; hours: number[]; activeFrom: string; stopAfter: string | null; returnOn: string | null }
  const regulars: Regular[] = [];
  for (let i = 0; i < 80; i++) {
    const role: GenCustomer["role"] = i < LAPSED_COUNT ? "lapsed" : i < LAPSED_COUNT + 5 ? "earlier-winback" : "regular";
    const c = newCustomer(role, `reg-${i}`);
    c.phone_e164 = nextPhone();
    let stopAfter: string | null = null;
    let returnOn: string | null = null;
    if (role === "lapsed") {
      stopAfter = addDays("2026-10-10", i % 14); // last possible visit between Oct 10 and Oct 23
      // Consent mix the owner will see: 10 can be texted, 1 opted out, 2 never opted in, 1 has no phone.
      if (i < 10) consentFor(c, SEED_START);
      else if (i === 10) { c.sms_consent = "revoked"; c.sms_consent_at = zonedTime("2026-09-14", 15, 2, CAFE_TZ); c.sms_consent_source = "Replied STOP"; }
      else if (i === 13) c.phone_e164 = null;
    } else if (role === "earlier-winback") {
      const j = i - LAPSED_COUNT;
      stopAfter = addDays("2026-08-15", j * 3);
      returnOn = EARLIER_WINBACK.returns[j] ?? null;
      consentFor(c, SEED_START);
    } else if (r.chance(0.65)) consentFor(c, SEED_START);
    const morning = r.pick([7, 8, 8, 9, 9, 10, 11]);
    regulars.push({
      c, perWeek: role === "regular" ? 2 + r.next() * 3 : role === "lapsed" ? 4.5 + r.next() : 2.5 + r.next() * 2, hours: [morning, Math.min(morning + 1, 12)],
      activeFrom: role === "regular" && i >= 60 ? addDays(SEED_START, r.int(0, 60)) : SEED_START, stopAfter, returnOn,
    });
  }
  const occasional: GenCustomer[] = [];
  for (let i = 0; i < 600; i++) {
    const c = newCustomer("occasional", `occ-${i}`);
    if (r.chance(0.75)) { c.phone_e164 = nextPhone(); if (r.chance(0.5)) consentFor(c, SEED_START); }
    occasional.push(c);
  }
  let oneTimeSeq = 0;

  // ---------------------------------------------------------------- orders
  const orders: GenOrder[] = [];
  const lines: GenLine[] = [];
  const refunds: GenRefund[] = [];
  let orderSeq = 0;
  const bakeryDeliveries = new Map<string, Map<string, number>>(); // date -> ext -> units
  let lateRefundOrder: { order: GenOrder; line: GenLine } | null = null;

  const addLine = (order: GenOrder, date: string, ext: string, qty: number, idx: number) => {
    const m = menu.get(ext)!;
    const gross = m.price * qty;
    const promo = m.category === "Pastries" && date >= PROMO.start;
    const discount = promo ? Math.round((gross * PROMO.percent) / 100) : 0;
    const line: GenLine = {
      id: stableUuid(order.id, "line", String(idx)), order_id: order.id, external_uid: `${order.external_id}-${idx}`,
      catalog_item_id: itemId(businessId, ext), name_at_sale: nameAt(m, date), category_at_sale: m.category, quantity: qty,
      base_price_cents: m.price, gross_cents: gross, discount_cents: discount, discount_name: promo ? PROMO.name : null,
      net_cents: gross - discount,
    };
    lines.push(line);
    return line;
  };

  for (const date of dates()) {
    if (CLOSED_DAYS.has(date)) continue;
    // Planned pastry demand for the day: flat (no growth trend) so the promo's effect is clean.
    const plan = pastryPlan(date);
    // Bakery standing order. Croissants are the planted over-order; everything else is plan plus 5%.
    const stock = new Map<string, number>();
    for (const [ext] of PASTRIES) stock.set(ext, ext === "butter-croissant" ? CROISSANT_DAILY_ORDER : Math.ceil((plan.get(ext) ?? 0) * 1.05));
    bakeryDeliveries.set(date, new Map(stock));

    // Which regulars come in today, and when.
    const visitsByHour = new Map<number, GenCustomer[]>();
    for (const reg of regulars) {
      if (date < reg.activeFrom) continue;
      const away = reg.stopAfter !== null && date > reg.stopAfter && (reg.returnOn === null || date < reg.returnOn);
      if (away) continue;
      const forced = reg.returnOn === date;
      if (!forced && !r.chance(reg.perWeek / 7)) continue;
      const hour = openHours(date).includes(reg.hours[0]!) ? r.pick(reg.hours) : openHours(date)[1]!;
      const list = visitsByHour.get(hour) ?? [];
      list.push(reg.c);
      visitsByHour.set(hour, list);
    }

    // 1. The day's orders with drinks and food.
    const day: Array<{ order: GenOrder; lines: GenLine[]; idx: number }> = [];
    for (const hour of openHours(date)) {
      const regularsHere = visitsByHour.get(hour) ?? [];
      const others = Math.max(0, r.poisson(expectedOrders(date, hour)) - regularsHere.length);
      const who: Array<GenCustomer | null> = [...regularsHere];
      for (let k = 0; k < others; k++) {
        const roll = r.next();
        if (roll < 0.12) who.push(r.pick(occasional));
        else if (roll < 0.22) {
          const c = newCustomer("one-time", `one-${oneTimeSeq++}`);
          if (r.chance(0.6)) { c.phone_e164 = nextPhone(); if (r.chance(0.4)) consentFor(c, date); }
          who.push(c);
        } else who.push(null);
      }
      for (let k = who.length - 1; k > 0; k--) { const j = r.int(0, k); [who[k], who[j]] = [who[j]!, who[k]!]; }
      who.forEach((customer, k) => {
        const minute = Math.min(59, Math.floor(((k + r.next()) / who.length) * 60));
        const ext = `sq-ord-${++orderSeq}`;
        const order: GenOrder = {
          id: stableUuid(businessId, "order", ext), external_id: ext, state: "completed",
          closed_at: zonedTime(date, hour, minute, CAFE_TZ), customer_id: customer?.id ?? null, tax_cents: 0, tip_cents: 0,
        };
        const entry = { order, lines: [] as GenLine[], idx: 0 };
        if (r.chance(0.92)) {
          entry.lines.push(addLine(order, date, r.weighted(drinkWeights(date)), 1, entry.idx++));
          if (r.chance(0.12)) entry.lines.push(addLine(order, date, r.weighted(drinkWeights(date)), 1, entry.idx++));
        }
        if (r.chance(0.15)) entry.lines.push(addLine(order, date, r.weighted([["avocado-toast", 3], ["egg-sandwich", 5], ["turkey", 2]] as const), 1, entry.idx++));
        day.push(entry);
      });
    }

    // 2. Spread the planned pastries across the day's orders (at most one pastry line per order).
    const slots = day.map((_, i) => i);
    for (let k = slots.length - 1; k > 0; k--) { const j = r.int(0, k); [slots[k], slots[j]] = [slots[j]!, slots[k]!]; }
    let slot = 0;
    for (const [ext] of PASTRIES) {
      let left = plan.get(ext) ?? 0;
      while (left > 0 && slot < slots.length) {
        const qty = left >= 2 && r.chance(SECOND_PASTRY) ? 2 : 1;
        const e = day[slots[slot++]!]!;
        e.lines.push(addLine(e.order, date, ext, qty, e.idx++));
        left -= qty;
      }
    }

    // 3. Finish each order: tax, tips, voids, refunds.
    for (const { order, lines: orderLines, idx } of day) {
      if (orderLines.length === 0) orderLines.push(addLine(order, date, "drip", 1, idx));
      const net = orderLines.reduce((s, l) => s + l.net_cents, 0);
      order.tax_cents = Math.round((net * TAX_BPS) / 10000);
      order.tip_cents = r.chance(0.35) ? Math.round((net * r.pick([15, 18, 20])) / 100) : 0;
      if (r.chance(0.004)) order.state = "canceled"; // voided before payment
      orders.push(order);
      if (order.state === "completed" && r.chance(0.003)) {
        const line = orderLines[0]!;
        refunds.push({
          id: stableUuid(order.id, "refund"), order_id: order.id, line_item_id: line.id, external_id: `sq-ref-${order.external_id}`,
          quantity: line.quantity, amount_cents: line.net_cents, refunded_at: new Date(order.closed_at.getTime() + 2 * 3600_000),
        });
      }
      if (!lateRefundOrder && date === "2026-09-03" && order.state === "completed") {
        const latte = orderLines.find((l) => l.catalog_item_id === itemId(businessId, "latte"));
        if (latte) lateRefundOrder = { order, line: latte };
      }
    }
  }

  // A refund issued four weeks after the sale (edge case: attributed to the original sale).
  if (!lateRefundOrder) throw new Error("seed: no latte order on 2026-09-03 for the late refund");
  const late = lateRefundOrder as { order: GenOrder; line: GenLine };
  const lateRefundAt = zonedTime("2026-10-01", 11, 20, CAFE_TZ);
  refunds.push({
    id: stableUuid(late.order.id, "late-refund"), order_id: late.order.id, line_item_id: late.line.id,
    external_id: `sq-ref-late-${late.order.external_id}`, quantity: 1, amount_cents: late.line.net_cents, refunded_at: lateRefundAt,
  });

  // ---------------------------------------------------------------- shifts
  const team = TEAM.map((t) => ({ id: stableUuid(businessId, "team", t.ext), external_id: `sq-${t.ext}`, display_name: t.name }));
  const shifts: GenShift[] = [];
  for (const date of dates()) {
    if (CLOSED_DAYS.has(date)) continue;
    const wd = weekdayOf(date);
    const hours = openHours(date);
    const staff = new Map<number, number>();
    for (const h of hours) {
      const expectedSales = plannedOrders(date, h) * 830; // owners schedule for a normal day
      let n = Math.max(1, Math.ceil((0.9 * expectedSales) / SALES_PER_LABOR_HOUR_CENTS));
      if (wd === OVERSTAFF.weekday && h >= OVERSTAFF.fromHour && h < OVERSTAFF.toHour) n = OVERSTAFF.staff;
      staff.set(h, n);
    }
    const maxStaff = Math.max(...staff.values());
    for (let level = 1; level <= maxStaff; level++) {
      let runStart: number | null = null;
      const close = (end: number) => {
        if (runStart === null) return;
        const member = TEAM[(level - 1 + wd * 2) % TEAM.length]!;
        const ext = `sq-shift-${date}-${level}-${runStart}`;
        shifts.push({
          id: stableUuid(businessId, "shift", ext), team_member_id: stableUuid(businessId, "team", member.ext), external_id: ext,
          start_at: zonedTime(date, runStart, 0, CAFE_TZ), end_at: zonedTime(date, end, 0, CAFE_TZ), hourly_wage_cents: member.wage,
        });
        runStart = null;
      };
      for (const h of hours) {
        if ((staff.get(h) ?? 0) >= level) runStart ??= h;
        else close(h);
      }
      close(hours[hours.length - 1]! + 1);
    }
  }

  // ---------------------------------------------------------------- invoices
  const invoices: InvoiceFile[] = [];
  const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
  const csv = (rows: Array<Array<string | number>>) => rows.map((row) => row.map((v) => (/[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(",")).join("\n") + "\n";
  const money = (c: number) => (c / 100).toFixed(2);
  const mondays = dates().filter((d) => weekdayOf(d) === 0);

  // Prairie Oat Co.: weekly, in cases of 6 x 32 fl oz.
  for (const month of months) {
    const rows: Array<Array<string | number>> = [["invoice_number", "invoice_date", "sku", "description", "cases", "uom", "pack", "size", "size_unit", "amount"]];
    for (const monday of mondays.filter((d) => d.startsWith(month))) {
      const week = Array.from({ length: 7 }, (_, k) => addDays(monday, k)).filter((d) => !CLOSED_DAYS.has(d) && d <= SEED_END);
      const oz = week.reduce((s, d) => s + expectedOatLattesPerDay(d), 0) * OAT.usageOz * 1.05;
      const cases = Math.ceil(oz / (OAT.packCount * OAT.packSizeOz));
      const price = monday >= OAT.changeDate ? OAT.priceAfter : OAT.priceBefore;
      rows.push([`POC-${monday.replace(/-/g, "")}`, monday, OAT.sku, "Barista oat milk, 6 x 32 fl oz", cases, "CS", OAT.packCount, OAT.packSizeOz, "fl oz", money(cases * price)]);
    }
    invoices.push({ supplier: "Prairie Oat Co.", fileName: `prairie-oat-${month}.csv`, text: csv(rows), map: {
      invoiceNumber: "invoice_number", invoiceDate: "invoice_date", sku: "sku", description: "description", quantity: "cases",
      unit: "uom", packCount: "pack", packSize: "size", packUnit: "size_unit", lineTotal: "amount" } });
  }

  // Larkspur Bakery: weekly invoice of daily deliveries.
  for (const month of months) {
    const rows: Array<Array<string | number>> = [["Inv #", "Date", "Item Code", "Item", "Qty", "UOM", "Unit Price", "Ext Price"]];
    for (const monday of mondays.filter((d) => d.startsWith(month))) {
      const sunday = addDays(monday, 6);
      for (const [ext] of PASTRIES) {
        let qty = 0;
        for (let k = 0; k < 7; k++) qty += bakeryDeliveries.get(addDays(monday, k))?.get(ext) ?? 0;
        if (qty === 0) continue;
        const m = menu.get(ext)!;
        rows.push([`LB-${sunday.replace(/-/g, "")}`, sunday.slice(5, 7) + "/" + sunday.slice(8, 10) + "/" + sunday.slice(0, 4), PASTRY_SKU[ext]!, nameAt(m, monday), qty, "EA", money(PASTRY_COST[ext]!), money(qty * PASTRY_COST[ext]!)]);
      }
    }
    invoices.push({ supplier: "Larkspur Bakery", fileName: `larkspur-bakery-${month}.csv`, text: csv(rows), map: {
      invoiceNumber: "Inv #", invoiceDate: "Date", sku: "Item Code", description: "Item", quantity: "Qty", unit: "UOM",
      unitPrice: "Unit Price", lineTotal: "Ext Price" } });
  }

  // Heartland Dairy: twice a week. Half and half is not matched yet (shows in the unmatched list).
  for (const month of months) {
    const rows: Array<Array<string | number>> = [["Invoice", "Delivery Date", "Code", "Product", "Qty", "Unit", "Total"]];
    for (const d of dates().filter((x) => x.startsWith(month) && (weekdayOf(x) === 0 || weekdayOf(x) === 3))) {
      rows.push([`HD-${d.replace(/-/g, "")}`, d, "HD-WM1G", "Whole milk", 24 + (weekdayOf(d) === 3 ? 4 : 0), "gal", money((24 + (weekdayOf(d) === 3 ? 4 : 0)) * 410)]);
      rows.push([`HD-${d.replace(/-/g, "")}`, d, "HD-HH1Q", "Half and half", 6, "qt", money(6 * 225)]);
    }
    invoices.push({ supplier: "Heartland Dairy", fileName: `heartland-dairy-${month}.csv`, text: csv(rows), map: {
      invoiceNumber: "Invoice", invoiceDate: "Delivery Date", sku: "Code", description: "Product", quantity: "Qty", unit: "Unit", lineTotal: "Total" } });
  }

  // Two Rivers Roasting: weekly beans (5 lb bags, sold as a case of 1 x 5 lb) and vanilla syrup (unmatched).
  for (const month of months) {
    const rows: Array<Array<string | number>> = [["invoice_number", "invoice_date", "sku", "description", "qty", "uom", "pack", "size", "size_unit", "amount"]];
    for (const monday of mondays.filter((d) => d.startsWith(month))) {
      rows.push([`TR-${monday.replace(/-/g, "")}`, monday, "TR-ESP5", "Corner Blend espresso, 5 lb", 6, "case", 1, 5, "lb", money(6 * 6200)]);
      rows.push([`TR-${monday.replace(/-/g, "")}`, monday, "TR-VAN750", "Vanilla syrup, 750 ml", 4, "each", 1, 1, "each", money(4 * 1150)]);
    }
    invoices.push({ supplier: "Two Rivers Roasting", fileName: `two-rivers-${month}.csv`, text: csv(rows), map: {
      invoiceNumber: "invoice_number", invoiceDate: "invoice_date", sku: "sku", description: "description", quantity: "qty",
      unit: "uom", packCount: "pack", packSize: "size", packUnit: "size_unit", lineTotal: "amount" } });
  }

  const mappings: GenMapping[] = [
    { supplier: "Prairie Oat Co.", supplier_sku: OAT.sku, kind: "ingredient", item_ext: "oat-latte", usage_milli: OAT.usageOz * 1000, usage_unit: "fl_oz", perishable: false },
    { supplier: "Heartland Dairy", supplier_sku: "HD-WM1G", kind: "ingredient", item_ext: "latte", usage_milli: 10_000, usage_unit: "fl_oz", perishable: false },
    { supplier: "Two Rivers Roasting", supplier_sku: "TR-ESP5", kind: "ingredient", item_ext: "americano", usage_milli: 650, usage_unit: "oz", perishable: false },
    ...PASTRIES.map(([ext]) => ({ supplier: "Larkspur Bakery", supplier_sku: PASTRY_SKU[ext]!, kind: "finished_good" as const, item_ext: ext, usage_milli: null, usage_unit: null, perishable: true })),
  ];

  const earlier = regulars.filter((x) => x.c.role === "earlier-winback").map((x) => x.c.id);

  return {
    business: { id: businessId, name: CAFE_NAME, timezone: CAFE_TZ, settings: {
      kind: "cafe", salesPerLaborHourCents: SALES_PER_LABOR_HOUR_CENTS, wasteAllowance: WASTE_ALLOWANCE, wasteFlag: WASTE_FLAG, lat: CAFE_LOCATION.lat, lng: CAFE_LOCATION.lng } },
    weather: sampleWeather(seed),
    events: [
      { kind: "product_launch", title: "Pumpkin Spice Latte (seasonal)", starts_on: "2026-09-15", ends_on: "2026-11-15" },
      { kind: "promo", title: PROMO.name, starts_on: PROMO.start, ends_on: "2026-12-13" },
      { kind: "collab", title: UPCOMING_COLLAB.title, starts_on: UPCOMING_COLLAB.date, ends_on: UPCOMING_COLLAB.date },
    ],
    location: { id: locationId, external_id: "sq-loc-main", name: "Elm Street" },
    catalog, customers, orders, lines, refunds, team, shifts, invoices, mappings,
    earlierWinback: { sentAt: zonedTime(EARLIER_WINBACK.date, EARLIER_WINBACK.hour, 0, CAFE_TZ), customerIds: earlier },
    winbackTemplate: "Hi {first}, we have missed you at Corner Table. Your next drink is on us this week. Reply STOP to opt out.",
    facts: {
      lapsedCustomerIds: regulars.filter((x) => x.c.role === "lapsed").map((x) => x.c.id),
      lateRefund: { orderId: late.order.id, refundedAt: lateRefundAt },
    },
  };
}

function nameAt(m: MenuItem, date: string): string {
  return m.formerName && date < m.formerName.until ? m.formerName.name : m.name;
}

export { SOURCE as SEED_SOURCE };
export type { Rng };
