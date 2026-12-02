import { NextResponse } from "next/server";
import { env } from "@/env";
import { db } from "@/db";
import { optKeyword } from "@/actions/winback";
import { clientIp, rateLimit } from "@/lib/rateLimit";

// Inbound texts. STOP-style replies revoke consent at once; START restores it.
// The request must carry a valid Twilio signature.
const EMPTY = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

export async function POST(req: Request) {
  const e = env();
  if (!e.TWILIO_AUTH_TOKEN) return new NextResponse(EMPTY, { status: 503, headers: { "content-type": "text/xml" } });
  const d = await db();
  if (!(await rateLimit(d, `twilio:${clientIp(req.headers)}`, 300, 60))) return new NextResponse(EMPTY, { status: 429, headers: { "content-type": "text/xml" } });
  const raw = await req.text();
  if (raw.length > 64 * 1024) return new NextResponse(EMPTY, { status: 413, headers: { "content-type": "text/xml" } });
  const params = Object.fromEntries(new URLSearchParams(raw));
  const { default: twilio } = await import("twilio");
  const url = new URL("/api/webhooks/twilio", e.APP_URL).toString();
  if (!twilio.validateRequest(e.TWILIO_AUTH_TOKEN, req.headers.get("x-twilio-signature") ?? "", url, params)) {
    return new NextResponse(EMPTY, { status: 401, headers: { "content-type": "text/xml" } });
  }
  const kind = optKeyword(params.Body ?? "");
  const from = params.From ?? "";
  if (kind && /^\+[1-9]\d{7,14}$/.test(from)) {
    await d.tx(async (sql) => {
      const rows = kind === "stop"
        ? await sql.query<{ business_id: string }>(`update customers set sms_consent = 'revoked', sms_consent_at = now(), sms_consent_source = 'Replied STOP' where phone_e164 = $1 and sms_consent <> 'revoked' returning business_id`, [from])
        : await sql.query<{ business_id: string }>(`update customers set sms_consent = 'granted', sms_consent_at = now(), sms_consent_source = 'Replied START' where phone_e164 = $1 returning business_id`, [from]);
      // Queued texts to this number are cancelled on STOP.
      if (kind === "stop") await sql.query(`update action_messages m set status = 'skipped', skip_reason = 'Opted out before sending' from customers c where c.id = m.customer_id and c.phone_e164 = $1 and m.status = 'queued'`, [from]);
      for (const r of rows) await sql.query(`insert into audit_log(business_id, actor_kind, event, details) values ($1,'system',$2,'{}')`, [r.business_id, kind === "stop" ? "sms.opted_out" : "sms.opted_in"]);
    });
  }
  return new NextResponse(EMPTY, { headers: { "content-type": "text/xml" } });
}
