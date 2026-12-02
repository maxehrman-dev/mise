import { formatMoney } from "@/lib/money";
import type { Finding } from "@/findings/types";

// Plain explanations used when the AI is off, unavailable, or its answer fails validation.
export function templateExplanation(f: Finding): string {
  const a = f.facts;
  const weekly = formatMoney(f.impactCents);
  switch (f.type) {
    case "overstaffing":
      return `On ${a.weekday}s from ${a.hours}, sales average ${a.average_sales_per_hour} an hour, which ${a.people_needed} ${a.people_needed === 1 ? "person covers" : "people cover"}. You schedule ${a.people_on_clock}, and the extra hours cost about ${weekly} a week in wages.`;
    case "supplier_cost":
      return `${a.supplier} now charges ${a.price_increase_percent} more for ${String(a.ingredient).toLowerCase()}, which adds ${a.cost_added_per_item} to every ${a.menu_item}. The menu price is still ${a.menu_price}, so about ${weekly} a week comes out of your margin.`;
    case "promo_loss":
      return `Since ${a.started}, "${a.promo}" sold ${a.units_change} more, but each sale earns less. Pastry margin fell from ${a.margin_per_day_before} to ${a.margin_per_day_during} a day, about ${weekly} a week.`;
    case "lapsed_regulars":
      return `${a.lapsed_regulars} customers who came in most weeks have not been back since ${a.last_visits_between}. Together they spent about ${weekly} a week, and ${a.can_be_texted} of them agreed to hear from you by text.`;
    case "waste":
      return `You buy ${a.bought_per_day} ${String(a.item).toLowerCase()}s a day and sell about ${a.sold_per_day}, so ${a.waste_rate} are thrown out. Beyond normal waste, that costs about ${weekly} a week.`;
  }
}
