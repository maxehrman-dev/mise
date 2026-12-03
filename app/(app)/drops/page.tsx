import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { getCollectibles } from "@/collectibles/view";
import { formatMoney, formatWhole } from "@/lib/money";
import { addDays, daysBetween, formatDate } from "@/lib/time";
import { DownloadIcon } from "@/ui/Icons";
import { ApproveDrop } from "./ApproveDrop";
import { dropKey, type Recommendation } from "@/collectibles/drops";

export const metadata: Metadata = { title: "Drops" };

const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.round(Math.abs(x) * 100)}%`;
const boxes = (n: number) => `${n} ${n === 1 ? "box" : "boxes"}`;
const cases = (n: number) => `${n} ${n === 1 ? "case" : "cases"}`;

export default async function DropsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const { brief, drops } = await getCollectibles(session);
  const today = addDays(brief.end, 1);
  const when = (d: string) => {
    const n = daysBetween(today, d);
    return n === 0 ? "today" : n === 1 ? "tomorrow" : n < 7 ? formatDate(d, { weekday: "long" }) : formatDate(d, { weekday: "short", month: "short", day: "numeric" });
  };

  if (!drops) {
    return (
      <div className="stack-lg">
        <header className="page-head"><h1>Drops</h1><p className="lede">Plan releases and drops from how past ones went.</p></header>
        <p className="muted">No releases yet. Add a drop on <Link href="/week">Week</Link>, or connect your sealed product on <Link href="/connections">Connections</Link>.</p>
      </div>
    );
  }
  const [next, ...later] = drops.upcoming;
  const approved = (r: Recommendation) => {
    const a = brief.actions.get(dropKey(r.product.key));
    return a ? String(a.payload.instruction ?? "") : null;
  };

  return (
    <div className="stack-xl">
      <header className="title-bar">
        <div className="stack-tight">
          <h1>Drops</h1>
          <p className="lede">How many cases to take, what to charge, and how past releases went here.</p>
        </div>
        <a className="btn btn-secondary" href="/export/drops.xlsx" download><DownloadIcon />Download for Excel</a>
      </header>

      {next ? (
        <section className="stack-lg" aria-labelledby="next-h">
          <div className="stack-tight">
            <span className="small strong">Decide {when(next.decideBy)}{next.product.supplier ? `, for ${next.product.supplier}` : ""}</span>
            <h2 id="next-h">{next.product.name}</h2>
            <span className="muted">Releases {when(next.product.releaseOn)}. {next.product.supplier ?? "Your distributor"} offered {cases(next.product.offered)} of {next.product.perCase}, at {formatMoney(next.product.boxCost)} a box.</span>
          </div>

          <div className="fix-card">
            <span className="hero-number">Take {next.cases} of {next.product.offered}<small>{cases(next.product.offered).replace(/^\d+ /, "")}, {boxes(next.boxes)}</small></span>
            <dl className="facts">
              <div><dt>Expected demand</dt><dd>{boxes(next.demand6w)} in 6 weeks</dd></div>
              <div><dt>Preorders</dt><dd>{next.product.preorders}</dd></div>
              <div><dt>Tag on release day</dt><dd>{next.price ? formatMoney(next.price) : "Set when presale prices appear"}</dd></div>
              <div><dt>Presale market</dt><dd>{next.presale ? formatMoney(next.presale, { cents: false }) : "None yet"}{next.presaleChange !== null && Math.abs(next.presaleChange) >= 0.02 ? ` (${pct(next.presaleChange)})` : ""}</dd></div>
            </dl>
            {next.price && next.cases < next.product.offered ? (
              <p>Expected gross profit {formatWhole(next.profitRecommended)}, against {formatWhole(next.profitAll)} if you take all {next.product.offered}.</p>
            ) : next.price ? <p>Expected gross profit {formatWhole(next.profitRecommended)}.</p> : null}
            <ul className="list-plain stack-tight">{next.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            {next.releaseDay ? (
              <p className="small muted">Release day: about {boxes(next.releaseDay.boxes)} go in the first day, mostly preorder pickups. {next.releaseDay.compName.replace(/ Hobby$/, "")} had {next.releaseDay.compOrders} orders on its release day. Schedule {next.releaseDay.staff} at the counter.</p>
            ) : null}
            <ApproveDrop productKey={next.product.key} label={`Approve ${cases(next.cases)}`} approved={approved(next)} />
          </div>

          {next.comps.length ? (
            <div className="stack">
              <h3 className="group-label">The releases this is based on</h3>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Release</th><th className="num">Preorders</th><th className="num">Took</th><th className="num">Sold, 2 weeks</th><th className="num">Opened</th><th className="num">Asked after</th><th>Result</th></tr></thead>
                  <tbody>
                    {next.comps.map((r) => (
                      <tr key={r.product.key}>
                        <td>{r.product.name.replace(/ Hobby$| Blaster$/, "")}<br /><span className="small muted">{formatDate(r.product.releaseOn)}</span></td>
                        <td className="num">{r.product.preorders}</td>
                        <td className="num">{r.received}</td>
                        <td className="num">{r.sold14}</td>
                        <td className="num">{r.broken42}</td>
                        <td className="num">{r.turnedAway}</td>
                        <td className="wrap">{r.verdict.text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      ) : <p className="muted">No releases waiting for a decision.</p>}

      {later.length ? (
        <section className="stack" aria-labelledby="later-h">
          <h2 id="later-h" className="group-label">Coming up</h2>
          <ul className="group" role="list">
            {later.map((r) => {
              const done = approved(r);
              return (
                <li key={r.product.key} className="group-row drop-row">
                  <div className="stack-tight">
                    <span className="strong">{r.product.name}</span>
                    <span className="small muted">Releases {formatDate(r.product.releaseOn, { weekday: "short", month: "short", day: "numeric" })}. Decide by {formatDate(r.decideBy)}. {r.product.preorders ? `${r.product.preorders} preorders.` : "No preorders for this format."}</span>
                    <span className="small">{r.reasons.at(-1)}</span>
                  </div>
                  <span className="drop-take">{done ? "Approved" : `Take ${r.cases} of ${r.product.offered}`}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="stack" aria-labelledby="past-h">
        <div className="section-head">
          <h2 id="past-h" className="group-label">How past releases went</h2>
          <span className="small muted">Sold counts come from Square. Opened means boxes broken on your Friday streams.</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Release</th><th className="num">Took</th><th className="num">First day</th><th className="num">Sold</th><th className="num">Opened</th><th className="num">Left</th><th className="num">Box now</th><th>Result</th></tr></thead>
            <tbody>
              {drops.past.map((r) => (
                <tr key={r.product.key}>
                  <td>{r.product.name.replace(/ Hobby$| Blaster$/, "")}<br /><span className="small muted">{formatDate(r.product.releaseOn)}, cost {formatMoney(r.product.boxCost, { cents: false })}</span></td>
                  <td className="num">{r.received}</td>
                  <td className="num">{r.soldDay1}</td>
                  <td className="num">{r.sold}</td>
                  <td className="num">{r.broken}</td>
                  <td className="num">{r.onHand}</td>
                  <td className="num">{r.marketNow ? formatMoney(r.marketNow, { cents: false }) : "No listings"}</td>
                  <td className="wrap"><span className={`status ${r.verdict.tone === "bad" ? "verdict-bad" : r.verdict.tone === "good" ? "verdict-good" : ""}`}>{r.verdict.text}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">Box prices are the median of recent sold listings. In the sample shop they are made up, and so are the products and players.</p>
      </section>
    </div>
  );
}
