import ExcelJS from "exceljs";
import Papa from "papaparse";

// Native .xlsx import: the first sheet with data becomes CSV text, so it goes
// through exactly the same column matching, validation and duplicate checks as a CSV.

export const MAX_XLSX_BYTES = 2 * 1024 * 1024;

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
  if (typeof v === "string" || typeof v === "boolean") return String(v);
  if (typeof v === "object") {
    if ("result" in v && v.result !== undefined) return cellText(v.result as ExcelJS.CellValue); // formula: use its value, never the formula
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("text" in v) return String(v.text);
    if ("error" in v) return "";
  }
  return "";
}

export async function xlsxToCsv(buf: Buffer | ArrayBuffer): Promise<{ csv: string; sheet: string; rows: number }> {
  if (buf.byteLength > MAX_XLSX_BYTES) throw new Error("This file is larger than 2 MB. Split it by month and upload each part.");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as ArrayBuffer);
  } catch {
    throw new Error("This is not an Excel workbook Mise can read. Save it as .xlsx or CSV and try again.");
  }
  for (const ws of wb.worksheets) {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const values = (row.values as ExcelJS.CellValue[]).slice(1).map(cellText);
      if (values.some((x) => x.trim() !== "")) rows.push(values);
    });
    if (rows.length >= 2) {
      const width = Math.max(...rows.map((r) => r.length));
      const padded = rows.map((r) => [...r, ...Array(width - r.length).fill("")]);
      return { csv: Papa.unparse(padded), sheet: ws.name, rows: rows.length - 1 };
    }
  }
  throw new Error("The workbook has no sheet with a header row and data under it.");
}
