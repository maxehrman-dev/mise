import type { Finding } from "./types";

// What to do about each finding, as steps a person can follow. Mise never makes the
// change, so the steps name the Square screen. Paths follow Square's help pages
// (Items: article 8335; Scheduling: article 7155); plans and regions name some menus differently.

export interface Steps { where: string; steps: string[] }

export function fixSteps(f: Finding): Steps | null {
  const v = (k: string) => String(f.facts[k] ?? "");
  switch (f.type) {
    case "overstaffing":
      return { where: "Square Dashboard, Staff, Scheduling", steps: [
        "Open Square Dashboard, then Staff, Scheduling, Schedule.",
        `Go to next ${v("weekday")} and find the shifts covering ${v("hours")}.`,
        `Shorten or move shifts until ${v("people_needed")} ${v("people_needed") === "1" ? "person is" : "people are"} on.`,
        "Press Publish so your team sees the new times. Repeat it for the weeks after.",
      ] };
    case "supplier_cost":
      return { where: "Square Dashboard, Items", steps: [
        "Open Square Dashboard, then Items, and find the item.",
        `Change the price: ${lower(f.fix.label)}. If it has sizes, change each one.`,
        "Save, then check the price on your register and your printed menu.",
        "Or keep the price and ask your supplier for the old one. The invoice rows below show what changed and when.",
      ] };
    case "promo_loss":
      return { where: "Square Dashboard, Items, Discounts", steps: [
        "Open Square Dashboard on a computer, then Items, Discounts.",
        "Open the discount. Turn off its schedule or date range, or delete it.",
        "Ring up one item to check the discount no longer applies.",
        "Take down any sign or post that mentions it.",
      ] };
    case "waste":
      return { where: "Your supplier", steps: [
        `Tell your supplier the new amount: ${lower(f.fix.label)}.`,
        "Start with the next delivery and keep the order steady for 2 weeks.",
        "Watch the last hour of the day. If you sell out before closing more than once a week, add a few back.",
      ] };
    case "underpriced_singles":
      return { where: "Your case, then Square Dashboard, Items", steps: [
        "Open the list below called “Still on your shelf”. It has a new tag for each card.",
        "Start at the top: those cards are furthest under market.",
        "Change the tag in the case, then the price in Square Dashboard, Items.",
      ] };
    case "sealed_value":
      return { where: "Your shelf, then Square Dashboard, Items", steps: [
        `Do this first: ${lower(f.fix.label)}.`,
        "Change the shelf tag, then the price in Square Dashboard, Items.",
        "Check Drops before you order the next release of this kind.",
      ] };
    case "lapsed_regulars":
      return null; // the win-back message is the step
  }
}

const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);

export const CONFIDENCE = {
  high: { label: "High confidence", means: "Enough weeks, sales or invoices that one odd day would not change the answer." },
  medium: { label: "Medium confidence", means: "The pattern is there, but from fewer days or invoices. Worth a look before you act." },
  low: { label: "Low confidence", means: "An early sign. Wait for more data before you change anything." },
} as const;

export const DISMISS_REASONS = {
  handled: "Already handled",
  wrong: "This is not right",
  not_worth_it: "Not worth changing",
} as const;
export type DismissReason = keyof typeof DISMISS_REASONS;
