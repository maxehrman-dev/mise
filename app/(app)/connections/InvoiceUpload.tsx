"use client";
import { useState, useTransition } from "react";
import { FIELD_LABELS, guessColumnMap, parseCsv, type ColumnMap } from "@/connectors/invoices/columns";
import { convertSpreadsheet, uploadInvoices, type UploadState } from "./actions";
import { safeAction } from "@/ui/safeAction";

const REQUIRED: (keyof ColumnMap)[] = ["invoiceNumber", "invoiceDate", "sku", "description", "quantity"];
const OPTIONAL: (keyof ColumnMap)[] = ["unit", "packCount", "packSize", "packUnit", "lineTotal", "unitPrice"];
const MAX_BYTES = 2 * 1024 * 1024;

export function InvoiceUpload({ suppliers, primary, sample }: { suppliers: string[]; primary: boolean; sample: { supplier: string; name: string; text: string } | null }) {
  const [file, setFile] = useState<{ name: string; text: string; headers: string[]; preview: Record<string, string>[] } | null>(null);
  const [supplier, setSupplier] = useState("");
  const [map, setMap] = useState<Partial<ColumnMap>>({});
  const [fileError, setFileError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadState>({ kind: "idle" });
  const [pending, start] = useTransition();

  function load(name: string, text: string) {
    const { headers, rows } = parseCsv(text);
    if (headers.length < 3 || rows.length === 0) { setFileError("This file has no header row with data under it. Check the first sheet, or use the invoice template."); return; }
    setFile({ name, text, headers, preview: rows.slice(0, 3) });
    setMap(guessColumnMap(headers));
  }

  async function choose(f: File | undefined) {
    setResult({ kind: "idle" });
    setFileError(null);
    setFile(null);
    if (!f) return;
    if (f.size > MAX_BYTES) { setFileError("This file is larger than 2 MB. Split it by month and upload each part."); return; }
    let text: string;
    if (/\.xlsx$/i.test(f.name)) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const res = await safeAction(() => convertSpreadsheet(btoa(bin)), (message) => ({ ok: false as const, message }));
      if (!res.ok) { setFileError(res.message); return; }
      text = res.csv;
    } else text = await f.text();
    load(f.name, text);
  }

  const missing = REQUIRED.filter((k) => !map[k]).concat(map.lineTotal || map.unitPrice ? [] : ["lineTotal"]);
  const canImport = Boolean(file && supplier.trim() && missing.length === 0) && !pending;

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file || !canImport) return;
        start(async () => setResult(await safeAction(() => uploadInvoices({ supplierName: supplier, fileName: file.name, text: file.text, map }), (message) => ({ kind: "error", message }))));
      }}
    >
      <div className="form-grid">
        <div className="field">
          <label htmlFor="supplier">Supplier</label>
          <input id="supplier" className="input" list="supplier-names" value={supplier} onChange={(e) => setSupplier(e.target.value)} autoComplete="off" placeholder="Larkspur Bakery" />
          <datalist id="supplier-names">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div className="field">
          <span className="label" id="invoice-file-label">Invoice file (Excel or CSV, up to 2 MB)</span>
          <div className="file-pick">
            <input id="invoice-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-labelledby="invoice-file-label" onChange={(e) => choose(e.target.files?.[0])} />
            <label htmlFor="invoice-file" className="btn btn-secondary">Choose a CSV or Excel file</label>
            <span className="small muted">{file ? file.name : "No file chosen"}</span>
          </div>
          {fileError ? <span className="field-error" role="alert">{fileError}</span> : null}
          {sample ? <button type="button" className="btn-link" onClick={() => { setResult({ kind: "idle" }); setFileError(null); setSupplier(sample.supplier); load(sample.name, sample.text); }}>No file handy? Try a sample invoice from {sample.supplier}</button> : null}
          <a className="btn-link" href="/export/invoice-template.xlsx" download>Download an Excel template with the right columns</a>
        </div>
      </div>

      {file ? (
        <div className="stack">
          <p className="small muted">Match each Mise field to a column in {file.name}. Mise guessed where it could.</p>
          <div className="form-grid">
            {[...REQUIRED, ...OPTIONAL].map((k) => (
              <div className="field" key={k}>
                <label htmlFor={`col-${k}`}>{FIELD_LABELS[k]}{REQUIRED.includes(k) ? "" : " (if the file has it)"}</label>
                <select id={`col-${k}`} className="select" value={map[k] ?? ""} onChange={(e) => setMap({ ...map, [k]: e.target.value || undefined })}>
                  <option value="">Not in this file</option>
                  {file.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="table-wrap">
            <table className="table">
              <caption className="visually-hidden">First rows of {file.name}</caption>
              <thead><tr>{file.headers.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>{file.preview.map((r, i) => <tr key={i}>{file.headers.map((h) => <td key={h}>{r[h]}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {missing.length ? <p className="small muted">Still needed: {missing.map((k) => FIELD_LABELS[k as keyof ColumnMap]).join(", ")}.</p> : null}
        </div>
      ) : null}

      <div className="row">
        <button className={`btn ${primary ? "btn-primary" : "btn-secondary"}`} type="submit" disabled={!canImport} aria-disabled={!canImport}>
          {pending ? "Importing invoices..." : "Import invoices"}
        </button>
      </div>

      <div aria-live="polite">
        {result.kind === "imported" ? (
          <div className="notice">
            <span className="strong">Imported {result.imported} invoice {result.imported === 1 ? "line" : "lines"}.</span>
            {result.skipped ? <span className="small">{result.skipped} {result.skipped === 1 ? "line was" : "lines were"} already imported from another file and skipped.</span> : null}
            {result.unmatched ? <span className="small">{result.unmatched} {result.unmatched === 1 ? "item needs" : "items need"} matching to your menu below.</span> : null}
          </div>
        ) : null}
        {result.kind === "duplicate" ? (
          <div className="notice"><span className="strong">This file was already imported as {result.fileName}.</span><span className="small">Nothing was added twice.</span></div>
        ) : null}
        {result.kind === "invalid" ? (
          <div className="notice notice-bad">
            <span className="strong">Nothing was imported. Fix these rows and upload the file again.</span>
            <ul className="small">{result.errors.map((e, i) => <li key={i}>Row {e.rowNumber}: {e.field} {e.message}</li>)}</ul>
          </div>
        ) : null}
        {result.kind === "error" ? <div className="notice notice-bad" role="alert"><span className="strong">{result.message}</span></div> : null}
      </div>
    </form>
  );
}
