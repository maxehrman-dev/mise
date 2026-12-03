"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { getSession } from "@/auth/session";
import { rateLimit } from "@/lib/rateLimit";
import { buildSetupPlan, parseProfile, type BusinessProfile, type PlanStep } from "@/verticals";
import { loadPlanState } from "./state";
import { log } from "@/lib/log";

export type ProfileState = { ok: true; plan: PlanStep[]; profile: BusinessProfile; saved: boolean } | { ok: false; message: string } | null;

/** Saves the answers (never on a sample business) and returns the setup plan they produce. */
export async function saveProfileAction(input: Record<string, unknown>): Promise<ProfileState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session ended. Sign in again; your answers were not saved." };
  if (!(await rateLimit(await db(), `profile:${session.userId}`, 30, 3600))) return { ok: false, message: "Too many tries in an hour. Wait a few minutes, then try again." };
  const profile = parseProfile(input as Partial<Record<keyof BusinessProfile, unknown>>);
  if (!profile.name) return { ok: false, message: "Add your business name on step 2." };
  try {
    const d = await db();
    const state = await d.asUser(session.userId, (sql) => loadPlanState(sql, session.businessId));
    let saved = false;
    if (!session.isSample) {
      const [r] = await d.asUser(session.userId, (sql) => sql.query<{ ok: boolean }>(`select set_business_profile($1, $2, $3) as ok`, [session.businessId, profile.kind, JSON.stringify(profile)]));
      saved = Boolean(r?.ok);
      revalidatePath("/", "layout");
    }
    return { ok: true, plan: buildSetupPlan(profile, state), profile, saved };
  } catch (err) {
    log.error("profile.save_failed", { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, message: "Mise could not save your answers. Nothing changed. Try again." };
  }
}
