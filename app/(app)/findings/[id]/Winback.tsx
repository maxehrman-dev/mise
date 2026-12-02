"use client";
import { useMemo, useState, useTransition } from "react";
import { approveWinbackAction, type WinbackState } from "../actions";
import { safeAction } from "@/ui/safeAction";

interface R { id: string; name: string; send: boolean; reason: string | null }
const STOP = "Reply STOP to opt out.";
const render = (t: string, name: string) => {
  let b = t.replace(/\{first\}/g, name.split(" ")[0] ?? "there").replace(/\s+/g, " ").trim();
  if (!/reply stop/i.test(b)) b = `${b} ${STOP}`;
  return b;
};

export function Winback({ findingId, template, recipients, demo, quietHoursNote }: {
  findingId: string; template: string; recipients: R[]; demo: boolean; quietHoursNote: string | null;
}) {
  const [text, setText] = useState(template);
  const [state, setState] = useState<WinbackState>(null);
  const [pending, start] = useTransition();
  const sending = recipients.filter((r) => r.send);
  const skipped = recipients.filter((r) => !r.send);
  const sample = sending[0]?.name ?? "Maria G.";
  const preview = useMemo(() => render(text, sample), [text, sample]);
  const tooLong = preview.length > 320;

  if (state?.ok) {
    const s = state.summary;
    return (
      <div className="notice" role="status">
        <span className="strong">
          {s.queued ? `${s.queued} texts are scheduled for 8:00 am.` : demo ? `${s.stubbed} texts recorded. Demo mode: nothing was actually sent.` : `${s.sent} texts sent.`}
        </span>
        <span className="small">{s.skipped} customers were skipped because they have not agreed to texts. Mise counts a customer as back only if they visit within 30 days.</span>
      </div>
    );
  }

  return (
    <form className="stack composer" onSubmit={(e) => { e.preventDefault(); if (!tooLong) start(async () => setState(await safeAction(() => approveWinbackAction(findingId, text), (message) => ({ ok: false, message })))); }}>
      <div className="field">
        <label htmlFor="winback-text">Message ({"{first}"} becomes each customer&apos;s first name)</label>
        <textarea id="winback-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={400} />
        <span className={`small ${tooLong ? "field-error" : "muted"}`}>{preview.length} of 320 characters{tooLong ? ". Shorten it to send." : ""}</span>
      </div>
      <div className="stack-tight">
        <span className="label">What {sample.split(" ")[0]} will see</span>
        <p className="preview">{preview}</p>
      </div>
      <div className="stack-tight">
        <span className="label">Sending to {sending.length} {sending.length === 1 ? "customer" : "customers"}</span>
        <ul className="recipients">
          {sending.map((r) => <li key={r.id}><span>{r.name}</span><span className="small muted">Agreed to texts</span></li>)}
        </ul>
      </div>
      {skipped.length ? (
        <div className="stack-tight">
          <span className="label">Skipped ({skipped.length})</span>
          <ul className="recipients">
            {skipped.map((r) => <li key={r.id}><span>{r.name}</span><span className="small muted">{r.reason}</span></li>)}
          </ul>
        </div>
      ) : null}
      {quietHoursNote ? <p className="small muted">{quietHoursNote}</p> : null}
      {demo ? <p className="small muted">Demo mode: texts are recorded, never sent.</p> : null}
      <button className="btn btn-primary" type="submit" disabled={pending || tooLong || sending.length === 0}>
        {pending ? "Approving..." : `Approve and send ${sending.length} texts`}
      </button>
      <div aria-live="polite">{state && !state.ok ? <span className="field-error" role="alert">{state.message}</span> : null}</div>
    </form>
  );
}
