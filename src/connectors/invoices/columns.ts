// Browser-safe CSV helpers: header parsing and column guessing for the mapping step.
import Papa from "papaparse";
import { z } from "zod";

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

