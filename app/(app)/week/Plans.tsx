"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addPlanAction, removePlanAction, type ActionState } from "./actions";
import { safeAction } from "@/ui/safeAction";

export interface PlanRow { id: string; kind: string; kindLabel: string; title: string; when: string; status: string }

const KINDS: Array<[string, string]> = [
  ["promo", "Promotion"], ["product_launch", "New product"], ["collab", "Collab or pop-up"],
  ["event", "Local event"], ["school_break", "School break"], ["closed", "Closed"],
];

export function Plans({ plans, today }: { plans: PlanRow[]; today: string }) {
  const [state, add, adding] = useActionState(
    (prev: ActionState, form: FormData) => safeAction(() => addPlanAction(prev, form), (message) => ({ ok: false, message })), null);
  const [removed, setRemoved] = useState<ActionState>(null);
  const [removing, startRemove] = useTransition();
  const [start, setStart] = useState(today);
  const router = useRouter();
  const remove = (id: string) => startRemove(async () => {
    const res = await safeAction(() => removePlanAction(id), (message) => ({ ok: false, message }));
    setRemoved(res);
    if (res?.ok) router.refresh();
  });

  return (
    <div className="stack">
      {plans.length ? (
        <ul className="group" role="list">
          {plans.map((p) => (
            <li key={p.id} className="group-row plan-row">
              <span className="stack-tight">
                <span className="strong">{p.title}</span>
                <span className="small muted">{p.kindLabel}, {p.when}. {p.status}</span>
              </span>
              <button type="button" className="btn btn-text" disabled={removing}
                onClick={() => remove(p.id)}>
                Remove<span className="visually-hidden"> {p.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Nothing planned yet. Add promotions, pop-ups, new products or days you will be closed, so Mise can learn what they do.</p>
      )}
      <div aria-live="polite">{removed && !removed.ok ? <span className="field-error" role="alert">{removed.message}</span> : null}</div>

      <details className="disclosure">
        <summary className="btn btn-secondary">Add a plan</summary>
        <form action={add} className="card stack" noValidate>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="plan-kind">What is it</label>
              <select id="plan-kind" name="kind" className="select" defaultValue="promo">
                {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="plan-title">Name</label>
              <input id="plan-title" name="title" className="input" maxLength={120} required autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="plan-start">First day</label>
              <input id="plan-start" name="startsOn" type="date" className="input" required value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="plan-end">Last day</label>
              <input id="plan-end" name="endsOn" type="date" className="input" min={start} defaultValue="" aria-describedby="plan-end-hint" />
              <span id="plan-end-hint" className="small muted">Leave empty for a single day.</span>
            </div>
          </div>
          <div className="row">
            <button type="submit" className="btn btn-secondary" disabled={adding}>{adding ? "Adding plan..." : "Add plan"}</button>
          </div>
          <div aria-live="polite">
            {state ? <span className={state.ok ? "small" : "field-error"} role={state.ok ? "status" : "alert"}>{state.message}</span> : null}
          </div>
        </form>
      </details>
    </div>
  );
}
