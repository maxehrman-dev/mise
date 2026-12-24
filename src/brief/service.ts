import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/db";
import { sandboxKey } from "@/db/sandbox";
import type { Session } from "@/auth/session";
import { loadDataset, type Dataset } from "@/findings/dataset";
import { computeBrief, withoutSetAside, type Brief } from "@/findings/engine";
import { computeForecast, type Forecast } from "@/forecast/engine";
import { leakKey, loadSetAside } from "@/findings/setAside";
import type { DismissReason } from "@/findings/steps";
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
  setAside: Map<string, DismissReason>; // finding key -> why the owner set it aside; not in the lists or totals above
  asideFindings: Finding[];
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
            (select md5(string_agg(id::text || status, ',' order by id)) from deliveries where business_id = $1) as de,
            (select md5(string_agg(finding_key || reason, ',' order by finding_key)) from dismissals where business_id = $1) as di,
            (select count(*) from action_messages where business_id = $1) as am,
            (select md5(string_agg(id::text || kind || title || starts_on || ends_on, ',' order by id)) from planned_events where business_id = $1) as pe,
            (select max(fetched_at) from weather_days where business_id = $1) as w`, [session.businessId]));
  return JSON.stringify(v) + session.now.toISOString().slice(0, 13);
}

export async function getBrief(session: Session): Promise<BriefView> {
  const ver = await version(session);
  // Each sandbox visitor has their own numbers, but until they change something these match the shared copy.
  const slot = `${await sandboxKey()}:${session.businessId}`;
  const shared = g.__miseBrief!.get(`base:${session.businessId}`);
  const hit = g.__miseBrief!.get(slot) ?? (shared?.version === ver ? shared : undefined);
  if (hit && hit.version === ver) return hit.view;
  const view = (async () => {
    const d = await db();
    const { ds, actions, square, aside } = await d.asUser(session.userId, async (sql) => {
      const ds = await loadDataset(sql, session.businessId);
      const rows = await sql.query<{ id: string; kind: string; status: string; finding_key: string; approved_at: Date; payload: Record<string, unknown> }>(
        `select id, kind, status, finding_key, approved_at, payload from actions where business_id = $1 and status <> 'cancelled'`, [session.businessId]);
      const [sq] = await sql.query<{ last_synced_at: Date | null; status: string }>(`select last_synced_at, status from connections where business_id = $1 and provider = 'square'`, [session.businessId]);
      const aside = await loadSetAside(sql, session.businessId, session.now);
      return { ds, actions: rows, square: sq, aside };
    });
    const brief = computeBrief(ds, session.now);
    const forecast = computeForecast(ds, session.now);
    const setAside = aside;
    const asideFindings = brief.findings.filter((f) => setAside.has(leakKey(f)));
    const syncedAt = square?.last_synced_at ?? null;
    return {
      ...withoutSetAside(brief, setAside), ds, forecast, setAside, asideFindings,
      actions: new Map(actions.map((a) => [a.finding_key, { id: a.id, kind: a.kind, status: a.status, approvedAt: a.approved_at, payload: a.payload }])),
      squareSyncedAt: syncedAt,
      stale: !syncedAt || square?.status !== "connected" || session.now.getTime() - syncedAt.getTime() > 48 * 3600_000,
    };
  })();
  g.__miseBrief!.set(slot, { version: ver, view });
  if (g.__miseBrief!.size > 40) g.__miseBrief!.delete(g.__miseBrief!.keys().next().value!);
  view.catch(() => g.__miseBrief!.delete(slot));
  return view;
}

export async function getFinding(session: Session, id: string): Promise<{ brief: BriefView; finding: Finding } | null> {
  const brief = await getBrief(session);
  const finding = [...brief.findings, ...brief.asideFindings].find((f) => findingId(f.key) === id);
  return finding ? { brief, finding } : null;
}
