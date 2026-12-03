import type { Sql } from "@/db/client";
import { localParts } from "@/lib/time";
import { loadCollect, type Collect } from "@/collectibles/data";

// Everything the findings need for one business, loaded once. Orders after the
// last complete sync (data_complete_through) are excluded, so a partial sync
// can never produce a finding. Canceled (voided) orders are excluded. Refunds
// are applied to the line they refund, on the original sale's date.

export interface Line {
  id: string; orderId: string; closedAt: Date; date: string; hour: number; weekday: number;
  locationId: string; customerId: string | null; itemId: string | null; name: string; category: string;
  qty: number; gross: number; discount: number; discountName: string | null; net: number;
  refundQty: number; refundCents: number;
}
export interface Shift { id: string; locationId: string; member: string; start: Date; end: Date; wage: number }
export interface InvoiceLine {
  id: string; supplierId: string; supplier: string; sku: string; description: string; invoiceNumber: string; date: string;
  quantityMilli: number; unit: string; packCount: number; packSizeMilli: number; packUnit: string; totalCents: number;
}
export interface Mapping {
  supplierId: string; sku: string; kind: "ingredient" | "finished_good" | "not_menu"; itemId: string | null;
  usageMilli: number | null; usageUnit: string | null; perishable: boolean;
}
export interface Item { id: string; name: string; category: string; deleted: boolean; price: number | null }
export interface Customer { id: string; name: string; phone: string | null; consent: "granted" | "none" | "revoked"; consentSource: string | null }

export interface Dataset {
  businessId: string;
  timezone: string;
  settings: { salesPerLaborHourCents: number; wasteAllowance: number; wasteFlag: number };
  completeThrough: Date | null;
  locations: Array<{ id: string; name: string }>;
  items: Map<string, Item>;
  lines: Line[];
  openDates: Set<string>; // dates with at least one completed order
  shifts: Shift[];
  invoices: InvoiceLine[];
  mappings: Mapping[];
  customers: Map<string, Customer>;
  winbackCustomers: Map<string, Date>; // customer -> last win-back message time
  weather: Map<string, { kind: "actual" | "forecast"; precipTenthsMm: number; maxTenthsC: number; source: string }>;
  events: Array<{ id: string; kind: string; title: string; startsOn: string; endsOn: string }>;
  location: { lat: number; lng: number } | null;
  /** Business type from onboarding: "cafe", "collectibles", ... */
  kind?: string;
  /** Sealed product, singles and market prices, for businesses that track them. */
  collect?: Collect;
}

