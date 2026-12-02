import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { env } from "@/env";
import { db } from "@/db";
import { DEMO_USER_ID } from "@/seed/write";
import { DEMO_AS_OF } from "@/seed/cafe";

export interface Session {
  userId: string;
  businessId: string;
  businessName: string;
  timezone: string;
  isSample: boolean;
  demo: boolean;
  /** "Now" for this business. Fixed in demo mode so the stage demo is the same every time. */
  now: Date;
}

export async function getSession(): Promise<Session | null> {
  // Every signed-in page is rendered per request. Without this, demo mode reads no
  // cookies and Next.js would pre-render pages at build time with frozen data.
  await connection();
  const e = env();
  let userId: string | null = null;
  if (e.DEMO_MODE) {
    userId = DEMO_USER_ID;
  } else {
    const store = await cookies();
    const supabase = createServerClient(e.NEXT_PUBLIC_SUPABASE_URL!, e.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      cookies: { getAll: () => store.getAll(), setAll: () => undefined },
    });
    const { data } = await supabase.auth.getUser();
    userId = data.user?.id ?? null;
  }
  if (!userId) return null;
  const d = await db();
  const [b] = await d.asUser(userId, (sql) =>
    sql.query<{ id: string; name: string; timezone: string; is_sample: boolean }>(
      `select b.id, b.name, b.timezone, b.is_sample from businesses b join memberships m on m.business_id = b.id where m.user_id = $1 order by b.created_at limit 1`,
      [userId]));
  if (!b) return null;
  return { userId, businessId: b.id, businessName: b.name, timezone: b.timezone, isSample: b.is_sample, demo: e.DEMO_MODE, now: e.DEMO_MODE ? DEMO_AS_OF : new Date() };
}

/** Internal paths only, for ?next= redirects (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/week"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return /^\/(findings\/[0-9a-z:_-]+|week|leaks|money|connections|onboarding)$/.test(next) ? next : fallback;
}
