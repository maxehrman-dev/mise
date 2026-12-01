import { createHash } from "node:crypto";
import Papa from "papaparse";
import { z } from "zod";
import type { Sql } from "@/db/client";
import { normalizeUnit, parseCents, parseMilli } from "./units";

// Supplier invoice CSV import: column mapping, validation, unit normalization and
// duplicate blocking (whole file by SHA-256, single rows by fingerprint).

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_ROWS = 5000;

export const columnMapSchema = z.object({
  invoiceNumber: z.string().min(1),
  invoiceDate: z.string().min(1),
  sku: z.string().min(1),
  description: z.string().min(1),
  quantity: z.string().min(1),
  unit: z.string().optional(),
  packCount: z.string().optional(),
  packSize: z.string().optional(),
  packUnit: z.string().optional(),
  lineTotal: z.string().optional(),
  unitPrice: z.string().optional(),
}).refine((m) => m.lineTotal || m.unitPrice, { message: "Map either a line total or a unit price column." });
export type ColumnMap = z.infer<typeof columnMapSchema>;

export const FIELD_LABELS: Record<keyof ColumnMap, string> = {
  invoiceNumber: "Invoice number",
  invoiceDate: "Invoice date",
  sku: "Item code",
  description: "Item description",
  quantity: "Quantity",
  unit: "Unit",
  packCount: "Pack count",
  packSize: "Pack size",
  packUnit: "Pack unit",
  lineTotal: "Line total",
  unitPrice: "Unit price",
};

