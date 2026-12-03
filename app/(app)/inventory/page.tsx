import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { getCollectibles } from "@/collectibles/view";
import { findingId } from "@/brief/service";
import { formatMoney, formatWhole } from "@/lib/money";
import { formatDate } from "@/lib/time";
import { AGING_DAYS } from "@/collectibles/inventory";
import { DownloadIcon } from "@/ui/Icons";

export const metadata: Metadata = { title: "Inventory" };

const pct = (x: number | null) => (x === null ? "no data" : `${x >= 0 ? "+" : "−"}${Math.round(Math.abs(x) * 100)}%`);
const SHOW = 12;

export default async function InventoryPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const { brief, inventory: inv } = await getCollectibles(session);
  if (!inv) {
    return (
      <div className="stack-lg">
        <header className="page-head"><h1>Inventory</h1><p className="lede">Singles and sealed product, valued at today&rsquo;s market.</p></header>
        <p className="muted">No inventory yet. Upload your singles and sealed product on <Link href="/connections">Connections</Link>.</p>
      </div>
    );
  }
  const under = brief.findings.find((f) => f.type === "underpriced_singles");
  const sealedFinding = brief.findings.find((f) => f.type === "sealed_value");
  const movers = inv.movers.filter((m) => m.onHand > 0).slice(0, 6);

  return (
    <div className="stack-xl">
      <header className="title-bar">
        <div className="stack-tight">
          <h1>Inventory</h1>
          <p className="lede">What is in the case, what it cost, and what it would sell for today.</p>
        </div>
        <a className="btn btn-secondary" href="/export/inventory.xlsx" download><DownloadIcon />Download for Excel</a>
      </header>

      <dl className="facts inventory-facts">
        <div><dt>Singles in the case</dt><dd>{inv.singles.open.toLocaleString("en-US")}</dd><span className="small muted">Cost {formatWhole(inv.singles.cost)}</span></div>
        <div><dt>Market value</dt><dd>{formatWhole(inv.singles.market)}</dd><span className="small muted">For the {inv.singles.priced} cards with sold listings</span></div>
        <div><dt>Sealed boxes</dt><dd>{inv.sealed.reduce((s, x) => s + x.onHand, 0)}</dd><span className="small muted">Cost {formatWhole(inv.sealedCost)}, worth {formatWhole(inv.sealedMarket)}</span></div>
        <div><dt>Sitting over {AGING_DAYS} days</dt><dd>{inv.aging.length}</dd><span className="small muted">{formatWhole(inv.agingCost)} of cash</span></div>
      </dl>

      <section className="stack" aria-labelledby="under-h">
        <div className="section-head">
          <h2 id="under-h" className="group-label">Tagged under market</h2>
          {under ? <Link className="btn-link" href={`/findings/${findingId(under.key)}`}>See what this cost you</Link> : null}
        </div>
        {inv.underpriced.length ? (
          <>
            <p>{inv.underpriced.length} cards are tagged {formatWhole(inv.underpriced.reduce((s, x) => s + x.gap, 0))} under what they sell for. Most were tagged before their player&rsquo;s price rose.</p>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Card</th><th>Tagged</th><th className="num">Tag</th><th className="num">Market</th><th className="num">New tag</th></tr></thead>
                <tbody>
                  {inv.underpriced.slice(0, SHOW).map((x) => (
                    <tr key={x.id}><td>{x.title}</td><td>{formatDate(x.pricedOn)}</td><td className="num">{formatMoney(x.list)}</td><td className="num">{formatMoney(x.market, { cents: false })}</td><td className="num strong">{formatMoney(x.suggest)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {inv.underpriced.length > SHOW ? <p className="small muted">Showing the {SHOW} biggest gaps. The download has all {inv.underpriced.length}.</p> : null}
          </>
        ) : <p className="muted">Every card with a market price is tagged within 25% of it.</p>}
      </section>

      <section className="stack" aria-labelledby="movers-h">
        <div className="section-head">
          <h2 id="movers-h" className="group-label">Players moving your case</h2>
          <span className="small muted">Last 4 weeks, from sold listings</span>
        </div>
        <ul className="group" role="list">
          {movers.map((m) => {
            const delta = m.valueNow - m.value4wAgo;
            return (
              <li key={m.key} className="group-row mover-row">
                <div className="stack-tight">
                  <span className="strong">{m.name}<span className="small muted"> {m.team}</span></span>
                  {m.news ? <span className="small">{m.news.title} <span className="muted">({formatDate(m.news.date)})</span></span> : null}
                </div>
                <div className="mover-figures">
                  <span className={delta >= 0 ? "gain" : "loss"}>{delta >= 0 ? "+" : "−"}{formatWhole(Math.abs(delta))}</span>
                  <span className="small muted">{m.onHand} cards, card price {pct(m.change4w)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="stack" aria-labelledby="sealed-h">
        <div className="section-head">
          <h2 id="sealed-h" className="group-label">Sealed on the shelf</h2>
          {sealedFinding ? <Link className="btn-link" href={`/findings/${findingId(sealedFinding.key)}`}>What to do with the leftovers</Link> : null}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Box</th><th className="num">On hand</th><th className="num">Cost</th><th className="num">Market</th><th className="num">Sold, 4 weeks</th></tr></thead>
            <tbody>
              {inv.sealed.map((x) => (
                <tr key={x.product.key}>
                  <td>{x.product.name}</td><td className="num">{x.onHand}</td><td className="num">{formatMoney(x.costEach)}</td>
                  <td className={`num${x.market !== null && x.market < x.costEach ? " strong" : ""}`}>{x.market !== null ? formatMoney(x.market, { cents: false }) : "No listings"}{x.market !== null && x.market < x.costEach ? " (under cost)" : ""}</td>
                  <td className="num">{x.soldLast4w}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="stack" aria-labelledby="aging-h">
        <div className="section-head">
          <h2 id="aging-h" className="group-label">In the case over {AGING_DAYS} days</h2>
          <span className="small muted">Tagged well over market, or no market price to go on</span>
        </div>
        {inv.aging.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Card</th><th className="num">Days</th><th className="num">Cost</th><th className="num">Tag</th><th className="num">Market</th><th className="num">Try</th></tr></thead>
              <tbody>
                {inv.aging.slice(0, SHOW).map((x) => (
                  <tr key={x.id}><td>{x.title}</td><td className="num">{x.days}</td><td className="num">{formatMoney(x.cost)}</td><td className="num">{formatMoney(x.list)}</td>
                    <td className="num">{x.market !== null ? formatMoney(x.market, { cents: false }) : "No listings"}</td><td className="num strong">{formatMoney(x.suggest)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">Nothing has sat in the case that long.</p>}
        <p className="small muted">Players, sets and prices in the sample shop are made up.</p>
      </section>
    </div>
  );
}
