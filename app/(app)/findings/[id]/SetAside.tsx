"use client";
import { useState, useTransition } from "react";
import { dismissAction, restoreAction, type UndoState } from "../../undo-actions";
import { safeAction } from "@/ui/safeAction";

/** "Not for me": takes a leak off the list, and says why, so the total stays about things worth fixing. */
export function SetAside({ findingId, reasons, current }: { findingId: string; reasons: Array<[string, string]>; current: string | null }) {
  const [state, setState] = useState<UndoState>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<UndoState>) => start(async () => setState(await safeAction(fn, (message) => ({ ok: false, message }))));
  const error = state && !state.ok ? <span className="field-error" role="alert">{state.message}</span> : null;
  if (current) {
    return (
      <div className="set-aside" role="status">
        <span className="small">You set this aside: {current.toLowerCase()}. It is not in your weekly total, and comes back after 60 days if it is still there.</span>
        <button type="button" className="btn-link undo" disabled={pending} onClick={() => run(() => restoreAction(findingId))}>{pending ? "Bringing back..." : "Bring it back"}</button>
        {error}
      </div>
    );
  }
  return (
    <details className="set-aside">
      <summary className="btn-link">Not something to fix?</summary>
      <div className="stack-tight">
        <span className="small muted">Pick why, and it leaves your list and your weekly total. You can bring it back.</span>
        <div className="row">
          {reasons.map(([id, label]) => (
            <button key={id} type="button" className="btn btn-secondary" disabled={pending} onClick={() => run(() => dismissAction(findingId, id))}>{label}</button>
          ))}
        </div>
        {error}
      </div>
    </details>
  );
}
