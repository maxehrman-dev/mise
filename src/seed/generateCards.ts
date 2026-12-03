import { addDays, daysBetween, weekdayOf, zonedTime } from "@/lib/time";
import {
  CARDS_CLOSED, CARDS_LAPSED, CARDS_LOCATION, CARDS_NAME, CARDS_OVERSTAFF, CARDS_SALES_PER_LABOR_HOUR_CENTS, CARDS_SEED, CARDS_TZ,
  CARD_TEAM, DISTRIBUTOR, HOURS, PLAYERS, RELEASES, SHOP_ITEMS, SUPPLY_VENDOR, TOPLOADER, seasonFactor, type ReleaseStory,
} from "./cards";
import { DEMO_TODAY, SEED_END, SEED_START } from "./cafe";
import { sampleWeather, type GenCustomer, type GenData, type GenLine, type GenMapping, type GenOrder, type GenShift, type InvoiceFile } from "./generate";
import { rng, stableUuid } from "./random";

// Six months of Dugout Cards & Collectibles, simulated day by day so every
// number agrees with every other: boxes received = sold + opened in breaks +
// still on the shelf; a single sells faster when its tag is under the market;
// release days bring the rush; regulars come and some stop. Deterministic.

export interface CardExtras {
  subjects: Array<{ key: string; name: string; sport: string; team: string; detail: string }>;
  marketEvents: Array<{ subject_key: string; on_date: string; title: string }>;
  marketPrices: Array<{ subject_kind: "player" | "product"; subject_key: string; on_date: string; price_cents: number; sales: number }>;
  products: Array<{
    key: string; name: string; sport: string; maker: string; format: string; tier: string; release_on: string; headliner_key: string | null;
    boxes_per_case: number; box_cost_cents: number; list_price_cents: number | null; offered_cases: number; taken_cases: number | null;
    preorders: number; item_ext: string | null; supplier: string;
  }>;
  sealedMoves: Array<{ product_key: string; moved_on: string; kind: "received" | "broken"; boxes: number; note: string | null }>;
  singles: Array<{
    id: string; title: string; subject_key: string | null; set_name: string; grade: string; value_multiple: number;
    acquired_on: string; acquired_via: "pack" | "buy" | "trade" | "break"; cost_cents: number; list_price_cents: number; priced_on: string;
    sold_line_id: string | null; sold_on: string | null; sold_cents: number | null;
  }>;
  /** Boxes buyers asked for after a release sold out (counted, not guessed: walk-ins told "sold out"). */
  turnedAway: Record<string, number>;
}

export type CardGenData = GenData & { cards: CardExtras };

const TAX_BPS = 1025;
const FIRST = ["Mike", "Jake", "Luis", "Andre", "Tom", "Ray", "Nate", "Ben", "Marco", "Derek", "Kyle", "Omar", "Sam", "Jess", "Dana",
  "Chris", "Pat", "Eddie", "Vic", "Jon", "Tony", "Rob", "Alex", "Kenny", "Maya", "Rosa", "Theo", "Hank", "Will", "Zach", "Leo", "Gus"];
const INITIALS = "ABCDEFGHJKLMNPRSTVW".split("");
const OTHER_PLAYERS = ["Ken Alder", "Danny Ruiz", "Moses Carter", "Bo Whitfield", "Ty Lambert", "Andre Folsom", "Grant Ivey", "Luis Pardo",
  "Reggie Stokes", "Wade Hollins", "Corey Banks", "Nico Ferraro", "Jalen Moss", "Terrell Hart", "Owen Pike", "Sam Kowalski"];
const SETS: Record<string, string[]> = {
  Football: ["Gridiron Flagship", "Gridiron Prestige", "Apex Chrome"],
  Baseball: ["Diamond Flagship", "Diamond Chrome", "Diamond Prospects"],
  Basketball: ["Hardwood Flagship", "Hardwood Prestige"],
};
/** A set's 2026 edition exists only from its release day; before that the shop has last year's. */
const SET_RELEASE = (set: string) => RELEASES.find((x) => x.name.startsWith(set))?.release ?? "2026-01-01";
const ROOKIES = new Set(["cole-brennan", "dante-okafor", "jalen-price"]); // no cards at all before their first set
const VARIANTS: Array<readonly [string, number, number]> = [ // label, low multiple, high multiple
  ["Base", 0.35, 0.9], ["Rookie", 0.8, 1.2], ["Refractor", 1.6, 3.2], ["Numbered /199", 3.5, 6], ["Numbered /50", 6, 11], ["Autograph", 9, 18],
];
const GRADES: Array<readonly [string, number, number]> = [["Raw", 1, 70], ["PSA 9", 1.6, 14], ["PSA 10", 3.8, 12], ["BGS 9.5", 3.0, 4]];

