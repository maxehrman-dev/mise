// Everything Mise needs to know to run a small business well, where each piece
// comes from, and whether that source works today. One list, shown on the
// public "What it connects to" page and on Connections, so the two never
// disagree. Status is honest: "live" means it works now for a real business.

export type SourceStatus = "live" | "in_mise" | "not_yet";

export interface Source { name: string; status: SourceStatus; note?: string }
export interface DataArea {
  id: string;
  title: string;
  answers: string; // what Mise can tell you once it has this
  without: string; // what Mise cannot do without it
  sources: Source[];
}

export const STATUS_LABEL: Record<SourceStatus, string> = { live: "Works today", in_mise: "You enter it in Mise", not_yet: "Not connected yet" };

export const DATA_MAP: DataArea[] = [
  {
    id: "sales", title: "Sales",
    answers: "How busy each day and hour will be, what sells, average spend, which regulars stopped coming.",
    without: "No forecast and no staffing suggestions. This is the one source Mise cannot start without.",
    sources: [{ name: "Square", status: "live" }, { name: "Toast", status: "not_yet" }, { name: "Clover", status: "not_yet" }, { name: "Shopify POS", status: "not_yet" }, { name: "Lightspeed", status: "not_yet" }],
  },
  {
    id: "delivery-apps", title: "Delivery app orders",
    answers: "How much comes through DoorDash or Uber Eats, what their fees cost you, and whether those orders change the rush.",
    without: "Busy days that come from delivery apps look quieter than they are, and their fees stay hidden.",
    sources: [{ name: "DoorDash", status: "not_yet" }, { name: "Uber Eats", status: "not_yet" }, { name: "Grubhub", status: "not_yet" }],
  },
  {
    id: "staff", title: "Staff hours and wages",
    answers: "Which hours are over or under staffed, and what a schedule change saves.",
    without: "Mise can forecast the rush but cannot say who to schedule.",
    sources: [{ name: "Square timecards", status: "live" }, { name: "7shifts", status: "not_yet" }, { name: "Homebase", status: "not_yet" }, { name: "Gusto", status: "not_yet" }],
  },
  {
    id: "costs", title: "Supplier costs",
    answers: "Price rises, food or materials thrown out, promotions that lose money, true cost per item.",
    without: "Mise sees what you sell but not what it costs you, so it cannot find most leaks.",
    sources: [{ name: "Invoice files (Excel or CSV)", status: "live" }, { name: "Invoices forwarded by email", status: "not_yet" }, { name: "QuickBooks", status: "not_yet" }, { name: "Xero", status: "not_yet" }],
  },
  {
    id: "supplies", title: "Supplies and deliveries",
    answers: "What you have, what is coming and when, and what runs out before the next drop.",
    without: "Mise cannot warn you before you run out of milk, fabric or boxes.",
    sources: [{ name: "Counts and deliveries", status: "in_mise" }, { name: "Supplier order portals", status: "not_yet" }],
  },
  {
    id: "bookings", title: "Appointments and jobs",
    answers: "For tailors, salons and repair shops: work due this week, fittings booked, and whether you have the hours and materials for it.",
    without: "A shop that runs on appointments looks empty to a sales-only forecast.",
    sources: [{ name: "Square Appointments", status: "not_yet" }, { name: "Calendly", status: "not_yet" }, { name: "Acuity", status: "not_yet" }],
  },
  {
    id: "fixed", title: "Rent, bills and cash",
    answers: "True profit after rent, utilities and software, and how many weeks of cash you have.",
    without: "Mise can say a week was busy, not whether it made money.",
    sources: [{ name: "Bank and card feed", status: "not_yet" }, { name: "QuickBooks", status: "not_yet" }],
  },
  {
    id: "plans", title: "Your plans",
    answers: "What promotions, product drops, pop-ups and closures did last time, so the next one is planned with numbers.",
    without: "Mise treats a planned event as a surprise.",
    sources: [{ name: "Plans on the Week screen", status: "in_mise" }],
  },
  {
    id: "outside", title: "The world outside",
    answers: "What rain, cold, holidays and local events do to your days.",
    without: "Every holiday and storm is a surprise to the forecast.",
    sources: [{ name: "Public holidays", status: "live" }, { name: "School breaks", status: "in_mise" }, { name: "Weather", status: "not_yet", note: "the sample businesses use made-up weather" }, { name: "Local events and foot traffic", status: "not_yet" }],
  },
];

/** The smallest set that gives a useful first week, in order. */
export const START_WITH = ["Sales from your point of sale", "Three months of supplier invoices", "A first count of the supplies you reorder most"];
