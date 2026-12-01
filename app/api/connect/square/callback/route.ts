import { timingSafeEqual } from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";
import { env } from "@/env";
import { db } from "@/db";
import { getSession } from "@/auth/session";
import { completeSquareOAuth, squareConnector } from "@/connectors/square/connector";
import { log } from "@/lib/log";

function sameState(a: string | undefined, b: string | null) {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export async function GET(req: NextRequest) {
  const base = env().APP_URL;
  const to = (q: string) => {
    const res = NextResponse.redirect(new URL(`/connections?square=${q}`, base));
    res.cookies.delete({ name: "mise_sq_state", path: "/api/connect/square" });
    return res;
  };
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login?next=/connections", base));
  const params = req.nextUrl.searchParams;
  if (params.get("error")) return to("denied");
  if (!sameState(req.cookies.get("mise_sq_state")?.value, params.get("state"))) return to("expired");
  const code = params.get("code");
  if (!code) return to("expired");
  const ctx = { db: await db(), businessId: session.businessId, userId: session.userId, now: new Date() };
  try {
    await completeSquareOAuth(ctx, code);
  } catch (err) {
    log.error("square.oauth_failed", { error: err instanceof Error ? err.message : String(err) });
    return to("failed");
  }
  after(async () => { await squareConnector.sync(ctx); }); // first sync runs after the redirect
  return to("connected");
}
