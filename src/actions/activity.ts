import type { Sql } from "@/db/client";
import { formatDate } from "@/lib/time";
import { DISMISS_REASONS, type DismissReason } from "@/findings/steps";

// The record behind "every action and who approved it": the append-only audit log, in plain words.

export interface ActivityRow { id: number; at: Date; actor: "user" | "system"; actorId: string | null; event: string; details: Record<string, unknown> }
export interface ActivityLine { what: string; detail: string }

export async function loadActivity(sql: Sql, businessId: string, limit = 100): Promise<ActivityRow[]> {
  const rows = await sql.query<{ id: number; created_at: Date; actor_kind: "user" | "system"; actor_id: string | null; event: string; details: Record<string, unknown> }>(
    `select a.id, a.created_at, a.actor_kind, a.actor_id, a.event,
            a.details || jsonb_strip_nulls(jsonb_build_object(
              'supply', (select s.name from supplies s where s.id::text = a.details->>'supply_id' and s.business_id = a.business_id),
              'unit_name', (select s.unit from supplies s where s.id::text = a.details->>'supply_id' and s.business_id = a.business_id),
              'from_supplier', (select sp.name from deliveries d join suppliers sp on sp.id = d.supplier_id where d.id::text = a.details->>'delivery_id' and d.business_id = a.business_id),
              'due', (select d.expected_on::text from deliveries d where d.id::text = a.details->>'delivery_id' and d.business_id = a.business_id))) as details
       from audit_log a where a.business_id = $1 order by a.created_at desc, a.id desc limit $2`, [businessId, limit]);
  return rows.map((r) => ({ id: r.id, at: r.created_at, actor: r.actor_kind, actorId: r.actor_id, event: r.event, details: r.details }));
}

export function describe(r: Pick<ActivityRow, "event" | "details">): ActivityLine {
  const d = r.details;
  const s = (k: string) => (d[k] === undefined || d[k] === null ? "" : String(d[k]));
  const n = (k: string, one: string, many = `${one}s`) => `${Number(d[k] ?? 0).toLocaleString("en-US")} ${Number(d[k] ?? 0) === 1 ? one : many}`;
  const due = s("due") ? ` due ${formatDate(s("due"), { weekday: "short", month: "short", day: "numeric" })}` : "";
  switch (r.event) {
    case "fix.approved": return { what: "Approved a fix", detail: s("instruction") };
    case "staffing.approved": return { what: "Approved a staffing change", detail: s("instruction") };
    case "drop.approved": return { what: "Approved a release order", detail: s("instruction") };
    case "winback.approved": return { what: "Approved win-back texts", detail: `To ${n("recipients", "customer")}${/stub/.test(s("mode")) ? ". Sample only, no real texts were sent" : ""}` };
    case "approval.undone": return { what: "Undid an approval", detail: s("instruction") };
    case "leak.set_aside": return { what: "Set a leak aside", detail: `${s("title")} Reason: ${(DISMISS_REASONS[s("reason") as DismissReason] ?? s("reason")).toLowerCase()}.` };
    case "leak.brought_back": return { what: "Brought a leak back", detail: s("title") };
    case "plan.added": return { what: "Added a plan", detail: s("title") };
    case "plan.removed": return { what: "Removed a plan", detail: s("title") };
    case "supply.added": return { what: "Added a supply", detail: `${s("name")}, counted in ${s("unit")}` };
    case "supply.counted": return { what: "Counted a supply", detail: `${s("supply") || "A supply"}: ${(Number(d.on_hand_milli ?? 0) / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} ${s("unit_name")}`.trim() };
    case "delivery.added": return { what: "Added a delivery", detail: `${s("supplier")}, ${n("items", "item")}${s("expected_on") ? `, due ${formatDate(s("expected_on"))}` : ""}` };
    case "delivery.received": return { what: "Marked a delivery received", detail: `${s("from_supplier")}${due}` };
    case "delivery.missed": return { what: "Marked a delivery as not delivered", detail: `${s("from_supplier")}${due}` };
    case "delivery.reopened": return { what: "Undid a delivery", detail: `${s("from_supplier")}${due}` };
    case "supplier.contact": return { what: "Updated a supplier's contact", detail: s("name") };
    case "invoices.imported": return { what: "Imported an invoice file", detail: `${s("file")}, ${n("rows", "line")}` };
    case "invoices.matched": return { what: "Matched an invoice item", detail: `Item code ${s("sku")}` };
    case "square.connected": return { what: "Connected Square", detail: "Read only" };
    case "square.disconnected": case "square.revoked": return { what: "Disconnected Square", detail: "" };
    default: return { what: r.event.replace(/[._]/g, " ").replace(/^./, (c) => c.toUpperCase()), detail: "" };
  }
}
