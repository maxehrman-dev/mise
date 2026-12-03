"use client";
import { useState, useTransition } from "react";
import { approveDropAction, type DropState } from "./actions";
import { safeAction } from "@/ui/safeAction";

export function ApproveDrop({ productKey, label, approved }: { productKey: string; label: string; approved: string | null }) {
  const [state, setState] = useState<DropState>(null);
  const [pending, start] = useTransition();
  if (approved && !state) return <p className="small" role="status"><span className="tag">Approved</span> {approved}</p>;
  return (
    <div className="stack-tight">
      {state?.ok ? null : (
        <div className="row">
          <button className="btn btn-primary" type="button" disabled={pending}
            onClick={() => start(async () => setState(await safeAction(() => approveDropAction(productKey), (message) => ({ ok: false, message }))))}>
            {pending ? "Approving..." : label}
          </button>
        </div>
      )}
      <div aria-live="polite">
        {state ? <span className={state.ok ? "small" : "small field-error"} role={state.ok ? "status" : "alert"}>{state.message}</span> : null}
      </div>
    </div>
  );
}
