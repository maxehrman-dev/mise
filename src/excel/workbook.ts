import "server-only";
import ExcelJS from "exceljs";
import { color } from "@/design/tokens";

// Native .xlsx export. Every value is written as a typed cell (number, date or
// text), never as a formula, so a value like "=SUM(...)" in a supplier name stays text.

export interface Column { header: string; key: string; width?: number; format?: "money" | "int" | "decimal" | "percent" | "date" | "text" }
export interface Sheet { name: string; columns: Column[]; rows: Array<Record<string, unknown>>; note?: string }

const FORMATS: Record<NonNullable<Column["format"]>, string> = {
  money: '"$"#,##0.00', int: "#,##0", decimal: "#,##0.0", percent: "0%", date: "mmm d, yyyy", text: "@",
};

export async function toXlsx(sheets: Sheet[], meta: { title: string; business: string }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Mise";
  wb.title = meta.title;
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), { views: [{ state: "frozen", ySplit: s.note ? 2 : 1 }] });
    if (s.note) {
      ws.addRow([s.note]);
      ws.getRow(1).font = { italic: true, color: { argb: `FF${color.muted.slice(1)}` } };
    }
    const header = ws.addRow(s.columns.map((c) => c.header));
    header.font = { bold: true, color: { argb: `FF${color.ink.slice(1)}` } };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${color.linenRaised.slice(1)}` } };
    s.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.width ?? Math.max(12, c.header.length + 2);
      if (c.format) col.numFmt = FORMATS[c.format];
    });
    for (const r of s.rows) {
      ws.addRow(s.columns.map((c) => {
        const v = r[c.key];
        if (v == null) return null;
        if (c.format === "money" && typeof v === "number") return v / 100; // cents in, dollars in the sheet
        if (c.format === "date" && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T12:00:00Z`);
        if (typeof v === "string" || typeof v === "number" || v instanceof Date) return v;
        return String(v);
      }));
    }
    ws.autoFilter = { from: { row: s.note ? 2 : 1, column: 1 }, to: { row: s.note ? 2 : 1, column: s.columns.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function xlsxResponse(buf: Buffer, filename: string): Response {
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, "-")}"`,
      "cache-control": "no-store",
    },
  });
}
