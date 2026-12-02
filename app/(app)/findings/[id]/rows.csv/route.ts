import { getSession } from "@/auth/session";
import { getFinding } from "@/brief/service";
import { db } from "@/db";

// Every source row behind a finding, as CSV. Values are prefixed to stop spreadsheet formula injection.
const esc = (v: unknown) => {
  let s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const QUERIES: Record<string, string> = {
  shifts: `select s.id, t.display_name as team_member, s.start_at, s.end_at, s.hourly_wage_cents from shifts s join team_members t on t.id = s.team_member_id where s.business_id = $1 and s.id = any($2::uuid[]) order by s.start_at`,
  invoice_lines: `select l.id, s.name as supplier, l.invoice_number, l.invoice_date::text, l.supplier_sku, l.description, l.quantity_milli, l.unit, l.pack_count, l.pack_size_milli, l.pack_unit, l.line_total_cents from invoice_lines l join suppliers s on s.id = l.supplier_id where l.business_id = $1 and l.id = any($2::uuid[]) order by l.invoice_date`,
  order_line_items: `select li.id, o.external_id as order_id, o.closed_at, li.name_at_sale, li.quantity, li.gross_cents, li.discount_cents, li.discount_name, li.net_cents from order_line_items li join orders o on o.id = li.order_id where li.business_id = $1 and li.id = any($2::uuid[]) order by o.closed_at`,
  customers: `select c.id, c.display_name, o.external_id as order_id, o.closed_at, (select sum(net_cents) from order_line_items li where li.order_id = o.id) as net_cents from customers c join orders o on o.customer_id = c.id and o.state = 'completed' where c.business_id = $1 and c.id = any($2::uuid[]) order by c.display_name, o.closed_at`,
};

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Sign in to download.", { status: 401 });
  const { id } = await params;
  const found = /^[0-9a-f]{12}$/.test(id) ? await getFinding(session, id) : null;
  if (!found) return new Response("Not found.", { status: 404 });
  const src = found.finding.evidence[0]!.sourceIds;
  const lineIds = (found.finding.payload?.lineIds as string[] | undefined) ?? [];
  const rows = await (await db()).asUser(session.userId, async (sql) => {
    const main = await sql.query<Record<string, unknown>>(QUERIES[src.table]!, [session.businessId, src.ids]);
    const extra = lineIds.length && src.table !== "order_line_items" ? await sql.query<Record<string, unknown>>(QUERIES.order_line_items!, [session.businessId, lineIds]) : [];
    return [...main.map((r) => ({ source: src.table, ...r })), ...extra.map((r) => ({ source: "order_line_items", ...r }))] as Array<Record<string, unknown>>;
  });
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const body = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n") + "\n";
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="mise-${found.finding.type}-source-rows.csv"`, "cache-control": "no-store" },
  });
}
