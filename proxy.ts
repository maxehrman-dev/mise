import { NextResponse, type NextRequest } from "next/server";

// Sandbox only: gives each browser a random id, so its changes stay in its own copy of the
// sample data (src/db/sandbox.ts). Lasts a week, holds nothing personal, never set for real accounts.
const COOKIE = "mise_visitor";

export function proxy(req: NextRequest) {
  const demo = process.env.DEMO_MODE === "true" || process.env.DEMO_MODE === "1" || process.env.DEMO_MODE === "on";
  if (!demo || req.cookies.has(COOKIE)) return NextResponse.next();
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  req.cookies.set(COOKIE, id);
  const res = NextResponse.next({ request: { headers: req.headers } });
  res.cookies.set(COOKIE, id, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/", maxAge: 7 * 24 * 3600 });
  return res;
}

export const config = { matcher: ["/week", "/leaks", "/money", "/connections", "/supplies", "/drops", "/inventory", "/onboarding", "/activity", "/findings/:path*"] };
