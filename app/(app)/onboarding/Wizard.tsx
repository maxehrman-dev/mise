"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { saveProfileAction, type ProfileState } from "./actions";
import { switchBusinessAction } from "@/actions/business";
import { safeAction } from "@/ui/safeAction";
import {
  KINDS, POS_OPTIONS, SCHEDULER_OPTIONS, STAFF_OPTIONS, VERTICALS, vertical,
  type BusinessKind, type BusinessProfile, type Option, type PlanStep,
} from "@/verticals";

// Onboarding as a short tunnel: one question group per step, the business type
// first so every later question is about this business, smart defaults, and a
// setup plan at the end that says what each source answers.

const STEPS = ["Type", "Basics", "Selling", "Buying", "Team", "Goals"] as const;
const SAMPLE_NAME = { cafe: "Corner Table Café", cards: "Dugout Cards & Collectibles" } as const;

interface Props {
  initial: BusinessProfile;
  initialPlan: PlanStep[] | null;
  isSample: boolean;
  businesses: Array<{ id: string; name: string; kind: BusinessKind }>;
  currentId: string;
}

export function Wizard({ initial, initialPlan, isSample, businesses, currentId }: Props) {
  const [p, setP] = useState<BusinessProfile>(initial);
  const [step, setStep] = useState(0);
  const [plan, setPlan] = useState<PlanStep[] | null>(initialPlan);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } heading.current?.focus(); }, [step, plan]);

  const v = vertical(p.kind);
  const set = <K extends keyof BusinessProfile>(k: K, val: BusinessProfile[K]) => setP((x) => ({ ...x, [k]: val }));
  const toggle = (k: "channels" | "buys" | "goals", id: string, max = 6) => setP((x) => {
    const has = x[k].includes(id);
    if (!has && x[k].length >= max) return x;
    return { ...x, [k]: has ? x[k].filter((y) => y !== id) : [...x[k], id] };
  });
  const pickKind = (kind: BusinessKind) => setP((x) => ({ ...x, kind, channels: [], buys: [], goals: VERTICALS[kind].goals.slice(0, 2).map((g) => g.id) }));

  const next = () => {
    setError(null);
    if (step === 1 && !p.name.trim()) { setError("Add your business name. It is how Mise labels your plan and downloads."); return; }
    if (step === 1 && p.zip && !/^\d{5}$/.test(p.zip)) { setError("A ZIP code is 5 digits. Leave it empty if you prefer."); return; }
    if (step < STEPS.length - 1) { setStep(step + 1); return; }
    start(async () => {
      const res: ProfileState = await safeAction(() => saveProfileAction({ ...p }), (message) => ({ ok: false, message }));
      if (res?.ok) { setPlan(res.plan); setSaved(res.saved); } else setError(res?.message ?? "Something went wrong. Try again.");
    });
  };

  if (plan) return <Plan plan={plan} profile={p} saved={saved} isSample={isSample} businesses={businesses} currentId={currentId} heading={heading}
    onEdit={() => { setPlan(null); setStep(0); }} />;

  return (
    <div className="wizard stack-lg">
      <div className="stack-tight">
        <span className="small strong">Step {step + 1} of {STEPS.length}</span>
        <div className="progress" role="progressbar" aria-label="Setup questions" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
          <span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
      </div>
      {isSample && step === 0 ? <p className="small muted">You are in a sample business, so answers are not saved. Try any type to see the plan it gets.</p> : null}

      <form className="stack-lg" onSubmit={(e) => { e.preventDefault(); next(); }} noValidate>
        {step === 0 ? (
          <fieldset className="stack">
            <legend><h2 ref={heading} tabIndex={-1}>What kind of business is it?</h2></legend>
            <p className="muted">Mise works the same way underneath. This decides which screens you get and what it checks first.</p>
            <div className="choice-grid">
              {KINDS.map((k) => (
                <label key={k} className="choice">
                  <input type="radio" name="kind" checked={p.kind === k} onChange={() => pickKind(k)} />
                  <span className="strong">{VERTICALS[k].label}</span>
                  <span className="small muted">{VERTICALS[k].examples}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        {step === 1 ? (
          <fieldset className="stack">
            <legend><h2 ref={heading} tabIndex={-1}>Your {v.label.toLowerCase()}</h2></legend>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="ob-name">Business name</label>
                <input id="ob-name" className="input" value={p.name} maxLength={120} autoComplete="organization" onChange={(e) => set("name", e.target.value)}
                  aria-invalid={Boolean(error && !p.name.trim())} aria-describedby={error ? "ob-error" : undefined} />
              </div>
              <div className="field">
                <label htmlFor="ob-zip">ZIP code <span className="muted">(optional)</span></label>
                <input id="ob-zip" className="input" value={p.zip} inputMode="numeric" maxLength={5} autoComplete="postal-code" onChange={(e) => set("zip", e.target.value.replace(/\D/g, ""))} />
                <span className="small muted">For local weather and events in the forecast.</span>
              </div>
            </div>
          </fieldset>
        ) : null}

        {step === 2 ? (
          <div className="stack-lg">
            <fieldset className="stack">
              <legend><h2 ref={heading} tabIndex={-1}>Where do your {v.sale.many} ring up?</h2></legend>
              <Choices name="pos" options={POS_OPTIONS} selected={[p.pos]} onPick={(id) => set("pos", id as BusinessProfile["pos"])} />
              {p.pos !== "square" ? <p className="small">Mise reads Square today. Your plan will say what works now without it.</p> : null}
            </fieldset>
            <fieldset className="stack">
              <legend className="strong">Where else do you sell? <span className="muted">Pick any, or none.</span></legend>
              <Choices name="channels" options={v.channels} selected={p.channels} multi onPick={(id) => toggle("channels", id)} />
            </fieldset>
          </div>
        ) : null}

        {step === 3 ? (
          <fieldset className="stack">
            <legend><h2 ref={heading} tabIndex={-1}>What do you buy to run it?</h2></legend>
            <p className="muted">Costs are the half of the picture a point of sale never sees.</p>
            <Choices name="buys" options={v.buys} selected={p.buys} multi onPick={(id) => toggle("buys", id)} />
          </fieldset>
        ) : null}

        {step === 4 ? (
          <div className="stack-lg">
            <fieldset className="stack">
              <legend><h2 ref={heading} tabIndex={-1}>Who works there?</h2></legend>
              <Choices name="staff" options={STAFF_OPTIONS} selected={[p.staff]} onPick={(id) => set("staff", id as BusinessProfile["staff"])} />
            </fieldset>
            {p.staff !== "solo" ? (
              <fieldset className="stack">
                <legend className="strong">Where is the schedule kept?</legend>
                <Choices name="scheduler" options={SCHEDULER_OPTIONS} selected={[p.scheduler]} onPick={(id) => set("scheduler", id as BusinessProfile["scheduler"])} />
              </fieldset>
            ) : null}
          </div>
        ) : null}

        {step === 5 ? (
          <fieldset className="stack">
            <legend><h2 ref={heading} tabIndex={-1}>What should Mise help with first?</h2></legend>
            <p className="muted">Pick up to two. They go to the top of your plan.</p>
            <Choices name="goals" options={v.goals} selected={p.goals} multi max={2} onPick={(id) => toggle("goals", id, 2)} />
          </fieldset>
        ) : null}

        <div aria-live="polite">{error ? <p id="ob-error" className="field-error" role="alert">{error}</p> : null}</div>
        <div className="row wizard-nav">
          {step > 0 ? <button type="button" className="btn btn-secondary" onClick={() => { setError(null); setStep(step - 1); }}>Back</button> : null}
          <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Building your plan..." : step === STEPS.length - 1 ? "See my setup plan" : "Continue"}</button>
        </div>
      </form>
    </div>
  );
}

function Choices({ name, options, selected, onPick, multi, max }: { name: string; options: Option[]; selected: string[]; onPick: (id: string) => void; multi?: boolean; max?: number }) {
  const full = Boolean(max && selected.length >= max);
  return (
    <div className="choice-grid">
      {options.map((o) => {
        const on = selected.includes(o.id);
        return (
          <label key={o.id} className="choice">
            <input type={multi ? "checkbox" : "radio"} name={name} checked={on} disabled={!on && full} onChange={() => onPick(o.id)} />
            <span className="strong">{o.label}</span>
            {o.hint ? <span className="small muted">{o.hint}</span> : null}
          </label>
        );
      })}
    </div>
  );
}

function Plan({ plan, profile, saved, isSample, businesses, currentId, heading, onEdit }: {
  plan: PlanStep[]; profile: BusinessProfile; saved: boolean; isSample: boolean; businesses: Props["businesses"]; currentId: string;
  heading: React.RefObject<HTMLHeadingElement | null>; onEdit: () => void;
}) {
  const v = vertical(profile.kind);
  const now = plan.filter((s) => s.how !== "wait");
  const later = plan.filter((s) => s.how === "wait");
  const minutes = now.filter((s) => !s.done).reduce((a, s) => a + (s.minutes ?? 0), 0);
  const nextId = now.find((s) => !s.done && s.href)?.id;
  const sample = businesses.find((b) => b.name === SAMPLE_NAME[v.sample]);
  const goals = v.goals.filter((g) => profile.goals.includes(g.id));
  return (
    <div className="stack-xl">
      <header className="stack-tight">
        <span className="small muted">Setup plan for {profile.name}</span>
        <h2 ref={heading} tabIndex={-1}>{now.filter((s) => !s.done).length} steps, about {minutes} minutes</h2>
        <p className="lede">Each one answers more about your {v.label.toLowerCase()}.{goals.length ? ` Your goals, ${goals.map((g) => g.label.toLowerCase()).join(" and ")}, come first.` : ""}</p>
        {isSample ? <p className="small muted">A preview: this is a sample business, so nothing was saved.</p> : saved ? <p className="small" role="status">Saved. Your screens now match a {v.label.toLowerCase()}.</p> : null}
      </header>

      <section className="stack" aria-labelledby="plan-now-h">
        <h3 id="plan-now-h" className="group-label">Do now</h3>
        <ol className="group plan-steps" role="list">
          {now.map((s, i) => (
            <li key={s.id} className="group-row plan-step">
              <span className="step-n" aria-hidden="true">{i + 1}</span>
              <div className="stack-tight plan-body">
                <span className="strong">{s.title}{s.done ? <span className="tag small">Done</span> : null}</span>
                <ul className="small answers">{s.answers.map((u) => <li key={u}>{u}</li>)}</ul>
                <span className="small muted">{s.source}{s.minutes ? `, about ${s.minutes} min` : ""}{s.core ? "" : ". Optional"}</span>
              </div>
              {s.href && !s.done ? <Link className={`btn ${s.id === nextId ? "btn-primary" : "btn-secondary"}`} href={s.href}>{s.id === nextId ? "Start here" : "Open"}</Link> : null}
            </li>
          ))}
        </ol>
      </section>

      {later.length ? (
        <section className="stack" aria-labelledby="plan-later-h">
          <div className="section-head">
            <h3 id="plan-later-h" className="group-label">Not connected yet</h3>
            <span className="small muted">Mise says when an answer is missing one of these, and never fills the gap with a guess.</span>
          </div>
          <ul className="group" role="list">
            {later.map((s) => (
              <li key={s.id} className="group-row plan-step">
                <div className="stack-tight plan-body">
                  <span className="strong">{s.title}</span>
                  <span className="small">{s.meanwhile}</span>
                  <span className="small muted">Will add: {s.answers.join("; ").toLowerCase()}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="row">
        <button type="button" className="btn btn-secondary" onClick={onEdit}>Change answers</button>
        {sample && sample.id !== currentId ? (
          <form action={switchBusinessAction}>
            <input type="hidden" name="businessId" value={sample.id} />
            <button type="submit" className="btn btn-text">See it working on {sample.name}</button>
          </form>
        ) : sample ? <span className="small muted">{sample.name} shows this plan with six months of data.</span> : null}
      </div>
    </div>
  );
}
