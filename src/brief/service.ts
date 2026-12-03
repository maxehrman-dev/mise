import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/db";
import type { Session } from "@/auth/session";
import { loadDataset, type Dataset } from "@/findings/dataset";
import { computeBrief, type Brief } from "@/findings/engine";
import { computeForecast, type Forecast } from "@/forecast/engine";
import type { Finding } from "@/findings/types";

// The brief for a business, computed in code and cached per data version: a new
// sync, upload, match or approval changes the version and recomputes it.

export function findingId(key: string): string {
  return createHash("sha1").update(key).digest("hex").slice(0, 12);
}

export interface ActionInfo { id: string; kind: string; status: string; approvedAt: Date; payload: Record<string, unknown> }
export interface BriefView extends Brief {
  ds: Dataset;
  actions: Map<string, ActionInfo>; // finding key -> open action
  squareSyncedAt: Date | null;
  stale: boolean;
  forecast: Forecast;
}

const g = globalThis as unknown as { __miseBrief?: Map<string, { version: string; view: Promise<BriefView> }> };
g.__miseBrief ??= new Map();

async function version(session: Session): Promise<string> {
  const [v] = await (await db()).asUser(session.userId, (sql) => sql.query<Record<string, unknown>>(
    `select (select data_complete_through from businesses where id = $1) as d,
            (select created_at from businesses where id = $1) as c,
            (select count(*) from invoice_lines where business_id = $1) as i,
            (select count(*) from ingredient_mappings where business_id = $1) as m,
            (select max(created_at) from actions where business_id = $1) as a,
            (select count(*) from actions where business_id = $1 and status <> 'cancelled') as ao,
            (select count(*) from supply_counts where business_id = $1) as sc,
            (select count(*) from deliveries where business_id = $1 and status = 'expected') as de,
            (select count(*) from action_messages where business_id = $1) as am,
            (select count(*) from planned_events where business_id = $1) as pe,
            (select max(fetched_at) from weather_days where business_id = $1) as w`, [session.businessId]));
  return JSON.stringify(v) + session.now.toISOString().slice(0, 13);
}

export async function getBrief(session: Session): Promise<BriefView> {
  const ver = await version(session);
  const hit = g.__miseBrief!.get(session.businessId);
  if (hit && hit.version === ver) return hit.view;
  const view = (async () => {
    const d = await db();
    const { ds, actions, square } = await d.asUser(session.userId, async (sql) => {
      const ds = await loadDataset(sql, session.businessId);
      const rows = await sql.query<{ id: string; kind: string; status: string; finding_key: string; approved_at: Date; payload: Record<string, unknown> }>(
        `select id, kind, status, finding_key, approved_at, payload from actions where business_id = $1 and status <> 'cancelled'`, [session.businessId]);
      const [sq] = await sql.query<{ last_synced_at: Date | null; status: string }>(`select last_synced_at, status from connections where business_id = $1 and provider = 'square'`, [session.businessId]);
      return { ds, actions: rows, square: sq };
    });
    const brief = computeBrief(ds, session.now);
    const forecast = computeForecast(ds, session.now);
    const syncedAt = square?.last_synced_at ?? null;
    return {
      ...brief, ds, forecast,
      actions: new Map(actions.map((a) => [a.finding_key, { id: a.id, kind: a.kind, status: a.status, approvedAt: a.approved_at, payload: a.payload }])),
      squareSyncedAt: syncedAt,
      stale: !syncedAt || square?.status !== "connected" || session.now.getTime() - syncedAt.getTime() > 48 * 3600_000,
    };
  })();
  g.__miseBrief!.set(session.businessId, { version: ver, view });
  view.catch(() => g.__miseBrief!.delete(session.businessId));
  return view;
}

export async function getFinding(session: Session, id: string): Promise<{ brief: BriefView; finding: Finding } | null> {
  const brief = await getBrief(session);
  const finding = brief.findings.find((f) => findingId(f.key) === id);
  return finding ? { brief, finding } : null;
}
