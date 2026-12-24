"use server";
import { z } from "zod";
import { db } from "@/db";
import { getSession } from "@/auth/session";
import { record, refresh } from "@/demo/journal";
import { rateLimit } from "@/lib/rateLimit";
import { columnMapSchema, importInvoiceCsv, MAX_UPLOAD_BYTES, type RowError } from "@/connectors/invoices/importer";
import { log } from "@/lib/log";

export type UploadState =
  | { kind: "idle" }
  | { kind: "imported"; imported: number; skipped: number; unmatched: number }
  | { kind: "duplicate"; fileName: string }
  | { kind: "invalid"; errors: RowError[] }
  | { kind: "error"; message: string };

const uploadInput = z.object({
  supplierName: z.string().trim().min(1, "Enter the supplier's name.").max(120),
  fileName: z.string().trim().min(1).max(200),
  text: z.string().min(1).max(MAX_UPLOAD_BYTES),
  map: columnMapSchema,
});

export async function uploadInvoices(input: unknown): Promise<UploadState> {
  const session = await getSession();
  if (!session) return { kind: "error", message: "Your session ended. Sign in again, then upload the file." };
  const parsed = uploadInput.safeParse(input);
  if (!parsed.success) return { kind: "error", message: parsed.error.issues[0]?.message ?? "Check the file and the column choices." };
  const d = await db();
  if (!(await rateLimit(d, `upload:${session.userId}`, 30, 3600))) {
    return { kind: "error", message: "That is a lot of uploads in one hour. Wait a few minutes and try again." };
  }
  try {
    const res = await d.asUser(session.userId, async (sql) => {
      const r = await importInvoiceCsv(sql, { businessId: session.businessId, uploadedBy: session.userId, at: session.demo ? session.now : undefined, ...parsed.data });
      if (r.status === "imported") {
        await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'invoices.imported',$3,$4)`,
          [session.businessId, session.userId, JSON.stringify({ file: parsed.data.fileName, supplier: parsed.data.supplierName, rows: r.imported, skipped: r.skippedDuplicateRows }), session.now]);
      }
      return r;
    });
    if (res.status === "imported") await keepUpload(session.businessId, parsed.data);
    refresh();
    if (res.status === "duplicate_file") return { kind: "duplicate", fileName: res.duplicateOf?.fileName ?? "an earlier file" };
    if (res.status === "invalid") return { kind: "invalid", errors: res.errors.slice(0, 20) };
    return { kind: "imported", imported: res.imported, skipped: res.skippedDuplicateRows, unmatched: res.unmatched.length };
  } catch (err) {
    log.error("invoices.upload_failed", { error: err instanceof Error ? err.message : String(err) });
    return { kind: "error", message: "The file could not be saved. Nothing was imported. Try again in a minute." };
  }
}

/** Remembers a sandbox upload. A big file does not fit in the cookie, so only this server's copy keeps it. */
async function keepUpload(businessId: string, input: z.infer<typeof uploadInput>) {
  if (input.text.length <= 1200) await record(businessId, "invoice", [input]);
  else await record(businessId, "local", []);
}

const matchInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("not_menu"), supplierId: z.string().uuid(), sku: z.string().min(1).max(100) }),
  z.object({ kind: z.literal("finished_good"), supplierId: z.string().uuid(), sku: z.string().min(1).max(100), itemId: z.string().uuid(), perishable: z.boolean() }),
  z.object({
    kind: z.literal("ingredient"), supplierId: z.string().uuid(), sku: z.string().min(1).max(100), itemId: z.string().uuid(),
    amount: z.string().regex(/^\d{1,4}(\.\d{1,3})?$/, "Enter an amount like 12 or 0.5."),
    unit: z.enum(["fl_oz", "oz", "each", "cup", "lb", "g", "ml"]),
  }),
]);

export type MatchState = { ok: true } | { ok: false; message: string } | null;

/** `supplier`: its name, used by a sandbox replay, where a supplier added by an upload has a new id. */
export async function saveMatch(input: unknown, supplier?: string): Promise<MatchState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session ended. Sign in again." };
  const parsed = matchInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Choose how this item is used." };
  const m = parsed.data;
  const usageMilli = m.kind === "ingredient" ? Math.round(Number(m.amount) * 1000) : null;
  if (m.kind === "ingredient" && (!usageMilli || usageMilli <= 0)) return { ok: false, message: "Enter how much goes into one item." };
  const d = await db();
  const ok = await d.asUser(session.userId, async (sql) => {
    // Row-level security hides other businesses' rows, so these return nothing for a foreign id.
    const [sup] = await sql.query<{ id: string; name: string }>(`select id, name from suppliers where business_id = $2 and (id = $1 or name = $3) order by (id = $1) desc limit 1`,
      [m.supplierId, session.businessId, supplier ?? ""]);
    if (!sup) return false;
    if (m.kind !== "not_menu") {
      const [item] = await sql.query(`select 1 from catalog_items where id = $1 and business_id = $2`, [m.itemId, session.businessId]);
      if (!item) return false;
    }
    await sql.query(
      `insert into ingredient_mappings(business_id, supplier_id, supplier_sku, kind, catalog_item_id, usage_milli, usage_unit, perishable, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing`,
      [session.businessId, sup.id, m.sku, m.kind, m.kind === "not_menu" ? null : m.itemId, usageMilli, m.kind === "ingredient" ? m.unit : null,
        m.kind === "finished_good" ? m.perishable : false, session.userId]);
    await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'invoices.matched',$3,$4)`,
      [session.businessId, session.userId, JSON.stringify({ sku: m.sku, kind: m.kind }), session.now]);
    return sup.name;
  });
  if (!ok) return { ok: false, message: "That supplier or menu item is not in your business. Reload the page and try again." };
  await record(session.businessId, "match", [m, ok]);
  refresh();
  return { ok: true };
}

/** Turns an uploaded .xlsx into CSV text for the same mapping and checks as a CSV upload. */
export async function convertSpreadsheet(base64: string): Promise<{ ok: true; csv: string; sheet: string } | { ok: false; message: string }> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session ended. Sign in again, then upload the file." };
  if (base64.length > Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 8) return { ok: false, message: "This file is larger than 2 MB. Split it by month and upload each part." };
  try {
    const { xlsxToCsv } = await import("@/excel/read");
    const out = await xlsxToCsv(Buffer.from(base64, "base64"));
    return { ok: true, csv: out.csv, sheet: out.sheet };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Mise could not read this workbook." };
  }
}
