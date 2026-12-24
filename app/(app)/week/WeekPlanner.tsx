"use client";
import { useRef, useState } from "react";
import type { DayForecast } from "@/forecast/engine";
import { RainIcon } from "@/ui/Icons";

// Weather-app pattern: a list of days, each with a range bar on a shared scale,
// and the selected day's hours beside it (below it on a phone).

const fmtDate = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...o, timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
const short = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? "a" : "p"}`;
const long = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "am" : "pm"}`;
const fahrenheit = (c: number) => Math.round((c * 9) / 5 + 32);
const dollars = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-US")}`;
const pct = (f: number) => `${f >= 1 ? "+" : "−"}${Math.round(Math.abs(f - 1) * 100)}%`;

export interface Drop { supplier: string; window: string | null; lines: string }

export function WeekPlanner({ days, today, drops = {} }: { days: DayForecast[]; today: string; drops?: Record<string, Drop[]> }) {
  const [selected, setSelected] = useState(days[0]?.date ?? "");
  const detailRef = useRef<HTMLDivElement>(null);
  const open = days.filter((d) => !d.closed);
  const min = Math.min(...open.map((d) => d.low));
  const max = Math.max(...open.map((d) => d.high));
  const pos = (v: number) => `${((v - min) / Math.max(1, max - min)) * 100}%`;
  const day = days.find((d) => d.date === selected) ?? days[0]!;

  const pick = (date: string) => {
    setSelected(date);
    // On a phone the detail sits under the list: bring it into view.
    if (window.matchMedia("(max-width: 900px)").matches) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }));
    }
  };

  return (
    <div className="week">
      <section className="stack-tight" aria-labelledby="days-h">
        <h2 id="days-h" className="group-label">7-day forecast, orders a day</h2>
        <ul className="group days" role="list">
          {days.map((d) => {
            const isToday = d.date === today;
            const first = d.unknowns[0];
            return (
              <li key={d.date}>
                <button type="button" className="day" aria-pressed={d.date === day.date} onClick={() => pick(d.date)}
                  aria-label={`${fmtDate(d.date, { weekday: "long", month: "long", day: "numeric" })}: ${d.closed ? "closed" : `${d.orders} orders expected, ${d.low} to ${d.high}`}${d.weather?.rainy ? ", rain" : ""}${first ? `, first ${first.title}` : ""}`}>
                  <span className="day-name">
                    <span className="strong">{isToday ? "Today" : fmtDate(d.date, { weekday: "short" })}</span>
                    <span className="small muted">{fmtDate(d.date, { month: "short", day: "numeric" })}</span>
                  </span>
                  <span className="day-wx small">
                    {d.weather ? <>{d.weather.rainy ? <RainIcon /> : null}<span>{fahrenheit(d.weather.highC)}°</span></> : <span className="muted">No weather</span>}
                  </span>
                  {d.closed ? <span className="day-closed muted">Closed</span> : (
                    <span className="day-range">
                      <span className="day-low muted">{d.low}</span>
                      <span className="range-track" aria-hidden="true">
                        <span className={`range-fill${first ? " range-wide" : ""}`} style={{ left: pos(d.low), right: `calc(100% - ${pos(d.high)})` }} />
                        <span className="range-dot" style={{ left: pos(d.orders) }} />
                      </span>
                      <span className="day-high">{d.high}</span>
                    </span>
                  )}
                  {first ? <span className="day-note small">First: {first.title}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="small muted">The bar is the range Mise expects. The dot is its best estimate. An outlined bar means something new that day, so the range is wider.</p>
      </section>

      <div className="day-detail" ref={detailRef} aria-live="polite">
        <DayDetail d={day} drops={drops[day.date] ?? []} />
      </div>
    </div>
  );
}

function DayDetail({ d, drops }: { d: DayForecast; drops: Drop[] }) {
  const title = fmtDate(d.date, { weekday: "long", month: "long", day: "numeric" });
  if (d.closed) {
    return (
      <section className="card stack" aria-label={title}>
        <h2>{title}</h2>
        <p>Closed: {d.reasons[0]?.label}. Mise forecasts no orders and no staff.</p>
      </section>
    );
  }
  const peak = Math.max(1, ...d.hours.map((h) => h.high));
  const changed = d.hours.some((h) => h.staffNeeded !== h.staffUsual);
  const moved = d.reasons.filter((r) => r.effect !== null);
  return (
    <section className="card stack-md" aria-label={title}>
      <div className="stack-tight">
        <h2>{title}</h2>
        <p className="day-figure"><span className="figure">{d.orders}</span> orders expected, between {d.low} and {d.high}</p>
        {d.avgSpendCents > 0 ? <p className="muted">About {dollars(d.salesCents)} in sales at ${(d.avgSpendCents / 100).toFixed(2)} an order, your recent {d.weekday} average.</p> : null}
      </div>

      <ul className="why" aria-label="What shaped this day">
        {d.reasons.map((r) => (
          <li key={r.label}><span>{r.label}</span>{r.effect !== null ? <span className="strong">{pct(r.effect)}</span> : null}</li>
        ))}
        {d.weather ? <li><span>{d.weather.rainy ? `Rain, ${(d.weather.precipMm / 25.4).toFixed(1)} in` : "Dry"}, high {fahrenheit(d.weather.highC)}°F</span><span className="muted">{d.weather.kind === "forecast" ? "Forecast" : "Measured"}</span></li> : null}
      </ul>
      {!moved.length && !d.unknowns.length ? <p className="small muted">Nothing unusual is planned or expected, so this is a usual {d.weekday}.</p> : null}

      {drops.length ? (
        <div className="stack-tight">
          <h3>Deliveries</h3>
          <ul className="why" aria-label={`Deliveries on ${title}`}>
            {drops.map((x) => <li key={x.supplier}><span>{x.supplier}: {x.lines}</span>{x.window ? <span className="muted">{x.window}</span> : null}</li>)}
          </ul>
        </div>
      ) : null}

      {d.unknowns.map((u) => (
        <div key={u.title} className="notice">
          <span className="strong">{u.title}</span>
          <span className="small">{u.note}</span>
        </div>
      ))}

      <div className="stack-tight">
        <h3>By the hour</h3>
        <div className="hours-wrap">
          <table className="hours">
            <caption className="visually-hidden">Orders expected and staff on shift for each hour of {title}</caption>
            <thead>
              <tr>
                <th scope="row" className="hours-head">Hour</th>
                {d.hours.map((h) => <th key={h.hour} scope="col" title={long(h.hour)}>{short(h.hour)}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr className="hours-bars" aria-hidden="true">
                <td />
                {d.hours.map((h) => (
                  <td key={h.hour}>
                    <span className="bar-col">
                      <span className="bar-range" style={{ bottom: `${(h.low / peak) * 100}%`, height: `${((h.high - h.low) / peak) * 100}%` }} />
                      <span className="bar-mid" style={{ height: `${(h.orders / peak) * 100}%` }} />
                    </span>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="hours-head">Orders</th>
                {d.hours.map((h) => <td key={h.hour}>{h.orders}</td>)}
              </tr>
              <tr>
                <th scope="row" className="hours-head">Usual staff</th>
                {d.hours.map((h) => <td key={h.hour} className="muted">{h.staffUsual}</td>)}
              </tr>
              <tr>
                <th scope="row" className="hours-head">Needed</th>
                {d.hours.map((h) => (
                  <td key={h.hour} className={h.staffNeeded !== h.staffUsual ? "staff-change" : undefined}>
                    {h.staffNeeded}{h.staffNeeded !== h.staffUsual ? <span className="visually-hidden"> (changed from {h.staffUsual})</span> : null}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="small muted">
          {changed
            ? "Highlighted hours differ from your usual schedule. Mise only suggests a change when the whole range agrees."
            : "Your usual schedule covers every hour of this range."}
        </p>
      </div>
    </section>
  );
}
