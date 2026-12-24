import "server-only";
import { join } from "node:path";
import { env } from "@/env";
import { log } from "@/lib/log";
import { createPgliteDb, createPostgresDb, migrate, type Db } from "./client";
import { hasSnapshot, sandboxDb } from "./sandbox";

// Kept on globalThis so dev hot reloads reuse it.
const g = globalThis as unknown as { __miseDb?: Promise<Db>; __miseSignups?: Promise<Db> };

/** Local file database for development, tests and the browser probes. Seeded the first time it opens. */
async function localDb(): Promise<Db> {
  // Vercel's filesystem is read-only except /tmp.
  const dir = process.env.VERCEL ? "/tmp/mise-pgdata" : join(process.cwd(), ".mise/pgdata");
  const d = await createPgliteDb(dir);
  await migrate(d);
  const [has] = await d.query<{ n: number }>(`select count(*)::int as n from businesses`);
  log.info("db.open", { pid: process.pid, dir, businesses: has?.n ?? 0 });
  if (!has?.n) {
    const { writeSeed, writeCardSeed } = await import("@/seed/write");
    await writeSeed(d);
    await writeCardSeed(d);
  }
  return d;
}

export async function db(): Promise<Db> {
  const e = env();
  if (e.DATA_BACKEND === "pglite") {
    if (hasSnapshot()) return sandboxDb();
    return (g.__miseDb ??= localDb());
  }
  return (g.__miseDb ??= createPostgresDb(e.SUPABASE_DB_URL!));
}

/**
 * Where early access signups are kept. A sandbox database is thrown away with its server, so it is
 * never used for them on Vercel: signups go to SUPABASE_DB_URL, or the form says they are not open.
 */
export async function signupDb(): Promise<Db | null> {
  const e = env();
  if (e.DATA_BACKEND === "supabase") return db();
  if (e.SUPABASE_DB_URL) return (g.__miseSignups ??= createPostgresDb(e.SUPABASE_DB_URL));
  return process.env.VERCEL ? null : (g.__miseDb ??= localDb());
}

export type { Db, Sql } from "./client";
