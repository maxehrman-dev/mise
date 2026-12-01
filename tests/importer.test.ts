import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { guessColumnMap, importInvoiceCsv, normalizeRows, parseCsv, unmatchedRows, type ColumnMap } from "../src/connectors/invoices/importer";
import { lineBaseUnits, parseCents, parseMilli, usageBase } from "../src/connectors/invoices/units";
import { freshDb, makeBusiness } from "./support/db";

const USER = "00000000-0000-4000-8000-0000000000c1";
const OAT_CSV = `invoice_number,invoice_date,sku,description,cases,uom,pack,size,size_unit,amount
POC-1,2026-08-03,POC-BAR32,"Barista oat milk, 6 x 32 fl oz",2,CS,6,32,fl oz,60.00
POC-2,2026-09-07,POC-BAR32,"Barista oat milk, 6 x 32 fl oz",2,CS,6,32,fl oz,67.20
`;
const OAT_MAP: ColumnMap = { invoiceNumber: "invoice_number", invoiceDate: "invoice_date", sku: "sku", description: "description",
  quantity: "cases", unit: "uom", packCount: "pack", packSize: "size", packUnit: "size_unit", lineTotal: "amount" };

let db: Db;
let biz: string;
beforeAll(async () => { db = await freshDb(); biz = await makeBusiness(db, "Importer Café", USER); });
afterAll(async () => db?.close());

describe("parsing without floating point", () => {
  it("parses money to integer cents", () => {
    expect(parseCents("$1,234.56")).toBe(123456n);
    expect(parseCents("67.2")).toBe(6720n);
    expect(parseCents("(12.00)")).toBe(-1200n);
    expect(parseCents("12.345")).toBeNull();
    expect(parseCents("abc")).toBeNull();
  });
  it("parses quantities to thousandths", () => {
    expect(parseMilli("2.5")).toBe(2500n);
    expect(parseMilli("1,200")).toBe(1_200_000n);
    expect(parseMilli("-1")).toBeNull();
  });
});

describe("units (invoice in cases, menu in ounces)", () => {
  it("a case of 6 x 32 fl oz is 192 fl oz", () => {
    const b = lineBaseUnits({ quantity_milli: 1000, unit: "case", pack_count: 6, pack_size_milli: 32000, pack_unit: "fl oz" })!;
    expect(b.dim).toBe("volume");
    expect(Number(b.amount.num) / Number(b.amount.den)).toBe(192);
  });
  it("a 5 lb bag converts to ounces for a 0.65 oz recipe", () => {
    const b = lineBaseUnits({ quantity_milli: 1000, unit: "case", pack_count: 1, pack_size_milli: 5000, pack_unit: "lb" })!;
    expect(Number(b.amount.num) / Number(b.amount.den)).toBe(80);
    expect(usageBase(650, "oz", "weight")).not.toBeNull();
  });
  it("volume never converts to weight", () => {
    expect(usageBase(12_000, "fl oz", "weight")).toBeNull();
  });
});

describe("column mapping and validation", () => {
  it("guesses common supplier headers", () => {
    const g = guessColumnMap(["Inv #", "Date", "Item Code", "Item", "Qty", "UOM", "Unit Price", "Ext Price"]);
    expect(g).toMatchObject({ invoiceNumber: "Inv #", invoiceDate: "Date", sku: "Item Code", description: "Item", quantity: "Qty", unit: "UOM", unitPrice: "Unit Price", lineTotal: "Ext Price" });
  });
  it("reports each bad row with its row number and a fix", () => {
    const { rows } = parseCsv(`invoice_number,invoice_date,sku,description,cases,uom,pack,size,size_unit,amount
POC-3,2026-13-40,POC-BAR32,Oat,2,CS,6,32,fl oz,60.00
POC-4,2026-09-07,POC-BAR32,Oat,two,CS,6,32,fl oz,60.00
POC-5,2026-09-07,POC-BAR32,Oat,2,bucket,6,32,fl oz,60.00
POC-6,2026-09-07,POC-BAR32,Oat,2,CS,6,,fl oz,60.00
`);
    const { lines, errors } = normalizeRows(rows, OAT_MAP);
    expect(lines).toHaveLength(0);
    expect(errors.map((e) => [e.rowNumber, e.field])).toEqual([[2, "Invoice date"], [3, "Quantity"], [4, "Unit"], [5, "Pack size"]]);
  });
});

