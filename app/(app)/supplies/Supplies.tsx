"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { safeAction } from "@/ui/safeAction";
import { addDeliveryAction, addSupplyAction, countAction, settleDeliveryAction, supplierContactAction, unsettleDeliveryAction, type ActionState } from "./actions";

const fail = (message: string): ActionState => ({ ok: false, message });

function Feedback({ state }: { state: ActionState }) {
  return (
    <div aria-live="polite">
      {state ? <span className={state.ok ? "small" : "field-error"} role={state.ok ? "status" : "alert"}>{state.message}</span> : null}
    </div>
  );
}

export interface CountRowData { id: string; name: string; unit: string; status: string; onHand: string | null; counted: string; note: string }

/** One supply: what is on hand, how long it lasts, and a one-field count. */
export function CountRow({ r }: { r: CountRowData }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [state, setState] = useState<ActionState>(null);
  const [saving, start] = useTransition();
  const router = useRouter();
  const save = () => start(async () => {
    const res = await safeAction(() => countAction(r.id, value), fail);
    setState(res);
    if (res?.ok) { setOpen(false); setValue(""); router.refresh(); }
  });
  return (
    <li className="group-row supply-row">
      <div className="supply-main">
        <span className="row"><span className={`status-dot status-${r.status}`} aria-hidden="true" /><span className="strong">{r.name}</span></span>
        <span className="small muted">{r.counted}. {r.note}</span>
      </div>
      <span className="supply-qty">{r.onHand ?? "Not counted"}</span>
      {open ? (
        <form className="count-form" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
          <label htmlFor={`count-${r.id}`} className="visually-hidden">{r.name} on hand, in {r.unit}</label>
          <input id={`count-${r.id}`} className="input" inputMode="decimal" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={r.unit} />
          <button type="submit" className="btn btn-secondary" disabled={saving}>{saving ? "Saving..." : "Save count"}</button>
          <button type="button" className="btn btn-text" onClick={() => { setOpen(false); setState(null); }}>Cancel</button>
        </form>
      ) : (
        <button type="button" className="btn btn-text" onClick={() => setOpen(true)}>Count<span className="visually-hidden"> {r.name}</span></button>
      )}
      {state && !state.ok ? <div className="supply-error"><Feedback state={state} /></div> : null}
    </li>
  );
}

export interface DeliveryRowData { id: string; supplier: string; when: string; late: boolean; actionable: boolean; lines: string }

export function DeliveryRow({ d }: { d: DeliveryRowData }) {
  const [state, setState] = useState<ActionState>(null);
  const [saving, start] = useTransition();
  const router = useRouter();
  const settle = (outcome: "received" | "missed") => start(async () => {
    const res = await safeAction(() => settleDeliveryAction(d.id, outcome), fail);
    setState(res);
    if (res?.ok) router.refresh();
  });
  return (
    <li className="group-row delivery-row">
      <div className="supply-main">
        <span className="strong">{d.supplier}{d.late ? <span className="tag tag-late">Not marked</span> : null}</span>
        <span>{d.lines}{d.when ? <span className="muted">. {d.when.replace(/^./, (c) => c.toUpperCase())}</span> : null}</span>
      </div>
      {d.actionable ? (
        <div className="row">
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => settle("received")}>Received<span className="visually-hidden"> from {d.supplier}</span></button>
          <button type="button" className="btn btn-text" disabled={saving} onClick={() => settle("missed")}>Did not come</button>
        </div>
      ) : null}
      {state && !state.ok ? <div className="supply-error"><Feedback state={state} /></div> : null}
    </li>
  );
}

/** Undo for a delivery marked received or not delivered. */
export function UndoDelivery({ id, what }: { id: string; what: string }) {
  const [state, setState] = useState<ActionState>(null);
  const [saving, start] = useTransition();
  return (
    <>
      <button type="button" className="btn-link undo" disabled={saving}
        onClick={() => start(async () => setState(await safeAction(() => unsettleDeliveryAction(id), fail)))}>
        {saving ? "Undoing..." : "Undo"}<span className="visually-hidden"> {what}</span>
      </button>
      {state && !state.ok ? <Feedback state={state} /> : null}
    </>
  );
}

export interface ContactData { name: string; email: string | null; phone: string | null; supplies: string }

