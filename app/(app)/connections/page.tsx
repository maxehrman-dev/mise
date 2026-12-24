import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { db } from "@/db";
import { env } from "@/env";
import { addDays, formatDate, formatWhen, hoursBetween, localParts } from "@/lib/time";
import { InvoiceUpload } from "./InvoiceUpload";
import { MatchRow } from "./MatchRow";
import { sampleInvoice } from "@/seed/sampleInvoice";
import { DataMapKey, DataMapList } from "@/ui/DataMapList";

export const metadata: Metadata = { title: "Connections" };

const SQUARE_MESSAGES: Record<string, { text: string; bad: boolean }> = {
  connected: { text: "Square is connected. The first sync is running and takes a few minutes.", bad: false },
  denied: { text: "Square was not connected because access was declined in Square.", bad: true },
  expired: { text: "The Square sign-in took too long or was opened twice. Start again.", bad: true },
  failed: { text: "Square did not finish connecting. Nothing was changed. Try again in a minute.", bad: true },
  busy: { text: "Too many connection attempts in the last hour. Try again later.", bad: true },
  unavailable: { text: "Square is not set up on this server yet, so it cannot be connected here.", bad: true },
};

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ square?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { square: squareParam } = await searchParams;
  const e = env();
  const data = await (await db()).asUser(session.userId, async (sql) => {
    const conns = await sql.query<{ provider: string; status: string; last_synced_at: Date | null; last_error: string | null }>(
      `select provider, status, last_synced_at, last_error from connections where business_id = $1`, [session.businessId]);
    const runs = await sql.query<{ status: string; started_at: Date; counts: Record<string, number>; error: string | null }>(
      `select status, started_at, counts, error from sync_runs where business_id = $1 order by started_at desc limit 5`, [session.businessId]);
    const [inv] = await sql.query<{ files: number; lines: number; first: string | null; last: string | null }>(
      `select (select count(*)::int from invoice_uploads where business_id = $1) as files, count(*)::int as lines,
              min(invoice_date)::text as first, max(invoice_date)::text as last from invoice_lines where business_id = $1`, [session.businessId]);
    const suppliers = await sql.query<{ name: string }>(`select name from suppliers where business_id = $1 order by name`, [session.businessId]);
    const unmatched = await sql.query<{ supplier_sku: string; description: string; supplier_id: string; supplier_name: string; lines: number }>(
      `select l.supplier_sku, max(l.description) as description, l.supplier_id, s.name as supplier_name, count(*)::int as lines
         from invoice_lines l join suppliers s on s.id = l.supplier_id
        where l.business_id = $1 and not exists (select 1 from ingredient_mappings m where m.business_id = l.business_id and m.supplier_id = l.supplier_id and m.supplier_sku = l.supplier_sku)
        group by l.supplier_sku, l.supplier_id, s.name order by s.name, l.supplier_sku`, [session.businessId]);
    const menu = await sql.query<{ id: string; name: string }>(
      `select id, name from catalog_items where business_id = $1 and not is_deleted order by category, name`, [session.businessId]);
    const invoiced = await sql.query<{ n: number }>(`select count(distinct supplier_id)::int as n from invoice_lines where business_id = $1`, [session.businessId]);
    return { conns, runs, inv: inv!, suppliers: suppliers.map((s) => s.name), invoicedSuppliers: invoiced[0]?.n ?? 0, unmatched, menu };
  });

  const square = data.conns.find((c) => c.provider === "square");
  const squareConnected = square?.status === "connected";
  const stale = squareConnected && square?.last_synced_at ? hoursBetween(square.last_synced_at, session.now) > 48 : false;
  const notice = squareParam ? SQUARE_MESSAGES[squareParam] : undefined;

  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>Connections</h1>
        <p className="lede">Where Mise gets your numbers, and how fresh they are. Not sure what to connect? <Link href="/onboarding">Answer six questions</Link> for a plan made for your kind of business.</p>
      </header>

      {notice ? <div className={`notice ${notice.bad ? "notice-bad" : ""}`} role="status"><span className="strong">{notice.text}</span></div> : null}

      <section className="card stack" aria-labelledby="square-h">
        <div className="spread">
          <div className="stack-tight">
            <h2 id="square-h">Square</h2>
            <p className="muted small">Sales, menu items, customers and staff hours. Mise only reads from Square.</p>
          </div>
          <span className="status">
            <span className={`dot ${squareConnected && !stale ? "dot-ok" : square ? "dot-bad" : ""}`} aria-hidden="true" />
            {squareConnected ? (stale ? "Connected, but not synced in over 48 hours" : session.isSample ? "Connected (sample)" : "Connected") : square?.status === "revoked" ? "Access revoked in Square" : square ? "Disconnected" : "Not connected"}
          </span>
        </div>
        {square?.last_synced_at ? <p className="small">Last synced {formatWhen(square.last_synced_at, session.timezone, session.now).replace(/^(Today|Yesterday)/, (x) => x.toLowerCase())}. Mise syncs every night.</p> : null}
        {square?.last_error ? <p className="small field-error">{square.last_error}</p> : null}
        {session.isSample ? (
          <p className="small muted">This is sample data for {session.businessName}. Connecting a real Square account replaces it.</p>
        ) : !squareConnected ? (
          e.features.square
            ? <div className="row"><a className="btn btn-primary" href="/api/connect/square/start">Connect Square</a></div>
            : <p className="small muted">Square is not set up on this server yet, so it cannot be connected here.</p>
        ) : null}
        {data.runs.length ? (
          <div className="table-wrap">
            <table className="table">
              <caption className="visually-hidden">Recent Square syncs</caption>
              <thead><tr><th scope="col">Sync</th><th scope="col">Result</th><th scope="col" className="num">Orders</th></tr></thead>
              <tbody>
                {data.runs.map((r, i) => (
                  <tr key={i}>
                    <td>{formatWhen(r.started_at, session.timezone, session.now)}</td>
                    <td>{r.status === "succeeded" ? "Complete" : r.status === "running" ? "Running" : r.error ?? "Did not finish"}</td>
                    <td className="num">{(r.counts.orders ?? 0).toLocaleString("en-US")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className="card stack" aria-labelledby="inv-h">
        <div className="stack-tight">
          <h2 id="inv-h">Supplier invoices</h2>
          <p className="muted small">
            {data.inv.lines
              ? `${data.inv.lines.toLocaleString("en-US")} invoice lines from ${data.invoicedSuppliers} suppliers in ${data.inv.files} files, ${formatDate(data.inv.first!)} to ${formatDate(data.inv.last!, { month: "short", day: "numeric", year: "numeric" })}.`
              : "No invoices yet. Upload an Excel or CSV export from a supplier to see what your supplies really cost."}
          </p>
        </div>
        <InvoiceUpload suppliers={data.suppliers} primary={!(!session.isSample && !squareConnected && e.features.square)} sample={session.demo && session.isSample ? sampleInvoice(data.suppliers, addDays(localParts(session.now, session.timezone).date, -1)) : null} />
      </section>

      <section className="stack" aria-labelledby="match-h">
        <div className="stack-tight">
          <h2 id="match-h">Items to match</h2>
          <p className="muted small">
            {data.unmatched.length
              ? `Mise does not know what ${data.unmatched.length === 1 ? "this item is" : "these items are"} used for, so ${data.unmatched.length === 1 ? "it is" : "they are"} not in your cost or waste numbers yet. Match each one to what you sell, or mark it as something you do not sell.`
              : "Every invoice item is matched to your menu or marked as supplies."}
          </p>
        </div>
        {data.unmatched.length ? (
          <ul className="stack list-plain">
            {data.unmatched.map((u) => (
              <MatchRow key={`${u.supplier_id}-${u.supplier_sku}`} supplierId={u.supplier_id} sku={u.supplier_sku} description={u.description}
                supplierName={u.supplier_name} lines={u.lines} menu={data.menu} />
            ))}
          </ul>
        ) : null}
      </section>

      <section className="stack" aria-labelledby="map-h">
        <div className="stack-tight">
          <h2 id="map-h">Everything Mise learns from</h2>
          <p className="muted small">A point of sale shows what sold. Costs, supplies, deliveries, bookings and bills fill in the rest. Each one you add answers more.</p>
        </div>
        <DataMapList />
        <DataMapKey />
      </section>
    </div>
  );
}
