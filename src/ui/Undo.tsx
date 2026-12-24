"use client";
import { useState, useTransition } from "react";
import { undoApprovalAction, type UndoState } from "../../app/(app)/undo-actions";
import { safeAction } from "@/ui/safeAction";

/** A small "Undo" next to something approved. `what` names it for screen readers. */
export function UndoApproval({ keys, what, onSlate = false }: { keys: string[]; what: string; onSlate?: boolean }) {
  const [state, setState] = useState<UndoState>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" className={`btn-link undo ${onSlate ? "on-slate" : ""}`} disabled={pending}
        onClick={() => start(async () => setState(await safeAction(() => undoApprovalAction(keys), (message) => ({ ok: false, message }))))}>
        {pending ? "Undoing..." : "Undo"}<span className="visually-hidden"> {what}</span>
      </button>
      {state && !state.ok ? <span className={onSlate ? "small on-slate-error" : "field-error"} role="alert">{state.message}</span> : null}
    </>
  );
}
