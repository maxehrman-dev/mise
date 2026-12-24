import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { findingId, getBrief } from "@/brief/service";
import { formatWhole } from "@/lib/money";
import { addDays, formatDate, formatRange, formatWhen } from "@/lib/time";
import { FINDING_LABELS, type Finding } from "@/findings/types";
import { leakKey } from "@/findings/setAside";
import { CONFIDENCE, DISMISS_REASONS } from "@/findings/steps";
import { DownloadIcon } from "@/ui/Icons";

export const metadata: Metadata = { title: "Leaks" };

function LeakRow({ f, rank, max, approved }: { f: Finding; rank: number; max: number | null; approved: boolean }) {
  const sales = f.impactKind === "sales";
  return (
    <li>
      <Link className="leak" href={`/findings/${findingId(f.key)}`}>
        <span className="leak-rank" aria-hidden="true">{rank}</span>
        <span className="leak-body">
          <span className="leak-title">{f.title}</span>
          <span className="leak-meta">
            {approved ? <span className="tag">Fix approved</span> : <span>Fix: {f.fix.label}</span>}
            {f.confidence.level !== "high" ? <span>{CONFIDENCE[f.confidence.level].label}</span> : null}
          </span>
        </span>
        <span className="leak-amount">
          <span className={`figure ${sales ? "" : "loss"}`}>{sales ? formatWhole(f.impactCents) : `−${formatWhole(f.impactCents)}`}</span>
          <span className="per">{sales ? "a week in sales" : "a week"}</span>
        </span>
        {max ? <span className="meter" aria-hidden="true"><span style={{ width: `${Math.max(4, Math.round((f.impactCents / max) * 100))}%` }} /></span> : null}
      </Link>
    </li>
  );
}

export default async function BriefPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const b = await getBrief(session);
  const cost = b.costFindings;
  const top = cost[0] ?? b.salesFindings[0];
  const max = Math.max(1, ...cost.map((f) => f.impactCents));
  const weekStart = formatRange(addDays(b.end, -6), b.end);
  const lapsed = b.salesFindings.find((f) => f.type === "lapsed_regulars");
  const found = b.results.filter((r) => r.status === "finding").length;

  return (
    <div className="stack-lg">
      <header className="title-bar">
        <div className="stack-tight">
          <h1>Leaks</h1>
          <p className="lede">Week of {weekStart}. What is costing {session.businessName} money, from sales, staff hours and supplier invoices.</p>
        </div>
        <a className="btn btn-secondary" href="/export/leaks.xlsx" download><DownloadIcon />Download for Excel</a>
      </header>

      {b.stale ? (
        <div className="notice notice-bad" role="status">
          <span className="strong">Your Square data is more than 2 days old.</span>
          <span className="small">These numbers stop at {formatDate(b.end, { weekday: "long", month: "short", day: "numeric" })}. <Link href="/connections">Check Connections</Link> to see why the sync stopped.</span>
        </div>
      ) : null}

      <section className="hero" aria-labelledby="brief-h">
        <div className="hero-left">
          {cost.length ? (
            <h2 id="brief-h" className="hero-title">
              <span className="hero-number">{formatWhole(b.weeklyCostCents)}<small>a week</small></span>
              <span>{cost.length === 1 ? "One thing is" : `${cost.length} things are`} costing your business money. That is {formatWhole(Math.round(b.weeklyCostCents / 100) * 100 * 52)} over a year if nothing changes.</span>
            </h2>
          ) : (
            <h2 id="brief-h" className="hero-title"><span className="hero-number">$0<small>a week</small></span><span>Nothing Mise checks is leaking money this week.</span></h2>
          )}
          {lapsed ? <p className="hero-sub">Separately, {lapsed.facts.lapsed_regulars} regulars who stopped coming used to spend {formatWhole(lapsed.impactCents)} a week.</p> : null}
          {top ? <div className="row"><Link className="btn btn-primary btn-light" href={`/findings/${findingId(top.key)}`}>Fix the biggest leak</Link></div> : null}
        </div>
        {cost.length > 1 ? (
          <div className="split" aria-label="Where the money goes">
            <ul className="split-legend">
              {cost.map((f) => (
                <li key={f.key}><span>{FINDING_LABELS[f.type]}</span><span className="amt">{"−"}{formatWhole(f.impactCents)} a week</span></li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {cost.length ? (
        <section className="stack" aria-labelledby="leaks-h">
          <div className="section-head">
            <h2 id="leaks-h">Ranked by what they cost you</h2>
            <span className="small muted">Weekly amounts, from your sales, staff hours and supplier invoices</span>
          </div>
          <ol className="leaks">
            {cost.map((f, i) => <LeakRow key={f.key} f={f} rank={i + 1} max={max} approved={b.actions.has(f.key)} />)}
          </ol>
        </section>
      ) : null}

      {b.salesFindings.length ? (
        <section className="stack" aria-labelledby="sales-h">
          <div className="section-head">
            <h2 id="sales-h">Sales you could win back</h2>
            <span className="small muted">Lost sales, not costs, so they are not in the total above</span>
          </div>
          <ol className="leaks">
            {b.salesFindings.map((f, i) => <LeakRow key={f.key} f={f} rank={cost.length + i + 1} max={null} approved={b.actions.has(f.key)} />)}
          </ol>
        </section>
      ) : null}

      {b.asideFindings.length ? (
        <section className="stack" aria-labelledby="aside-h">
          <div className="section-head">
            <h2 id="aside-h">Set aside</h2>
            <span className="small muted">Not in the total above</span>
          </div>
          <ul className="group" role="list">
            {b.asideFindings.map((f) => (
              <li key={f.key} className="group-row aside-row">
                <Link href={`/findings/${findingId(f.key)}`}>{f.title}</Link>
                <span className="small muted">{DISMISS_REASONS[b.setAside.get(leakKey(f))!]}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="stack" aria-labelledby="checked-h">
        <h2 id="checked-h">What Mise checked</h2>
        <p>
          Mise ran {b.results.length} checks this week, and {found === b.results.length ? "each one" : found === 1 ? "one" : `${found} of them`} found something:{" "}
          {b.results.map((r) => FINDING_LABELS[r.status === "finding" ? r.finding.type : r.type].toLowerCase()).join(", ")}.
          {b.results.some((r) => r.status !== "finding") ? " What the others said:" : ""}
        </p>
        {b.results.some((r) => r.status !== "finding") ? (
          <ul className="checks">
            {b.results.flatMap((r) => r.status === "finding" ? [] : [(
              <li key={r.type}>
                <span className="strong">{FINDING_LABELS[r.type]}</span>
                <span className="muted">{r.status === "none" ? r.note : `Not enough data yet. ${r.missing}`}</span>
              </li>
            )])}
          </ul>
        ) : null}
        <p className="small muted">
          Numbers run through {formatDate(b.end, { weekday: "long", month: "short", day: "numeric" })}.
          {b.squareSyncedAt ? ` Square last synced ${formatWhen(b.squareSyncedAt, session.timezone, session.now).toLowerCase()}.` : ""} <Link href="/connections">See connections</Link>
        </p>
      </section>
    </div>
  );
}
