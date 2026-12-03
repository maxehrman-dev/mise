import type { Sql } from "@/db/client";
import type { PlanState } from "@/verticals";

export async function loadPlanState(sql: Sql, businessId: string): Promise<PlanState> {
  const [r] = await sql.query<PlanState>(
    `select exists(select 1 from connections where business_id = $1 and provider = 'square' and status = 'connected') as "squareConnected",
            (select count(*)::int from invoice_lines where business_id = $1) as "invoiceLines",
            (select count(*)::int from supplies where business_id = $1) as supplies,
            (select count(*)::int from products where business_id = $1) as products,
            (select count(*)::int from inventory_items where business_id = $1) as singles,
            (select count(*)::int from planned_events where business_id = $1) as plans`, [businessId]);
  return r!;
}
