// Business types. Mise works the same way underneath for every business (sales,
// staff, costs, plans, the outside world), but each type sells, buys and worries
// about different things. This file is the one place that says how: which
// screens it gets, what onboarding asks, and which sources its setup plan
// starts with. Statuses come from the same honesty rule as the data map:
// "live" works today, "in_mise" is entered in Mise, "not_yet" is not built.

import type { SourceStatus } from "@/dataMap";

export type BusinessKind = "cafe" | "restaurant" | "retail" | "collectibles" | "service" | "appointments";
export type Module = "supplies" | "drops" | "inventory";
export type Pos = "square" | "toast" | "clover" | "shopify" | "lightspeed" | "other";
export type StaffSize = "solo" | "small" | "medium" | "large";
export type Scheduler = "pos" | "7shifts" | "homebase" | "paper";

export interface Option { id: string; label: string; hint?: string }

export interface Vertical {
  kind: BusinessKind;
  label: string;
  examples: string;
  /** What one sale is called on this kind of business. */
  sale: { one: string; many: string };
  modules: Module[];
  channels: Option[]; // where else it sells
  buys: Option[]; // what it buys to run
  goals: Option[]; // what owners of this kind most often want
  /** The sample business that shows this kind best. */
  sample: "cafe" | "cards";
}

const G = {
  staffing: { id: "staffing", label: "Schedule the right people", hint: "Fewer slow hours with too many on, and no short-handed rushes." },
  stock: { id: "stock", label: "Never run out", hint: "Know what runs out before the next delivery." },
  margins: { id: "margins", label: "Protect my margins", hint: "Catch supplier price rises and prices that are too low." },
  cash: { id: "cash", label: "Free up cash in stock", hint: "Find what sits on the shelf and what is worth less than you paid." },
  regulars: { id: "regulars", label: "Keep my regulars", hint: "Notice who stopped coming and win them back." },
  drops: { id: "drops", label: "Plan drops and releases", hint: "How much to take, how to price it, who to staff." },
  jobs: { id: "jobs", label: "Get jobs out on time", hint: "See the week's work against the hours and parts you have." },
  slots: { id: "slots", label: "Fill empty slots", hint: "See quiet days early enough to do something about them." },
} satisfies Record<string, Option>;

