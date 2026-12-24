import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { getSupplies } from "@/supplies/view";
import { orderEmail, qty, supplyNote, supplyShort } from "@/supplies/engine";
import { addDays, formatDate, formatWhen } from "@/lib/time";
import { DownloadIcon } from "@/ui/Icons";
import { AddDelivery, AddSupply, ContactRow, CountRow, DeliveryRow, UndoDelivery, type CountRowData, type DeliveryRowData } from "./Supplies";

export const metadata: Metadata = { title: "Supplies" };

export default async function SuppliesPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const s = await getSupplies(session);
  const day = (d: string) => d === s.today ? "Today" : d === addDays(s.today, 1) ? "Tomorrow" : formatDate(d, { weekday: "long", month: "short", day: "numeric" });

  const attention = s.supplies.filter((x) => x.status === "short" || x.status === "order");
  // Grouped by day, and a supplier who comes twice says so, so the second visit does not read as a copy of the first.
  const visits = new Map<string, number>();
  for (const d of s.upcoming) visits.set(d.supplier, (visits.get(d.supplier) ?? 0) + 1);
  const seen = new Map<string, number>();
  const days = new Map<string, DeliveryRowData[]>();
  for (const d of s.upcoming) {
    const n = (seen.get(d.supplier) ?? 0) + 1;
    seen.set(d.supplier, n);
    const key = d.late ? `Due ${formatDate(d.expectedOn, { weekday: "long", month: "short", day: "numeric" })}` : day(d.expectedOn);
    days.set(key, [...(days.get(key) ?? []), {
      id: d.id, supplier: d.supplier, late: d.late, actionable: d.expectedOn <= s.today,
      when: [d.window, visits.get(d.supplier)! > 1 ? `delivery ${n} of ${visits.get(d.supplier)} this week` : null].filter(Boolean).join(", "),
      lines: d.lines.map((l) => `${qty(l.qty)} ${l.unit} ${l.name.toLowerCase()}`).join(", "),
    }]);
  }
  const contactOf = new Map(s.contacts.map((c) => [c.name, c]));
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
          <h2 id="attention-h">Needs you this week</h2>
          <ul className="group" role="list">
            {attention.map((x) => (
              <li key={x.id} className="group-row attention-row">
                <span className="row"><span className={`status-dot status-${x.status}`} aria-hidden="true" /><span className="strong">{x.name}</span></span>
                <span>{supplyNote(x, s.today)}</span>
                {(() => {
                  const c = x.supplier ? contactOf.get(x.supplier) : undefined;
                  const mail = c?.email ? orderEmail(x, session.businessName, s.today) : null;
                  return (
                    <span className="row order-line">
                      {mail ? <a className="btn btn-secondary" href={`mailto:${c!.email}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`}>Write the email<span className="visually-hidden"> to {x.supplier} about {x.name}</span></a> : null}
                      {c?.phone ? <a className="btn-link" href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`}>Call {x.supplier}, {c.phone}</a> : null}
                      {x.supplier && !c?.email && !c?.phone ? <a className="btn-link" href="#suppliers-h">Add how to reach {x.supplier}</a> : null}
                    </span>
                  );
                })()}
              </li>
            ))}
          </ul>
          <p className="small muted">
            {s.busy && (busyPct >= 3 || busyPct <= -3) ? `The forecast expects ${s.busy.nextOrders.toLocaleString("en-US")} orders in the next 7 days, against ${s.busy.usualOrders.toLocaleString("en-US")} a week over the last four. These amounts allow for that ${Math.abs(busyPct)}% ${busyPct > 0 ? "increase" : "drop"}. ` : ""}
            You place every order yourself. Mise writes the email; nothing goes out until you send it.
          </p>
        </section>
      ) : null}

      <section className="stack" aria-labelledby="deliveries-h">
        <div className="section-head">
          <h2 id="deliveries-h">Deliveries this week</h2>
        </div>
        {days.size ? [...days].map(([label, list]) => (
          <div key={label} className="stack-tight">
            <h3 className="small strong">{label}</h3>
            <ul className="group" role="list">{list.map((d) => <DeliveryRow key={d.id} d={d} />)}</ul>
          </div>
        )) : <p className="muted">No deliveries expected in the next 7 days.</p>}
        {s.settled.length ? (
          <div className="stack-tight">
            <h3 className="small strong">Marked in the last week</h3>
            <ul className="list-plain small settled-list" role="list">
              {s.settled.map((d) => (
                <li key={d.id}>
                  <span>{d.status === "received" ? "Received" : "Did not come"}: {d.supplier}, {formatDate(d.expectedOn, { weekday: "short", month: "short", day: "numeric" })}</span>
                  <span className="muted">{d.lines.map((l) => `${qty(l.qty)} ${l.unit} ${l.name.toLowerCase()}`).join(", ")}</span>
                  <UndoDelivery id={d.id} what={`${d.supplier} delivery, ${formatDate(d.expectedOn)}`} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <AddDelivery supplies={s.supplies.map((x) => ({ id: x.id, name: x.name, unit: x.unit }))} today={s.today} />
      </section>

      <section className="stack" aria-labelledby="onhand-h">
        <div className="section-head">
          <h2 id="onhand-h">On hand</h2>
          <span className="small muted">Counts are yours. Mise works out the rest from them and the deliveries you mark received.</span>
        </div>
        {rows.length ? (
          <ul className="group" role="list">{rows.map((r) => <CountRow key={r.id} r={r} />)}</ul>
        ) : <p className="muted">Nothing tracked yet. Add the things you reorder most: milk and cups, fabric and thread, boxes and labels.</p>}
        <AddSupply />
      </section>

      {s.contacts.length ? (
        <section className="stack" aria-labelledby="suppliers-h">
          <div className="section-head">
            <h2 id="suppliers-h">Who you order from</h2>
            <span className="small muted">Shown next to anything that needs ordering</span>
          </div>
          <ul className="group" role="list">
            {s.contacts.map((c, i) => (
              <ContactRow key={c.name} index={i} c={{ ...c, supplies: s.supplies.filter((x) => x.supplier === c.name).map((x) => x.name).join(", ") }} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
