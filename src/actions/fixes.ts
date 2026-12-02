import type { Sql } from "@/db/client";
import type { Finding } from "@/findings/types";

// Approving a non-text fix records the decision and the exact instruction.
// Mise never changes anything in Square; the owner applies it there.

export async function approveFix(sql: Sql, args: { businessId: string; userId: string; finding: Finding; now: Date }): Promise<{ id: string } | { error: string }> {
  const f = args.finding;
  if (f.fix.kind === "winback") return { error: "Use the message below to approve a win-back." };
  const [row] = await sql.query<{ id: string }>(
    `insert into actions(business_id, kind, finding_key, finding_snapshot, status, payload, approved_by, approved_at)
     values ($1,$2,$3,$4,'approved',$5,$6,$7)
     on conflict (business_id, finding_key) where status <> 'cancelled' do nothing returning id`,
    [args.businessId, f.fix.kind, f.key, JSON.stringify({ title: f.title, impactCents: f.impactCents, facts: f.facts }),
      JSON.stringify({ instruction: f.fix.label, detail: f.fix.detail, savesCents: f.fix.savesCents }), args.userId, args.now]);
  if (!row) return { error: "This fix was already approved." };
  await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'fix.approved',$3,$4)`,
    [args.businessId, args.userId, JSON.stringify({ action_id: row.id, kind: f.fix.kind, instruction: f.fix.label }), args.now]);
  return row;
}
