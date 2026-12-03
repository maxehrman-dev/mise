import "server-only";
import { join } from "node:path";
import { env } from "@/env";
import { log } from "@/lib/log";
import { createPgliteDb, createPostgresDb, migrate, type Db } from "./client";

// One database per server process. Kept on globalThis so dev hot reloads reuse it.
const g = globalThis as unknown as { __miseDb?: Promise<Db> };

export function db(): Promise<Db> {
  g.__miseDb ??= (async () => {
    const e = env();
    if (e.DATA_BACKEND === "pglite") {
      // Vercel's filesystem is read-only except /tmp. Each server instance gets its own sample database.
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
    return createPostgresDb(e.SUPABASE_DB_URL!);
  })();
  return g.__miseDb;
}

export type { Db, Sql } from "./client";
