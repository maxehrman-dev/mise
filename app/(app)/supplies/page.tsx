import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { getSupplies } from "@/supplies/view";
import { qty, supplyNote, supplyShort } from "@/supplies/engine";
import { addDays, formatDate, formatWhen } from "@/lib/time";
import { DownloadIcon } from "@/ui/Icons";
import { AddDelivery, AddSupply, CountRow, DeliveryRow, type CountRowData, type DeliveryRowData } from "./Supplies";

export const metadata: Metadata = { title: "Supplies" };

export default async function SuppliesPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const s = await getSupplies(session);
  const day = (d: string) => d === s.today ? "Today" : d === addDays(s.today, 1) ? "Tomorrow" : formatDate(d, { weekday: "long", month: "short", day: "numeric" });

  const attention = s.supplies.filter((x) => x.status === "short" || x.status === "order");
  const deliveries: DeliveryRowData[] = s.upcoming.map((d) => ({
    id: d.id, supplier: d.supplier, late: d.late, actionable: d.expectedOn <= s.today,
    when: `${d.late ? `Due ${formatDate(d.expectedOn, { weekday: "short", month: "short", day: "numeric" })}` : day(d.expectedOn)}${d.window ? `, ${d.window}` : ""}`,
    lines: d.lines.map((l) => `${qty(l.qty)} ${l.unit} ${l.name.toLowerCase()}`).join(", "),
  }));
  const rows: CountRowData[] = s.supplies.map((x) => {
    const estimated = x.status === "ok" || x.status === "short" || x.status === "order";
    const when = x.lastCount ? formatWhen(x.lastCount.at, session.timezone, session.now) : null;
    return {
      id: x.id, name: x.name, unit: x.unit, status: x.status,
      onHand: x.onHandNow === null ? null : estimated ? `About ${Math.round(x.onHandNow / 1000)} ${x.unit}` : `${qty(x.onHandNow)} ${x.unit}`,
      counted: when ? `Counted ${/^(Today|Yesterday)/.test(when) ? when.charAt(0).toLowerCase() + when.slice(1) : when}` : "Never counted",
      note: supplyShort(x, s.today),
    };
  });
  const busyPct = s.busyFactor === null ? 0 : Math.round((s.busyFactor - 1) * 100);

  return (
    <div className="stack-xl">
      <header className="title-bar">
        <div className="stack-tight">
          <h1>Supplies</h1>
          <p className="lede">What you have, what is coming, and what runs out first.</p>
        </div>
        {s.supplies.length ? <a className="btn btn-secondary" href="/export/supplies.xlsx" download><DownloadIcon />Download for Excel</a> : null}
      </header>

      {attention.length ? (
        <section className="stack" aria-labelledby="attention-h">
          <h2 id="attention-h" className="group-label">Needs you this week</h2>
          <ul className="group" role="list">
            {attention.map((x) => (
              <li key={x.id} className="group-row attention-row">
                <span className="row"><span className={`status-dot status-${x.status}`} aria-hidden="true" /><span className="strong">{x.name}</span></span>
                <span>{supplyNote(x, s.today)}</span>
              </li>
            ))}
          </ul>
          {busyPct >= 3 || busyPct <= -3 ? (
            <p className="small muted">Next week looks {Math.abs(busyPct)}% {busyPct > 0 ? "busier" : "quieter"} than the last four, so these amounts assume you use {busyPct > 0 ? "more" : "less"} than usual.</p>
          ) : null}
        </section>
      ) : null}

      <section className="stack" aria-labelledby="deliveries-h">
        <div className="section-head">
          <h2 id="deliveries-h" className="group-label">Deliveries this week</h2>
        </div>
        {deliveries.length ? (
          <ul className="group" role="list">{deliveries.map((d) => <DeliveryRow key={d.id} d={d} />)}</ul>
        ) : <p className="muted">No deliveries expected in the next 7 days.</p>}
        {s.settled.length ? (
          <div className="stack-tight">
            <h3 className="small strong">Marked in the last week</h3>
            <ul className="list-plain stack-tight small" role="list">
              {s.settled.map((d) => (
                <li key={d.id}>
                  {d.status === "received" ? "Received" : "Did not come"}: {d.supplier}, {formatDate(d.expectedOn, { weekday: "short", month: "short", day: "numeric" })}
                  <span className="muted">. {d.lines.map((l) => `${qty(l.qty)} ${l.unit} ${l.name.toLowerCase()}`).join(", ")}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <AddDelivery supplies={s.supplies.map((x) => ({ id: x.id, name: x.name, unit: x.unit }))} today={s.today} />
      </section>

      <section className="stack" aria-labelledby="onhand-h">
        <div className="section-head">
          <h2 id="onhand-h" className="group-label">On hand</h2>
          <span className="small muted">Counts are yours. Mise works out the rest from them and the deliveries you mark received.</span>
        </div>
        {rows.length ? (
          <ul className="group" role="list">{rows.map((r) => <CountRow key={r.id} r={r} />)}</ul>
        ) : <p className="muted">Nothing tracked yet. Add the things you reorder most: milk and cups, fabric and thread, boxes and labels.</p>}
        <AddSupply />
      </section>
    </div>
  );
}
