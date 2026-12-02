import { zonedTime } from "@/lib/time";

// Corner Table Café: the fictional demo business. Every planted problem is a
// named constant here so tests and docs can refer to it.

export const CAFE_NAME = "Corner Table Café";
export const CAFE_TZ = "America/Chicago";
export const SEED_START = "2026-06-01"; // a Monday
export const SEED_END = "2026-11-29"; // a Sunday: 26 full weeks
export const DEMO_TODAY = "2026-11-30";
export const DEMO_AS_OF = zonedTime(DEMO_TODAY, 8, 0, CAFE_TZ); // Monday 8:00 am Central
export const CLOSED_DAYS = new Set(["2026-07-04", "2026-11-26"]); // Independence Day, Thanksgiving
export const SEED_NUMBER = 20261130;

// Planted problem 1: Tuesdays 2pm to 5pm, three people on where one covers the sales.
export const OVERSTAFF = { weekday: 1, fromHour: 14, toHour: 17, staff: 3 };
// Planted problem 2: oat milk up 12% from 1 September; the Oat Milk Latte price never changes.
export const OAT = { sku: "POC-BAR32", priceBefore: 3000, priceAfter: 3360, changeDate: "2026-09-01", packCount: 6, packSizeOz: 32, usageOz: 12 };
// Planted problem 3: "20% off pastries" from 2 November, still running; pastry demand up only 3%.
export const PROMO = { name: "20% off pastries", start: "2026-11-02", percent: 20, uplift: 1.03 };
// Planted problem 4: 14 regulars stop coming in mid October.
export const LAPSED_COUNT = 14;
// Planted problem 5: 48 butter croissants bought every open day, about 31 sold.
export const CROISSANT_DAILY_ORDER = 48;
// An earlier, real win-back: sent 2 November to 5 customers who drifted away in August; 3 came back.
export const EARLIER_WINBACK = { date: "2026-11-02", hour: 10, returns: ["2026-11-06", "2026-11-10", "2026-11-18"] };

export const SALES_PER_LABOR_HOUR_CENTS = 9000;
export const WASTE_ALLOWANCE = 0.15;
export const WASTE_FLAG = 0.25;

export interface MenuItem {
  ext: string;
  name: string;
  category: "Coffee" | "Tea" | "Pastries" | "Food";
  price: number;
  formerName?: { name: string; until: string };
  season?: { from: string; to: string };
  deleted?: boolean;
}

export const MENU: MenuItem[] = [
  { ext: "drip", name: "Drip Coffee", category: "Coffee", price: 300 },
  { ext: "latte", name: "Latte", category: "Coffee", price: 525 },
  { ext: "oat-latte", name: "Oat Milk Latte", category: "Coffee", price: 600 },
  { ext: "cappuccino", name: "Cappuccino", category: "Coffee", price: 500 },
  { ext: "americano", name: "Americano", category: "Coffee", price: 375 },
  { ext: "cold-brew", name: "Cold Brew", category: "Coffee", price: 475 },
  { ext: "mocha", name: "Mocha", category: "Coffee", price: 575 },
  { ext: "psl", name: "Pumpkin Spice Latte", category: "Coffee", price: 625, season: { from: "2026-09-15", to: "2026-11-15" }, deleted: true },
  { ext: "chai", name: "Chai Latte", category: "Tea", price: 550 },
  { ext: "tea", name: "Hot Tea", category: "Tea", price: 300 },
  { ext: "butter-croissant", name: "Butter Croissant", category: "Pastries", price: 375 },
  { ext: "almond-croissant", name: "Almond Croissant", category: "Pastries", price: 450 },
  { ext: "muffin", name: "Blueberry Muffin", category: "Pastries", price: 350 },
  { ext: "scone", name: "Cranberry Scone", category: "Pastries", price: 350 },
  { ext: "cinnamon-roll", name: "Cinnamon Roll", category: "Pastries", price: 425, formerName: { name: "Morning Bun", until: "2026-08-01" } },
  { ext: "avocado-toast", name: "Avocado Toast", category: "Food", price: 950 },
  { ext: "egg-sandwich", name: "Egg and Cheddar Sandwich", category: "Food", price: 850 },
  { ext: "turkey", name: "Turkey and Swiss", category: "Food", price: 1100 },
];

export const PASTRY_SHARE: Record<string, number> = {
  "butter-croissant": 0.4, "almond-croissant": 0.12, muffin: 0.18, scone: 0.13, "cinnamon-roll": 0.17,
};
export const PASTRY_COST: Record<string, number> = {
  "butter-croissant": 140, "almond-croissant": 175, muffin: 120, scone: 110, "cinnamon-roll": 150,
};
export const PASTRY_SKU: Record<string, string> = {
  "butter-croissant": "LB-BCRS", "almond-croissant": "LB-ACRS", muffin: "LB-BMUF", scone: "LB-CSCN", "cinnamon-roll": "LB-MBUN",
};

export const TEAM = [
  { ext: "tm-maya", name: "Maya R.", wage: 2100 },
  { ext: "tm-jordan", name: "Jordan P.", wage: 1800 },
  { ext: "tm-priya", name: "Priya S.", wage: 1800 },
  { ext: "tm-luis", name: "Luis M.", wage: 1800 },
  { ext: "tm-sam", name: "Sam K.", wage: 1750 },
  { ext: "tm-ava", name: "Ava T.", wage: 1750 },
  { ext: "tm-noah", name: "Noah B.", wage: 1750 },
];

// Expected orders per hour, before day-of-week and trend multipliers.
export const WEEKDAY_CURVE: Record<number, number> = { 7: 22, 8: 28, 9: 20, 10: 14, 11: 13, 12: 16, 13: 11, 14: 7, 15: 6, 16: 5 };
export const WEEKEND_CURVE: Record<number, number> = { 8: 20, 9: 26, 10: 26, 11: 22, 12: 18, 13: 14, 14: 10, 15: 7 };
export const DAY_FACTOR = [0.92, 0.95, 1.0, 1.0, 1.08, 1.12, 1.0]; // Mon..Sun

export const PASTRY_ATTACH = 0.45;
export const SECOND_PASTRY = 0.12;
export const TAX_BPS = 825;

// Forecast signals planted in the sample data. The forecast engine must discover
// these from the data; nothing in the engine knows these constants.
export const CAFE_LOCATION = { lat: 41.8925, lng: -87.6262 }; // a fictional café in Chicago
export const RAIN_EFFECT = 0.88; // rainy days (2 mm or more) get 12% fewer orders
export const LABOR_DAY_EFFECT = 0.7;
export const PSL_LIFT = 1.05; // Pumpkin Spice Latte season brings 5% more orders
export const FORECAST_END = "2026-12-06"; // the week ahead in the demo: Mon Nov 30 to Sun Dec 6
export const UPCOMING_COLLAB = { date: "2026-12-05", title: "Pop-up with Larkspur Bakery" };
// Typical Chicago daily highs by month (C) and the chance of a rainy day.
export const CLIMATE: Record<number, { hi: number; rain: number }> = {
  6: { hi: 27, rain: 0.3 }, 7: { hi: 29, rain: 0.27 }, 8: { hi: 28, rain: 0.27 }, 9: { hi: 24, rain: 0.25 },
  10: { hi: 17, rain: 0.28 }, 11: { hi: 9, rain: 0.3 }, 12: { hi: 2, rain: 0.25 },
};
