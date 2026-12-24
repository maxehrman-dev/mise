"use server";
import { record, refresh } from "@/demo/journal";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/db";
import { getSession, type Session } from "@/auth/session";
import { addDelivery, addSupply, recordCount, setSupplierContact, settleDelivery, unsettleDelivery } from "@/supplies/store";
import { rateLimit } from "@/lib/rateLimit";
import { addDays, localParts } from "@/lib/time";
import { log } from "@/lib/log";

export type ActionState = { ok: true; message: string } | { ok: false; message: string } | null;

const idFrom = (v: unknown) => { const p = z.string().uuid().safeParse(v); return p.success ? p.data : randomUUID(); };

const SESSION_ENDED: ActionState = { ok: false, message: "Your session ended. Sign in again." };
const amount = (what: string) => z.string().trim().min(1, `Enter how many ${what}.`)
  .transform((v) => Number(v.replace(/,/g, "")))
  .refine((n) => Number.isFinite(n), "Enter a number, like 12 or 2.5.")
  .refine((n) => n >= 0, "A count cannot be below zero. Enter 0 if it is gone.")
  .refine((n) => n <= 1_000_000, "That number is too large.")
  .transform((n) => Math.round(n * 1000));

async function guarded(session: Session, key: string): Promise<boolean> {
  return rateLimit(await db(), `supplies:${key}:${session.userId}`, 120, 3600);
}

