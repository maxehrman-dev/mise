import "server-only";
import { db } from "@/db";
import type { Session } from "@/auth/session";
import type { Finding } from "@/findings/types";

export const QUERIES: Record<string, string> = {
  shifts: `select s.id, t.display_name as team_member, s.start_at, s.end_at, s.hourly_wage_cents from shifts s join team_members t on t.id = s.team_member_id where s.business_id = $1 and s.id = any($2::uuid[]) order by s.start_at`,
  invoice_lines: `select l.id, s.name as supplier, l.invoice_number, l.invoice_date::text, l.supplier_sku, l.description, l.quantity_milli, l.unit, l.pack_count, l.pack_size_milli, l.pack_unit, l.line_total_cents from invoice_lines l join suppliers s on s.id = l.supplier_id where l.business_id = $1 and l.id = any($2::uuid[]) order by l.invoice_date`,
  order_line_items: `select li.id, o.external_id as order_id, o.closed_at, li.name_at_sale, li.quantity, li.gross_cents, li.discount_cents, li.discount_name, li.net_cents from order_line_items li join orders o on o.id = li.order_id where li.business_id = $1 and li.id = any($2::uuid[]) order by o.closed_at`,
  customers: `select c.id, c.display_name, o.external_id as order_id, o.closed_at, (select sum(net_cents) from order_line_items li where li.order_id = o.id) as net_cents from customers c join orders o on o.customer_id = c.id and o.state = 'completed' where c.business_id = $1 and c.id = any($2::uuid[]) order by c.display_name, o.closed_at`,
  inventory_items: `select i.id, i.title, i.grade, i.acquired_on::text, i.acquired_via, i.cost_cents, i.list_price_cents, i.priced_on::text, i.sold_on::text, i.sold_cents from inventory_items i where i.business_id = $1 and i.id = any($2::uuid[]) order by i.acquired_on`,
};

/** Every source row behind a finding, read as the signed-in user (row-level security applies). */
export async function sourceRows(session: Session, finding: Finding): Promise<Array<Record<string, unknown>>> {
  const src = finding.evidence[0]!.sourceIds;
  const lineIds = (finding.payload?.lineIds as string[] | undefined) ?? [];
  return (await db()).asUser(session.userId, async (sql) => {
    const main = await sql.query<Record<string, unknown>>(QUERIES[src.table]!, [session.businessId, src.ids]);
    const extra = lineIds.length && src.table !== "order_line_items" ? await sql.query<Record<string, unknown>>(QUERIES.order_line_items!, [session.businessId, lineIds]) : [];
    return [...main.map((r) => ({ source: src.table, ...r })), ...extra.map((r) => ({ source: "order_line_items", ...r }))] as Array<Record<string, unknown>>;
  });
}
