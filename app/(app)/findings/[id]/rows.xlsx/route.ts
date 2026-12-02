import { getSession } from "@/auth/session";
import { getFinding } from "@/brief/service";
import { sourceRows } from "@/brief/sourceRows";
import { toXlsx, xlsxResponse, type Column } from "@/excel/workbook";

const MONEY = /_cents$/;
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Sign in to download.", { status: 401 });
  const { id } = await params;
  const found = /^[0-9a-f]{12}$/.test(id) ? await getFinding(session, id) : null;
  if (!found) return new Response("Not found.", { status: 404 });
  const f = found.finding;
  const rows = await sourceRows(session, f);
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns: Column[] = keys.map((k) => ({ key: k, header: k.replace(MONEY, "").replace(/_/g, " "), format: MONEY.test(k) ? "money" : undefined, width: k === "id" ? 38 : undefined }));
  const t = f.evidence[0]!;
  const summary: Column[] = t.columns.map((c) => ({ key: c.key, header: c.label, format: c.money ? "money" : undefined }));
  const buf = await toXlsx([
    { name: "Finding", columns: [{ key: "k", header: "Field", width: 28 }, { key: "v", header: "Value", width: 80 }],
      rows: [{ k: "Finding", v: f.title }, { k: "Weekly amount", v: f.impactCents / 100 }, { k: "Period", v: f.period }, { k: "Confidence", v: `${f.confidence.level}: ${f.confidence.reason}` },
        { k: "Assumption", v: f.assumption }, { k: "Fix", v: f.fix.label }, ...Object.entries(f.facts).map(([k, v]) => ({ k: k.replace(/_/g, " "), v }))] },
    { name: "Summary", columns: summary, rows: t.rows },
    { name: "Source rows", columns, rows, note: `${rows.length} rows from your data. Money columns are in dollars.` },
  ], { title: f.title, business: session.businessName });
  return xlsxResponse(buf, `mise-${f.type}.xlsx`);
}