describe("import into the database", () => {
  it("imports a file and lists items not matched to the menu", async () => {
    const res = await db.asUser(USER, (sql) => importInvoiceCsv(sql, { businessId: biz, supplierName: "Prairie Oat Co.", fileName: "oat-aug-sep.csv", text: OAT_CSV, map: OAT_MAP, uploadedBy: USER }));
    expect(res.status).toBe("imported");
    expect(res.imported).toBe(2);
    expect(res.unmatched.map((u) => u.supplier_sku)).toEqual(["POC-BAR32"]);
    const [line] = await db.query<{ line_total_cents: number; quantity_milli: number; pack_unit: string }>(`select line_total_cents, quantity_milli, pack_unit from invoice_lines where invoice_number = 'POC-2'`);
    expect(line).toEqual({ line_total_cents: 6720, quantity_milli: 2000, pack_unit: "fl_oz" });
  });

  it("blocks the exact same file a second time", async () => {
    const res = await db.asUser(USER, (sql) => importInvoiceCsv(sql, { businessId: biz, supplierName: "Prairie Oat Co.", fileName: "again.csv", text: OAT_CSV, map: OAT_MAP, uploadedBy: USER }));
    expect(res.status).toBe("duplicate_file");
    expect(res.duplicateOf?.fileName).toBe("oat-aug-sep.csv");
  });

  it("skips rows already imported from a different file (renamed or merged)", async () => {
    const merged = OAT_CSV + `POC-7,2026-09-14,POC-BAR32,"Barista oat milk, 6 x 32 fl oz",3,CS,6,32,fl oz,100.80\n`;
    const res = await db.asUser(USER, (sql) => importInvoiceCsv(sql, { businessId: biz, supplierName: "prairie oat co.", fileName: "merged.csv", text: merged, map: OAT_MAP, uploadedBy: USER }));
    expect(res.status).toBe("imported");
    expect(res.imported).toBe(1);
    expect(res.skippedDuplicateRows).toBe(2);
    const [n] = await db.query<{ n: number }>(`select count(*)::int as n from invoice_lines where business_id = $1`, [biz]);
    expect(n!.n).toBe(3);
  });

  it("rejects a whole file with any invalid row (nothing half imported)", async () => {
    const bad = OAT_CSV.replace("60.00", "sixty").replace("POC-1", "POC-9");
    const res = await db.asUser(USER, (sql) => importInvoiceCsv(sql, { businessId: biz, supplierName: "Prairie Oat Co.", fileName: "bad.csv", text: bad, map: OAT_MAP, uploadedBy: USER }));
    expect(res.status).toBe("invalid");
    expect(res.errors[0]).toMatchObject({ rowNumber: 2, field: "Line total" });
  });

  it("rejects files over 2 MB", async () => {
    const huge = OAT_CSV + "x".repeat(2 * 1024 * 1024);
    const res = await db.asUser(USER, (sql) => importInvoiceCsv(sql, { businessId: biz, supplierName: "Prairie Oat Co.", fileName: "huge.csv", text: huge, map: OAT_MAP, uploadedBy: USER }));
    expect(res.status).toBe("invalid");
  });

  it("unmatched rows disappear once matched or marked not on the menu", async () => {
    const [sup] = await db.query<{ id: string }>(`select id from suppliers where business_id = $1`, [biz]);
    await db.query(`insert into ingredient_mappings(business_id, supplier_id, supplier_sku, kind) values ($1,$2,'POC-BAR32','not_menu')`, [biz, sup!.id]);
    expect(await unmatchedRows(db, biz)).toEqual([]);
  });
});
