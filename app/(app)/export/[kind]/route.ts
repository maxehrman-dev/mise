import { getSession } from "@/auth/session";
import { getBrief } from "@/brief/service";
import { db } from "@/db";
import { toXlsx, xlsxResponse, type Sheet } from "@/excel/workbook";
import { hourLabel } from "@/lib/time";
import { FINDING_LABELS } from "@/findings/types";
import { getSupplies } from "@/supplies/view";
import { supplyNote } from "@/supplies/engine";
import { getCollectibles } from "@/collectibles/view";

const STATUS: Record<string, string> = { learned: "Learned", learning: "Learning", no_effect: "No clear effect", not_connected: "Not connected", first_time: "First time", seen: "Seen" };

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  // Linked from the public site too, and holds no one's data.
  if (kind === "invoice-template.xlsx") {
    return xlsxResponse(await toXlsx([{
      name: "Invoice lines", note: "One row per invoice line. Delete the example rows, then upload this file on Connections.",
      columns: [
        { key: "invoice_number", header: "invoice_number" }, { key: "invoice_date", header: "invoice_date", format: "date" }, { key: "sku", header: "sku" },
        { key: "description", header: "description", width: 32 }, { key: "qty", header: "qty" }, { key: "uom", header: "uom" }, { key: "pack", header: "pack" },
        { key: "size", header: "size" }, { key: "size_unit", header: "size_unit" }, { key: "amount", header: "amount", format: "money" },
      ],
      rows: [
        { invoice_number: "EXAMPLE-1", invoice_date: "2026-11-02", sku: "OAT-32", description: "Barista oat milk, 6 x 32 fl oz", qty: 2, uom: "case", pack: 6, size: 32, size_unit: "fl oz", amount: 6720 },
        { invoice_number: "EXAMPLE-1", invoice_date: "2026-11-02", sku: "CRS-1", description: "Butter croissant", qty: 48, uom: "each", pack: 1, size: 1, size_unit: "each", amount: 6720 },
      ],
    }], { title: "Mise invoice template", business: "Your business" }), "mise-invoice-template.xlsx");
  }

  const session = await getSession();
  if (!session) return new Response("Sign in to download.", { status: 401 });
  const meta = { title: `Mise ${kind}`, business: session.businessName };

  if (kind === "supplies.xlsx") {
    const s = await getSupplies(session);
    const n = (milli: number | null) => (milli === null ? null : Math.round(milli / 100) / 10);
    const onHand: Sheet = { name: "On hand", note: "On hand now is estimated from your last count, deliveries marked received and your usual daily use.",
      columns: [{ key: "name", header: "Supply", width: 22 }, { key: "unit", header: "Unit" }, { key: "counted", header: "Last count", format: "decimal" }, { key: "countedAt", header: "Counted", format: "date" },
        { key: "now", header: "On hand now", format: "decimal" }, { key: "daily", header: "Use per day", format: "decimal" }, { key: "runsOut", header: "Runs out", format: "date" }, { key: "note", header: "Note", width: 90 }],
      rows: s.supplies.map((x) => ({ name: x.name, unit: x.unit, counted: n(x.lastCount?.qty ?? null), countedAt: x.lastCount ? x.lastCount.at.toISOString().slice(0, 10) : null,
        now: n(x.onHandNow), daily: n(x.dailyUse), runsOut: x.runsOutOn, note: supplyNote(x, s.today) })) };
    const deliveries: Sheet = { name: "Deliveries", columns: [{ key: "date", header: "Date", format: "date" }, { key: "window", header: "Time" }, { key: "supplier", header: "Supplier", width: 22 },
      { key: "supply", header: "Supply", width: 22 }, { key: "qty", header: "Amount", format: "decimal" }, { key: "unit", header: "Unit" }],
      rows: s.upcoming.flatMap((d) => d.lines.map((l) => ({ date: d.expectedOn, window: d.window ?? "", supplier: d.supplier, supply: l.name, qty: n(l.qty), unit: l.unit }))) };
    return xlsxResponse(await toXlsx([onHand, deliveries], meta), "mise-supplies.xlsx");
  }

  if (kind === "drops.xlsx" || kind === "inventory.xlsx") {
    const { drops, inventory } = await getCollectibles(session);
    if (kind === "drops.xlsx") {
      if (!drops) return new Response("No releases yet.", { status: 404 });
      const upcoming: Sheet = { name: "Coming up", note: "Recommendations are computed from your past releases. Mise does not place orders.",
        columns: [{ key: "name", header: "Release", width: 40 }, { key: "release", header: "Release day", format: "date" }, { key: "decide", header: "Decide by", format: "date" },
          { key: "offered", header: "Cases offered", format: "int" }, { key: "cases", header: "Take", format: "int" }, { key: "boxes", header: "Boxes", format: "int" },
          { key: "cost", header: "Cost per box", format: "money" }, { key: "price", header: "Tag", format: "money" }, { key: "preorders", header: "Preorders", format: "int" },
          { key: "demand", header: "Demand, 6 weeks", format: "int" }, { key: "why", header: "Why", width: 120 }],
        rows: drops.upcoming.map((u) => ({ name: u.product.name, release: u.product.releaseOn, decide: u.decideBy, offered: u.product.offered, cases: u.cases, boxes: u.boxes,
          cost: u.product.boxCost, price: u.price, preorders: u.product.preorders, demand: u.demand6w, why: u.reasons.join(" ") })) };
      const past: Sheet = { name: "Past releases",
        columns: [{ key: "name", header: "Release", width: 40 }, { key: "release", header: "Release day", format: "date" }, { key: "preorders", header: "Preorders", format: "int" },
          { key: "received", header: "Took", format: "int" }, { key: "day1", header: "First day", format: "int" }, { key: "sold14", header: "Sold, 2 weeks", format: "int" },
          { key: "sold", header: "Sold", format: "int" }, { key: "broken", header: "Opened for breaks", format: "int" }, { key: "left", header: "Left", format: "int" },
          { key: "turned", header: "Asked after sellout", format: "int" }, { key: "cost", header: "Cost per box", format: "money" }, { key: "tag", header: "Tag", format: "money" },
          { key: "market", header: "Market now", format: "money" }, { key: "result", header: "Result", width: 40 }],
        rows: drops.past.map((r) => ({ name: r.product.name, release: r.product.releaseOn, preorders: r.product.preorders, received: r.received, day1: r.soldDay1, sold14: r.sold14,
          sold: r.sold, broken: r.broken, left: r.onHand, turned: r.turnedAway, cost: r.product.boxCost, tag: r.product.list, market: r.marketNow, result: r.verdict.text })) };
      return xlsxResponse(await toXlsx([upcoming, past], meta), "mise-drops.xlsx");
    }
    if (!inventory) return new Response("No inventory yet.", { status: 404 });
    const under: Sheet = { name: "Tagged under market", note: "New tag is 95% of market, so the card still moves.",
      columns: [{ key: "title", header: "Card", width: 60 }, { key: "tagged", header: "Tagged", format: "date" }, { key: "tag", header: "Tag", format: "money" },
        { key: "market", header: "Market", format: "money" }, { key: "suggest", header: "New tag", format: "money" }],
      rows: inventory.underpriced.map((x) => ({ title: x.title, tagged: x.pricedOn, tag: x.list, market: x.market, suggest: x.suggest })) };
    const aging: Sheet = { name: "Over 120 days",
      columns: [{ key: "title", header: "Card", width: 60 }, { key: "days", header: "Days", format: "int" }, { key: "cost", header: "Cost", format: "money" },
        { key: "tag", header: "Tag", format: "money" }, { key: "market", header: "Market", format: "money" }, { key: "suggest", header: "Try", format: "money" }],
      rows: inventory.aging.map((x) => ({ title: x.title, days: x.days, cost: x.cost, tag: x.list, market: x.market, suggest: x.suggest })) };
    const sealed: Sheet = { name: "Sealed",
      columns: [{ key: "name", header: "Box", width: 40 }, { key: "onHand", header: "On hand", format: "int" }, { key: "cost", header: "Cost", format: "money" },
        { key: "market", header: "Market", format: "money" }, { key: "sold", header: "Sold, 4 weeks", format: "int" }],
      rows: inventory.sealed.map((x) => ({ name: x.product.name, onHand: x.onHand, cost: x.costEach, market: x.market, sold: x.soldLast4w })) };
    return xlsxResponse(await toXlsx([under, aging, sealed], meta), "mise-inventory.xlsx");
  }

  const b = await getBrief(session);
  if (kind === "week-ahead.xlsx") {
    const f = b.forecast;
    const learned: Sheet = { name: "What Mise learned", columns: [{ key: "label", header: "Factor", width: 22 }, { key: "status", header: "Status", width: 16 }, { key: "evidence", header: "Evidence", width: 90 }],
      rows: f.factors.map((x) => ({ label: x.label, status: STATUS[x.status], evidence: x.evidence })) };
    if (f.status === "calibrating") {
      return xlsxResponse(await toXlsx([learned], meta), "mise-week-ahead.xlsx");
    }
    const days: Sheet = { name: "Week ahead", note: `Ranges: ${f.accuracy.inRangePct}% of the last ${f.accuracy.days} days landed inside them. Average miss ${f.accuracy.averageMissPct}%.`,
      columns: [{ key: "date", header: "Date", format: "date" }, { key: "weekday", header: "Day" }, { key: "orders", header: "Orders", format: "int" }, { key: "low", header: "Low", format: "int" },
        { key: "high", header: "High", format: "int" }, { key: "sales", header: "Expected sales", format: "money", width: 16 }, { key: "weather", header: "Weather", width: 18 }, { key: "notes", header: "Notes", width: 70 }],
      rows: f.days.map((d) => ({ date: d.date, weekday: d.weekday, orders: d.orders, low: d.low, high: d.high, sales: d.salesCents,
        weather: d.weather ? `${d.weather.rainy ? "Rain, " : ""}${Math.round(d.weather.highC * 9 / 5 + 32)} F high` : "", notes: [...d.reasons.filter((r) => r.effect).map((r) => r.label), ...d.unknowns.map((u) => `${u.title}: first time, no adjustment`)].join("; ") })) };
    const hourly: Sheet = { name: "Hourly", columns: [{ key: "date", header: "Date", format: "date" }, { key: "hour", header: "Hour" }, { key: "orders", header: "Orders", format: "int" },
      { key: "low", header: "Low", format: "int" }, { key: "high", header: "High", format: "int" }, { key: "usual", header: "Usual staff", format: "int" }, { key: "plan", header: "Planned staff", format: "int" }],
      rows: f.days.flatMap((d) => d.hours.map((h) => ({ date: d.date, hour: hourLabel(h.hour), orders: h.orders, low: h.low, high: h.high, usual: h.staffUsual, plan: h.staffNeeded }))) };
    const staffing: Sheet = { name: "Staffing changes", columns: [{ key: "date", header: "Date", format: "date" }, { key: "weekday", header: "Day" }, { key: "hours", header: "Hours", width: 16 },
      { key: "usual", header: "Usual", format: "int" }, { key: "needed", header: "Planned", format: "int" }, { key: "delta", header: "Labor hours", format: "int" }, { key: "cost", header: "Labor cost", format: "money" }],
      rows: f.staffing.map((s) => ({ date: s.date, weekday: s.weekday, hours: `${hourLabel(s.from)} to ${hourLabel(s.to)}`, usual: s.usual, needed: s.needed, delta: s.deltaHours, cost: s.deltaCents })) };
    return xlsxResponse(await toXlsx([days, hourly, staffing, learned], meta), "mise-week-ahead.xlsx");
  }

  if (kind === "leaks.xlsx") {
    return xlsxResponse(await toXlsx([{ name: "Leaks", note: `Data through ${b.end}. Weekly amounts.`,
      columns: [{ key: "type", header: "Type", width: 24 }, { key: "title", header: "Finding", width: 80 }, { key: "amount", header: "Per week", format: "money" }, { key: "kind", header: "Kind" },
        { key: "confidence", header: "Confidence" }, { key: "fix", header: "Fix", width: 50 }],
      rows: [...b.costFindings, ...b.salesFindings].map((f) => ({ type: FINDING_LABELS[f.type], title: f.title, amount: f.impactCents, kind: f.impactKind === "sales" ? "Lost sales" : "Cost", confidence: f.confidence.level, fix: f.fix.label })) }], meta), "mise-leaks.xlsx");
  }

  if (kind === "money.xlsx") {
    const rows = await (await db()).asUser(session.userId, (sql) => sql.query<Record<string, unknown>>(
      `select c.display_name as customer, r.visited_at::date::text as visited, r.amount_cents from recoveries r join customers c on c.id = r.customer_id
        where r.business_id = $1 order by r.visited_at`, [session.businessId]));
    return xlsxResponse(await toXlsx([{ name: "Recovered", note: "Visits within 30 days of a win-back text. Each order counted once.",
      columns: [{ key: "customer", header: "Customer" }, { key: "visited", header: "Visit", format: "date" }, { key: "amount_cents", header: "Spent", format: "money" }], rows }], meta), "mise-money-recovered.xlsx");
  }
  return new Response("Not found.", { status: 404 });
}
