"use client";
import { useState, useTransition } from "react";
import { approveFixAction, type ApproveState } from "../actions";
import { safeAction } from "@/ui/safeAction";

export function ApproveFix({ findingId }: { findingId: string }) {
  const [state, setState] = useState<ApproveState>(null);
  const [pending, start] = useTransition();
  return (
    <div className="stack">
      <button className="btn btn-primary" type="button" disabled={pending} onClick={() => start(async () => setState(await safeAction(() => approveFixAction(findingId), (message) => ({ ok: false, message }))))}>
        {pending ? "Approving fix..." : "Approve fix"}
      </button>
      <div aria-live="polite">{state && !state.ok ? <span className="field-error" role="alert">{state.message}</span> : null}</div>
    </div>
  );
}
