"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession, safeNext } from "@/auth/session";
import { getBrief, getFinding } from "@/brief/service";
import { dismissFinding, restoreFinding, undoApprovals } from "@/actions/undo";
import { db } from "@/db";
import { JOURNAL_COOKIE, VISITOR_COOKIE } from "@/db/sandbox";
import { record, refresh } from "@/demo/journal";
import { env } from "@/env";
import { DISMISS_REASONS, type DismissReason } from "@/findings/steps";
import { leakKey } from "@/findings/setAside";
import { log } from "@/lib/log";

export type UndoState = { ok: true; message: string } | { ok: false; message: string } | null;
const ENDED = { ok: false as const, message: "Your session ended. Sign in again." };
const FAILED = { ok: false as const, message: "That was not saved. Nothing changed. Try again." };
const findingIdSchema = z.string().regex(/^[0-9a-f]{12}$/);

/** Takes back approvals (fixes, staffing changes, release orders). */
export async function undoApprovalAction(keys: string[]): Promise<UndoState> {
  const session = await getSession();
  if (!session) return ENDED;
  const p = z.array(z.string().min(1).max(200)).min(1).max(20).safeParse(keys);
  if (!p.success) return { ok: false, message: "That approval was not found." };
  try {
    const n = await (await db()).asUser(session.userId, (sql) => undoApprovals(sql, { businessId: session.businessId, userId: session.userId, keys: p.data, now: session.now }));
    if (n) await record(session.businessId, "undo", [p.data]);
    refresh();
    return n ? { ok: true, message: "Approval undone." } : { ok: false, message: "That approval was already undone." };
  } catch (err) {
    log.error("undo.failed", { error: err instanceof Error ? err.message : String(err) });
    return FAILED;
  }
}

/** Sets a leak aside: it leaves the list and the weekly total until it is brought back. */
export async function dismissAction(id: string, reason: string): Promise<UndoState> {
  const session = await getSession();
  if (!session) return ENDED;
  const p = z.object({ id: findingIdSchema, reason: z.enum(Object.keys(DISMISS_REASONS) as [DismissReason, ...DismissReason[]]) }).safeParse({ id, reason });
  if (!p.success) return { ok: false, message: "Pick a reason." };
  const found = await getFinding(session, p.data.id);
  if (!found) return { ok: false, message: "This leak changed after new data arrived. Go back to Leaks to see the latest." };
  if (found.brief.actions.has(found.finding.key)) return { ok: false, message: "You approved this fix. Undo the approval first." };
  try {
    const done = await (await db()).asUser(session.userId, (sql) => dismissFinding(sql, { businessId: session.businessId, userId: session.userId, key: leakKey(found.finding), title: found.finding.title, reason: p.data.reason, now: session.now }));
    if (done) await record(session.businessId, "dismiss", [p.data.id, p.data.reason]);
    refresh();
    return { ok: true, message: "Set aside." };
  } catch (err) {
    log.error("dismiss.failed", { error: err instanceof Error ? err.message : String(err) });
    return FAILED;
  }
}

export async function restoreAction(id: string): Promise<UndoState> {
  const session = await getSession();
  if (!session) return ENDED;
  const p = findingIdSchema.safeParse(id);
  const found = p.success ? await getFinding(session, p.data) : null;
  if (!found) return { ok: false, message: "This leak is no longer in your numbers." };
  try {
    const done = await (await db()).asUser(session.userId, (sql) => restoreFinding(sql, { businessId: session.businessId, userId: session.userId, key: leakKey(found.finding), title: found.finding.title, now: session.now }));
    if (done) await record(session.businessId, "restore", [p.data!]);
    refresh();
    return { ok: true, message: "Back on the list." };
  } catch (err) {
    log.error("restore.failed", { error: err instanceof Error ? err.message : String(err) });
    return FAILED;
  }
}

/** Sandbox only: forgets this visitor's changes and shows the samples as they started. */
export async function startOverAction(form: FormData): Promise<void> {
  if (env().DEMO_MODE) {
    const store = await cookies();
    store.delete(JOURNAL_COOKIE);
    store.delete(VISITOR_COOKIE);
    await getBriefSafely();
  }
  redirect(safeNext(String(form.get("next") ?? ""), "/week"));
}

async function getBriefSafely() {
  try { const s = await getSession(); if (s) await getBrief(s); } catch { /* the next page shows any real problem */ }
}
