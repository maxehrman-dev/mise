import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { env } from "@/env";

// The sandbox runs one database per serverless instance, so a change saved on one
// instance is missing on the next. Each visitor's sandbox changes are kept as a short
// list in a cookie and applied, once, by any instance that has not seen them yet.
// Every replayed write is idempotent (fixed ids, "on conflict do nothing"), and each
// entry goes back through the same action, so the same validation runs again.
// Only in demo mode; real accounts use one shared database and never read this cookie.

export const JOURNAL_COOKIE = "mise_sandbox";
const MAX_BYTES = 3600;

export type JournalOp = "fix" | "winback" | "staff" | "plan_add" | "plan_remove" | "supply_add" | "count" | "delivery_add" | "settle" | "drop";
export interface Entry { i: string; b: string; o: JournalOp; a: unknown[] }

const als = new AsyncLocalStorage<true>();
export const isReplaying = () => als.getStore() === true;
export const asReplay = <T>(fn: () => Promise<T>) => als.run(true, fn);

/** revalidatePath is not allowed while a page renders, which is when a replay runs. */
export function refresh() {
  if (!isReplaying()) revalidatePath("/", "layout");
}

export function decode(raw: string | undefined): Entry[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (!Array.isArray(list)) return [];
    return list.filter((e): e is Entry => !!e && typeof e === "object" && typeof (e as Entry).i === "string" && typeof (e as Entry).b === "string"
      && typeof (e as Entry).o === "string" && Array.isArray((e as Entry).a));
  } catch {
    return [];
  }
}

const encode = (list: Entry[]) => Buffer.from(JSON.stringify(list), "utf8").toString("base64url");

/** Adds one sandbox change to this visitor's list. A no-op outside demo mode and during a replay. */
export async function record(businessId: string, o: JournalOp, a: unknown[]): Promise<void> {
  if (!env().DEMO_MODE || isReplaying()) return;
  const store = await cookies();
  const list = decode(store.get(JOURNAL_COOKIE)?.value);
  const entry: Entry = { i: randomBytes(5).toString("hex"), b: businessId, o, a };
  list.push(entry);
  markApplied(entry.i); // this instance just did it
  while (list.length > 1 && encode(list).length > MAX_BYTES) list.shift();
  store.set(JOURNAL_COOKIE, encode(list), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 24 * 3600 });
}

const g = globalThis as unknown as { __miseApplied?: Set<string>; __miseReplay?: Promise<void> };
g.__miseApplied ??= new Set();
export const markApplied = (id: string) => g.__miseApplied!.add(id);
export const applied = (id: string) => g.__miseApplied!.has(id);

/** Runs replays one at a time on this instance, so two renders never apply the same entry twice. */
export function serialize(fn: () => Promise<void>): Promise<void> {
  const next = (g.__miseReplay ?? Promise.resolve()).then(fn, fn);
  g.__miseReplay = next.catch(() => undefined);
  return next;
}
