import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { env } from "@/env";
import { db } from "@/db";
import { loadDataset } from "@/findings/dataset";
import { computeBrief, withoutSetAside } from "@/findings/engine";
import { loadSetAside } from "@/findings/setAside";
import { briefEmail } from "@/email/brief";
import { log } from "@/lib/log";

// Monday morning brief email. Off unless RESEND_API_KEY and BRIEF_FROM_EMAIL are set.
export const maxDuration = 300;

export async function GET(req: Request) {
  const e = env();
  const want = `Bearer ${e.CRON_SECRET ?? ""}`;
  const got = req.headers.get("authorization") ?? "";
  if (!e.CRON_SECRET || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) return NextResponse.json({ ok: false }, { status: 401 });
  if (!e.features.email) return NextResponse.json({ ok: true, skipped: "email is off" });
  const d = await db();
  const resend = new Resend(e.RESEND_API_KEY);
  const owners = await d.query<{ business_id: string; name: string; email: string | null }>(
    `select b.id as business_id, b.name, u.email from businesses b join memberships m on m.business_id = b.id and m.role = 'owner'
       join auth.users u on u.id = m.user_id where not b.is_sample`);
  let sent = 0;
  for (const o of owners) {
    if (!o.email) continue;
    const now = new Date();
    const brief = withoutSetAside(computeBrief(await loadDataset(d, o.business_id), now), await loadSetAside(d, o.business_id, now));
    const mail = briefEmail(brief, o.name, e.APP_URL);
    const { error } = await resend.emails.send({ from: e.BRIEF_FROM_EMAIL!, to: o.email, subject: mail.subject, html: mail.html, text: mail.text });
    if (error) log.warn("brief.email_failed", { business: o.business_id, error: error.message });
    else sent++;
  }
  return NextResponse.json({ ok: true, sent });
}
