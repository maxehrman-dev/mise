import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { join } from "node:path";

// One SQL interface over PGlite (local, tests) and postgres.js (Supabase).
// int8 comes back as a JS number (cents stay well inside the safe range),
// date comes back as a 'YYYY-MM-DD' string, timestamptz as a Date.

export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Multi-statement script, no parameters (migrations only). */
  exec(text: string): Promise<void>;
}

export interface Db extends Sql {
  kind: "pglite" | "postgres";
  /** Run as the system role (bypasses RLS). For sync, seed, webhooks and jobs only. */
  tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T>;
  /** Run as a signed-in user: RLS applies exactly as through Supabase's API. */
  asUser<T>(userId: string, fn: (sql: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function toSafeNumber(v: string): number {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error(`bigint out of safe range: ${v}`);
  return n;
}

const USER_SETUP = [
  `select set_config('request.jwt.claims', $1, true)`,
  `set local role authenticated`,
];

async function asUserOn(sql: Sql, userId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("Invalid user id");
  await sql.query(USER_SETUP[0]!, [JSON.stringify({ sub: userId, role: "authenticated" })]);
  await sql.query(USER_SETUP[1]!);
}

/** `snapshot`: a gzipped data directory (src/seed/snapshot.ts) to start from when dataDir is new. */
export async function createPgliteDb(dataDir?: string, snapshot?: Buffer): Promise<Db> {
  const { PGlite, types } = await import("@electric-sql/pglite");
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const pg = new PGlite(dataDir, {
    ...(snapshot ? { loadDataDir: new Blob([new Uint8Array(snapshot)], { type: "application/x-gzip" }), relaxedDurability: true } : {}),
    parsers: { [types.INT8]: toSafeNumber, [types.DATE]: (v: string) => v },
  });
  await pg.waitReady;
  const wrap = (q: { query: typeof pg.query; exec: typeof pg.exec }): Sql => ({
    async query<T>(text: string, params?: unknown[]) {
      const r = await q.query<T>(text, params as never);
      return r.rows;
    },
    async exec(text: string) {
      await q.exec(text);
    },
  });
  // PGlite is single-connection: serialize transactions so concurrent requests never interleave.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.catch(() => undefined);
    return next;
  };
  return {
    kind: "pglite",
    query: (text, params) => serial(() => wrap(pg).query(text, params)),
    exec: (text) => serial(() => wrap(pg).exec(text)),
    tx: (fn) => serial(() => pg.transaction((t) => fn(wrap(t)))),
    asUser: (userId, fn) =>
      serial(() =>
        pg.transaction(async (t) => {
          const sql = wrap(t);
          await asUserOn(sql, userId);
          return fn(sql);
        }),
      ),
    close: () => pg.close(),
  };
}

export async function createPostgresDb(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  const client = postgres(url, {
    prepare: false, // Supabase transaction pooler
    max: 5,
    types: {
      bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: toSafeNumber },
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    },
  });
  const wrap = (q: typeof client): Sql => ({
    async query<T>(text: string, params?: unknown[]) {
      return (await q.unsafe(text, (params ?? []) as never[])) as unknown as T[];
    },
    async exec(text: string) {
      await q.unsafe(text).simple();
    },
  });
  return {
    kind: "postgres",
    query: (text, params) => wrap(client).query(text, params),
    exec: (text) => wrap(client).exec(text),
    tx: <T>(fn: (sql: Sql) => Promise<T>) => client.begin((t) => fn(wrap(t as unknown as typeof client))) as unknown as Promise<T>,
    asUser: <T>(userId: string, fn: (sql: Sql) => Promise<T>) =>
      client.begin(async (t) => {
        const sql = wrap(t as unknown as typeof client);
        await asUserOn(sql, userId);
        return fn(sql);
      }) as unknown as Promise<T>,
    close: () => client.end(),
  };
}

const ROOT = process.cwd();

export async function migrate(db: Db): Promise<string[]> {
  await db.query(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
  if (db.kind === "pglite") {
    await db.exec(readFileSync(join(ROOT, "supabase/local-shim.sql"), "utf8"));
  }
  const done = new Set((await db.query<{ name: string }>(`select name from schema_migrations`)).map((r) => r.name));
  const dir = join(ROOT, "supabase/migrations");
  const applied: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    const text = readFileSync(join(dir, file), "utf8");
    await db.tx(async (sql) => {
      await sql.exec(text);
      await sql.query(`insert into schema_migrations(name) values ($1)`, [file]);
    });
    applied.push(file);
  }
  return applied;
}
