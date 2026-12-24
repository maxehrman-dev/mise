import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { getBrief } from "@/brief/service";
import type { Factor, Forecast, Ready, StaffingChange } from "@/forecast/engine";
import { PLAN_KINDS, staffingInstruction, staffingKey, type PlanKind } from "@/actions/plans";
import { formatMoney, formatWhole } from "@/lib/money";
import { addDays, formatDate, formatRange, localParts } from "@/lib/time";
import { Ring } from "@/ui/Ring";
import { DownloadIcon } from "@/ui/Icons";
import { WeekPlanner } from "./WeekPlanner";
import { ApproveStaffing } from "./ApproveStaffing";
import { Plans, type PlanRow } from "./Plans";
import Link from "next/link";
import { UndoApproval } from "@/ui/Undo";
import { getSupplies } from "@/supplies/view";
import { dropsView } from "@/collectibles/drops";
import { qty, supplyNote } from "@/supplies/engine";
import type { Drop } from "./WeekPlanner";

export const metadata: Metadata = { title: "Week ahead" };

export default async function WeekPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const b = await getBrief(session);
  const f = b.forecast;
  const today = localParts(session.now, session.timezone).date;
  const sup = await getSupplies(session);
  const drops: Record<string, Drop[]> = {};
  for (const d of sup.upcoming) {
    const date = d.late ? today : d.expectedOn;
    (drops[date] ??= []).push({ supplier: d.supplier, window: d.window, lines: d.lines.map((l) => `${qty(l.qty)} ${l.unit} ${l.name.toLowerCase()}`).join(", ") });
  }
  const running = sup.supplies.filter((x) => x.status === "short" || x.status === "order");
  const nextDrop = dropsView(b.ds, b.end)?.upcoming.find((u) => !b.actions.has(`drop:${u.product.key}`) && u.decideBy <= addDays(today, 7));

  const plans: PlanRow[] = b.ds.events
    .filter((e) => e.endsOn >= today)
    .map((e) => ({
      id: e.id, kind: e.kind, kindLabel: PLAN_KINDS[e.kind as PlanKind] ?? e.kind, title: e.title,
      when: e.startsOn === e.endsOn ? formatDate(e.startsOn, { weekday: "short", month: "short", day: "numeric" }) : formatRange(e.startsOn, e.endsOn),
      status: endingApproved(e.title, b.actions) ? "You approved ending this. Turn it off in Square, then remove it here." : planStatus(e, f),
    }));

  return (
    <div className="stack-xl">
      <header className="title-bar">
        <div className="stack-tight">
          <h1>Week ahead</h1>
          <p className="lede">
            {f.status === "ready"
              ? `${formatRange(today, addDays(today, 6))}. Forecast from ${f.openDays} open days of your sales.`
              : `Mise is learning your business from ${f.openDays} open days of sales.`}
          </p>
        </div>
        {f.status === "ready" ? (
          <a className="btn btn-secondary" href="/export/week-ahead.xlsx" download><DownloadIcon />Download for Excel</a>
        ) : null}
      </header>

      {b.stale ? (
        <div className="notice notice-bad" role="status">
          <span className="strong">Your Square data is more than 2 days old.</span>
          <span className="small">The forecast uses sales through {formatDate(b.end, { weekday: "long", month: "short", day: "numeric" })}. Check Connections to see why the sync stopped.</span>
        </div>
      ) : null}

      {running.length ? (
        <div className="notice" role="status">
          <span className="strong">{running.length === 1 ? `${running[0]!.name} needs ordering` : `${running.length} supplies need ordering`}</span>
          {running.slice(0, 2).map((x) => <span key={x.id} className="small">{x.name}: {supplyNote(x, today)}</span>)}
          <Link href="/supplies" className="btn-link">Open Supplies</Link>
        </div>
      ) : null}

      {nextDrop ? (
        <div className="notice" role="status">
          <span className="strong">{nextDrop.product.name}: decide {nextDrop.decideBy <= today ? "today" : `by ${formatDate(nextDrop.decideBy, { weekday: "long" })}`}</span>
          <span className="small">Mise suggests {nextDrop.cases} of the {nextDrop.product.offered} cases offered, from {nextDrop.product.preorders} preorders and how your past releases sold.</span>
          <Link href="/drops" className="btn-link">Open Drops</Link>
        </div>
      ) : null}

      {f.status === "calibrating" ? <Calibrating f={f} /> : <ReadyView f={f} today={today} drops={drops} approved={f.staffing.filter((c) => b.actions.has(staffingKey(c)))} />}

      <section className="stack" aria-labelledby="learned-h">
        <div className="section-head">
          <h2 id="learned-h">What Mise has learned</h2>
          <span className="small muted">A factor changes the forecast only after enough days show a consistent effect.</span>
        </div>
        <div className="learned">
          <FactorGroups factors={f.factors} />
          {f.status === "ready" ? <Accuracy f={f} /> : null}
        </div>
      </section>

      <section className="stack" aria-labelledby="plans-h">
        <div className="section-head">
          <h2 id="plans-h">Your plans</h2>
          <span className="small muted">Promotions, pop-ups and closures Mise should know about</span>
        </div>
        <Plans plans={plans} today={today} />
      </section>
    </div>
  );
}

