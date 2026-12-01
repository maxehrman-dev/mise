import "server-only";
import { join } from "node:path";
import { env } from "@/env";
import { createPgliteDb, createPostgresDb, migrate, type Db } from "./client";

// One database per server process. Kept on globalThis so dev hot reloads reuse it.
const g = globalThis as unknown as { __miseDb?: Promise<Db> };

export function db(): Promise<Db> {
  g.__miseDb ??= (async () => {
    const e = env();
    if (e.DATA_BACKEND === "pglite") {
      const d = await createPgliteDb(join(process.cwd(), ".mise/pgdata"));
      await migrate(d);
      return d;
    }
    return createPostgresDb(e.SUPABASE_DB_URL!);
  })();
  return g.__miseDb;
}

export type { Db, Sql } from "./client";
