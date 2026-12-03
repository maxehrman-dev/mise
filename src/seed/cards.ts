// Dugout Cards & Collectibles: the second sample business, a sports card shop.
// Every player, product, maker and distributor here is invented. The market
// moves follow how the hobby behaves (rookies spike on a breakout game, an
// injury halves a price in a week, mid-tier sealed product drifts under its
// release price, premium product with a hot rookie climbs, baseball cools in
// the off-season), but no number here is a real price for a real card.
//
// Like Corner Table Café, every planted problem is a named constant so tests
// and docs can point at it. The demo clock is the same: Monday, November 30,
// 2026, 8:00 am Chicago time.

export const CARDS_NAME = "Dugout Cards & Collectibles";
export const CARDS_TZ = "America/Chicago";
export const CARDS_SEED = 20261201;
export const CARDS_LOCATION = { lat: 41.8858, lng: -87.7845 }; // a fictional shop west of Chicago
export const CARDS_CLOSED = new Set(["2026-07-04", "2026-11-26"]);
export const CARDS_SALES_PER_LABOR_HOUR_CENTS = 25000;

// Open hours by weekday (Mon=0): expected walk-in orders per hour before season and drops.
export const HOURS: Record<number, Record<number, number>> = {
  0: { 12: 1.6, 13: 1.8, 14: 1.8, 15: 2.4, 16: 2.8, 17: 2.2 },
  1: { 11: 1.9, 12: 2.3, 13: 2.2, 14: 2.1, 15: 3.3, 16: 3.9, 17: 3.6, 18: 2.6 },
  2: { 11: 1.9, 12: 2.3, 13: 2.2, 14: 2.1, 15: 3.3, 16: 3.9, 17: 3.6, 18: 2.6 },
  3: { 11: 2.0, 12: 2.4, 13: 2.3, 14: 2.3, 15: 3.5, 16: 4.1, 17: 3.9, 18: 3.0 },
  4: { 11: 2.2, 12: 2.7, 13: 2.6, 14: 2.6, 15: 3.8, 16: 4.6, 17: 4.4, 18: 3.0, 19: 2.8, 20: 2.2, 21: 1.4 },
  5: { 10: 3.6, 11: 5.4, 12: 6.4, 13: 6.6, 14: 6.0, 15: 5.6, 16: 4.6, 17: 3.6, 18: 2.2 },
  6: { 11: 3.2, 12: 4.2, 13: 4.6, 14: 4.2, 15: 3.2, 16: 2.2 },
};

/** Sports seasons move walk-in traffic: a summer lull, football in the fall, the holidays. */
export function seasonFactor(date: string): number {
  const m = Number(date.slice(5, 7));
  const base = { 6: 0.95, 7: 0.88, 8: 0.94, 9: 1.05, 10: 1.08, 11: 1.12, 12: 1.2 }[m] ?? 1;
  if (date === "2026-11-27") return base * 1.55; // Black Friday
  if (date === "2026-11-28") return base * 1.85; // Small Business Saturday
  return base;
}

// ---------------------------------------------------------------------------- players
// Price of each player's reference card (base rookie or base card, raw), as keyframes.
// Between keyframes the price moves in a straight line, plus a little weekly noise.

export interface PlayerStory {
  key: string; name: string; sport: "Football" | "Baseball" | "Basketball"; team: string; detail: string;
  keys: Array<[string, number]>; // [date, cents]
  news: Array<[string, string]>; // [date, what happened]
  weight: number; // share of singles inventory
}

