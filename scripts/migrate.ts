// npm run db:migrate: applies supabase/migrations to SUPABASE_DB_URL. Safe to run again; each file runs once.
import { createPostgresDb, migrate } from "../src/db/client";

const url = process.env.SUPABASE_DB_URL;
if (!url) throw new Error("SUPABASE_DB_URL is not set. Use the pooled connection string from Supabase, Project Settings, Database.");
const db = await createPostgresDb(url);
try {
  const applied = await migrate(db);
  process.stdout.write(applied.length ? `Applied: ${applied.join(", ")}\n` : "The database is up to date.\n");
} finally {
  await db.close();
}
