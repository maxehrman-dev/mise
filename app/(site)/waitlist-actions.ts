"use server";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { joinWaitlist, POS_OPTIONS, setWaitlistPos, type Pos } from "@/actions/waitlist";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { log } from "@/lib/log";

export type JoinState =
  | { kind: "idle" }
  | { kind: "joined"; id: string; email: string }
  | { kind: "error"; message: string };

const email = z.string().trim().toLowerCase().max(254).email("That email does not look right. Try owner@yourbusiness.com.");
const BUSY = "Too many tries from this network. Try again in an hour.";

async function allowed(scope: string): Promise<boolean> {
  return rateLimit(await db(), `waitlist:${scope}:${clientIp(await headers())}`, 10, 3600);
}

export async function joinWaitlistAction(_prev: JoinState, form: FormData): Promise<JoinState> {
  // A field people never see. Bots fill it in; answer as if joined and save nothing.
  if (String(form.get("website") ?? "")) return { kind: "joined", id: "00000000-0000-4000-8000-000000000000", email: "" };
  const parsed = email.safeParse(String(form.get("email") ?? ""));
  if (!parsed.success) return { kind: "error", message: parsed.error.issues[0]!.message };
  try {
    if (!(await allowed("join"))) return { kind: "error", message: BUSY };
    const row = await (await db()).tx((sql) => joinWaitlist(sql, parsed.data));
    log.info("waitlist.joined");
    return { kind: "joined", id: row.id, email: parsed.data };
  } catch (err) {
    log.error("waitlist.join_failed", { error: err instanceof Error ? err.message : String(err) });
    return { kind: "error", message: "Your email was not saved. Try again in a moment." };
  }
}

const posInput = z.object({
  id: z.string().uuid(),
  email,
  pos: z.enum(Object.keys(POS_OPTIONS) as [Pos, ...Pos[]]),
});

export async function waitlistPosAction(input: { id: string; email: string; pos: string }): Promise<{ ok: boolean; message: string }> {
  const parsed = posInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That answer was not saved. You are still on the list." };
  try {
    if (!(await allowed("pos"))) return { ok: false, message: BUSY };
    const ok = await (await db()).tx((sql) => setWaitlistPos(sql, parsed.data));
    return ok ? { ok: true, message: `Thanks. Noted: ${POS_OPTIONS[parsed.data.pos]}.` } : { ok: false, message: "That answer was not saved. You are still on the list." };
  } catch (err) {
    log.error("waitlist.pos_failed", { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, message: "That answer was not saved. You are still on the list." };
  }
}
