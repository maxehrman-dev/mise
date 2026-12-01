import "server-only";
import { WebhooksHelper } from "square";
import type { Db } from "@/db/client";

// Square webhooks. The signature is verified with Square's SDK before anything
// is read. Only oauth.authorization.revoked changes state today.

export async function verifySquareSignature(body: string, signature: string | null, signatureKey: string, notificationUrl: string) {
  if (!signature) return false;
  return WebhooksHelper.verifySignature({ requestBody: body, signatureHeader: signature, signatureKey, notificationUrl });
}

export async function handleSquareEvent(db: Db, event: { type?: string; merchant_id?: string; event_id?: string }) {
  if (event.type !== "oauth.authorization.revoked" || !event.merchant_id) return { handled: false };
  const rows = await db.tx(async (sql) => {
    const conns = await sql.query<{ id: string; business_id: string }>(
      `update connections set status = 'revoked', last_error = 'Square access was revoked from the Square Dashboard.', updated_at = now()
        where provider = 'square' and external_merchant_id = $1 and status <> 'revoked' returning id, business_id`,
      [event.merchant_id]);
    for (const c of conns) {
      await sql.query(`delete from connection_secrets where connection_id = $1`, [c.id]);
      await sql.query(`update sync_runs set status = 'cancelled', finished_at = now(), error = 'Square access was revoked.' where connection_id = $1 and status = 'running'`, [c.id]);
      await sql.query(`insert into audit_log(business_id, actor_kind, event, details) values ($1,'system','square.revoked',$2)`,
        [c.business_id, JSON.stringify({ event_id: event.event_id ?? null })]);
    }
    return conns;
  });
  return { handled: true, connections: rows.length };
}