export const PLAYERS: PlayerStory[] = [
  {
    key: "cole-brennan", name: "Cole Brennan", sport: "Football", team: "Chicago", detail: "Rookie quarterback", weight: 7,
    keys: [["2026-06-01", 1800], ["2026-09-12", 2000], ["2026-10-03", 2800], ["2026-10-17", 3000], ["2026-10-19", 6400], ["2026-10-26", 7100], ["2026-11-02", 8200], ["2026-11-09", 8500], ["2026-11-16", 7800], ["2026-11-23", 6900], ["2026-11-29", 7400]],
    news: [["2026-09-13", "First snaps as the backup"], ["2026-10-04", "Named the starter"], ["2026-10-18", "4 touchdowns against Detroit"], ["2026-11-01", "Comeback win on Sunday night"], ["2026-11-22", "3 interceptions in a loss"]],
  },
  {
    key: "marcus-hale", name: "Marcus Hale", sport: "Football", team: "Dallas", detail: "Running back, MVP talk", weight: 4,
    keys: [["2026-06-01", 4000], ["2026-09-15", 4400], ["2026-10-20", 5200], ["2026-11-14", 5400], ["2026-11-16", 3300], ["2026-11-22", 2700], ["2026-11-29", 2500]],
    news: [["2026-10-18", "Third straight 150-yard game"], ["2026-11-15", "Torn ACL, out for the season"]],
  },
  {
    key: "dante-okafor", name: "Dante Okafor", sport: "Football", team: "Denver", detail: "Rookie receiver, the headliner of Gridiron Prestige", weight: 5,
    keys: [["2026-06-01", 2600], ["2026-08-25", 3000], ["2026-09-27", 3100], ["2026-10-11", 2200], ["2026-11-01", 1700], ["2026-11-29", 1400]],
    news: [["2026-09-27", "Two catches in four games"], ["2026-10-25", "Moved to third on the depth chart"]],
  },
  {
    key: "eli-navarro", name: "Eli Navarro", sport: "Football", team: "Kansas City", detail: "Receiver on a playoff team", weight: 3,
    keys: [["2026-06-01", 1200], ["2026-11-08", 1300], ["2026-11-22", 1650], ["2026-11-29", 1750]],
    news: [["2026-11-15", "Two touchdowns as the team clinches the division lead"]],
  },
  {
    key: "rafael-ortega", name: "Rafael Ortega", sport: "Baseball", team: "Phoenix", detail: "Top shortstop prospect", weight: 5,
    keys: [["2026-06-01", 2200], ["2026-08-19", 2500], ["2026-08-21", 4800], ["2026-09-30", 6100], ["2026-10-15", 5200], ["2026-11-29", 4500]],
    news: [["2026-08-20", "Called up to the majors"], ["2026-09-30", "Hit .340 in September"], ["2026-10-04", "Season over; no playoffs"]],
  },
  {
    key: "kenji-sato", name: "Kenji Sato", sport: "Baseball", team: "Seattle", detail: "Starting pitcher", weight: 3,
    keys: [["2026-06-01", 2500], ["2026-09-30", 2700], ["2026-10-12", 3300], ["2026-11-29", 3100]],
    news: [["2026-10-11", "Postseason shutout"]],
  },
  {
    key: "jalen-price", name: "Jalen Price", sport: "Basketball", team: "Memphis", detail: "No. 1 draft pick, headliner of Hardwood Select", weight: 6,
    keys: [["2026-06-01", 4800], ["2026-06-26", 5500], ["2026-10-19", 6200], ["2026-11-02", 5200], ["2026-11-16", 4500], ["2026-11-29", 4100]],
    news: [["2026-06-25", "Drafted first overall"], ["2026-10-20", "Season opener"], ["2026-11-16", "11 points a game on 31% shooting so far"]],
  },
  {
    key: "theo-marsh", name: "Theo Marsh", sport: "Basketball", team: "Boston", detail: "Second-year guard", weight: 3,
    keys: [["2026-06-01", 3000], ["2026-10-25", 3100], ["2026-11-09", 4200], ["2026-11-29", 4400]],
    news: [["2026-11-09", "Player of the Week"]],
  },
];

// ---------------------------------------------------------------------------- releases
// Sealed product. Demand: boxes a day on release day (preorders included), how fast
// it fades, and the steady tail. The market keyframes are days after release.

export interface ReleaseStory {
  key: string; name: string; sport: "Football" | "Baseball" | "Basketball"; maker: string;
  format: "hobby" | "blaster" | "mega"; tier: "premium" | "mid" | "base";
  release: string; headliner: string | null; perCase: number; boxCost: number; list: number | null;
  offered: number; taken: number | null; preorders: number;
  demand: { day0: number; halfLife: number; tail: number };
  market: Array<[number, number]>;
  supplier: string;
}

export const DISTRIBUTOR = "Great Lakes Hobby Distribution";
export const SUPPLY_VENDOR = "Keystone Card Supply";

