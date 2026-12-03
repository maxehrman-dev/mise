"use client";
import { useActionState, useState, useTransition } from "react";
import { joinWaitlistAction, waitlistPosAction, type JoinState } from "./waitlist-actions";
import { safeAction } from "@/ui/safeAction";

const POS: Array<[string, string]> = [["square", "Square"], ["toast", "Toast"], ["clover", "Clover"], ["other", "Something else"]];

// One field, one button. The point-of-sale question comes after, is one tap, and can be ignored.
export function EarlyAccess({ id, tone = "primary" }: { id: string; tone?: "primary" | "secondary" }) {
  const [state, join, joining] = useActionState(
    (prev: JoinState, form: FormData) => safeAction(() => joinWaitlistAction(prev, form), (message): JoinState => ({ kind: "error", message })),
    { kind: "idle" } as JoinState);
  const [answer, setAnswer] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, startSaving] = useTransition();

  if (state.kind === "joined") {
    const pick = (pos: string) => startSaving(async () => {
      setAnswer(await safeAction(() => waitlistPosAction({ id: state.id, email: state.email, pos }), (message) => ({ ok: false, message })));
    });
    return (
      <div className="early-done" role="status">
        <p className="strong">You are on the list.</p>
        <p className="small">We will email you when Mise is ready for your business. No other emails.</p>
        {answer?.ok ? <p className="small">{answer.message}</p> : (
          <div className="stack-tight">
            <p className="small muted" id={`${id}-pos`}>One quick question, if you like: which point of sale do you use?</p>
            <div className="row" role="group" aria-labelledby={`${id}-pos`}>
              {POS.map(([v, l]) => (
                <button key={v} type="button" className="btn btn-secondary" disabled={saving} onClick={() => pick(v)}>{l}</button>
              ))}
            </div>
            {answer ? <p className="field-error" role="alert">{answer.message}</p> : null}
          </div>
        )}
      </div>
    );
  }

  return (
    <form action={join} className="early" noValidate>
      <label htmlFor={`${id}-email`} className="visually-hidden">Work email</label>
      <div className="early-row">
        <input id={`${id}-email`} name="email" type="email" className="input" placeholder="you@yourbusiness.com"
          autoComplete="email" inputMode="email" required aria-describedby={`${id}-note`}
          aria-invalid={state.kind === "error" || undefined} />
        <div className="trap" aria-hidden="true"><input name="website" type="text" tabIndex={-1} autoComplete="off" /></div>
        <button type="submit" className={`btn btn-${tone}`} disabled={joining}>{joining ? "Adding you..." : "Get early access"}</button>
      </div>
      <div aria-live="polite">
        {state.kind === "error"
          ? <p className="field-error" role="alert">{state.message}</p>
          : <p className="small muted" id={`${id}-note`}>Just your email. We write when your spot opens.</p>}
      </div>
    </form>
  );
}
