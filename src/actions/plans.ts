import type { Sql } from "@/db/client";
import type { StaffingChange } from "@/forecast/engine";
import { hourLabel } from "@/lib/time";

// Staffing changes and planned events. Approving a staffing change records the
// decision and the exact instruction; Mise never edits the schedule in Square.

export const staffingKey = (c: Pick<StaffingChange, "date" | "from" | "to">) => `forecast:staff:${c.date}:${c.from}-${c.to}`;

export function staffingInstruction(c: StaffingChange): string {
  const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
  return `${c.weekday} ${hourLabel(c.from)} to ${hourLabel(c.to)}: schedule ${people(c.needed)} instead of ${c.usual}`;
}

export async function approveStaffing(sql: Sql, args: { businessId: string; userId: string; changes: StaffingChange[]; now: Date }): Promise<{ approved: number }> {
  let approved = 0;
  for (const c of args.changes) {
    const [row] = await sql.query<{ id: string }>(
      `insert into actions(business_id, kind, finding_key, finding_snapshot, status, payload, approved_by, approved_at)
       values ($1,'schedule_change',$2,$3,'approved',$4,$5,$6)
       on conflict (business_id, finding_key) where status <> 'cancelled' do nothing returning id`,
      [args.businessId, staffingKey(c), JSON.stringify({ title: staffingInstruction(c), ...c }),
        JSON.stringify({ instruction: staffingInstruction(c), date: c.date, deltaCents: c.deltaCents, deltaHours: c.deltaHours }), args.userId, args.now]);
    if (!row) continue;
    approved++;
    await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'staffing.approved',$3,$4)`,
      [args.businessId, args.userId, JSON.stringify({ action_id: row.id, instruction: staffingInstruction(c) }), args.now]);
  }
  return { approved };
}

export const PLAN_KINDS = {
  promo: "Promotion",
  product_launch: "New product",
  drop: "Drop or release day",
  collab: "Collab or pop-up",
  event: "Local event",
  school_break: "School break",
  closed: "Closed",
} as const;
export type PlanKind = keyof typeof PLAN_KINDS;

export async function addPlan(sql: Sql, args: { businessId: string; userId: string; kind: PlanKind; title: string; startsOn: string; endsOn: string; now: Date; id?: string }): Promise<{ id: string } | null> {
  const [row] = await sql.query<{ id: string }>(
    `insert into planned_events(id, business_id, kind, title, starts_on, ends_on, created_by) values (coalesce($7::uuid, gen_random_uuid()),$1,$2,$3,$4,$5,$6)
     on conflict (id) do nothing returning id`,
    [args.businessId, args.kind, args.title, args.startsOn, args.endsOn, args.userId, args.id ?? null]);
  if (!row) return null; // already added (a sandbox replay)
  await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'plan.added',$3,$4)`,
    [args.businessId, args.userId, JSON.stringify({ plan_id: row!.id, kind: args.kind, title: args.title, starts_on: args.startsOn, ends_on: args.endsOn }), args.now]);
  return row!;
}

export async function removePlan(sql: Sql, args: { businessId: string; userId: string; id: string; now: Date }): Promise<boolean> {
  const rows = await sql.query<{ id: string; title: string }>(`delete from planned_events where id = $1 and business_id = $2 returning id, title`, [args.id, args.businessId]);
  if (!rows.length) return false;
  await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'plan.removed',$3,$4)`,
    [args.businessId, args.userId, JSON.stringify({ plan_id: args.id, title: rows[0]!.title }), args.now]);
  return true;
}
