import type { Sql } from "@/db/client";
import type { DismissReason } from "@/findings/steps";
import { ASIDE_DAYS } from "@/findings/setAside";

// Taking a decision back. An approval is cancelled, not deleted, so the record shows both.
// Win-back texts cannot be taken back: they have been sent.

export async function undoApprovals(sql: Sql, a: { businessId: string; userId: string; keys: string[]; now: Date }): Promise<number> {
  const rows = await sql.query<{ id: string; payload: { instruction?: string } }>(
    `update actions set status = 'cancelled' where business_id = $1 and finding_key = any($2::text[]) and status = 'approved' and kind <> 'winback' returning id, payload`,
    [a.businessId, a.keys]);
  for (const r of rows) {
    await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'approval.undone',$3,$4)`,
      [a.businessId, a.userId, JSON.stringify({ action_id: r.id, instruction: r.payload.instruction }), a.now]);
  }
  return rows.length;
}

export async function dismissFinding(sql: Sql, a: { businessId: string; userId: string; key: string; title: string; reason: DismissReason; now: Date }): Promise<boolean> {
  await sql.query(`delete from dismissals where business_id = $1 and finding_key = $2 and created_at <= $3::timestamptz - make_interval(days => $4)`, [a.businessId, a.key, a.now, ASIDE_DAYS]);
  const rows = await sql.query(
    `insert into dismissals(business_id, finding_key, reason, created_by, created_at) values ($1,$2,$3,$4,$5) on conflict (business_id, finding_key) do nothing returning id`,
    [a.businessId, a.key, a.reason, a.userId, a.now]);
  if (!rows.length) return false;
  await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'leak.set_aside',$3,$4)`,
    [a.businessId, a.userId, JSON.stringify({ title: a.title, reason: a.reason }), a.now]);
  return true;
}

export async function restoreFinding(sql: Sql, a: { businessId: string; userId: string; key: string; title: string; now: Date }): Promise<boolean> {
  const rows = await sql.query(`delete from dismissals where business_id = $1 and finding_key = $2 returning id`, [a.businessId, a.key]);
  if (!rows.length) return false;
  await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'leak.brought_back',$3,$4)`,
    [a.businessId, a.userId, JSON.stringify({ title: a.title }), a.now]);
  return true;
}