/** True when the fix that ends this promotion has been approved. */
function endingApproved(title: string, actions: Map<string, { kind: string; payload: Record<string, unknown> }>): boolean {
  return [...actions.values()].some((a) => a.kind === "end_promo" && String(a.payload.instruction ?? "").toLowerCase().includes(`"${title.toLowerCase()}"`));
}

function planStatus(e: { kind: string; title: string }, f: Forecast): string {
  if (e.kind === "closed") return "Forecast shows no orders.";
  const factor = f.factors.find((x) => x.evidence.includes(e.title));
  if (factor?.status === "first_time") return "First one: Mise will learn from it.";
  if (factor && factor.evidence.includes(`${e.title}: no clear change`)) return "No clear effect on orders so far.";
  if (factor && factor.evidence.includes(`${e.title}: +`)) return "Measured: it brings in more orders.";
  return "Mise will measure it once it has run.";
}

// ------------------------------------------------------------------ ready
function ReadyView({ f, today, drops, approved }: { f: Ready; today: string; drops: Record<string, Drop[]>; approved: StaffingChange[] }) {
  const open = f.days.filter((d) => !d.closed);
  const orders = open.reduce((s, d) => s + d.orders, 0);
  const sales = open.reduce((s, d) => s + d.salesCents, 0);
  const busiest = [...open].sort((a, b) => b.orders - a.orders)[0];
  const rainy = open.filter((d) => d.reasons.some((r) => r.label === "Rain expected" && r.effect !== null));
  const rainEffect = rainy[0]?.reasons.find((r) => r.label === "Rain expected")?.effect ?? null;
  const pending = f.staffing.filter((c) => !approved.some((a) => staffingKey(a) === staffingKey(c)));
  const net = f.staffing.reduce((s, c) => s + c.deltaCents, 0);
  const list = (xs: string[]) => xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

  return (
    <>
      <section className="hero hero-week" aria-labelledby="week-h">
        <div className="hero-left">
          <h2 id="week-h" className="hero-title">
            <span className="hero-number">{orders.toLocaleString("en-US")}<small>orders expected</small></span>
          </h2>
          <p className="hero-sub">About {formatWhole(sales)} in sales over the next 7 days.</p>
          <ul className="hero-points">
            {busiest ? (
              <li>
                {busiest.weekday} looks busiest, {busiest.low} to {busiest.high} orders.
                {busiest.unknowns[0] ? ` The range is wide because ${busiest.unknowns[0].title} is a first.` : ""}
              </li>
            ) : null}
            {rainy.length && rainEffect ? <li>Rain on {list(rainy.map((d) => d.weekday))} usually costs you {Math.round((1 - rainEffect) * 100)}% of orders. It is in the forecast.</li> : null}
          </ul>
        </div>
        <div className="hero-right" aria-labelledby="staff-h">
          <h3 id="staff-h">Staffing</h3>
          {f.staffing.length ? (
            <>
              <ul className="hero-changes">
                {f.staffing.map((c) => {
                  const day = f.days.find((d) => d.date === c.date)!;
                  const hrs = day.hours.filter((h) => h.hour >= c.from && h.hour < c.to);
                  const lo = Math.min(...hrs.map((h) => h.low)), hi = Math.max(...hrs.map((h) => h.high));
                  const done = approved.some((a) => staffingKey(a) === staffingKey(c));
                  return (
                    <li key={staffingKey(c)}>
                      <span className="strong">{staffingInstruction(c)}</span>
                      <span className="small">
                        Expect {lo === hi ? lo : `${lo} to ${hi}`} orders an hour. {c.deltaCents < 0 ? `Saves ${formatWhole(-c.deltaCents)}` : `Adds ${formatWhole(c.deltaCents)}`} in wages that {c.weekday}.
                        {done ? " Approved." : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="small">
                {net < 0 ? `Together they save ${formatWhole(-net)} in wages this week, at your average wage.` : `Together they add ${formatWhole(net)} in wages to cover the rush.`}
              </p>
              {pending.length ? <ApproveStaffing count={pending.length} /> : (
                <div className="stack-tight" role="status">
                  <p className="small strong">Approved. Make the changes in Square Dashboard, Staff, Scheduling; Mise does not edit it.</p>
                  <p className="small">Recorded in <Link href="/money">Money</Link>, where Mise checks whether the saving shows up. <UndoApproval onSlate keys={approved.map(staffingKey)} what="the staffing changes" /></p>
                </div>
              )}
            </>
          ) : (
            <p>Your usual schedule fits every hour of this week&apos;s range. No changes suggested.</p>
          )}
        </div>
      </section>

      <WeekPlanner days={f.days} today={today} drops={drops} />
    </>
  );
}

// ------------------------------------------------------------------ calibrating
function Calibrating({ f }: { f: Extract<Forecast, { status: "calibrating" }> }) {
  const pct = Math.round(f.progress * 100);
  return (
    <section className="calibrate card" aria-labelledby="cal-h">
      <Ring value={f.progress} size={120} stroke={10} label={`${pct}% of the history Mise needs`}>
        <span className="ring-figure">{f.openDays}</span>
        <span className="small muted">of {f.needDays} days</span>
      </Ring>
      <div className="stack">
        <h2 id="cal-h">Mise is still getting a read on your business</h2>
        <p>
          It forecasts once it has seen {f.needDays} open days, including 8 of every weekday. Until then it shows nothing rather than a guess.
          {f.readyOn ? ` At your usual pace, check back around ${formatDate(f.readyOn, { weekday: "long", month: "long", day: "numeric" })}.` : ""}
        </p>
        <p className="muted">Leaks, the money tracker and win-back texts already work. They use different checks.</p>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ learned factors
const GROUPS: Array<{ title: string; match: (x: Factor) => boolean }> = [
  { title: "Used in your forecast", match: (x) => x.status === "learned" || (x.status === "seen" && x.key === "holidays") },
  { title: "Checked, no clear effect", match: (x) => x.status === "no_effect" },
  { title: "Still learning", match: (x) => x.status === "learning" || x.status === "first_time" || (x.status === "seen" && x.key !== "holidays") },
  { title: "Not connected", match: (x) => x.status === "not_connected" },
];

function factorRing(x: Factor) {
  switch (x.status) {
    case "learned": case "seen": return <Ring value={1} />;
    case "no_effect": return <Ring value={1} tone="muted" />;
    case "learning": return <Ring value={x.need ? x.have / x.need : 0} />;
    case "first_time": return <Ring value={0} />;
    default: return <Ring value={0} dashed />;
  }
}
function factorValue(x: Factor): string {
  if (x.status === "learned" && x.effect !== null) return `${x.effect >= 1 ? "+" : "−"}${Math.round(Math.abs(x.effect - 1) * 100)}%`;
  if (x.status === "learned") return "Learned";
  if (x.status === "learning" && x.need > 1) return `${x.have} of ${x.need}`;
  if (x.status === "first_time") return "First one";
  if (x.status === "seen") return "Seen";
  if (x.status === "no_effect") return "None";
  if (x.status === "not_connected") return "Off";
  return "Waiting";
}

function FactorGroups({ factors }: { factors: Factor[] }) {
  return (
    <div className="stack">
      {GROUPS.map((g) => {
        const xs = factors.filter(g.match);
        if (!xs.length) return null;
        return (
          <div key={g.title} className="stack-tight">
            <h3 className="group-label">{g.title}</h3>
            <ul className="group" role="list">
              {xs.map((x) => (
                <li key={x.key} className="group-row factor">
                  {factorRing(x)}
                  <span className="stack-tight factor-text">
                    <span className="strong">{x.label}</span>
                    <span className="small muted">{x.evidence}</span>
                  </span>
                  <span className="factor-value">{factorValue(x)}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function Accuracy({ f }: { f: Ready }) {
  const a = f.accuracy;
  const trend = f.avgSpendTrendPct;
  return (
    <aside className="stack accuracy" aria-labelledby="acc-h">
      <h3 id="acc-h" className="group-label">How close Mise has been</h3>
      <div className="card acc-card">
        <Ring value={a.inRangePct / 100} size={88} stroke={8} label={`${a.inRangePct}% of days inside the range`}>
          <span className="ring-figure-sm">{a.inRangePct}%</span>
        </Ring>
        <p>
          <span className="strong">{a.inRangePct}% of days landed inside the range.</span> The average miss was {a.averageMissPct}%.
          {" "}Checked on the last {a.days} days, each forecast made without seeing that week.
        </p>
      </div>
      <ul className="group" role="list">
        <li className="group-row stat">
          <span>Average order, last 4 weeks</span>
          <span className="strong">{formatMoney(f.avgSpendCents, { cents: true })}</span>
        </li>
        {trend !== null ? (
          <li className="group-row stat">
            <span className="stack-tight">
              <span>{trend === 0 ? "Same as the 4 weeks before" : `${trend > 0 ? "Up" : "Down"} from ${formatMoney(f.avgSpendPriorCents!, { cents: true })} in the 4 weeks before`}</span>
              {f.avgSpendWhy ? <span className="small muted">{f.avgSpendWhy}</span> : null}
            </span>
            <span className="strong">{trend === 0 ? "No change" : `${trend > 0 ? "+" : "−"}${Math.abs(trend).toFixed(1)}%`}</span>
          </li>
        ) : null}
        <li className="group-row stat">
          <span>Typical range width</span>
          <span className="strong">{`−${Math.round((1 - a.band.low) * 100)}% to +${Math.round((a.band.high - 1) * 100)}%`}</span>
        </li>
      </ul>
    </aside>
  );
}