/** Straight line between keyframes, flat outside them. */
function interp(keys: Array<[number, number]>, x: number): number {
  if (x <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [x1, y1] = keys[i]!;
    if (x <= x1) { const [x0, y0] = keys[i - 1]!; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  }
  return keys.at(-1)![1];
}
const dayNum = (d: string) => daysBetween("2026-01-01", d);
/** Small deterministic noise per subject and week, so price lines are not perfectly straight. */
function noise(key: string, date: string, amp: number): number {
  const r = rng(Number.parseInt(stableUuid(key, String(Math.floor(dayNum(date) / 7))).slice(0, 8), 16));
  return 1 + (r.next() - 0.5) * 2 * amp;
}
export function playerPrice(key: string, date: string): number {
  const p = PLAYERS.find((x) => x.key === key)!;
  return Math.round(interp(p.keys.map(([d, c]) => [dayNum(d), c]), dayNum(date)) * noise(key, date, 0.03));
}
export function productMarket(r: ReleaseStory, date: string): number {
  return Math.round(interp(r.market, daysBetween(r.release, date)) * (r.tier === "base" && r.format === "blaster" ? 1 : noise(r.key, date, 0.02)));
}
const ninetyNine = (cents: number) => Math.max(199, Math.round(cents / 100) * 100 - 1);

export function generateCards(seed = CARDS_SEED): CardGenData {
  const r = rng(seed);
  const businessId = stableUuid("business", CARDS_NAME);
  const locationId = stableUuid(businessId, "location", "main");
  const itemId = (ext: string) => stableUuid(businessId, "item", ext);
  const released = RELEASES.filter((x) => x.taken !== null);
  const dates: string[] = [];
  for (let d = SEED_START; d <= SEED_END; d = addDays(d, 1)) dates.push(d);
  const open = (d: string) => !CARDS_CLOSED.has(d);
  const hoursOf = (d: string) => Object.keys(HOURS[weekdayOf(d)]!).map(Number);
  const plannedHour = (d: string, h: number) => (HOURS[weekdayOf(d)]![h] ?? 0) * seasonFactor(d) * (0.96 + (0.08 * daysBetween(SEED_START, d)) / 182);

  const catalog = [
    ...SHOP_ITEMS.map((i) => ({ id: itemId(i.ext), external_id: `sq-item-${i.ext}`, name: i.name, category: i.category, current_price_cents: i.price, is_deleted: false })),
    ...released.map((x) => ({ id: itemId(`box-${x.key}`), external_id: `sq-item-box-${x.key}`, name: x.name.replace(/ Hobby$| Blaster$/, (m) => `${m} Box`), category: "Sealed", current_price_cents: x.list!, is_deleted: false })),
  ];
  const catName = new Map(catalog.map((c) => [c.id, c]));

  // ---------------------------------------------------------------- customers
  const customers: GenCustomer[] = [];
  let phoneSeq = 0;
  const nextPhone = () => `+1708555${String(1000 + phoneSeq++).slice(-4)}`;
  const person = () => `${r.pick(FIRST)} ${r.pick(INITIALS)}.`;
  const consent = (c: GenCustomer) => { c.sms_consent = "granted"; c.sms_consent_at = zonedTime(SEED_START, 12, 0, CARDS_TZ); c.sms_consent_source = "Joined the drop text list at the counter"; };
  const newCustomer = (role: GenCustomer["role"], key: string): GenCustomer => {
    const c: GenCustomer = { id: stableUuid(businessId, "customer", key), external_id: `sq-cust-${key}`, display_name: person(), phone_e164: null, sms_consent: "none", sms_consent_at: null, sms_consent_source: null, role };
    customers.push(c);
    return c;
  };
  interface Regular { c: GenCustomer; perWeek: number; stopAfter: string | null; friday: boolean }
  const regulars: Regular[] = [];
  for (let i = 0; i < 64; i++) {
    const lapsed = i < CARDS_LAPSED;
    const c = newCustomer(lapsed ? "lapsed" : "regular", `reg-${i}`);
    c.phone_e164 = nextPhone();
    if (lapsed) { if (i < 8) consent(c); else if (i === 8) { c.sms_consent = "revoked"; c.sms_consent_at = zonedTime("2026-09-20", 14, 0, CARDS_TZ); c.sms_consent_source = "Replied STOP"; } }
    else if (r.chance(0.7)) consent(c);
    regulars.push({ c, perWeek: lapsed ? 2.2 + r.next() * 0.8 : 1 + r.next() * 1.8, stopAfter: lapsed ? addDays("2026-10-09", i % 10) : null, friday: r.chance(0.4) });
  }
  const occasional: GenCustomer[] = [];
  for (let i = 0; i < 420; i++) {
    const c = newCustomer("occasional", `occ-${i}`);
    if (r.chance(0.6)) { c.phone_e164 = nextPhone(); if (r.chance(0.45)) consent(c); }
    occasional.push(c);
  }
  let oneTime = 0;
  const walkIn = (): GenCustomer | null => {
    const roll = r.next();
    if (roll < 0.22) return r.pick(occasional);
    if (roll < 0.34) return newCustomer("one-time", `one-${oneTime++}`);
    return null;
  };

  // ---------------------------------------------------------------- sealed product, day by day
  const stock = new Map<string, number>();
  const sealedSales = new Map<string, Map<string, number>>(); // date -> product -> boxes
  const sealedMoves: CardExtras["sealedMoves"] = [];
  const breaks = new Map<string, Array<{ product: ReleaseStory; hour: number; spots: number; spotPrice: number }>>();
  const turnedAway: Record<string, number> = {};
  for (const d of dates) {
    for (const x of released) {
      if (d === x.release) {
        stock.set(x.key, x.taken! * x.perCase);
        sealedMoves.push({ product_key: x.key, moved_on: d, kind: "received", boxes: x.taken! * x.perCase, note: `${x.taken} cases from ${x.supplier}` });
      }
      if (!open(d) || d < x.release) continue;
      const t = daysBetween(x.release, d);
      const wd = weekdayOf(d);
      const dayF = wd >= 4 && wd <= 5 ? 1.35 : wd === 0 ? 0.6 : 1;
      const priceF = Math.min(2, Math.max(0.12, (productMarket(x, d) / x.list!) ** 2.5));
      const expected = (x.demand.day0 * 0.5 ** (t / x.demand.halfLife) + x.demand.tail) * (t === 0 ? 1 : dayF * seasonFactor(d)) * (t === 0 ? 1 : priceF);
      const want = t === 0 ? Math.round(expected) : r.poisson(expected);
      const have = stock.get(x.key) ?? 0;
      const sold = Math.min(have, want);
      // Buyers turned away: only the release rush (first 10 days) counts, not the slow tail.
      if (want > have && t <= 10) turnedAway[x.key] = (turnedAway[x.key] ?? 0) + (want - have);
      stock.set(x.key, have - sold);
      if (sold) { const m = sealedSales.get(d) ?? new Map(); m.set(x.key, sold); sealedSales.set(d, m); }
    }
    // Friday breaks: three streamed breaks, each opening one box of the fullest recent hobby product.
    if (weekdayOf(d) === 4 && open(d)) {
      const list: Array<{ product: ReleaseStory; hour: number; spots: number; spotPrice: number }> = [];
      for (const hour of [18, 19, 20]) {
        const candidates = released.filter((x) => x.format === "hobby" && x.release <= d && daysBetween(x.release, d) <= 70 && (stock.get(x.key) ?? 0) > 0);
        if (!candidates.length) continue;
        const p = candidates.sort((a, b) => (stock.get(b.key)! - stock.get(a.key)!) || a.key.localeCompare(b.key))[0]!;
        stock.set(p.key, stock.get(p.key)! - 1);
        const spots = 8 + r.int(0, 4);
        list.push({ product: p, hour, spots, spotPrice: Math.round((productMarket(p, d) * 1.3) / spots / 500) * 500 });
        const prev = sealedMoves.find((m) => m.product_key === p.key && m.moved_on === d && m.kind === "broken");
        if (prev) prev.boxes += 1; else sealedMoves.push({ product_key: p.key, moved_on: d, kind: "broken", boxes: 1, note: "Friday live break" });
      }
      breaks.set(d, list);
    }
  }

  // ---------------------------------------------------------------- singles
  const singles: CardExtras["singles"] = [];
  const subjectFor = (d: string) => {
    const m = Number(d.slice(5, 7));
    return r.weighted(PLAYERS.map((p) => {
      let w = p.weight;
      if (p.sport === "Football" && (m < 8)) w *= 0.5;
      if (p.sport === "Basketball" && m >= 7 && m <= 9) w *= 0.6;
      if (p.key === "cole-brennan" && d >= "2026-09-01" && d < "2026-10-19") w *= 2.2;
      return [p, w] as const;
    }));
  };
  const addCard = (acquired: string, via: CardExtras["singles"][number]["acquired_via"]) => {
    const id = stableUuid(businessId, "single", String(singles.length));
    let grade = r.weighted(GRADES.map(([g, , w]) => [g, w] as const));
    let p: (typeof PLAYERS)[number] | null = null;
    let set = "", year = 2026;
    if (r.chance(0.72)) {
      for (let tries = 0; tries < 6 && !p; tries++) {
        const cand = subjectFor(acquired);
        const out = SETS[cand.sport]!.filter((x) => SET_RELEASE(x) <= acquired);
        if (out.length) { p = cand; set = r.pick(out); year = 2026; }
        else if (!ROOKIES.has(cand.key)) { p = cand; set = r.pick(SETS[cand.sport]!); year = 2025; }
      }
    }
    if (p) {
      const v = r.weighted(VARIANTS.map((x, i) => [x, [30, 24, 20, 12, 6, 3][i]!] as const));
      if (v[1] >= 6 && r.chance(0.8)) grade = "Raw"; // numbered and autographed cards are mostly sold raw
      const gradeMult = GRADES.find(([g]) => g === grade)![1];
      // A small shop keeps few cards over about $1,200 at today's price.
      const mult = Math.min(Math.round((v[1] + r.next() * (v[2] - v[1])) * gradeMult * 1000) / 1000, Math.round((120000 / playerPrice(p.key, acquired)) * 1000) / 1000);
      const market = playerPrice(p.key, acquired) * mult;
      const list = ninetyNine(market * (1.05 + r.next() * 0.15));
      singles.push({
        id, title: `${year} ${set} ${p.name} ${v[0]}${grade === "Raw" ? "" : ` ${grade}`}`, subject_key: p.key, set_name: set, grade, value_multiple: mult,
        acquired_on: acquired, acquired_via: via, cost_cents: Math.round(market * (via === "buy" ? 0.55 : 0.35)), list_price_cents: list, priced_on: acquired,
        sold_line_id: null, sold_on: null, sold_cents: null,
      });
    } else {
      const gradeMult = GRADES.find(([g]) => g === grade)![1];
      const name = r.pick(OTHER_PLAYERS);
      const year = r.pick([1989, 1993, 1997, 2003, 2011, 2018, 2021, 2024, 2025]);
      const sport = r.pick(["Football", "Baseball", "Basketball"] as const);
      const value = Math.round((300 + r.next() ** 2 * 6000) * gradeMult);
      // Most older cards drift down slowly; the multiple stores the start value, the slope is in the key.
      singles.push({
        id, title: `${year} ${r.pick(SETS[sport]!)} ${name}${grade === "Raw" ? "" : ` ${grade}`}`, subject_key: null, set_name: `${year} ${sport}`, grade, value_multiple: value / 100,
        acquired_on: acquired, acquired_via: via, cost_cents: Math.round(value * (via === "buy" ? 0.5 : 0.35)), list_price_cents: ninetyNine(value * (1.08 + r.next() * 0.12)), priced_on: acquired,
        sold_line_id: null, sold_on: null, sold_cents: null,
      });
    }
  };
  for (let i = 0; i < 680; i++) addCard(addDays("2026-01-05", r.int(0, 146)), r.chance(0.6) ? "buy" : "pack");
  const otherDrift = (c: CardExtras["singles"][number]) => {
    const k = Number.parseInt(c.id.slice(0, 6), 16) / 0xffffff; // 0..1 per card
    return -0.022 + k * 0.026; // -2.2% to +0.4% a week
  };
  /** Market value of a single on a date. Exported logic lives in the engine; this is the generator's copy. */
  const marketOf = (c: CardExtras["singles"][number], d: string) => c.subject_key
    ? playerPrice(c.subject_key, d) * c.value_multiple
    : c.value_multiple * 100 * Math.max(0.3, 1 + otherDrift(c) * (daysBetween(c.acquired_on, d) / 7));

  const singleSales = new Map<string, Array<{ card: CardExtras["singles"][number]; price: number }>>();
  const meanHour = 3.3;
  for (const d of dates) {
    if (!open(d)) continue;
    // New stock: weekend collection buys, cards pulled from boxes opened for packs, break leftovers on Saturdays.
    const wd = weekdayOf(d);
    const buys = wd >= 5 ? r.poisson(9) : r.poisson(1.5);
    for (let k = 0; k < buys; k++) addCard(d, "buy");
    for (let k = 0; k < r.poisson(2.4); k++) addCard(d, "pack");
    if (wd === 5) for (let k = 0; k < r.poisson(3); k++) addCard(d, "break");
    const traffic = hoursOf(d).reduce((s, h) => s + plannedHour(d, h), 0) / (meanHour * hoursOf(d).length);
    for (const c of singles) {
      if (c.sold_on || c.acquired_on >= d) continue;
      const ratio = marketOf(c, d) / c.list_price_cents;
      const base = c.grade === "Raw" ? 0.0062 : 0.0042;
      const p = base * traffic * Math.min(8, Math.max(0.03, ratio ** 3));
      if (!r.chance(p)) continue;
      const price = c.grade === "Raw" ? c.list_price_cents : Math.round(c.list_price_cents * (r.chance(0.4) ? 0.95 : 1));
      c.sold_on = d; c.sold_cents = price;
      const list = singleSales.get(d) ?? [];
      list.push({ card: c, price });
      singleSales.set(d, list);
    }
  }

  // ---------------------------------------------------------------- orders
  const orders: GenOrder[] = [];
  const lines: GenLine[] = [];
  const orderDay = new Map<string, string>(); // order id -> local date
  let seq = 0;
  const newOrder = (d: string, hour: number, minute: number, customer: GenCustomer | null) => {
    const ext = `sq-ord-${++seq}`;
    const o: GenOrder = { id: stableUuid(businessId, "order", ext), external_id: ext, state: "completed", closed_at: zonedTime(d, hour, Math.min(59, minute), CARDS_TZ), customer_id: customer?.id ?? null, tax_cents: 0, tip_cents: 0 };
    orders.push(o);
    orderDay.set(o.id, d);
    return { o, lines: [] as GenLine[] };
  };
  const addLine = (e: { o: GenOrder; lines: GenLine[] }, item: string, name: string, category: string, price: number, qty = 1) => {
    const l: GenLine = {
      id: stableUuid(e.o.id, "line", String(e.lines.length)), order_id: e.o.id, external_uid: `${e.o.external_id}-${e.lines.length}`, catalog_item_id: item,
      name_at_sale: name, category_at_sale: category, quantity: qty, base_price_cents: price, gross_cents: price * qty, discount_cents: 0, discount_name: null, net_cents: price * qty,
    };
    e.lines.push(l);
    lines.push(l);
    return l;
  };
  const supplyLine = (e: { o: GenOrder; lines: GenLine[] }) => {
    const ext = r.weighted([["penny-sleeves", 30], ["toploaders", 34], ["one-touch", 22], ["team-bags", 10], ["binder", 4]] as const);
    const it = SHOP_ITEMS.find((x) => x.ext === ext)!;
    addLine(e, itemId(ext), it.name, "Supplies", it.price, ext === "one-touch" ? r.int(1, 4) : ext === "toploaders" ? r.int(1, 2) : 1);
  };

  for (const d of dates) {
    if (!open(d)) continue;
    const hours = hoursOf(d);
    const day: Array<{ o: GenOrder; lines: GenLine[]; hour: number }> = [];
    // Regulars, by hour.
    const regs = new Map<number, GenCustomer[]>();
    for (const reg of regulars) {
      if (reg.stopAfter && d > reg.stopAfter) continue;
      const fri = weekdayOf(d) === 4 && reg.friday ? 1.6 : 1;
      if (!r.chance((reg.perWeek / 6.5) * fri)) continue;
      const h = r.pick(hours.filter((x) => x >= 15 || weekdayOf(d) >= 5) .length ? hours.filter((x) => x >= 15 || weekdayOf(d) >= 5) : hours);
      regs.set(h, [...(regs.get(h) ?? []), reg.c]);
    }
    // 1. Walk-ins: packs, supplies, grading.
    for (const h of hours) {
      const here = regs.get(h) ?? [];
      const n = Math.max(here.length, r.poisson(plannedHour(d, h)));
      const who: Array<GenCustomer | null> = [...here];
      while (who.length < n) who.push(walkIn());
      who.forEach((c, k) => {
        const e = newOrder(d, h, Math.floor(((k + r.next()) / who.length) * 60), c);
        if (r.chance(0.26)) addLine(e, itemId("packs"), "Hobby pack", "Packs", 1200, r.int(1, 2));
        if (r.chance(0.16)) addLine(e, itemId("retail-pack"), "Retail pack", "Packs", 599, r.int(1, 3));
        if (r.chance(0.4)) supplyLine(e);
        if (r.chance(0.02)) addLine(e, itemId("grading"), "Grading submission, per card", "Services", 3000, r.int(1, 5));
        day.push({ ...e, hour: h });
      });
    }
    // 2. Sealed boxes: preorder pickups at open on release day, then spread through the day.
    for (const [key, boxes] of sealedSales.get(d) ?? []) {
      const x = released.find((y) => y.key === key)!;
      const item = itemId(`box-${key}`);
      const name = catName.get(item)!.name;
      let left = boxes;
      while (left > 0) {
        const qty = left >= 2 && r.chance(0.2) ? 2 : 1;
        const h = d === x.release && r.chance(0.5) ? hours[0]! : r.pick(hours);
        const regular = r.chance(0.35) ? r.pick(regulars.filter((g) => !g.stopAfter || d <= g.stopAfter)).c : walkIn();
        const e = newOrder(d, h, r.int(0, 59), regular);
        addLine(e, item, name, "Sealed", x.list!, qty);
        if (r.chance(0.2)) supplyLine(e);
        day.push({ ...e, hour: h });
        left -= qty;
      }
    }
    // 3. Friday breaks: each spot is its own order, mostly from viewers online.
    for (const b of breaks.get(d) ?? []) {
      for (let s = 0; s < b.spots; s++) {
        const c = r.chance(0.3) ? r.pick(regulars.filter((g) => g.friday && (!g.stopAfter || d <= g.stopAfter))).c : walkIn();
        const e = newOrder(d, b.hour, Math.floor((s / b.spots) * 50), c);
        addLine(e, itemId("break-spot"), `Break spot: ${b.product.name.replace(/ Hobby$/, "")}`, "Breaks", b.spotPrice);
        day.push({ ...e, hour: b.hour });
      }
    }
    // 4. Singles sold today: added to a walk-in order in the afternoon, or their own order.
    for (const s of singleSales.get(d) ?? []) {
      const afternoon = day.filter((x) => x.lines.length && x.lines[0]!.category_at_sale !== "Breaks" && x.hour >= hours[Math.floor(hours.length / 3)]!);
      const e = afternoon.length && r.chance(0.45) ? r.pick(afternoon) : (() => { const h = r.pick(hours); const n = newOrder(d, h, r.int(0, 59), walkIn()); const x = { ...n, hour: h }; day.push(x); return x; })();
      const graded = s.card.grade !== "Raw";
      const line = addLine(e, itemId(graded ? "graded" : "singles"), s.card.title, graded ? "Graded" : "Singles", s.price);
      s.card.sold_line_id = line.id;
    }
    for (const e of day) {
      if (!e.lines.length) addLine(e, itemId("packs"), "Hobby pack", "Packs", 1200);
      const net = e.lines.reduce((s, l) => s + l.net_cents, 0);
      e.o.tax_cents = Math.round((net * TAX_BPS) / 10000);
      if (r.chance(0.003)) e.o.state = "canceled";
    }
  }
  // A canceled order cannot carry a sold card or a box: the simulation already took them off the shelf.
  const canceled = new Set(orders.filter((o) => o.state === "canceled").map((o) => o.id));
  for (const l of lines) if (canceled.has(l.order_id) && (l.category_at_sale === "Singles" || l.category_at_sale === "Graded" || l.category_at_sale === "Sealed")) {
    const o = orders.find((x) => x.id === l.order_id)!;
    o.state = "completed";
  }

  // ---------------------------------------------------------------- shifts
  const team = CARD_TEAM.map((t) => ({ id: stableUuid(businessId, "team", t.ext), external_id: `sq-${t.ext}`, display_name: t.name }));
  const shifts: GenShift[] = [];
  for (const d of dates) {
    if (!open(d)) continue;
    const wd = weekdayOf(d);
    const staff = new Map<number, number>();
    for (const h of hoursOf(d)) {
      let n = Math.max(1, Math.ceil((0.9 * plannedHour(d, h) * 4000) / CARDS_SALES_PER_LABOR_HOUR_CENTS));
      if (CARDS_OVERSTAFF.weekdays.includes(wd) && h >= CARDS_OVERSTAFF.fromHour && h < CARDS_OVERSTAFF.toHour) n = CARDS_OVERSTAFF.staff;
      if (wd === 4 && h >= 18) n = Math.max(n, 2); // the break host plus the counter
      staff.set(h, n);
    }
    const hs = hoursOf(d);
    const max = Math.max(...staff.values());
    for (let level = 1; level <= max; level++) {
      let start: number | null = null;
      const close = (end: number) => {
        if (start === null) return;
        const m = level === 2 && wd === 4 && start >= 18 ? CARD_TEAM[4]! : CARD_TEAM[(level - 1 + wd) % 4]!;
        const ext = `sq-shift-${d}-${level}-${start}`;
        shifts.push({ id: stableUuid(businessId, "shift", ext), team_member_id: stableUuid(businessId, "team", m.ext), external_id: ext,
          start_at: zonedTime(d, start, 0, CARDS_TZ), end_at: zonedTime(d, end, 0, CARDS_TZ), hourly_wage_cents: m.wage });
        start = null;
      };
      for (const h of hs) { if ((staff.get(h) ?? 0) >= level) start ??= h; else close(h); }
      close(hs.at(-1)! + 1);
    }
  }

  // ---------------------------------------------------------------- invoices
  const csv = (rows: Array<Array<string | number>>) => rows.map((row) => row.map((v) => (/[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(",")).join("\n") + "\n";
  const money = (c: number) => (c / 100).toFixed(2);
  const invoices: InvoiceFile[] = [];
  const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
  for (const month of months) {
    const rows: Array<Array<string | number>> = [["Invoice", "Ship Date", "Item #", "Description", "Qty", "UOM", "Boxes/Case", "Box Size", "Box UOM", "Extended"]];
    for (const x of released.filter((y) => y.release.startsWith(month))) {
      const shipped = addDays(x.release, -2);
      rows.push([`GLH-${shipped.replace(/-/g, "")}`, shipped, `GLH-${x.key.toUpperCase().slice(0, 14)}`, `${x.name} Case, ${x.perCase} boxes`, x.taken!, "CS", x.perCase, 1, "each", money(x.taken! * x.perCase * x.boxCost)]);
    }
    if (rows.length > 1) invoices.push({ supplier: DISTRIBUTOR, fileName: `great-lakes-hobby-${month}.csv`, text: csv(rows), map: {
      invoiceNumber: "Invoice", invoiceDate: "Ship Date", sku: "Item #", description: "Description", quantity: "Qty", unit: "UOM",
      packCount: "Boxes/Case", packSize: "Box Size", packUnit: "Box UOM", lineTotal: "Extended" } });
  }
  // Keystone Card Supply: a weekly restock sized to last week's supply sales.
  const salesByWeek = new Map<string, Map<string, number>>();
  for (const l of lines) {
    if (l.category_at_sale !== "Supplies") continue;
    const day = orderDay.get(l.order_id)!;
    const monday = addDays(day, -weekdayOf(day));
    const m = salesByWeek.get(monday) ?? new Map<string, number>();
    m.set(l.catalog_item_id, (m.get(l.catalog_item_id) ?? 0) + l.quantity);
    salesByWeek.set(monday, m);
  }
  for (const month of months) {
    const rows: Array<Array<string | number>> = [["invoice_number", "invoice_date", "sku", "description", "qty", "uom", "pack", "size", "size_unit", "amount"]];
    for (const d of dates.filter((x) => x.startsWith(month) && weekdayOf(x) === 0)) {
      const last = salesByWeek.get(addDays(d, -7)) ?? salesByWeek.get(d) ?? new Map<string, number>();
      const need = (ext: string, per: number) => Math.max(1, Math.ceil(((last.get(itemId(ext)) ?? 0) * 1.05) / per));
      const tl = need("toploaders", TOPLOADER.packs);
      const tlPrice = d >= TOPLOADER.changeDate ? TOPLOADER.priceAfter : TOPLOADER.priceBefore;
      const inv = `KCS-${d.replace(/-/g, "")}`;
      rows.push([inv, d, TOPLOADER.sku, "Toploaders 3x4, 25 ct packs", tl, "CS", TOPLOADER.packs, TOPLOADER.perPack, "each", money(tl * tlPrice)]);
      const ot = need("one-touch", 25);
      rows.push([inv, d, "KCS-MH35", "Magnetic holders 35pt", ot, "CS", 25, 1, "each", money(ot * 2750)]);
      const ps = need("penny-sleeves", 20);
      rows.push([inv, d, "KCS-PS100", "Penny sleeves, 100 ct packs", ps, "CS", 20, 100, "each", money(ps * 1100)]);
      rows.push([inv, d, "KCS-TB100", "Team bags, 100 ct packs", 1, "CS", 10, 100, "each", money(1450)]);
    }
    invoices.push({ supplier: SUPPLY_VENDOR, fileName: `keystone-supply-${month}.csv`, text: csv(rows), map: {
      invoiceNumber: "invoice_number", invoiceDate: "invoice_date", sku: "sku", description: "description", quantity: "qty",
      unit: "uom", packCount: "pack", packSize: "size", packUnit: "size_unit", lineTotal: "amount" } });
  }
  const mappings: GenMapping[] = [
    { supplier: SUPPLY_VENDOR, supplier_sku: TOPLOADER.sku, kind: "ingredient", item_ext: "toploaders", usage_milli: TOPLOADER.perPack * 1000, usage_unit: "each", perishable: false },
    { supplier: SUPPLY_VENDOR, supplier_sku: "KCS-MH35", kind: "ingredient", item_ext: "one-touch", usage_milli: 1000, usage_unit: "each", perishable: false },
    { supplier: SUPPLY_VENDOR, supplier_sku: "KCS-PS100", kind: "ingredient", item_ext: "penny-sleeves", usage_milli: 100_000, usage_unit: "each", perishable: false },
    ...released.map((x) => ({ supplier: DISTRIBUTOR, supplier_sku: `GLH-${x.key.toUpperCase().slice(0, 14)}`, kind: "finished_good" as const, item_ext: `box-${x.key}`, usage_milli: null, usage_unit: null, perishable: false })),
  ];

  // ---------------------------------------------------------------- market history
  const marketPrices: CardExtras["marketPrices"] = [];
  for (let d = SEED_START; addDays(d, 6) < DEMO_TODAY; d = addDays(d, 7)) {
    const sunday = addDays(d, 6);
    for (const p of PLAYERS) marketPrices.push({ subject_kind: "player", subject_key: p.key, on_date: sunday, price_cents: playerPrice(p.key, sunday), sales: 20 + r.int(0, 60) });
    for (const x of RELEASES) {
      const first = x.market[0]![0];
      if (daysBetween(x.release, sunday) < first) continue;
      marketPrices.push({ subject_kind: "product", subject_key: x.key, on_date: sunday, price_cents: productMarket(x, sunday), sales: 5 + r.int(0, 30) });
    }
  }
  // Release-day and presale points, so the line starts where the product does.
  for (const x of RELEASES) {
    for (const [off] of x.market) {
      const day = addDays(x.release, off);
      if (day > addDays(DEMO_TODAY, -1) || marketPrices.some((m) => m.subject_key === x.key && m.on_date === day)) continue;
      marketPrices.push({ subject_kind: "product", subject_key: x.key, on_date: day, price_cents: productMarket(x, day), sales: 8 + r.int(0, 20) });
    }
  }

  return {
    business: { id: businessId, name: CARDS_NAME, timezone: CARDS_TZ, settings: {
      kind: "collectibles", salesPerLaborHourCents: CARDS_SALES_PER_LABOR_HOUR_CENTS, wasteAllowance: 0.15, wasteFlag: 0.25, lat: CARDS_LOCATION.lat, lng: CARDS_LOCATION.lng } },
    location: { id: locationId, external_id: "sq-loc-dugout", name: "Lake Street" },
    catalog, customers, orders, lines, refunds: [], team, shifts, invoices, mappings,
    earlierWinback: null,
    winbackTemplate: "Hi {first}, it has been a while at Dugout. New releases are in this week and we set one aside for regulars. Reply STOP to opt out.",
    weather: sampleWeather(seed),
    events: [
      ...RELEASES.map((x) => ({ kind: "drop" as const, title: `${x.name.replace(/ Hobby$| Blaster$| Mega Box$/, "")} release`, starts_on: x.release, ends_on: x.release })),
      { kind: "event" as const, title: "Holiday trade night", starts_on: "2026-12-04", ends_on: "2026-12-04" },
    ],
    facts: { lapsedCustomerIds: regulars.filter((x) => x.c.role === "lapsed").map((x) => x.c.id), lateRefund: null },
    cards: {
      subjects: PLAYERS.map((p) => ({ key: p.key, name: p.name, sport: p.sport, team: p.team, detail: p.detail })),
      marketEvents: PLAYERS.flatMap((p) => p.news.map(([on_date, title]) => ({ subject_key: p.key, on_date, title }))),
      marketPrices,
      products: RELEASES.map((x) => ({
        key: x.key, name: x.name, sport: x.sport, maker: x.maker, format: x.format, tier: x.tier, release_on: x.release, headliner_key: x.headliner,
        boxes_per_case: x.perCase, box_cost_cents: x.boxCost, list_price_cents: x.list, offered_cases: x.offered, taken_cases: x.taken, preorders: x.preorders,
        item_ext: x.taken !== null ? `box-${x.key}` : null, supplier: x.supplier,
      })),
      sealedMoves, singles, turnedAway,
    },
  };
}
