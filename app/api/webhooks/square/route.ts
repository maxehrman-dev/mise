import { NextResponse } from "next/server";
import { env } from "@/env";
import { db } from "@/db";
import { handleSquareEvent, verifySquareSignature } from "@/connectors/square/webhook";
import { clientIp, rateLimit } from "@/lib/rateLimit";

export async function POST(req: Request) {
  const e = env();
  if (!e.SQUARE_WEBHOOK_SIGNATURE_KEY) return NextResponse.json({ ok: false }, { status: 503 });
  const d = await db();
  if (!(await rateLimit(d, `sq-hook:${clientIp(req.headers)}`, 600, 60))) return NextResponse.json({ ok: false }, { status: 429 });
  const body = await req.text();
  if (body.length > 256 * 1024) return NextResponse.json({ ok: false }, { status: 413 });
  const url = new URL("/api/webhooks/square", e.APP_URL).toString();
  const valid = await verifySquareSignature(body, req.headers.get("x-square-hmacsha256-signature"), e.SQUARE_WEBHOOK_SIGNATURE_KEY, url);
  if (!valid) return NextResponse.json({ ok: false }, { status: 401 });
  let event: { type?: string; merchant_id?: string; event_id?: string };
  try { event = JSON.parse(body); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  await handleSquareEvent(d, event);
  return NextResponse.json({ ok: true });
}
