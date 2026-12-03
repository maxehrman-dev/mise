import type { Sql } from "@/db/client";
import { addDays, localParts, zonedTime } from "@/lib/time";

// Win-back for lapsed regulars. Only customers with recorded consent are texted.
// Everyone else is listed with the reason they were skipped. Texts go out only
// between 8am and 9pm in the business time zone; later approvals wait until 8am.

export const STOP_LINE = "Reply STOP to opt out.";
export const MAX_LENGTH = 320;

/** The suggested text, in the words this kind of business would use. The owner edits it before sending. */
export function defaultTemplate(businessName: string, kind = "cafe"): string {
  const short = businessName.replace(/\s+caf[eé]$/i, "").replace(/\s+(&|and)\s+.*$/i, "").replace(/\s+cards$/i, "");
  if (kind === "cafe") return `Hi {first}, we have missed you at ${short}. Your next drink is on us this week. ${STOP_LINE}`;
  if (kind === "collectibles") return `Hi {first}, it has been a while at ${short}. New releases are in this week and we set one aside for regulars. ${STOP_LINE}`;
  if (kind === "restaurant") return `Hi {first}, we have missed you at ${short}. Come in this week and dessert is on us. ${STOP_LINE}`;
  return `Hi {first}, we have missed you at ${short}. Stop by this week and say hello. ${STOP_LINE}`;
}

export function renderMessage(template: string, displayName: string): string {
  const first = displayName.trim().split(/\s+/)[0] || "there";
  let body = template.replace(/\{first\}/g, first).replace(/\s+/g, " ").trim();
  if (!/reply stop/i.test(body)) body = `${body} ${STOP_LINE}`;
  return body;
}

export type Recipient = { id: string; name: string; phone: string | null; send: boolean; reason: string | null };

export function recipientStatus(c: { id: string; display_name: string; phone_e164: string | null; sms_consent: string }): Recipient {
  if (!c.phone_e164) return { id: c.id, name: c.display_name, phone: null, send: false, reason: "No phone number on file" };
  if (c.sms_consent === "revoked") return { id: c.id, name: c.display_name, phone: c.phone_e164, send: false, reason: "Opted out of texts" };
  if (c.sms_consent !== "granted") return { id: c.id, name: c.display_name, phone: c.phone_e164, send: false, reason: "Never agreed to texts" };
  return { id: c.id, name: c.display_name, phone: c.phone_e164, send: true, reason: null };
}

/** Next allowed send time: now if between 8am and 9pm local, else 8am the next morning. */
export function sendWindow(now: Date, tz: string): { sendNow: boolean; at: Date } {
  const p = localParts(now, tz);
  if (p.hour >= 8 && p.hour < 21) return { sendNow: true, at: now };
  const day = p.hour < 8 ? p.date : addDays(p.date, 1);
  return { sendNow: false, at: zonedTime(day, 8, 0, tz) };
}

export async function loadRecipients(sql: Sql, businessId: string, customerIds: string[]): Promise<Recipient[]> {
  if (!customerIds.length) return [];
  const rows = await sql.query<{ id: string; display_name: string; phone_e164: string | null; sms_consent: string }>(
    `select id, display_name, phone_e164, sms_consent from customers where business_id = $1 and id = any($2::uuid[]) order by display_name`,
    [businessId, customerIds]);
  return rows.map(recipientStatus);
}

export interface SendSummary { actionId: string; sent: number; stubbed: number; queued: number; skipped: number; failed: number; queuedFor: Date | null }

/** Records the approval and every message. `send` does the delivery (stubbed in demo mode). */
export async function approveWinback(sql: Sql, args: {
  businessId: string; userId: string; findingKey: string; snapshot: unknown; template: string; customerIds: string[]; now: Date; tz: string;
  send: (to: string, body: string) => Promise<{ status: "stubbed" } | { status: "sent"; id: string } | { status: "failed"; error: string }>;
}): Promise<SendSummary | { error: string }> {
  const template = args.template.trim();
  if (!template.includes("{first}") && template.length < 10) return { error: "Write a message first." };
  if (renderMessage(template, "Alexandria").length > MAX_LENGTH) return { error: `Keep the message under ${MAX_LENGTH} characters so it sends as one or two texts.` };

  const [action] = await sql.query<{ id: string }>(
    `insert into actions(business_id, kind, finding_key, finding_snapshot, status, payload, approved_by, approved_at)
     values ($1,'winback',$2,$3,'sent',$4,$5,$6)
     on conflict (business_id, finding_key) where status <> 'cancelled' do nothing returning id`,
    [args.businessId, args.findingKey, JSON.stringify(args.snapshot), JSON.stringify({ template }), args.userId, args.now]);
  if (!action) return { error: "This win-back was already approved. Nothing was sent twice." };

  const recipients = await loadRecipients(sql, args.businessId, args.customerIds);
  const window = sendWindow(args.now, args.tz);
  const summary: SendSummary = { actionId: action.id, sent: 0, stubbed: 0, queued: 0, skipped: 0, failed: 0, queuedFor: window.sendNow ? null : window.at };
  for (const r of recipients) {
    const body = renderMessage(template, r.name);
    if (!r.send) {
      await sql.query(`insert into action_messages(business_id, action_id, customer_id, body, status, skip_reason) values ($1,$2,$3,null,'skipped',$4)`,
        [args.businessId, action.id, r.id, r.reason]);
      summary.skipped++;
      continue;
    }
    if (!window.sendNow) {
      await sql.query(`insert into action_messages(business_id, action_id, customer_id, body, status, scheduled_for) values ($1,$2,$3,$4,'queued',$5)`,
        [args.businessId, action.id, r.id, body, window.at]);
      summary.queued++;
      continue;
    }
    const res = await args.send(r.phone!, body);
    await sql.query(`insert into action_messages(business_id, action_id, customer_id, body, status, provider_id, sent_at, skip_reason) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [args.businessId, action.id, r.id, body, res.status, res.status === "sent" ? res.id : null, res.status === "failed" ? null : args.now, res.status === "failed" ? res.error : null]);
    summary[res.status]++;
  }
  await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'winback.approved',$3,$4)`,
    [args.businessId, args.userId, JSON.stringify({ action_id: action.id, template, ...summary, actionId: undefined }), args.now]);
  return summary;
}

/** STOP-style keywords revoke consent; START restores it. */
export function optKeyword(body: string): "stop" | "start" | null {
  const w = body.trim().toUpperCase().replace(/[^A-Z ]/g, "").trim();
  if (["STOP", "STOPALL", "UNSUBSCRIBE", "END", "QUIT", "CANCEL", "OPT OUT", "OPTOUT", "REVOKE"].includes(w)) return "stop";
  if (["START", "UNSTOP", "YES"].includes(w)) return "start";
  return null;
}
