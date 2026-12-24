import "server-only";
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cookies, headers } from "next/headers";
import { log } from "@/lib/log";
import { createPgliteDb, migrate, type Db } from "./client";
import { SNAPSHOT_FILE } from "./snapshotFile";

// The sandbox opens from a file seeded at build time (scripts/prebuild.ts).
//
// Everyone who is only looking reads one shared copy that nobody can change. The first
// time a visitor changes something they get their own copy, so what one person clicks
// never shows up on another person's screen, and "Start over" is just letting go of it.
// A server keeps the few copies in use; an older one is closed and rebuilt from that
// visitor's saved changes (src/demo/replay.ts) if they come back.

export const VISITOR_COOKIE = "mise_visitor";
export const JOURNAL_COOKIE = "mise_sandbox";
const MAX_COPIES = 2;
const CLOSE_AFTER_MS = 15_000; // let requests already using an evicted copy finish

interface Copy { db: Promise<Db>; applied: Set<string> }
interface State { bytes?: Buffer; base?: Copy; spare?: Promise<Db>; copies: Map<string, Copy>; n: number; root?: string }
const g = globalThis as unknown as { __miseSandbox?: State };
const state = (): State => (g.__miseSandbox ??= { copies: new Map(), n: 0 });

const file = () => join(process.cwd(), SNAPSHOT_FILE);
let present: boolean | undefined;
/** False in local development and tests, where one ordinary database is enough. */
export const hasSnapshot = () => (present ??= process.env.NODE_ENV === "production" && existsSync(file()));

function root(): string {
  const s = state();
  if (s.root) return s.root;
  const parent = join(tmpdir(), "mise-sandbox");
  // Clear copies left by servers that are no longer running.
  try {
    for (const d of readdirSync(parent)) {
      const pid = Number(d);
      try { if (pid) process.kill(pid, 0); } catch { rmSync(join(parent, d), { recursive: true, force: true }); }
    }
  } catch { /* first run: nothing there */ }
  return (s.root = join(parent, String(process.pid)));
}

async function open(): Promise<Db> {
  const s = state();
  const t = Date.now();
  s.bytes ??= readFileSync(file());
  const dir = join(root(), String(++s.n));
  const db = await createPgliteDb(dir, s.bytes);
  await migrate(db);
  log.info("sandbox.open", { ms: Date.now() - t, copies: s.copies.size });
  return { ...db, close: async () => { await db.close(); rmSync(dir, { recursive: true, force: true }); } };
}

function warmSpare(delayMs: number) {
  const s = state();
  setTimeout(() => {
    if (s.spare || s.copies.size >= MAX_COPIES) return;
    s.spare = open();
    s.spare.catch(() => { s.spare = undefined; });
  }, delayMs).unref?.();
}

/** Which copy this request uses: "base" while only looking, the visitor's own once they change something. */
export async function sandboxKey(): Promise<string> {
  if (!hasSnapshot()) return "base";
  try {
    const [c, h] = [await cookies(), await headers()];
    const id = c.get(VISITOR_COOKIE)?.value;
    if (id && /^[0-9a-f]{16}$/.test(id) && (c.get(JOURNAL_COOKIE)?.value || h.has("next-action"))) return id;
  } catch { /* not inside a request (server start, jobs) */ }
  return "base";
}

function copyFor(key: string): Copy {
  const s = state();
  if (key === "base") {
    if (!s.base) {
      s.base = { db: open(), applied: new Set() };
      s.base.db.then(() => warmSpare(500), () => { s.base = undefined; });
    }
    return s.base;
  }
  let copy = s.copies.get(key);
  if (copy) {
    s.copies.delete(key); // move to the end: most recently used
  } else {
    copy = { db: s.spare ?? open(), applied: new Set() };
    s.spare = undefined;
    copy.db.catch(() => s.copies.delete(key));
    copy.db.then(() => warmSpare(2000), () => undefined);
  }
  s.copies.set(key, copy);
  while (s.copies.size > MAX_COPIES) {
    const [oldest, old] = s.copies.entries().next().value!;
    s.copies.delete(oldest);
    setTimeout(() => void old.db.then((d) => d.close()).catch(() => undefined), CLOSE_AFTER_MS).unref?.();
  }
  return copy;
}

export async function sandboxDb(): Promise<Db> {
  return copyFor(await sandboxKey()).db;
}

const plain = new Set<string>();
/** Saved changes already applied to the copy this request uses. */
export async function appliedSet(): Promise<Set<string>> {
  return hasSnapshot() ? copyFor(await sandboxKey()).applied : plain;
}

/** Opens the shared copy when the server starts, so the first visitor does not wait for it. */
export async function warmSandbox(): Promise<void> {
  if (hasSnapshot()) await copyFor("base").db;
}
