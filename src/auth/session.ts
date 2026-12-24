import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { env } from "@/env";
import { db } from "@/db";
import { DEMO_USER_ID } from "@/seed/write";
import { DEMO_AS_OF } from "@/seed/cafe";
import { vertical, type BusinessKind, type BusinessProfile } from "@/verticals";

/** Which of the user's businesses is open. Checked against memberships on every request. */
export const BUSINESS_COOKIE = "mise_business";

export interface Session {
  userId: string;
  businessId: string;
  businessName: string;
  timezone: string;
  isSample: boolean;
  demo: boolean;
  kind: BusinessKind;
  /** Answers from onboarding, if the owner finished it. */
  profile: BusinessProfile | null;
  /** Every business this user can open, for the switcher. */
  businesses: Array<{ id: string; name: string; kind: BusinessKind }>;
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
  const rows = await d.asUser(userId, (sql) =>
    sql.query<{ id: string; name: string; timezone: string; is_sample: boolean; settings: Record<string, unknown> }>(
      `select b.id, b.name, b.timezone, b.is_sample, b.settings from businesses b join memberships m on m.business_id = b.id where m.user_id = $1 order by b.created_at, b.name`,
      [userId]));
  if (!rows.length) return null;
  const wanted = (await cookies()).get(BUSINESS_COOKIE)?.value;
  const b = rows.find((r) => r.id === wanted) ?? rows[0]!;
  const kindOf = (r: { settings: Record<string, unknown> }) => vertical(typeof r.settings?.kind === "string" ? r.settings.kind : "cafe").kind;
  const profile = (b.settings?.profile ?? null) as BusinessProfile | null;
  // Sandbox changes this visitor made on another server instance are applied here first.
  if (e.DEMO_MODE && b.is_sample) {
    const { isReplaying } = await import("@/demo/journal");
    if (!isReplaying()) await (await import("@/demo/replay")).replayJournal(b.id);
  }
  return {
    userId, businessId: b.id, businessName: b.name, timezone: b.timezone, isSample: b.is_sample, demo: e.DEMO_MODE,
    kind: kindOf(b), profile, businesses: rows.map((r) => ({ id: r.id, name: r.name, kind: kindOf(r) })),
    now: e.DEMO_MODE ? DEMO_AS_OF : new Date(),
  };
}

/** Internal paths only, for ?next= redirects (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/week"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return /^\/(findings\/[0-9a-z:_-]+|week|leaks|money|connections|onboarding|supplies|drops|inventory|activity)$/.test(next) ? next : fallback;
}