/** Who to order from. Edited in place; shown next to anything that needs ordering. */
export function ContactRow({ c, index }: { c: ContactData; index: number }) {
  const [state, save, saving] = useActionState((prev: ActionState, form: FormData) => safeAction(() => supplierContactAction(prev, form), fail), null);
  return (
    <li className="group-row contact-row">
      <div className="supply-main">
        <span className="strong">{c.name}</span>
        <span className="small muted">{[c.phone, c.email].filter(Boolean).join(", ") || "No contact saved"}{c.supplies ? `. ${c.supplies}` : ""}</span>
      </div>
      <details className="disclosure">
        <summary className="btn btn-text">{c.phone || c.email ? "Edit" : "Add contact"}<span className="visually-hidden"> {c.name}</span></summary>
        <form action={save} className="count-form" noValidate>
          <input type="hidden" name="name" value={c.name} />
          <div className="field"><label htmlFor={`con-phone-${index}`}>Phone</label><input id={`con-phone-${index}`} name="phone" type="tel" className="input" defaultValue={c.phone ?? ""} maxLength={40} autoComplete="off" /></div>
          <div className="field contact-email"><label htmlFor={`con-email-${index}`}>Order email</label><input id={`con-email-${index}`} name="email" type="email" className="input" defaultValue={c.email ?? ""} maxLength={254} autoComplete="off" /></div>
          <button type="submit" className="btn btn-secondary" disabled={saving}>{saving ? "Saving..." : "Save contact"}</button>
          <Feedback state={state} />
        </form>
      </details>
    </li>
  );
}

export function AddSupply() {
  const [state, add, adding] = useActionState((prev: ActionState, form: FormData) => safeAction(() => addSupplyAction(prev, form), fail), null);
  return (
    <details className="disclosure">
      <summary className="btn btn-secondary">Add a supply</summary>
      <form action={add} className="card stack" noValidate>
        <div className="form-grid">
          <div className="field"><label htmlFor="sup-name">What is it</label><input id="sup-name" name="name" className="input" maxLength={80} autoComplete="off" /></div>
          <div className="field"><label htmlFor="sup-unit">Counted in</label><input id="sup-unit" name="unit" className="input" maxLength={20} autoComplete="off" aria-describedby="sup-unit-hint" /><span id="sup-unit-hint" className="small muted">Cartons, lb, yards, spools, boxes.</span></div>
          <div className="field"><label htmlFor="sup-supplier">Supplier, if any</label><input id="sup-supplier" name="supplier" className="input" maxLength={80} autoComplete="off" /></div>
          <div className="field"><label htmlFor="sup-onhand">On hand now, if you know</label><input id="sup-onhand" name="onHand" className="input" inputMode="decimal" autoComplete="off" /></div>
        </div>
        <div className="row"><button type="submit" className="btn btn-secondary" disabled={adding}>{adding ? "Adding..." : "Add supply"}</button></div>
        <Feedback state={state} />
      </form>
    </details>
  );
}

export function AddDelivery({ supplies, today }: { supplies: Array<{ id: string; name: string; unit: string }>; today: string }) {
  const [state, add, adding] = useActionState((prev: ActionState, form: FormData) => safeAction(() => addDeliveryAction(prev, form), fail), null);
  const [lines, setLines] = useState(1);
  if (!supplies.length) return null;
  return (
    <details className="disclosure">
      <summary className="btn btn-secondary">Add a delivery</summary>
      <form action={add} className="card stack" noValidate>
        <div className="form-grid">
          <div className="field"><label htmlFor="del-supplier">Supplier</label><input id="del-supplier" name="supplier" className="input" maxLength={80} autoComplete="off" /></div>
          <div className="field"><label htmlFor="del-date">Arrives</label><input id="del-date" name="expectedOn" type="date" className="input" defaultValue={today} /></div>
          <div className="field"><label htmlFor="del-window">Time, if known</label><input id="del-window" name="window" className="input" maxLength={40} autoComplete="off" aria-describedby="del-window-hint" /><span id="del-window-hint" className="small muted">Like 7 to 9 am.</span></div>
        </div>
        <fieldset className="stack-tight delivery-lines">
          <legend className="label">What is coming</legend>
          {Array.from({ length: lines }, (_, i) => (
            <div key={i} className="line-row">
              <label className="visually-hidden" htmlFor={`del-item-${i}`}>Line {i + 1} supply</label>
              <select id={`del-item-${i}`} name="itemSupply" className="select" defaultValue="">
                <option value="">Pick a supply</option>
                {supplies.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
              </select>
              <label className="visually-hidden" htmlFor={`del-qty-${i}`}>Line {i + 1} amount</label>
              <input id={`del-qty-${i}`} name="itemQty" className="input" inputMode="decimal" placeholder="Amount" autoComplete="off" />
            </div>
          ))}
          {lines < 20 ? <button type="button" className="btn btn-text" onClick={() => setLines((n) => n + 1)}>Add another line</button> : null}
        </fieldset>
        <div className="row"><button type="submit" className="btn btn-secondary" disabled={adding}>{adding ? "Adding..." : "Add delivery"}</button></div>
        <Feedback state={state} />
      </form>
    </details>
  );
}
