"use server";
import { record, refresh } from "@/demo/journal";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/db";
import { getSession } from "@/auth/session";
import { getBrief } from "@/brief/service";
import { addPlan, approveStaffing, PLAN_KINDS, removePlan, staffingKey } from "@/actions/plans";
import { rateLimit } from "@/lib/rateLimit";
import { addDays, localParts } from "@/lib/time";
import { log } from "@/lib/log";

export type ActionState = { ok: true; message: string } | { ok: false; message: string } | null;

/** Approves every staffing change in the current forecast. The client sends nothing: the list is recomputed here. */
export async function approveStaffingAction(): Promise<ActionState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session ended. Sign in again, then approve." };
  try {
    const brief = await getBrief(session);
    if (brief.forecast.status !== "ready") return { ok: false, message: "The forecast is not ready yet, so there is nothing to approve." };
    const open = brief.forecast.staffing.filter((c) => !brief.actions.has(staffingKey(c)));
    if (!open.length) return { ok: true, message: "These changes were already approved." };
    const res = await (await db()).asUser(session.userId, (sql) => approveStaffing(sql, { businessId: session.businessId, userId: session.userId, changes: open, now: session.now }));
    if (res.approved) await record(session.businessId, "staff", []);
    refresh();
    return { ok: true, message: `${res.approved} ${res.approved === 1 ? "change" : "changes"} approved. Make them in your Square schedule; Mise does not edit it.` };
  } catch (err) {
    log.error("staffing.approve_failed", { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, message: "The approval was not saved. Nothing changed. Try again." };
  }
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
const planInput = z.object({
  kind: z.enum(Object.keys(PLAN_KINDS) as [keyof typeof PLAN_KINDS, ...Array<keyof typeof PLAN_KINDS>], { message: "Pick what kind of plan this is." }),
  title: z.string().trim().min(1, "Give the plan a name, like “Half-price cold brew”.").max(120, "Keep the name under 120 characters."),
  startsOn: isoDate,
  endsOn: isoDate,
}).refine((p) => p.endsOn >= p.startsOn, { message: "The end date is before the start date.", path: ["endsOn"] });

export async function addPlanAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session ended. Sign in again, then add the plan." };
  const raw = Object.fromEntries(["kind", "title", "startsOn", "endsOn"].map((k) => [k, String(form.get(k) ?? "")]));
  const given = z.string().uuid().safeParse(form.get("_id"));
  const id = given.success ? given.data : randomUUID();
  if (!raw.endsOn) raw.endsOn = raw.startsOn!;
  const p = planInput.safeParse(raw);
  if (!p.success) return { ok: false, message: p.error.issues[0]!.message };
  const today = localParts(session.now, session.timezone).date;
  if (p.data.endsOn < addDays(today, -365) || p.data.startsOn > addDays(today, 365)) return { ok: false, message: "Pick dates within a year of today." };
  const d = await db();
  if (!(await rateLimit(d, `plan:${session.userId}`, 60, 3600))) return { ok: false, message: "That is a lot of plans in one hour. Wait a few minutes and try again." };
  try {
    await d.asUser(session.userId, (sql) => addPlan(sql, { businessId: session.businessId, userId: session.userId, ...p.data, now: session.now, id }));
    await record(session.businessId, "plan_add", [{ ...p.data, _id: id }]);
    refresh();
    return { ok: true, message: `Added “${p.data.title}”. Mise will not change the forecast for it until it has seen one like it.` };
  } catch (err) {
    log.error("plan.add_failed", { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, message: "The plan was not saved. Try again." };
  }
}

export async function removePlanAction(id: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session ended. Sign in again." };
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "That plan no longer exists." };
  try {
    const ok = await (await db()).asUser(session.userId, (sql) => removePlan(sql, { businessId: session.businessId, userId: session.userId, id: parsed.data, now: session.now }));
    if (ok) await record(session.businessId, "plan_remove", [parsed.data]);
    refresh();
    return ok ? { ok: true, message: "Plan removed." } : { ok: false, message: "That plan was already removed." };
  } catch (err) {
    log.error("plan.remove_failed", { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, message: "The plan was not removed. Try again." };
  }
}