export const RELEASES: ReleaseStory[] = [
  { key: "diamond-flagship-s2", name: "Diamond Flagship Baseball Series 2 Hobby", sport: "Baseball", maker: "Diamond", format: "hobby", tier: "base", release: "2026-06-10", headliner: null,
    perCase: 12, boxCost: 7800, list: 9999, offered: 5, taken: 4, preorders: 3, demand: { day0: 8, halfLife: 3, tail: 0.3 }, market: [[0, 10500], [14, 9900], [42, 9000], [140, 8600]], supplier: DISTRIBUTOR },
  { key: "diamond-chrome-bb", name: "Diamond Chrome Baseball Hobby", sport: "Baseball", maker: "Diamond", format: "hobby", tier: "premium", release: "2026-06-24", headliner: null,
    perCase: 12, boxCost: 19500, list: 24999, offered: 3, taken: 3, preorders: 9, demand: { day0: 13, halfLife: 2, tail: 1 }, market: [[0, 26500], [7, 27000], [42, 25200], [150, 24500]], supplier: DISTRIBUTOR },
  { key: "hardwood-prestige-25", name: "Hardwood Prestige Basketball Hobby", sport: "Basketball", maker: "Hardwood", format: "hobby", tier: "mid", release: "2026-07-22", headliner: null,
    perCase: 12, boxCost: 11000, list: 13999, offered: 4, taken: 3, preorders: 2, demand: { day0: 6, halfLife: 3, tail: 0.1 }, market: [[0, 14500], [14, 12800], [42, 10900], [120, 10400]], supplier: DISTRIBUTOR },
  { key: "diamond-prospects", name: "Diamond Prospects Baseball Hobby", sport: "Baseball", maker: "Diamond", format: "hobby", tier: "mid", release: "2026-08-12", headliner: "rafael-ortega",
    perCase: 12, boxCost: 12000, list: 15999, offered: 4, taken: 4, preorders: 5, demand: { day0: 9, halfLife: 4, tail: 0.5 }, market: [[0, 15900], [8, 17500], [21, 21000], [40, 20500], [90, 19000], [110, 18200]], supplier: DISTRIBUTOR },
  { key: "gridiron-flagship", name: "Gridiron Flagship Football Hobby", sport: "Football", maker: "Gridiron", format: "hobby", tier: "base", release: "2026-09-02", headliner: "cole-brennan",
    perCase: 12, boxCost: 9000, list: 11999, offered: 6, taken: 6, preorders: 6, demand: { day0: 12, halfLife: 3, tail: 0.15 }, market: [[0, 12500], [14, 11500], [42, 10400], [88, 9900]], supplier: DISTRIBUTOR },
  { key: "gridiron-prestige", name: "Gridiron Prestige Football Hobby", sport: "Football", maker: "Gridiron", format: "hobby", tier: "mid", release: "2026-09-30", headliner: "dante-okafor",
    perCase: 12, boxCost: 10500, list: 13999, offered: 10, taken: 10, preorders: 8, demand: { day0: 9, halfLife: 3, tail: 0.25 }, market: [[0, 14900], [7, 13800], [21, 11200], [42, 9500], [61, 8900]], supplier: DISTRIBUTOR },
  { key: "hardwood-flagship", name: "Hardwood Flagship Basketball Hobby", sport: "Basketball", maker: "Hardwood", format: "hobby", tier: "base", release: "2026-10-21", headliner: "jalen-price",
    perCase: 12, boxCost: 8500, list: 10999, offered: 5, taken: 5, preorders: 4, demand: { day0: 10, halfLife: 2.5, tail: 0.2 }, market: [[0, 11500], [14, 10400], [28, 9600], [40, 9200]], supplier: DISTRIBUTOR },
  { key: "apex-chrome-fb", name: "Apex Chrome Football Hobby", sport: "Football", maker: "Apex", format: "hobby", tier: "premium", release: "2026-11-04", headliner: "cole-brennan",
    perCase: 12, boxCost: 24000, list: 32499, offered: 4, taken: 4, preorders: 30, demand: { day0: 30, halfLife: 1.2, tail: 1 }, market: [[0, 33000], [4, 39500], [14, 42000], [26, 41000]], supplier: DISTRIBUTOR },
  { key: "diamond-holiday", name: "Diamond Holiday Baseball Blaster", sport: "Baseball", maker: "Diamond", format: "blaster", tier: "base", release: "2026-11-18", headliner: null,
    perCase: 20, boxCost: 2200, list: 3499, offered: 10, taken: 10, preorders: 0, demand: { day0: 14, halfLife: 6, tail: 3 }, market: [[0, 3499], [12, 3499]], supplier: DISTRIBUTOR },
  // Coming up. "taken" is null until the owner decides.
  { key: "hardwood-select", name: "Hardwood Select Basketball Hobby", sport: "Basketball", maker: "Hardwood", format: "hobby", tier: "mid", release: "2026-12-02", headliner: "jalen-price",
    perCase: 12, boxCost: 15500, list: null, offered: 6, taken: null, preorders: 7, demand: { day0: 0, halfLife: 1, tail: 0 }, market: [[-14, 20500], [-2, 18900]], supplier: DISTRIBUTOR },
  { key: "gridiron-obsidian", name: "Gridiron Obsidian Football Hobby", sport: "Football", maker: "Gridiron", format: "hobby", tier: "premium", release: "2026-12-09", headliner: "cole-brennan",
    perCase: 12, boxCost: 31000, list: null, offered: 3, taken: null, preorders: 41, demand: { day0: 0, halfLife: 1, tail: 0 }, market: [[-21, 41000], [-9, 46000]], supplier: DISTRIBUTOR },
  { key: "gridiron-holiday-mega", name: "Gridiron Holiday Football Mega Box", sport: "Football", maker: "Gridiron", format: "mega", tier: "base", release: "2026-12-16", headliner: null,
    perCase: 10, boxCost: 3400, list: null, offered: 8, taken: null, preorders: 0, demand: { day0: 0, halfLife: 1, tail: 0 }, market: [[-18, 4999]], supplier: DISTRIBUTOR },
  { key: "diamond-prospects-draft", name: "Diamond Prospects Draft Baseball Hobby", sport: "Baseball", maker: "Diamond", format: "hobby", tier: "mid", release: "2027-01-13", headliner: "rafael-ortega",
    perCase: 12, boxCost: 13500, list: null, offered: 4, taken: null, preorders: 12, demand: { day0: 0, halfLife: 1, tail: 0 }, market: [[-44, 17500]], supplier: DISTRIBUTOR },
];

