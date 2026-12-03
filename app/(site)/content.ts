// Words for the public site, in one place so the pages stay consistent.
// Written for any independent small business; the sandbox has a café and a card shop.

export const NAV = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/connects", label: "What it connects to" },
  { href: "/plans", label: "Plans" },
  { href: "/questions", label: "Questions" },
] as const;

export const RULES = [
  ["No forecast at all", "until it has seen 56 open days, including 8 of every weekday. Until then it shows how far along it is."],
  ["One rainy day proves nothing.", "Rain, cold, holidays and promotions move a forecast only after at least 8 days show the same effect."],
  ["New things are flagged, not guessed.", "A first pop-up or a holiday it has not seen widens the range and says why."],
  ["Ranges come from its own misses,", "measured on weeks the forecast had not seen. It tells you how often it landed inside them."],
] as const;

export interface Tier { name: string; line: string; lead?: string; items: string[] }

export const TIERS: Tier[] = [
  {
    name: "Free audit", line: "See what your numbers already say.",
    items: ["Connect your point of sale and upload three months of supplier invoices", "Your first ranked leaks, each with the rows behind it", "One time, to see if Mise is worth it for your business"],
  },
  {
    name: "Insights", line: "Know the week before it starts.", lead: "Everything in the audit, every week, plus:",
    items: ["Week-ahead forecast with a range for each day", "Staffing suggestions hour by hour", "Supplies and deliveries, with run-out warnings", "Every leak, with evidence", "Monday email brief and Excel downloads"],
  },
  {
    name: "Autopilot", line: "Approve a fix and Mise records it and tracks the result. Win-back texts go out from Mise; price, shift and order changes you make yourself.", lead: "Everything in Insights, plus:",
    items: ["Win-back texts to regulars who said yes to texts", "Shift, order and promotion changes, ready to approve", "Money-back tracker", "A record of every action and who approved it"],
  },
];

export const FAQ: Array<[string, string]> = [
  ["Is Mise only for cafés?", "No. It is for independent businesses that sell through a point of sale and buy supplies: cafés, bakeries, shops, card shops, tailors. Each type gets its own screens: a card shop gets Drops and Inventory, a café gets Supplies. The sandbox has one of each."],
  ["Which point of sale does Mise work with?", "Square today. Tell us yours when you sign up; it decides what we connect next. Sales alone are not enough, so Mise also uses supplier invoices, your supply counts and deliveries, and your plans. What it connects to lists every source and which ones work today."],
  ["Can Mise change anything in Square?", "No. Mise only reads. When it suggests a change, you approve it and make it yourself."],
  ["How soon does the forecast work?", "It needs 56 open days of sales, including 8 of each weekday. On the first sync Mise reads up to six months of history, so a business with two months or more of sales gets a forecast the same day. A newer business sees how far along it is until then."],
  ["Do I have to count everything?", "No. Count only what you reorder and would hate to run out of. Two counts a few days apart are enough for Mise to learn how fast each one goes."],
  ["What happens to my data?", "It is used only to run Mise for your business. It is never sold and never used to train AI models. Ask by email and we delete all of it within 30 days; the Privacy page names every company that handles it."],
  ["What is the sandbox?", "Two made-up businesses with six months of generated data: Corner Table Café, and Dugout Cards & Collectibles, a sports card shop with releases, singles and sealed boxes. Switch between them from the sidebar. Click anything; nothing there is real, including the card products and players."],
];
