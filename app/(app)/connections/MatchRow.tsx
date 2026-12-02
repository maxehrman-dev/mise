"use client";
import { useState, useTransition } from "react";
import { saveMatch, type MatchState } from "./actions";
import { safeAction } from "@/ui/safeAction";

export interface MenuOption { id: string; name: string }
type Kind = "ingredient" | "finished_good" | "not_menu";

export function MatchRow({ supplierId, sku, description, supplierName, lines, menu }: {
  supplierId: string; sku: string; description: string; supplierName: string; lines: number; menu: MenuOption[];
}) {
  const [kind, setKind] = useState<Kind>("ingredient");
  const [itemId, setItemId] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState("fl_oz");
  const [perishable, setPerishable] = useState(true);
  const [state, setState] = useState<MatchState>(null);
  const [pending, start] = useTransition();
  const id = `${supplierId}-${sku}`.replace(/[^a-zA-Z0-9-]/g, "");

  return (
    <li className="card stack">
      <div className="spread">
        <div>
          <p className="strong">{description}</p>
          <p className="small muted">{supplierName}, item code {sku}, on {lines} invoice {lines === 1 ? "line" : "lines"}</p>
        </div>
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => setState(await safeAction(() => saveMatch(
            kind === "not_menu" ? { kind, supplierId, sku }
              : kind === "finished_good" ? { kind, supplierId, sku, itemId, perishable }
                : { kind, supplierId, sku, itemId, amount, unit }), (message) => ({ ok: false, message }))));
        }}
      >
        <div className="form-grid">
          <div className="field">
            <label htmlFor={`kind-${id}`}>How you use it</label>
            <select id={`kind-${id}`} className="select" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              <option value="ingredient">Ingredient in a menu item</option>
              <option value="finished_good">Sold as is (for example pastries)</option>
              <option value="not_menu">Not a menu item (supplies, cleaning)</option>
            </select>
          </div>
          {kind !== "not_menu" ? (
            <div className="field">
              <label htmlFor={`item-${id}`}>Menu item</label>
              <select id={`item-${id}`} className="select" value={itemId} onChange={(e) => setItemId(e.target.value)} required>
                <option value="">Choose a menu item</option>
                {menu.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
          ) : null}
          {kind === "ingredient" ? (
            <>
              <div className="field">
                <label htmlFor={`amt-${id}`}>Amount in one item</label>
                <input id={`amt-${id}`} className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1.5" required />
              </div>
              <div className="field">
                <label htmlFor={`unit-${id}`}>Unit</label>
                <select id={`unit-${id}`} className="select" value={unit} onChange={(e) => setUnit(e.target.value)}>
                  <option value="fl_oz">fl oz</option><option value="oz">oz</option><option value="cup">cup</option>
                  <option value="ml">ml</option><option value="lb">lb</option><option value="g">g</option><option value="each">each</option>
                </select>
              </div>
            </>
          ) : null}
          {kind === "finished_good" ? (
            <label className="row small" htmlFor={`per-${id}`}>
              <input id={`per-${id}`} type="checkbox" checked={perishable} onChange={(e) => setPerishable(e.target.checked)} />
              Goes stale the same day
            </label>
          ) : null}
        </div>
        <div className="row">
          <button className="btn btn-secondary" type="submit" disabled={pending}>{pending ? "Saving match..." : "Save match"}</button>
          {state && !state.ok ? <span className="field-error" role="alert">{state.message}</span> : null}
        </div>
      </form>
    </li>
  );
}
