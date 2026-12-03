// npm run seed: (re)creates the two sample businesses, Corner Table Café and
// Dugout Cards & Collectibles. Safe to run again;
// it deletes and rewrites only the sample business.
import { join } from "node:path";
import { createPgliteDb, createPostgresDb, migrate } from "../src/db/client";
import { writeCardSeed, writeSeed } from "../src/seed/write";

const backend = process.env.DATA_BACKEND ?? "pglite";
const t0 = Date.now();
const db = backend === "pglite"
  ? await createPgliteDb(join(process.cwd(), ".mise/pgdata"))
  : await createPostgresDb(process.env.SUPABASE_DB_URL ?? (() => { throw new Error("SUPABASE_DB_URL is required when DATA_BACKEND=supabase"); })());
const applied = await migrate(db);
if (applied.length) process.stdout.write(`Applied migrations: ${applied.join(", ")}\n`);
const { businessId } = await writeSeed(db);
const [counts] = await db.query<{ orders: number; lines: number; invoices: number }>(
  `select (select count(*)::int from orders where business_id = $1) as orders,
          (select count(*)::int from order_line_items where business_id = $1) as lines,
          (select count(*)::int from invoice_lines where business_id = $1) as invoices`, [businessId]);
process.stdout.write(`Seeded Corner Table Café (${backend}): ${counts!.orders} orders, ${counts!.lines} line items, ${counts!.invoices} invoice lines in ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);
const t1 = Date.now();
const cards = await writeCardSeed(db);
const [cc] = await db.query<{ orders: number; singles: number; products: number }>(
  `select (select count(*)::int from orders where business_id = $1) as orders,
          (select count(*)::int from inventory_items where business_id = $1) as singles,
          (select count(*)::int from products where business_id = $1) as products`, [cards.businessId]);
process.stdout.write(`Seeded Dugout Cards & Collectibles: ${cc!.orders} orders, ${cc!.singles} singles, ${cc!.products} products in ${((Date.now() - t1) / 1000).toFixed(1)}s\n`);
await db.close();