const GUESSES: Record<keyof ColumnMap, RegExp> = {
  invoiceNumber: /^(inv(oice)?[\s_#.-]*(no|num(ber)?|#)?|invoice)$/i,
  invoiceDate: /^(inv(oice)?[\s_-]*)?date$|^delivery[\s_-]*date$/i,
  sku: /^(sku|item[\s_-]*(code|no|#|number)|product[\s_-]*code|code)$/i,
  description: /^(desc(ription)?|item([\s_-]*(name|description))?|product)$/i,
  quantity: /^(qty|quantity|cases|units|qty[\s_-]*shipped)$/i,
  unit: /^(unit|uom|u\/m)$/i,
  packCount: /^(pack|pack[\s_-]*count|units[\s_-]*per[\s_-]*case)$/i,
  packSize: /^(size|unit[\s_-]*size|pack[\s_-]*size)$/i,
  packUnit: /^(size[\s_-]*unit|pack[\s_-]*unit|unit[\s_-]*of[\s_-]*size)$/i,
  lineTotal: /^(amount|ext(ended)?[\s_-]*(price|amount)?|line[\s_-]*total|total)$/i,
  unitPrice: /^(price|unit[\s_-]*price|each[\s_-]*price|cost)$/i,
};

export function guessColumnMap(headers: string[]): Partial<ColumnMap> {
  const out: Partial<ColumnMap> = {};
  const used = new Set<string>();
  for (const field of Object.keys(GUESSES) as (keyof ColumnMap)[]) {
    const h = headers.find((x) => !used.has(x) && GUESSES[field].test(x.trim()));
    if (h) { out[field] = h; used.add(h); }
  }
  return out;
}

export function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  return { headers: parsed.meta.fields ?? [], rows: parsed.data };
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return valid(`${m[1]}-${m[2]}-${m[3]}`);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return valid(`${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`);
  return null;
}
function valid(iso: string): string | null {
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

export interface NormalizedLine {
  rowNumber: number;
  invoice_number: string;
  invoice_date: string;
  supplier_sku: string;
  description: string;
  quantity_milli: number;
  unit: string;
  pack_count: number;
  pack_size_milli: number;
  pack_unit: string;
  line_total_cents: number;
}

export interface RowError { rowNumber: number; field: string; message: string }

export function normalizeRows(rows: Record<string, string>[], map: ColumnMap): { lines: NormalizedLine[]; errors: RowError[] } {
  const lines: NormalizedLine[] = [];
  const errors: RowError[] = [];
  rows.forEach((row, i) => {
    const rowNumber = i + 2; // header is row 1
    const get = (k?: string) => (k ? (row[k] ?? "").toString().trim() : "");
    const fail = (field: keyof ColumnMap, message: string) => errors.push({ rowNumber, field: FIELD_LABELS[field], message });
    const before = errors.length;

    const invoice_number = get(map.invoiceNumber);
    if (!invoice_number) fail("invoiceNumber", "is empty");
    const invoice_date = parseDate(get(map.invoiceDate));
    if (!invoice_date) fail("invoiceDate", `"${get(map.invoiceDate)}" is not a date. Use 2026-11-02 or 11/02/2026.`);
    const supplier_sku = get(map.sku);
    if (!supplier_sku) fail("sku", "is empty");
    const description = get(map.description).slice(0, 300);
    if (!description) fail("description", "is empty");
    const qty = parseMilli(get(map.quantity));
    if (qty === null || qty <= 0n) fail("quantity", `"${get(map.quantity)}" is not a positive number`);

    const rawUnit = get(map.unit) || "each";
    const unit = normalizeUnit(rawUnit);
    if (!unit) fail("unit", `"${rawUnit}" is not a unit Mise knows. Use each, case, lb, oz, gal, qt or fl oz.`);

    let pack_count = 1;
    let pack_size_milli = 1000n;
    let pack_unit = unit === "case" ? "" : (unit ?? "each");
    if (unit === "case") {
      const pc = parseMilli(get(map.packCount) || "1");
      const ps = parseMilli(get(map.packSize));
      const pu = normalizeUnit(get(map.packUnit));
      if (pc === null || pc <= 0n || pc % 1000n !== 0n) fail("packCount", "must be a whole number for cases");
      else pack_count = Number(pc / 1000n);
      if (ps === null || ps <= 0n) fail("packSize", "is needed for cases, for example 32");
      else pack_size_milli = ps;
      if (!pu || pu === "case") fail("packUnit", "is needed for cases, for example fl oz or lb");
      else pack_unit = pu;
    }

    let total: bigint | null = null;
    if (map.lineTotal && get(map.lineTotal)) total = parseCents(get(map.lineTotal));
    else if (map.unitPrice && qty !== null) {
      const each = parseCents(get(map.unitPrice));
      if (each !== null) total = (each * qty + 500n) / 1000n; // exact cents, round half up
    }
    if (total === null || total < 0n) fail(map.lineTotal ? "lineTotal" : "unitPrice", "is not an amount like 33.60");

    if (errors.length === before && invoice_date && unit && qty !== null && total !== null) {
      lines.push({
        rowNumber, invoice_number, invoice_date, supplier_sku, description,
        quantity_milli: Number(qty), unit, pack_count, pack_size_milli: Number(pack_size_milli),
        pack_unit, line_total_cents: Number(total),
      });
    }
  });
  return { lines, errors };
}

export function lineFingerprint(supplierName: string, l: NormalizedLine): string {
  return sha256([supplierName.trim().toLowerCase(), l.invoice_number, l.invoice_date, l.supplier_sku, l.quantity_milli, l.line_total_cents].join("|"));
}

export interface ImportResult {
  status: "imported" | "duplicate_file" | "invalid";
  uploadId?: string;
  imported: number;
  skippedDuplicateRows: number;
  errors: RowError[];
  duplicateOf?: { fileName: string; uploadedAt: Date };
  unmatched: Array<{ supplier_sku: string; description: string }>;
}

/** Import one CSV for one supplier. Runs inside the caller's transaction (system or user). */
export async function importInvoiceCsv(
  sql: Sql,
  input: { businessId: string; supplierName: string; fileName: string; text: string; map: ColumnMap; uploadedBy: string | null; at?: Date },
): Promise<ImportResult> {
  if (Buffer.byteLength(input.text, "utf8") > MAX_UPLOAD_BYTES) {
    return { status: "invalid", imported: 0, skippedDuplicateRows: 0, unmatched: [], errors: [{ rowNumber: 0, field: "File", message: "is larger than 2 MB. Split it by month and upload each part." }] };
  }
  const fileHash = sha256(input.text);
  const dup = await sql.query<{ file_name: string; created_at: Date }>(
    `select file_name, created_at from invoice_uploads where business_id = $1 and file_sha256 = $2`,
    [input.businessId, fileHash],
  );
  if (dup[0]) {
    return { status: "duplicate_file", imported: 0, skippedDuplicateRows: 0, errors: [], unmatched: [], duplicateOf: { fileName: dup[0].file_name, uploadedAt: dup[0].created_at } };
  }

  const { rows } = parseCsv(input.text);
  if (rows.length === 0) return { status: "invalid", imported: 0, skippedDuplicateRows: 0, unmatched: [], errors: [{ rowNumber: 0, field: "File", message: "has no rows under the header" }] };
  if (rows.length > MAX_ROWS) return { status: "invalid", imported: 0, skippedDuplicateRows: 0, unmatched: [], errors: [{ rowNumber: 0, field: "File", message: `has more than ${MAX_ROWS} rows. Split it by month.` }] };

  const { lines, errors } = normalizeRows(rows, input.map);
  // All or nothing: a file with invalid rows is not partly imported.
  if (errors.length) return { status: "invalid", imported: 0, skippedDuplicateRows: 0, errors, unmatched: [] };

  const supplierName = input.supplierName.trim().slice(0, 120);
  const [supplier] = await sql.query<{ id: string }>(
    `insert into suppliers(business_id, name) values ($1, $2)
     on conflict (business_id, lower(name)) do update set name = suppliers.name returning id`,
    [input.businessId, supplierName],
  );
  const [upload] = await sql.query<{ id: string }>(
    `insert into invoice_uploads(business_id, supplier_id, file_name, file_sha256, row_count, column_map, uploaded_by, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, coalesce($8, now())) returning id`,
    [input.businessId, supplier!.id, input.fileName.slice(0, 200), fileHash, lines.length, JSON.stringify(input.map), input.uploadedBy, input.at ?? null],
  );

  let imported = 0;
  for (const l of lines) {
    const inserted = await sql.query(
      `insert into invoice_lines(business_id, upload_id, supplier_id, invoice_number, invoice_date, supplier_sku, description,
         quantity_milli, unit, pack_count, pack_size_milli, pack_unit, line_total_cents, fingerprint)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       on conflict (business_id, fingerprint) do nothing returning id`,
      [input.businessId, upload!.id, supplier!.id, l.invoice_number, l.invoice_date, l.supplier_sku, l.description,
        l.quantity_milli, l.unit, l.pack_count, l.pack_size_milli, l.pack_unit || "each", l.line_total_cents, lineFingerprint(supplierName, l)],
    );
    imported += inserted.length;
  }

  const unmatched = await unmatchedRows(sql, input.businessId, supplier!.id);
  return { status: "imported", uploadId: upload!.id, imported, skippedDuplicateRows: lines.length - imported, errors: [], unmatched };
}

export async function unmatchedRows(sql: Sql, businessId: string, supplierId?: string) {
  return sql.query<{ supplier_sku: string; description: string; supplier_id: string; supplier_name: string; lines: number }>(
    `select l.supplier_sku, max(l.description) as description, l.supplier_id, s.name as supplier_name, count(*)::int as lines
       from invoice_lines l
       join suppliers s on s.id = l.supplier_id
      where l.business_id = $1 and ($2::uuid is null or l.supplier_id = $2)
        and not exists (select 1 from ingredient_mappings m where m.business_id = l.business_id
                          and m.supplier_id = l.supplier_id and m.supplier_sku = l.supplier_sku)
      group by l.supplier_sku, l.supplier_id, s.name
      order by s.name, l.supplier_sku`,
    [businessId, supplierId ?? null],
  );
}
