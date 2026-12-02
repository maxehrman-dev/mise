import type { Db } from "@/db/client";

/** Sends win-back texts that were waiting for 8am. Consent is re-checked at send time. */
export async function flushQueued(db: Db, now: Date, send: (to: string, body: string) => Promise<{ status: "stubbed" } | { status: "sent"; id: string } | { status: "failed"; error: string }>) {
  const due = await db.query<{ id: string; body: string; phone_e164: string | null; sms_consent: string }>(
    `select m.id, m.body, c.phone_e164, c.sms_consent from action_messages m join customers c on c.id = m.customer_id
      where m.status = 'queued' and m.scheduled_for <= $1 limit 500`, [now]);
  for (const m of due) {
    if (m.sms_consent !== "granted" || !m.phone_e164) {
      await db.query(`update action_messages set status = 'skipped', skip_reason = 'Opted out before sending' where id = $1`, [m.id]);
      continue;
    }
    const r = await send(m.phone_e164, m.body);
    await db.query(`update action_messages set status = $2, provider_id = $3, sent_at = $4, skip_reason = $5 where id = $1`,
      [m.id, r.status, r.status === "sent" ? r.id : null, r.status === "failed" ? null : now, r.status === "failed" ? r.error : null]);
  }
  return due.length;
}
