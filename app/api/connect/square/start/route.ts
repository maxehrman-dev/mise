import { NextResponse } from "next/server";
import { env } from "@/env";
import { db } from "@/db";
import { getSession } from "@/auth/session";
import { rateLimit } from "@/lib/rateLimit";
import { squareConnector } from "@/connectors/square/connector";

export async function GET() {
  const session = await getSession();
  const base = env().APP_URL;
  if (!session) return NextResponse.redirect(new URL("/login?next=/connections", base));
  if (!env().features.square) return NextResponse.redirect(new URL("/connections?square=unavailable", base));
  if (!(await rateLimit(await db(), `sq-start:${session.userId}`, 10, 3600))) {
    return NextResponse.redirect(new URL("/connections?square=busy", base));
  }
  const start = await squareConnector.connect({ db: await db(), businessId: session.businessId, userId: session.userId, now: new Date() });
  if (start.kind !== "redirect") return NextResponse.redirect(new URL("/connections", base));
  const res = NextResponse.redirect(start.url);
  res.cookies.set("mise_sq_state", start.state, { httpOnly: true, secure: base.startsWith("https"), sameSite: "lax", maxAge: 600, path: "/api/connect/square" });
  return res;
}
