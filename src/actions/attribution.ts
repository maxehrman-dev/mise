import type { Sql } from "@/db/client";

// Win-back attribution. A customer counts as recovered only if they visit within
// 30 days of the message. The earliest message wins. Each order is counted once
// (recoveries.order_id is unique), so no dollar is ever counted twice.

export const ATTRIBUTION_DAYS = 30;

export async function attributeRecoveries(sql: Sql, businessId: string, asOf: Date): Promise<number> {
  const rows = await sql.query<{ id: string }>(
    `with first_message as (
       select distinct on (m.customer_id) m.customer_id, m.action_id, m.sent_at
         from action_messages m
         join actions a on a.id = m.action_id and a.kind = 'winback'
        where m.business_id = $1 and m.status in ('sent', 'stubbed') and m.sent_at is not null
        order by m.customer_id, m.sent_at asc
     ),
     visits as (
       select f.action_id, o.customer_id, o.id as order_id, o.closed_at,
              (select coalesce(sum(li.net_cents), 0) from order_line_items li where li.order_id = o.id)
            - (select coalesce(sum(r.amount_cents), 0) from refunds r where r.order_id = o.id) as amount
         from first_message f
         join orders o on o.business_id = $1 and o.customer_id = f.customer_id and o.state = 'completed'
                      and o.closed_at > f.sent_at
                      and o.closed_at <= f.sent_at + make_interval(days => $3)
                      and o.closed_at <= $2
     )
     insert into recoveries (business_id, action_id, customer_id, order_id, amount_cents, visited_at)
     select $1, action_id, customer_id, order_id, greatest(amount, 0), closed_at from visits
     on conflict (order_id) do nothing
     returning id`,
    [businessId, asOf, ATTRIBUTION_DAYS],
  );
  return rows.length;
}