// Planted problem 1: the case still carries September tags on players who broke out.
// Planted problem 2: Gridiron Prestige was over-ordered (10 cases); the market fell under cost.
export const OVERBOUGHT = "gridiron-prestige";
// Planted problem 3: Apex Chrome sold out in days; the shop took 4 of 4 cases and turned buyers away.
export const SOLD_OUT_FAST = "apex-chrome-fb";
// Planted problem 4: Tuesdays and Wednesdays 11 am to 3 pm, two on where one covers it.
export const CARDS_OVERSTAFF = { weekdays: [1, 2], fromHour: 11, toHour: 15, staff: 2 };
// Planted problem 5: Keystone raised toploader packs 29% on September 1; the shelf price stayed $5.99.
export const TOPLOADER = { sku: "KCS-TL25", priceBefore: 4800, priceAfter: 6200, changeDate: "2026-09-01", packs: 20, perPack: 25, retail: 599 };
// Planted problem 6: 11 weekly regulars stopped coming in mid October.
export const CARDS_LAPSED = 11;

export const CARD_TEAM = [
  { ext: "tm-tyler", name: "Tyler B.", wage: 1700 },
  { ext: "tm-ashley", name: "Ashley R.", wage: 1650 },
  { ext: "tm-devon", name: "Devon K.", wage: 1600 },
  { ext: "tm-sara", name: "Sara L.", wage: 1650 },
  { ext: "tm-chris", name: "Chris M.", wage: 1900 }, // hosts Friday breaks
];

export const SHOP_ITEMS = [
  { ext: "singles", name: "Single card", category: "Singles", price: 0 },
  { ext: "graded", name: "Graded card", category: "Graded", price: 0 },
  { ext: "packs", name: "Hobby pack", category: "Packs", price: 1200 },
  { ext: "retail-pack", name: "Retail pack", category: "Packs", price: 599 },
  { ext: "penny-sleeves", name: "Penny sleeves, 100 ct", category: "Supplies", price: 199 },
  { ext: "toploaders", name: "Toploaders 3x4, 25 ct", category: "Supplies", price: TOPLOADER.retail },
  { ext: "one-touch", name: "Magnetic holder 35pt", category: "Supplies", price: 399 },
  { ext: "team-bags", name: "Team bags, 100 ct", category: "Supplies", price: 349 },
  { ext: "binder", name: "9-pocket binder", category: "Supplies", price: 2499 },
  { ext: "break-spot", name: "Break spot", category: "Breaks", price: 0 },
  { ext: "grading", name: "Grading submission, per card", category: "Services", price: 3000 },
] as const;
