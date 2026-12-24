import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { db } from "@/db";
import { findingId, getBrief } from "@/brief/service";
import { measure } from "@/actions/measure";
import { formatMoney } from "@/lib/money";
import { formatDate, formatWhen, localParts, zonedTime } from "@/lib/time";
import { DownloadIcon } from "@/ui/Icons";

export const metadata: Metadata = { title: "Money recovered" };

const KIND: Record<string, string> = {
  winback: "Win-back texts", schedule_change: "Schedule change", price_change: "Price change", end_promo: "Promo ended", order_change: "Order change",
};

export default async function MoneyPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const p = localParts(session.now, session.timezone);
  const monthStart = zonedTime(`${p.date.slice(0, 7)}-01`, 0, 0, session.timezone);
  const monthName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(p.year, p.month - 1, 1)));

  const data = await (await db()).asUser(session.userId, async (sql) => {
    const [month] = await sql.query<{ cents: number; customers: number; visits: number }>(
      `select coalesce(sum(amount_cents), 0)::bigint as cents, count(distinct customer_id)::int as customers, count(*)::int as visits
         from recoveries where business_id = $1 and visited_at >= $2 and visited_at <= $3`, [session.businessId, monthStart, session.now]);
    const actions = await sql.query<{ id: string; kind: string; finding_key: string; approved_at: Date; payload: Record<string, unknown>; snapshot: Record<string, unknown>;
      recovered: number; back: number; texted: number; skipped: number; queued: number }>(
      `select a.id, a.kind, a.finding_key, a.approved_at, a.payload, a.finding_snapshot as snapshot,
              (select coalesce(sum(amount_cents), 0)::bigint from recoveries r where r.action_id = a.id) as recovered,
              (select count(distinct customer_id)::int from recoveries r where r.action_id = a.id) as back,
              (select count(*)::int from action_messages m where m.action_id = a.id and m.status in ('sent','stubbed')) as texted,
              (select count(*)::int from action_messages m where m.action_id = a.id and m.status = 'skipped') as skipped,
              (select count(*)::int from action_messages m where m.action_id = a.id and m.status = 'queued') as queued
         from actions a where a.business_id = $1 and a.status <> 'cancelled' order by a.approved_at desc`, [session.businessId]);
    const visits = await sql.query<{ name: string; first_back: Date; visits: number; amount_cents: number; sent_at: Date }>(
      `select c.display_name as name, min(r.visited_at) as first_back, count(*)::int as visits, sum(r.amount_cents)::bigint as amount_cents,
              (select min(m.sent_at) from action_messages m where m.action_id = min(r.action_id::text)::uuid and m.customer_id = r.customer_id) as sent_at
         from recoveries r join customers c on c.id = r.customer_id where r.business_id = $1
        group by r.customer_id, c.display_name order by sum(r.amount_cents) desc limit 100`, [session.businessId]);
    return { month: month!, actions, visits };
  });

  const brief = await getBrief(session);
  const DAY = 86_400_000;
  return (
    <div className="stack-lg">
      <header className="title-bar">
        <div className="stack-tight">
          <h1>Money recovered</h1>
          <p className="lede">What the fixes you approved brought back, counted only when Mise can show it.</p>
        </div>
        <a className="btn btn-secondary" href="/export/money.xlsx" download><DownloadIcon />Download for Excel</a>
      </header>

      <section className="recovered" aria-label={`Recovered in ${monthName}`}>
        <span className="small muted">Recovered in {monthName}</span>
        <span className="figure gain">+{formatMoney(data.month.cents, { cents: true })}</span>
        <span>
          {data.month.customers
            ? `From ${data.month.customers} regulars who came back after a win-back text, over ${data.month.visits} visits.`
            : "Nothing recovered yet this month."}
        </span>
        <span className="small muted">A customer counts only if they visit within 30 days of the text. Each order counts once, even if more than one fix could claim it.</span>
      </section>

      <section className="stack" aria-labelledby="fixes-h">
        <div className="section-head">
          <h2 id="fixes-h">Fixes you approved</h2>
          <Link href="/activity" className="btn-link">See all activity</Link>
        </div>
        {data.actions.length ? (
          <div className="table-wrap table-stack">
            <table className="table">
              <thead><tr><th scope="col">Approved</th><th scope="col">Fix</th><th scope="col">Status</th><th scope="col" className="num">Recovered</th></tr></thead>
              <tbody>
                {data.actions.map((a) => {
                  const days = Math.floor((session.now.getTime() - a.approved_at.getTime()) / DAY);
                  const status = a.kind === "winback"
                    ? a.queued ? `${a.queued} texts scheduled for 8:00 am`
                      : `${a.back} of ${a.texted} texted came back${days < 30 ? `, ${30 - days} days left to count` : ""}${a.skipped ? `. ${a.skipped} skipped (no consent)` : ""}`
                    : a.finding_key.startsWith("forecast:") ? `For ${formatDate(String(a.payload.date), { weekday: "short", month: "short", day: "numeric" })}. Make it in your Square schedule`
                    : a.finding_key.startsWith("drop:") ? "Confirm it with your distributor. Drops shows how it sold after release"
                    : measure({ ...a, impactCents: typeof a.snapshot.impactCents === "number" ? a.snapshot.impactCents : null }, brief.results, session.now);
                  const label = a.kind === "winback" ? KIND.winback : String(a.payload.instruction ?? KIND[a.kind]);
                  return (
                    <tr key={a.id}>
                      <td data-label="Approved">{formatWhen(a.approved_at, session.timezone, session.now)}</td>
                      <td data-label="Fix"><Link href={a.finding_key.startsWith("forecast:") ? "/week" : a.finding_key.startsWith("drop:") ? "/drops" : `/findings/${findingId(a.finding_key)}`}>{label}</Link>
                        {a.kind === "winback" && typeof a.payload.template === "string" ? (
                          <details className="sent-text"><summary className="btn-link">See the text</summary><p className="small">{a.payload.template.replace(/\{first\}/g, "[first name]")}</p></details>
                        ) : null}
                      </td>
                      <td data-label="Status">{status}</td>
                      <td className="num" data-label="Recovered">{a.kind === "winback" ? <span className="gain">+{formatMoney(a.recovered)}</span> : <span className="muted">Not measured yet</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="notice">
            <span className="strong">No fixes approved yet.</span>
            <p className="small">Approve a fix from <Link href="/leaks">Leaks</Link> or a staffing change from <Link href="/week">Week</Link> and Mise tracks what it brings back here.</p>
          </div>
        )}
      </section>

      {data.visits.length ? (
        <section className="stack" aria-labelledby="visits-h">
          <h2 id="visits-h">Customers who came back</h2>
          <div className="table-wrap table-stack">
            <table className="table">
              <thead><tr><th scope="col">Customer</th><th scope="col">Texted</th><th scope="col">First visit back</th><th scope="col" className="num">Visits</th><th scope="col" className="num">Spent since</th></tr></thead>
              <tbody>
                {data.visits.map((v, i) => (
                  <tr key={i}>
                    <td data-label="Customer">{v.name}</td>
                    <td data-label="Texted">{formatDate(localParts(v.sent_at, session.timezone).date)}</td>
                    <td data-label="First visit back">{formatDate(localParts(v.first_back, session.timezone).date)}</td>
                    <td className="num" data-label="Visits">{v.visits}</td>
                    <td className="num gain" data-label="Spent since">+{formatMoney(v.amount_cents, { cents: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