export const VERTICALS: Record<BusinessKind, Vertical> = {
  cafe: {
    kind: "cafe", label: "Café or bakery", examples: "Coffee shop, bakery, juice bar", sale: { one: "order", many: "orders" },
    modules: ["supplies"], sample: "cafe",
    channels: [{ id: "delivery", label: "Delivery apps" }, { id: "catering", label: "Catering and wholesale" }, { id: "online", label: "Online ordering" }, { id: "markets", label: "Markets and events" }],
    buys: [{ id: "ingredients", label: "Ingredients from suppliers" }, { id: "baked", label: "Baked goods bought in" }, { id: "packaging", label: "Cups and packaging" }],
    goals: [G.staffing, G.stock, G.margins, G.regulars],
  },
  restaurant: {
    kind: "restaurant", label: "Restaurant or bar", examples: "Restaurant, bar, brewery taproom", sale: { one: "check", many: "checks" },
    modules: ["supplies"], sample: "cafe",
    channels: [{ id: "delivery", label: "Delivery apps" }, { id: "reservations", label: "Reservations" }, { id: "catering", label: "Catering and private events" }, { id: "online", label: "Online ordering" }],
    buys: [{ id: "food", label: "Food from distributors" }, { id: "alcohol", label: "Beer, wine and spirits" }, { id: "packaging", label: "Takeout packaging" }],
    goals: [G.staffing, G.margins, G.stock, G.regulars],
  },
  retail: {
    kind: "retail", label: "Shop", examples: "Shoes, clothing, gifts, books", sale: { one: "sale", many: "sales" },
    modules: ["drops", "supplies"], sample: "cards",
    channels: [{ id: "online", label: "Online store" }, { id: "marketplaces", label: "Marketplaces", hint: "eBay, StockX, Etsy" }, { id: "social", label: "Social selling" }, { id: "popups", label: "Pop-ups and events" }],
    buys: [{ id: "brands", label: "Stock from brands and wholesalers" }, { id: "consignment", label: "Consignment" }, { id: "packaging", label: "Bags and packaging" }],
    goals: [G.cash, G.drops, G.margins, G.staffing],
  },
  collectibles: {
    kind: "collectibles", label: "Card or collectibles shop", examples: "Sports cards, trading card games, comics", sale: { one: "sale", many: "sales" },
    modules: ["drops", "inventory"], sample: "cards",
    channels: [{ id: "ebay", label: "eBay and marketplaces" }, { id: "breaks", label: "Live breaks" }, { id: "online", label: "Online store" }, { id: "shows", label: "Card shows" }],
    buys: [{ id: "sealed", label: "Sealed product from distributors" }, { id: "collections", label: "Collections bought from customers" }, { id: "grading", label: "Grading submissions" }, { id: "supplies", label: "Sleeves, toploaders, holders" }],
    goals: [G.drops, G.cash, G.margins, G.regulars],
  },
  service: {
    kind: "service", label: "Repair or service shop", examples: "Auto repair, tailor, bike shop", sale: { one: "job", many: "jobs" },
    modules: ["supplies"], sample: "cafe",
    channels: [{ id: "booking", label: "Online booking" }, { id: "accounts", label: "Business and fleet accounts" }, { id: "warranty", label: "Warranty or insurance work" }],
    buys: [{ id: "parts", label: "Parts ordered per job" }, { id: "materials", label: "Materials kept on hand" }, { id: "consumables", label: "Shop consumables" }],
    goals: [G.jobs, G.staffing, G.margins, G.stock],
  },
  appointments: {
    kind: "appointments", label: "Salon or studio", examples: "Hair, nails, fitness, tattoo", sale: { one: "appointment", many: "appointments" },
    modules: ["supplies"], sample: "cafe",
    channels: [{ id: "booking", label: "Online booking" }, { id: "retail", label: "Retail products" }, { id: "packages", label: "Packages and gift cards" }],
    buys: [{ id: "products", label: "Products used in services" }, { id: "retail", label: "Products to sell" }],
    goals: [G.slots, G.staffing, G.regulars, G.stock],
  },
};

export const KINDS = Object.keys(VERTICALS) as BusinessKind[];

export const POS_OPTIONS: Array<Option & { id: Pos }> = [
  { id: "square", label: "Square" }, { id: "toast", label: "Toast" }, { id: "clover", label: "Clover" },
  { id: "shopify", label: "Shopify POS" }, { id: "lightspeed", label: "Lightspeed" }, { id: "other", label: "Something else" },
];
export const STAFF_OPTIONS: Array<Option & { id: StaffSize }> = [
  { id: "solo", label: "Just me" }, { id: "small", label: "2 to 5 people" }, { id: "medium", label: "6 to 15 people" }, { id: "large", label: "More than 15" },
];
export const SCHEDULER_OPTIONS: Array<Option & { id: Scheduler }> = [
  { id: "pos", label: "In my point of sale" }, { id: "7shifts", label: "7shifts" }, { id: "homebase", label: "Homebase" }, { id: "paper", label: "Paper or a spreadsheet" },
];

export interface BusinessProfile {
  kind: BusinessKind;
  name: string;
  zip: string;
  pos: Pos;
  channels: string[];
  buys: string[];
  staff: StaffSize;
  scheduler: Scheduler;
  goals: string[];
}

export function vertical(kind: string | undefined | null): Vertical {
  return VERTICALS[(kind ?? "cafe") as BusinessKind] ?? VERTICALS.cafe;
}

// ---------------------------------------------------------------------------- setup plan

export type StepHow = "connect" | "upload" | "enter" | "wait";
export interface PlanStep {
  id: string;
  title: string;
  source: string;
  status: SourceStatus;
  how: StepHow;
  /** The questions Mise can answer once this is in. */
  answers: string[];
  minutes: number | null;
  href: string | null;
  /** Shown when the source is not built yet: what to do meanwhile. */
  meanwhile?: string;
  done: boolean;
  core: boolean; // needed for a useful first week
}

export interface PlanState { squareConnected: boolean; invoiceLines: number; supplies: number; products: number; singles: number; plans: number }