export async function loadDataset(sql: Sql, businessId: string): Promise<Dataset> {
  const [b] = await sql.query<{ timezone: string; settings: Record<string, number>; data_complete_through: Date | null }>(
    `select timezone, settings, data_complete_through from businesses where id = $1`, [businessId]);
  if (!b) throw new Error("business not found");
  const tz = b.timezone;
  const until = b.data_complete_through ?? new Date(0);

  const [weatherRows, eventRows] = await Promise.all([
    sql.query<{ date: string; kind: "actual" | "forecast"; precip_tenths_mm: number; temp_max_tenths_c: number; source: string }>(
      `select date::text as date, kind, precip_tenths_mm, temp_max_tenths_c, source from weather_days where business_id = $1 order by date, kind desc`, [businessId]),
    sql.query<{ id: string; kind: string; title: string; starts_on: string; ends_on: string }>(
      `select id, kind, title, starts_on::text as starts_on, ends_on::text as ends_on from planned_events where business_id = $1 order by starts_on`, [businessId]),
  ]);
  const [locations, items, rawLines, rawShifts, invoices, mappings, customers, winbacks] = await Promise.all([
    sql.query<{ id: string; name: string }>(`select id, name from locations where business_id = $1 order by name`, [businessId]),
    sql.query<{ id: string; name: string; category: string; is_deleted: boolean; current_price_cents: number | null }>(
      `select id, name, category, is_deleted, current_price_cents from catalog_items where business_id = $1`, [businessId]),
    sql.query<{ id: string; order_id: string; closed_at: Date; location_id: string; customer_id: string | null; catalog_item_id: string | null;
      name_at_sale: string; category_at_sale: string; quantity: number; gross_cents: number; discount_cents: number; discount_name: string | null;
      net_cents: number; refund_qty: number; refund_cents: number }>(
      `select li.id, li.order_id, o.closed_at, o.location_id, o.customer_id, li.catalog_item_id, li.name_at_sale, li.category_at_sale,
              li.quantity, li.gross_cents, li.discount_cents, li.discount_name, li.net_cents,
              coalesce(r.qty, 0)::int as refund_qty, coalesce(r.cents, 0)::bigint as refund_cents
         from order_line_items li
         join orders o on o.id = li.order_id
         left join (select line_item_id, sum(quantity) as qty, sum(amount_cents) as cents from refunds where business_id = $1 group by line_item_id) r
           on r.line_item_id = li.id
        where li.business_id = $1 and o.state = 'completed' and o.closed_at < $2
        order by o.closed_at`, [businessId, until]),
    sql.query<{ id: string; location_id: string; display_name: string; start_at: Date; end_at: Date; hourly_wage_cents: number }>(
      `select s.id, s.location_id, t.display_name, s.start_at, s.end_at, s.hourly_wage_cents
         from shifts s join team_members t on t.id = s.team_member_id where s.business_id = $1 and s.start_at < $2 order by s.start_at`, [businessId, until]),
    sql.query<{ id: string; supplier_id: string; supplier: string; supplier_sku: string; description: string; invoice_number: string; invoice_date: string;
      quantity_milli: number; unit: string; pack_count: number; pack_size_milli: number; pack_unit: string; line_total_cents: number }>(
      `select l.id, l.supplier_id, s.name as supplier, l.supplier_sku, l.description, l.invoice_number, l.invoice_date::text as invoice_date, l.quantity_milli, l.unit,
              l.pack_count, l.pack_size_milli, l.pack_unit, l.line_total_cents
         from invoice_lines l join suppliers s on s.id = l.supplier_id where l.business_id = $1 order by l.invoice_date, l.invoice_number`, [businessId]),
    sql.query<{ supplier_id: string; supplier_sku: string; kind: Mapping["kind"]; catalog_item_id: string | null; usage_milli: number | null; usage_unit: string | null; perishable: boolean }>(
      `select supplier_id, supplier_sku, kind, catalog_item_id, usage_milli, usage_unit, perishable from ingredient_mappings where business_id = $1`, [businessId]),
    sql.query<{ id: string; display_name: string; phone_e164: string | null; sms_consent: Customer["consent"]; sms_consent_source: string | null }>(
      `select id, display_name, phone_e164, sms_consent, sms_consent_source from customers where business_id = $1`, [businessId]),
    sql.query<{ customer_id: string; sent_at: Date }>(
      `select m.customer_id, max(coalesce(m.sent_at, m.created_at)) as sent_at from action_messages m join actions a on a.id = m.action_id
        where m.business_id = $1 and a.kind = 'winback' and a.status <> 'cancelled' group by m.customer_id`, [businessId]),
  ]);

  const lines: Line[] = rawLines.map((r) => {
    const p = localParts(r.closed_at, tz);
    return {
      id: r.id, orderId: r.order_id, closedAt: r.closed_at, date: p.date, hour: p.hour, weekday: p.weekday, locationId: r.location_id,
      customerId: r.customer_id, itemId: r.catalog_item_id, name: r.name_at_sale, category: r.category_at_sale, qty: r.quantity,
      gross: r.gross_cents, discount: r.discount_cents, discountName: r.discount_name, net: r.net_cents,
      refundQty: Math.min(r.refund_qty, r.quantity), refundCents: Math.min(r.refund_cents, r.net_cents),
    };
  });

  const s = b.settings ?? {};
  const collect = await loadCollect(sql, businessId, s as Record<string, unknown>);
  return {
    kind: typeof (s as Record<string, unknown>).kind === "string" ? String((s as Record<string, unknown>).kind) : "cafe",
    collect,
    businessId, timezone: tz,
    settings: {
      salesPerLaborHourCents: Number(s.salesPerLaborHourCents ?? 9000),
      wasteAllowance: Number(s.wasteAllowance ?? 0.15),
      wasteFlag: Number(s.wasteFlag ?? 0.25),
    },
    completeThrough: b.data_complete_through,
    locations,
    items: new Map(items.map((i) => [i.id, { id: i.id, name: i.name, category: i.category, deleted: i.is_deleted, price: i.current_price_cents }])),
    lines,
    openDates: new Set(lines.map((l) => l.date)),
    shifts: rawShifts.map((r) => ({ id: r.id, locationId: r.location_id, member: r.display_name, start: r.start_at, end: r.end_at, wage: r.hourly_wage_cents })),
    invoices: invoices.map((r) => ({
      id: r.id, supplierId: r.supplier_id, supplier: r.supplier, sku: r.supplier_sku, description: r.description, invoiceNumber: r.invoice_number,
      date: r.invoice_date, quantityMilli: r.quantity_milli, unit: r.unit, packCount: r.pack_count, packSizeMilli: r.pack_size_milli,
      packUnit: r.pack_unit, totalCents: r.line_total_cents,
    })),
    mappings: mappings.map((m) => ({ supplierId: m.supplier_id, sku: m.supplier_sku, kind: m.kind, itemId: m.catalog_item_id, usageMilli: m.usage_milli, usageUnit: m.usage_unit, perishable: m.perishable })),
    customers: new Map(customers.map((c) => [c.id, { id: c.id, name: c.display_name, phone: c.phone_e164, consent: c.sms_consent, consentSource: c.sms_consent_source }])),
    winbackCustomers: new Map(winbacks.map((w) => [w.customer_id, w.sent_at])),
    // Actual weather wins over a forecast for the same day (rows are ordered so "actual" comes last).
    weather: new Map(weatherRows.map((w) => [w.date, { kind: w.kind, precipTenthsMm: w.precip_tenths_mm, maxTenthsC: w.temp_max_tenths_c, source: w.source }])),
    events: eventRows.map((e) => ({ id: e.id, kind: e.kind, title: e.title, startsOn: e.starts_on, endsOn: e.ends_on })),
    location: typeof s.lat === "number" && typeof s.lng === "number" ? { lat: s.lat, lng: s.lng } : null,
  };
}

/** Name to show for an item: current name, or last name at sale if it was removed from the menu. */
export function itemName(ds: Dataset, itemId: string | null, fallback: string): string {
  const it = itemId ? ds.items.get(itemId) : undefined;
  if (!it) return fallback;
  return it.deleted ? `${fallback} (no longer on the menu)` : it.name;
}

export const netUnits = (l: Line) => l.qty - l.refundQty;
export const netCents = (l: Line) => l.net - l.refundCents;
