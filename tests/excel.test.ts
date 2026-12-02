import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { toXlsx } from "../src/excel/workbook";
import { xlsxToCsv } from "../src/excel/read";
import { guessColumnMap, normalizeRows, parseCsv, columnMapSchema } from "../src/connectors/invoices/importer";

describe("Excel import and export", () => {
  it("a supplier workbook imports through the same mapping and validation as CSV", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Invoice");
    ws.addRow(["Inv #", "Date", "Item Code", "Item", "Qty", "UOM", "Unit Price", "Ext Price"]);
    ws.addRow(["LB-1", new Date("2026-11-08T12:00:00Z"), "LB-BCRS", "Butter Croissant", 336, "EA", 1.4, { formula: "E2*G2", result: 470.4 }]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const { csv, sheet, rows } = await xlsxToCsv(buf);
    expect(sheet).toBe("Invoice");
    expect(rows).toBe(1);
    const { headers, rows: data } = parseCsv(csv);
    const map = columnMapSchema.parse(guessColumnMap(headers));
    const { lines, errors } = normalizeRows(data, map);
    expect(errors).toEqual([]);
    expect(lines[0]).toMatchObject({ invoice_date: "2026-11-08", quantity_milli: 336_000, line_total_cents: 47_040, unit: "each" });
  });

  it("exports typed cells: money as dollars, dates as dates, and formula-looking text stays text", async () => {
    const buf = await toXlsx([{ name: "Test", columns: [{ key: "name", header: "Supplier" }, { key: "amount", header: "Amount", format: "money" }, { key: "date", header: "Date", format: "date" }],
      rows: [{ name: "=HYPERLINK(\"http://x\")", amount: 12345, date: "2026-11-30" }] }], { title: "t", business: "b" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const row = wb.worksheets[0]!.getRow(2);
    expect(row.getCell(1).value).toBe("=HYPERLINK(\"http://x\")");
    expect(row.getCell(1).formula).toBeUndefined();
    expect(row.getCell(2).value).toBe(123.45);
    expect(row.getCell(3).value).toBeInstanceOf(Date);
  });

  it("refuses files that are not workbooks, with a plain message", async () => {
    await expect(xlsxToCsv(Buffer.from("not a workbook"))).rejects.toThrow(/not an Excel workbook/);
  });
});