const POS_NAME: Record<Pos, string> = { square: "Square", toast: "Toast", clover: "Clover", shopify: "Shopify POS", lightspeed: "Lightspeed", other: "your point of sale" };

/**
 * The setup plan for a business: every source worth connecting, in the order
 * that gets a useful answer soonest, shaped by type, channels, purchases and goals.
 */
export function buildSetupPlan(p: BusinessProfile, s: PlanState): PlanStep[] {
  const v = vertical(p.kind);
  const square = p.pos === "square";
  const pos = POS_NAME[p.pos];
  const sale = v.sale.many;
  const steps: PlanStep[] = [];
  const goal = (id: string) => p.goals.includes(id);

  steps.push({
    id: "sales", title: `Connect ${pos}`, source: pos, status: square ? "live" : "not_yet", how: square ? "connect" : "wait", core: true,
    answers: [`How many ${sale} each day and hour of next week will bring, with a range`, "What sells, and what your average customer spends", "Which regulars stopped coming"],
    minutes: square ? 2 : null, href: square ? "/connections" : null, done: s.squareConnected,
    meanwhile: square ? undefined : `${pos} is not connected yet. Mise reads Square today. Everything below still works, and we will email you when ${pos} connects.`,
  });

  if (p.staff !== "solo") {
    const fromPos = p.scheduler === "pos" && square;
    steps.push({
      id: "staff", title: fromPos ? "Staff hours come with Square" : "Add staff hours", source: fromPos ? "Square timecards" : SCHEDULER_OPTIONS.find((o) => o.id === p.scheduler)!.label,
      status: fromPos ? "live" : "not_yet", how: fromPos ? "connect" : "wait", core: goal("staffing"),
      answers: ["Which hours are over or under staffed", "What a schedule change saves, in dollars"],
      minutes: fromPos ? 0 : null, href: fromPos ? "/connections" : null, done: fromPos && s.squareConnected,
      meanwhile: fromPos ? undefined : "Not connected yet. Until then Mise forecasts the rush, and you compare it with your schedule.",
    });
  }

  const invoiceName = p.kind === "collectibles" ? "distributor invoices" : p.kind === "service" ? "parts invoices" : p.kind === "retail" ? "vendor invoices" : "supplier invoices";
  steps.push({
    id: "costs", title: `Upload three months of ${invoiceName}`, source: "Invoice files (Excel or CSV)", status: "live", how: "upload", core: true,
    answers: ["Supplier price rises you have not passed on", "True cost of what you sell", p.kind === "collectibles" ? "What each box cost you, release by release" : "Stock thrown out or over-ordered"],
    minutes: 10, href: "/connections", done: s.invoiceLines > 0,
  });

  if (v.modules.includes("drops")) {
    steps.push({
      id: "drops", title: p.kind === "collectibles" ? "Add the release calendar and your allocations" : "Add your upcoming drops", source: "Drops in Mise", status: "in_mise", how: "enter", core: goal("drops") || p.kind === "collectibles",
      answers: ["How much to take of each release", "How the last comparable drops sold, day one to week six", "Who to staff on drop day"],
      minutes: 5, href: "/drops", done: s.products > 0,
    });
  }
  if (v.modules.includes("inventory")) {
    steps.push({
      id: "singles", title: "Import your singles and graded cards", source: "Inventory file (CSV)", status: "not_yet", how: "wait", core: goal("cash"),
      answers: ["Cards priced under what they sell for now", "Cash sitting in cards that have not moved in 4 months"],
      minutes: null, href: "/inventory", done: s.singles > 0,
      meanwhile: "The import is being built. The sample card shop shows what it does.",
    });
    steps.push({
      id: "market", title: "Market prices from sold listings", source: "Sold listings feed", status: "not_yet", how: "wait", core: false,
      answers: ["Which players and products are moving, and why", "What your case is worth at today's prices"],
      minutes: null, href: null, done: false,
      meanwhile: "Not connected yet. The sample card shop uses generated prices to show how it works.",
    });
  }
  if (v.modules.includes("supplies") && p.kind !== "retail") {
    steps.push({
      id: "supplies", title: p.kind === "service" ? "Count the parts and materials you keep on hand" : "Count the supplies you reorder most",
      source: "Counts and deliveries", status: "in_mise", how: "enter", core: goal("stock"),
      answers: ["What runs out before the next delivery, and how much to add", "Deliveries due this week"],
      minutes: 5, href: "/supplies", done: s.supplies > 0,
    });
  }
  if (p.kind === "service" || p.kind === "appointments") {
    steps.push({
      id: "bookings", title: p.kind === "service" ? "Connect your jobs and estimates" : "Connect your booking calendar",
      source: p.kind === "service" ? "Shop management system" : "Booking calendar", status: "not_yet", how: "wait", core: goal("jobs") || goal("slots"),
      answers: p.kind === "service" ? ["Work due this week against the hours you have", "Parts to order before a job stalls"] : ["Quiet days early enough to fill them", "No-shows and what they cost"],
      minutes: null, href: null, done: false,
      meanwhile: "Not connected yet. Until then Mise forecasts walk-in sales only, and says so.",
    });
  }

  const CHANNEL_SOURCE: Record<string, { source: string; answer: string }> = {
    delivery: { source: "DoorDash, Uber Eats, Grubhub", answer: "What delivery apps bring in and what their fees cost you" },
    ebay: { source: "eBay", answer: "Online sales next to the counter, so slow days are not misread" },
    breaks: { source: "Live break platform", answer: "Which breaks make money after the boxes they open" },
    online: { source: "Online store", answer: "Online orders counted with in-store sales" },
    marketplaces: { source: "Marketplaces", answer: "Marketplace sales and fees next to the counter" },
    reservations: { source: "Reservations", answer: "Covers booked for next week, before they walk in" },
    booking: { source: "Online booking", answer: "Bookings already made for next week" },
  };
  for (const c of p.channels) {
    const m = CHANNEL_SOURCE[c];
    if (!m) continue;
    steps.push({ id: `channel-${c}`, title: `Add ${m.source}`, source: m.source, status: "not_yet", how: "wait", core: false, answers: [m.answer], minutes: null, href: null, done: false,
      meanwhile: "Not connected yet. Mise will show the gap rather than guess it." });
  }

  steps.push({
    id: "plans", title: v.modules.includes("drops") ? "Add promotions, events and closures" : "Add your promotions, events and closures", source: "Plans on the Week screen", status: "in_mise", how: "enter", core: false,
    answers: ["What the last promotion or event really did to sales", "Closures taken out of the forecast"],
    minutes: 3, href: "/week", done: s.plans > 0,
  });

  // Order: what can be done now first (connect, upload, enter), core before extras, the goals' steps earlier.
  const howRank: Record<StepHow, number> = { connect: 0, upload: 1, enter: 2, wait: 3 };
  return steps.map((x, i) => ({ x, i })).sort((a, b) =>
    howRank[a.x.how] - howRank[b.x.how] || Number(b.x.core) - Number(a.x.core) || a.i - b.i).map(({ x }) => x);
}

/** A profile from loose input; anything unknown falls back to a safe default. */
export function parseProfile(input: Partial<Record<keyof BusinessProfile, unknown>>): BusinessProfile {
  const kind = (KINDS as string[]).includes(String(input.kind)) ? (input.kind as BusinessKind) : "cafe";
  const v = VERTICALS[kind];
  const list = (x: unknown, allowed: Option[], max: number) => (Array.isArray(x) ? x.map(String) : []).filter((id) => allowed.some((o) => o.id === id)).slice(0, max);
  const one = <T extends string>(x: unknown, allowed: Array<{ id: T }>, d: T): T => (allowed.some((o) => o.id === x) ? (x as T) : d);
  return {
    kind,
    name: String(input.name ?? "").trim().slice(0, 120),
    zip: String(input.zip ?? "").replace(/\D/g, "").slice(0, 5),
    pos: one(input.pos, POS_OPTIONS, "square"),
    channels: list(input.channels, v.channels, 6),
    buys: list(input.buys, v.buys, 6),
    staff: one(input.staff, STAFF_OPTIONS, "small"),
    scheduler: one(input.scheduler, SCHEDULER_OPTIONS, "pos"),
    goals: list(input.goals, v.goals, 2),
  };
}
