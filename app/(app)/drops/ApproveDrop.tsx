"use client";
import { useState, useTransition } from "react";
import { approveDropAction, type DropState } from "./actions";
import { safeAction } from "@/ui/safeAction";
import { UndoApproval } from "@/ui/Undo";

export function ApproveDrop({ productKey, undoKey, label, approved }: { productKey: string; undoKey: string; label: string; approved: string | null }) {
  const [state, setState] = useState<DropState>(null);
  const [pending, start] = useTransition();
  if (approved) return <p className="small" role="status"><span className="tag">Approved</span> {state?.ok ? state.message.replace(/^Approved\. /, "") : approved} <UndoApproval keys={[undoKey]} what="this order" /></p>;
  return (
    <div className="stack-tight">
      <div className="row">
          <button className="btn btn-primary" type="button" disabled={pending}
            onClick={() => start(async () => setState(await safeAction(() => approveDropAction(productKey), (message) => ({ ok: false, message }))))}>
            {pending ? "Approving..." : label}
          </button>
        </div>
      <div aria-live="polite">
        {state && !state.ok ? <span className="small field-error" role="alert">{state.message}</span> : null}
      </div>
    </div>
  );
}
