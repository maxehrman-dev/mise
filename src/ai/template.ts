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
      return `${a.supplier} now charges ${a.price_increase_percent} more for ${String(a.ingredient).toLowerCase()}, which adds ${a.cost_added_per_item} to every ${a.menu_item}. The price you charge is still ${a.menu_price}, so about ${weekly} a week comes out of your margin.`;
    case "promo_loss":
      return `Since ${a.started}, "${a.promo}" sold ${a.units_change} more, but each sale earns less. Pastry margin fell from ${a.margin_per_day_before} to ${a.margin_per_day_during} a day, about ${weekly} a week.`;
    case "lapsed_regulars":
      return `${a.lapsed_regulars} customers who came in most weeks have not been back since ${a.last_visits_between}. Together they spent about ${weekly} a week, and ${a.can_be_texted} of them agreed to hear from you by text.`;
    case "waste":
      return `You buy ${a.bought_per_day} ${String(a.item).toLowerCase()}s a day and sell about ${a.sold_per_day}, so ${a.waste_rate} are thrown out. Beyond normal waste, that costs about ${weekly} a week.`;
    case "underpriced_singles":
      return `${a.cards_sold_under_market} singles sold for ${a.dollars_under_market} less than they were worth that day, on tags set about ${a.average_tag_age_days} days earlier. ${a.biggest_player} cards were the biggest gap. ${a.cards_still_underpriced} cards on your shelf are still tagged under market.`;
    case "sealed_value":
      return `You have ${a.boxes_on_hand} boxes of ${a.product} left. They cost ${a.cost_per_box} and now sell for ${a.market_now}, down from ${a.market_six_weeks_ago} six weeks ago. At ${a.shelf_price}, ${a.sold_last_4_weeks} sold in the last 4 weeks.`;
  }
}