async function run(session: Session, event: string, fn: () => Promise<ActionState>): Promise<ActionState> {
  try {
    const res = await fn();
    refresh();
    return res;
  } catch (err) {
    log.error(`${event}_failed`, { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, message: "That was not saved. Nothing changed. Try again." };
  }
}

const supplyInput = z.object({
  name: z.string().trim().min(1, "Name the supply, like “Oat milk” or “Navy thread”.").max(80, "Keep the name under 80 characters."),
  unit: z.string().trim().min(1, "Say how you count it, like cartons, lb, yards or spools.").max(20, "Keep the unit under 20 characters."),
  supplier: z.string().trim().max(80, "Keep the supplier under 80 characters.").transform((v) => v || null),
  onHand: z.union([z.literal(""), amount("you have")]).transform((v) => (v === "" ? null : v)),
});

export async function addSupplyAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const session = await getSession();
  if (!session) return SESSION_ENDED;
  const p = supplyInput.safeParse(Object.fromEntries(["name", "unit", "supplier", "onHand"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!p.success) return { ok: false, message: p.error.issues[0]!.message };
  if (!(await guarded(session, "add"))) return { ok: false, message: "Too many changes in one hour. Wait a few minutes." };
  const id = idFrom(form.get("_id"));
  return run(session, "supply.add", async () => {
    const res = await (await db()).asUser(session.userId, (sql) => addSupply(sql, { businessId: session.businessId, userId: session.userId, ...p.data, now: session.now, id }));
    if ("duplicate" in res) return { ok: false, message: `You already track “${p.data.name}”. Count it from the list instead.` };
    await record(session.businessId, "supply_add", [{ ...Object.fromEntries(["name", "unit", "supplier", "onHand"].map((k) => [k, String(form.get(k) ?? "")])), _id: id }]);
    return { ok: true, message: p.data.onHand === null ? `Added ${p.data.name}. Count it once to start.` : `Added ${p.data.name}. Count it again in a few days and Mise will know how fast it goes.` };
  });
}

export async function countAction(supplyId: string, value: string, countId?: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return SESSION_ENDED;
  const id = z.string().uuid().safeParse(supplyId);
  const q = amount("you have").safeParse(value);
  if (!id.success) return { ok: false, message: "That supply no longer exists." };
  if (!q.success) return { ok: false, message: q.error.issues[0]!.message };
  if (!(await guarded(session, "count"))) return { ok: false, message: "Too many counts in one hour. Wait a few minutes." };
  return run(session, "supply.count", async () => {
    const cid = idFrom(countId);
    const ok = await (await db()).asUser(session.userId, (sql) => recordCount(sql, { businessId: session.businessId, userId: session.userId, supplyId: id.data, onHand: q.data, now: session.now, id: cid }));
    if (ok) await record(session.businessId, "count", [id.data, value, cid]);
    return ok ? { ok: true, message: "Count saved." } : { ok: false, message: "That supply no longer exists." };
  });
}

const deliveryInput = z.object({
  supplier: z.string().trim().min(1, "Who is delivering? Enter the supplier.").max(80, "Keep the supplier under 80 characters."),
  expectedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the day it arrives."),
  window: z.string().trim().max(40, "Keep the time under 40 characters.").transform((v) => v || null),
});

export async function addDeliveryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const session = await getSession();
  if (!session) return SESSION_ENDED;
  const p = deliveryInput.safeParse(Object.fromEntries(["supplier", "expectedOn", "window"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!p.success) return { ok: false, message: p.error.issues[0]!.message };
  const today = localParts(session.now, session.timezone).date;
  if (p.data.expectedOn < addDays(today, -7) || p.data.expectedOn > addDays(today, 90)) return { ok: false, message: "Pick a day from last week up to 90 days ahead." };
  const ids = form.getAll("itemSupply").map(String);
  const qtys = form.getAll("itemQty").map(String);
  const items: Array<{ supplyId: string; qty: number }> = [];
  for (let i = 0; i < ids.length; i++) {
    if (!ids[i] && !qtys[i]) continue;
    const sid = z.string().uuid().safeParse(ids[i]);
    if (!sid.success) return { ok: false, message: `Line ${i + 1}: pick what is coming.` };
    const q = amount("are coming").safeParse(qtys[i] ?? "");
    if (!q.success || q.data <= 0) return { ok: false, message: `Line ${i + 1}: ${q.success ? "enter more than zero." : q.error.issues[0]!.message}` };
    items.push({ supplyId: sid.data, qty: q.data });
  }
  if (!items.length) return { ok: false, message: "Add at least one thing that is coming." };
  if (items.length > 20) return { ok: false, message: "Up to 20 lines per delivery." };
  if (!(await guarded(session, "delivery"))) return { ok: false, message: "Too many changes in one hour. Wait a few minutes." };
  const did = idFrom(form.get("_id"));
  return run(session, "delivery.add", async () => {
    const res = await (await db()).asUser(session.userId, (sql) => addDelivery(sql, { businessId: session.businessId, userId: session.userId, ...p.data, items, now: session.now, id: did }));
    if ("unknownSupply" in res) return { ok: false, message: "One of those supplies no longer exists. Reload and try again." };
    await record(session.businessId, "delivery_add", [{ supplier: p.data.supplier, expectedOn: p.data.expectedOn, window: p.data.window ?? "", itemSupply: items.map((i) => i.supplyId), itemQty: items.map((i) => i.qty / 1000), _id: did }]);
    return { ok: true, message: `Delivery from ${p.data.supplier} added.` };
  });
}

export async function settleDeliveryAction(id: string, outcome: "received" | "missed"): Promise<ActionState> {
  const session = await getSession();
  if (!session) return SESSION_ENDED;
  const p = z.object({ id: z.string().uuid(), outcome: z.enum(["received", "missed"]) }).safeParse({ id, outcome });
  if (!p.success) return { ok: false, message: "That delivery no longer exists." };
  if (!(await guarded(session, "settle"))) return { ok: false, message: "Too many changes in one hour. Wait a few minutes." };
  return run(session, "delivery.settle", async () => {
    const ok = await (await db()).asUser(session.userId, (sql) => settleDelivery(sql, { businessId: session.businessId, userId: session.userId, ...p.data, now: session.now }));
    if (ok) await record(session.businessId, "settle", [p.data.id, p.data.outcome]);
    return ok
      ? { ok: true, message: p.data.outcome === "received" ? "Marked received. On-hand amounts now include it." : "Marked as not delivered." }
      : { ok: true, message: "That delivery was already settled." };
  });
}

/** Undo for "Received" and "Did not come". */
export async function unsettleDeliveryAction(id: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return SESSION_ENDED;
  const p = z.string().uuid().safeParse(id);
  if (!p.success) return { ok: false, message: "That delivery no longer exists." };
  if (!(await guarded(session, "settle"))) return { ok: false, message: "Too many changes in one hour. Wait a few minutes." };
  return run(session, "delivery.unsettle", async () => {
    const ok = await (await db()).asUser(session.userId, (sql) => unsettleDelivery(sql, { businessId: session.businessId, userId: session.userId, id: p.data, now: session.now }));
    if (ok) await record(session.businessId, "unsettle", [p.data]);
    return { ok: true, message: ok ? "Back on the list." : "That delivery is already on the list." };
  });
}

const contactInput = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.union([z.literal(""), z.string().trim().max(254).email("That email does not look right.")]).transform((v) => v || null),
  phone: z.string().trim().max(40, "Keep the phone number under 40 characters.").regex(/^[0-9+().\- x]*$/, "Use only numbers in the phone field.").transform((v) => v || null),
});

export async function supplierContactAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const session = await getSession();
  if (!session) return SESSION_ENDED;
  const raw = Object.fromEntries(["name", "email", "phone"].map((k) => [k, String(form.get(k) ?? "").trim()]));
  const p = contactInput.safeParse(raw);
  if (!p.success) return { ok: false, message: p.error.issues[0]!.message };
  if (!(await guarded(session, "contact"))) return { ok: false, message: "Too many changes in one hour. Wait a few minutes." };
  return run(session, "supplier.contact", async () => {
    const ok = await (await db()).asUser(session.userId, (sql) => setSupplierContact(sql, { businessId: session.businessId, userId: session.userId, ...p.data, now: session.now }));
    if (ok) await record(session.businessId, "contact", [raw]);
    return ok ? { ok: true, message: "Saved." } : { ok: false, message: "That supplier is not in your business." };
  });
}
