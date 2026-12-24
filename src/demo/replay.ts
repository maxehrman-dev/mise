import "server-only";
import { cookies } from "next/headers";
import { log } from "@/lib/log";
import { appliedSet, JOURNAL_COOKIE } from "@/db/sandbox";
import { asReplay, decode, serialize, type Entry } from "./journal";

// Loaded lazily from getSession, so the actions it calls can import the session module.

function form(fields: Record<string, unknown>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (Array.isArray(v)) for (const x of v) f.append(k, String(x));
    else if (v !== undefined && v !== null) f.set(k, String(v));
  }
  return f;
}

async function apply(e: Entry): Promise<void> {
  const s = (n: number) => String(e.a[n] ?? "");
  switch (e.o) {
    case "fix": { const { approveFixAction } = await import("../../app/(app)/findings/actions"); await approveFixAction(s(0)); return; }
    case "winback": { const { approveWinbackAction } = await import("../../app/(app)/findings/actions"); await approveWinbackAction(s(0), s(1)); return; }
    case "staff": { const { approveStaffingAction } = await import("../../app/(app)/week/actions"); await approveStaffingAction(); return; }
    case "plan_add": { const { addPlanAction } = await import("../../app/(app)/week/actions"); await addPlanAction(null, form(e.a[0] as Record<string, unknown>)); return; }
    case "plan_remove": { const { removePlanAction } = await import("../../app/(app)/week/actions"); await removePlanAction(s(0)); return; }
    case "supply_add": { const { addSupplyAction } = await import("../../app/(app)/supplies/actions"); await addSupplyAction(null, form(e.a[0] as Record<string, unknown>)); return; }
    case "count": { const { countAction } = await import("../../app/(app)/supplies/actions"); await countAction(s(0), s(1), s(2)); return; }
    case "delivery_add": { const { addDeliveryAction } = await import("../../app/(app)/supplies/actions"); await addDeliveryAction(null, form(e.a[0] as Record<string, unknown>)); return; }
    case "settle": { const { settleDeliveryAction } = await import("../../app/(app)/supplies/actions"); await settleDeliveryAction(s(0), s(1) === "missed" ? "missed" : "received"); return; }
    case "undo": { const { undoApprovalAction } = await import("../../app/(app)/undo-actions"); await undoApprovalAction((e.a[0] as unknown[]).map(String)); return; }
    case "dismiss": { const { dismissAction } = await import("../../app/(app)/undo-actions"); await dismissAction(s(0), s(1)); return; }
    case "restore": { const { restoreAction } = await import("../../app/(app)/undo-actions"); await restoreAction(s(0)); return; }
    case "unsettle": { const { unsettleDeliveryAction } = await import("../../app/(app)/supplies/actions"); await unsettleDeliveryAction(s(0)); return; }
    case "contact": { const { supplierContactAction } = await import("../../app/(app)/supplies/actions"); await supplierContactAction(null, form(e.a[0] as Record<string, unknown>)); return; }
    case "invoice": { const { uploadInvoices } = await import("../../app/(app)/connections/actions"); await uploadInvoices(e.a[0]); return; }
    case "match": { const { saveMatch } = await import("../../app/(app)/connections/actions"); await saveMatch(e.a[0], s(1)); return; }
    case "local": return; // a change too large for the cookie: kept only in this server's copy
    case "drop": { const { approveDropAction } = await import("../../app/(app)/drops/actions"); await approveDropAction(s(0)); return; }
  }
}

/** Applies this visitor's sandbox changes for the open business that this instance has not seen. */
export async function replayJournal(businessId: string): Promise<void> {
  const applied = await appliedSet();
  const pending = decode((await cookies()).get(JOURNAL_COOKIE)?.value).filter((e) => e.b === businessId && !applied.has(e.i));
  if (!pending.length) return;
  await serialize(async () => {
    for (const e of pending) {
      if (applied.has(e.i)) continue;
      applied.add(e.i);
      try {
        await asReplay(() => apply(e));
      } catch (err) {
        log.error("sandbox.replay_failed", { op: e.o, error: err instanceof Error ? err.message : String(err) });
      }
    }
  });
}
