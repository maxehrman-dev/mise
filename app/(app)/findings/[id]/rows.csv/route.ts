import { getSession } from "@/auth/session";
import { getFinding } from "@/brief/service";
import { sourceRows } from "@/brief/sourceRows";

// Every source row behind a finding, as CSV. Values are prefixed to stop spreadsheet formula injection.
const esc = (v: unknown) => {
  let s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Sign in to download.", { status: 401 });
  const { id } = await params;
  const found = /^[0-9a-f]{12}$/.test(id) ? await getFinding(session, id) : null;
  if (!found) return new Response("Not found.", { status: 404 });
  const rows = await sourceRows(session, found.finding);
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const body = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n") + "\n";
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="mise-${found.finding.type}-source-rows.csv"`, "cache-control": "no-store" },
  });
}
