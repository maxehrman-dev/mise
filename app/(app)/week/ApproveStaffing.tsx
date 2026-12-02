"use client";
import { useState, useTransition } from "react";
import { approveStaffingAction, type ActionState } from "./actions";
import { safeAction } from "@/ui/safeAction";

export function ApproveStaffing({ count }: { count: number }) {
  const [state, setState] = useState<ActionState>(null);
  const [pending, start] = useTransition();
  const label = count === 1 ? "Approve the change" : `Approve ${count} changes`;
  return (
    <div className="stack-tight">
      <div className="row">
        <button className="btn btn-primary btn-light" type="button" disabled={pending}
          onClick={() => start(async () => setState(await safeAction(() => approveStaffingAction(), (message) => ({ ok: false, message }))))}>
          {pending ? "Approving..." : label}
        </button>
      </div>
      <div aria-live="polite">
        {state ? <span className={state.ok ? "small" : "small on-slate-error"} role={state.ok ? "status" : "alert"}>{state.message}</span> : null}
      </div>
    </div>
  );
}
