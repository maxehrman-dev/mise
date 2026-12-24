// Runs before `next build`.
// 1. With a Supabase database configured, applies any new migrations (production deploys only).
// 2. For a sandbox deployment, seeds the two sample businesses once and saves them as a file,
//    so a cold server opens in about a second instead of seeding for ten.
import { createPostgresDb, migrate } from "../src/db/client";
import { SNAPSHOT_FILE } from "../src/db/snapshotFile";
import { buildSnapshot } from "../src/seed/snapshot";

const on = (v?: string) => v === "true" || v === "1" || v === "on";
const demo = on(process.env.DEMO_MODE);
const say = (m: string) => process.stdout.write(`${m}\n`);

const url = process.env.SUPABASE_DB_URL?.trim();
const preview = process.env.VERCEL && process.env.VERCEL_ENV !== "production";
if (url && !preview) {
  try {
    const db = await createPostgresDb(url);
    const applied = await migrate(db);
    await db.close();
    say(applied.length ? `Database: applied ${applied.join(", ")}` : "Database: up to date");
  } catch (err) {
    // A real deployment must not go live on an old schema. A sandbox only uses this database for signups.
    if (!demo) throw err;
    say(`Database: could not reach SUPABASE_DB_URL, so early access signups will not be saved. ${err instanceof Error ? err.message : err}`);
  }
} else if (demo && process.env.VERCEL && !url) {
  say("Database: SUPABASE_DB_URL is not set, so the early access form will say signups are closed.");
}

if (demo && (process.env.DATA_BACKEND ?? "supabase") === "pglite") {
  const t = Date.now();
  const { bytes } = await buildSnapshot();
  say(`Sandbox: wrote ${SNAPSHOT_FILE} (${(bytes / 1e6).toFixed(1)} MB) in ${((Date.now() - t) / 1000).toFixed(1)}s`);
}
process.exit(0);
