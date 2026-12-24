import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { getBrief, getFinding, findingId } from "@/brief/service";
import { db } from "@/db";
import { env } from "@/env";
import { explain } from "@/ai/explain";
import { defaultTemplate, loadRecipients, sendWindow } from "@/actions/winback";
import { formatMoney } from "@/lib/money";
import { formatDate, formatWhen } from "@/lib/time";
import { Chart } from "@/ui/Chart";
import { ApproveFix } from "./ApproveFix";
import { Winback } from "./Winback";
import { SetAside } from "./SetAside";
import { leakKey } from "@/findings/setAside";
import { UndoApproval } from "@/ui/Undo";
import { CONFIDENCE, DISMISS_REASONS, fixSteps } from "@/findings/steps";
import type { EvidenceTable } from "@/findings/types";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const session = await getSession();
  const { id } = await params;
  const found = session && /^[0-9a-f]{12}$/.test(id) ? await getFinding(session, id) : null;
  return { title: found ? found.finding.title : "Finding" };
}

function cell(v: string | number, col: EvidenceTable["columns"][number]) {
  if (col.money && typeof v === "number") return formatMoney(v, { cents: v % 100 !== 0 });
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return formatDate(v);
  return typeof v === "number" ? v.toLocaleString("en-US") : v;
}

export default async function FindingPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  if (!/^[0-9a-f]{12}$/.test(id)) notFound();
  const found = await getFinding(session, id);
  if (!found) {
    // A finding can disappear once its fix works (for example a promo that ended). Show what was approved.
    const brief = await getBrief(session);
    const done = [...brief.actions.entries()].find(([key]) => findingId(key) === id);
    if (!done) notFound();
    const [, a] = done;
    return (
      <div className="stack-lg">
        <Link href="/leaks" className="back">Back to leaks</Link>
        <header className="page-head">
          <h1>This leak no longer shows in your numbers</h1>
          <p className="lede">You approved &quot;{String(a.payload.instruction ?? "the fix")}&quot; {formatWhen(a.approvedAt, session.timezone, session.now).toLowerCase()}. The latest data no longer shows the problem.</p>
        </header>
        <div className="row"><Link className="btn btn-primary" href="/money">See money recovered</Link></div>
      </div>
    );
  }
  const { finding: f, brief } = found;
  const d = await db();
  const explanation = await explain(d, session.businessId, f); // system role: writes only this business's cached explanation
  const action = brief.actions.get(f.key);
  const sales = f.impactKind === "sales";
  const isWinback = f.fix.kind === "winback";
  const recipients = isWinback ? await d.asUser(session.userId, (sql) => loadRecipients(sql, session.businessId, f.payload!.customerIds as string[])) : [];
  const how = fixSteps(f);
  const aside = brief.setAside.get(leakKey(f));
  const win = sendWindow(session.now, session.timezone);
  const factEntries = Object.entries(f.facts).filter(([, v]) => String(v).length <= 28).slice(0, 6);

  return (
    <div className="stack-lg">
      <Link href="/leaks" className="back">Back to leaks</Link>
      <header className="page-head">
        <h1>{f.title}</h1>
        <div className="amount-line">
          <span className={`figure ${sales ? "" : "loss"}`}>{sales ? "" : "−"}{formatMoney(f.impactCents, { cents: true })} <span className="small muted">{sales ? "a week in sales" : "a week"}</span></span>
          {f.total ? <span className="muted">{sales ? "" : "−"}{formatMoney(f.total.cents)} {f.total.label}</span> : null}
        </div>
      </header>

      <div className="detail">
          <section className="stack" aria-label="Explanation">
            <p className="explain">{explanation.text}</p>
            <p className="small"><span className="strong">{CONFIDENCE[f.confidence.level].label}.</span> {CONFIDENCE[f.confidence.level].means} {f.confidence.reason}</p>
            <p className="small muted">{f.assumption}</p>
          </section>

        <aside className="detail-side" aria-labelledby="fix-h">
          <div className="fix-card">
            <h2 id="fix-h">The fix</h2>
            <p className="strong">{f.fix.label}</p>
            <p className="small">{f.fix.detail}</p>
            <p className="saves">{sales ? "Worth up to" : "Saves about"} {formatMoney(f.fix.savesCents)} a week</p>
            {action ? (
              <div className="done" role="status">
                <span className="tag">{isWinback ? "Win-back sent" : "Fix approved"}</span>
                <span className="small muted">Approved {formatWhen(action.approvedAt, session.timezone, session.now).toLowerCase()}. {isWinback ? "Mise tracks who comes back within 30 days." : "Mise checks the result after 2 weeks of new sales."} <Link href="/money">See money tracker</Link>{isWinback ? null : <> <UndoApproval keys={[f.key]} what="this approval" /></>}</span>
              </div>
            ) : isWinback ? (
              <Winback findingId={id} template={defaultTemplate(session.businessName, session.kind)} demo={env().features.sms === "stub"}
                recipients={recipients.map((r) => ({ id: r.id, name: r.name, send: r.send, reason: r.reason }))}
                quietHoursNote={win.sendNow ? null : `It is outside 8am to 9pm, so texts wait until ${formatWhen(win.at, session.timezone, session.now).toLowerCase()}.`} />
            ) : (
              <>
                <ApproveFix findingId={id} />
                <p className="small muted">Approving records the decision and starts the two-week check. You make the change; Mise never edits Square.</p>
              </>
            )}
            {how ? (
              <div className="fix-steps">
                <h3>How to do it</h3>
                <p className="small muted">{how.where}</p>
                <ol>{how.steps.map((x) => <li key={x}>{x}</li>)}</ol>
              </div>
            ) : null}
            {action ? null : <SetAside findingId={id} reasons={Object.entries(DISMISS_REASONS)} current={aside ? DISMISS_REASONS[aside] : null} />}
          </div>
        </aside>

          <dl className="facts card">
            {factEntries.map(([k, v]) => (
              <div key={k}><dt>{k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</dt><dd>{typeof v === "number" ? v.toLocaleString("en-US") : v}</dd></div>
            ))}
          </dl>

          <section className="card"><Chart spec={f.chart} /></section>

          <section className="stack" aria-labelledby="why-h" id="see-why">
            <div className="section-head">
              <h2 id="why-h">See why</h2>
              <a className="btn-link" href={`/findings/${findingId(f.key)}/rows.csv`}>Download all {f.evidence[0]!.sourceCount.toLocaleString("en-US")} source rows (CSV)</a>
            </div>
            {f.evidence.map((t) => (
              <div className="stack-tight" key={t.title}>
                <p className="small muted">{t.title}. Built from {t.sourceLabel}.</p>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr>{t.columns.map((c) => <th key={c.key} scope="col" className={c.numeric ? "num" : ""}>{c.label}</th>)}</tr></thead>
                    <tbody>
                      {t.rows.slice(0, 40).map((r, i) => (
                        <tr key={i}>{t.columns.map((c) => <td key={c.key} className={c.numeric ? "num" : ""}>{cell(r[c.key] ?? "", c)}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {t.rows.length > 40 ? <p className="small muted">Showing 40 of {t.rows.length} rows. The CSV has all of them.</p> : null}
              </div>
            ))}
          </section>
      </div>
    </div>
  );
}
