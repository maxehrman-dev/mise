import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/env";
import { db } from "@/db";
import { squareConnector } from "@/connectors/square/connector";
import { attributeRecoveries } from "@/actions/attribution";
import { log } from "@/lib/log";
import { flushQueued } from "@/actions/queue";
import { sendSms } from "@/messaging/sms";

export const maxDuration = 300;

function authorized(req: Request) {
  const secret = env().CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  return Boolean(secret) && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const d = await db();
  const now = new Date();
  const conns = await d.query<{ business_id: string }>(`select business_id from connections where provider = 'square' and status = 'connected'`);
  const results: Record<string, string> = {};
  for (const c of conns) {
    const r = await squareConnector.sync({ db: d, businessId: c.business_id, userId: null, now });
    results[c.business_id] = r.status;
    await d.tx((sql) => attributeRecoveries(sql, c.business_id, now));
  }
  const flushed = await flushQueued(d, now, sendSms);
  log.info("cron.sync", { businesses: conns.length, flushed });
  return NextResponse.json({ ok: true, results });
}
