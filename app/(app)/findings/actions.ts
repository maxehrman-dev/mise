"use server";
import { record, refresh } from "@/demo/journal";
import { z } from "zod";
import { db } from "@/db";
import { getSession } from "@/auth/session";
import { getFinding } from "@/brief/service";
import { approveFix } from "@/actions/fixes";
import { approveWinback, type SendSummary } from "@/actions/winback";
import { sendSms } from "@/messaging/sms";
import { log } from "@/lib/log";

export type ApproveState = { ok: true } | { ok: false; message: string } | null;

export async function approveFixAction(findingId: string): Promise<ApproveState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session ended. Sign in again, then approve." };
  const found = await getFinding(session, z.string().regex(/^[0-9a-f]{12}$/).parse(findingId));
  if (!found) return { ok: false, message: "This finding changed after new data arrived. Go back to the brief to see the latest." };
  try {
    const res = await (await db()).asUser(session.userId, (sql) => approveFix(sql, { businessId: session.businessId, userId: session.userId, finding: found.finding, now: session.now }));
    refresh();
    if ("error" in res) return { ok: false, message: res.error };
    await record(session.businessId, "fix", [findingId]);
    return { ok: true };
  } catch (err) {
    log.error("fix.approve_failed", { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, message: "The approval was not saved. Nothing changed. Try again." };
  }
}

export type WinbackState = { ok: true; summary: Omit<SendSummary, "actionId" | "queuedFor"> & { queuedFor: string | null } } | { ok: false; message: string } | null;

export async function approveWinbackAction(findingId: string, template: string): Promise<WinbackState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session ended. Sign in again, then approve." };
  const t = z.string().trim().min(10, "Write a message first.").max(400).safeParse(template);
  if (!t.success) return { ok: false, message: t.error.issues[0]!.message };
  const found = await getFinding(session, findingId);
  if (!found || found.finding.type !== "lapsed_regulars") return { ok: false, message: "This finding changed after new data arrived. Go back to the brief." };
  const f = found.finding;
  try {
    const res = await (await db()).asUser(session.userId, (sql) => approveWinback(sql, {
      businessId: session.businessId, userId: session.userId, findingKey: f.key, snapshot: { title: f.title, facts: f.facts },
      template: t.data, customerIds: f.payload!.customerIds as string[], now: session.now, tz: session.timezone, send: sendSms,
    }));
    refresh();
    if ("error" in res) return { ok: false, message: res.error };
    await record(session.businessId, "winback", [findingId, t.data]);
    const { actionId: _a, queuedFor, ...rest } = res;
    return { ok: true, summary: { ...rest, queuedFor: queuedFor ? queuedFor.toISOString() : null } };
  } catch (err) {
    log.error("winback.approve_failed", { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, message: "Nothing was sent. The approval did not save. Try again." };
  }
}
