"use server";
import { record, refresh } from "@/demo/journal";
import { z } from "zod";
import { db } from "@/db";
import { getSession } from "@/auth/session";
import { getCollectibles } from "@/collectibles/view";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/time";
import { log } from "@/lib/log";
import { dropKey } from "@/collectibles/drops";

export type DropState = { ok: true; message: string } | { ok: false; message: string } | null;

/** Records the case count the owner approved. The recommendation is recomputed here; the client sends only which release. */
export async function approveDropAction(productKey: string): Promise<DropState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session ended. Sign in again, then approve." };
  const key = z.string().regex(/^[a-z0-9-]{1,60}$/).safeParse(productKey);
  if (!key.success) return { ok: false, message: "That release was not found." };
  try {
    const { drops } = await getCollectibles(session);
    const rec = drops?.upcoming.find((u) => u.product.key === key.data);
    if (!rec) return { ok: false, message: "That release is no longer open for a decision." };
    const instruction = `${rec.product.name}: take ${rec.cases} of ${rec.product.offered} cases (${rec.boxes} boxes)${rec.price ? `, tag ${formatMoney(rec.price)} on release day` : ""}`;
    const saved = await (await db()).asUser(session.userId, async (sql) => {
      const [row] = await sql.query<{ id: string }>(
        `insert into actions(business_id, kind, finding_key, finding_snapshot, status, payload, approved_by, approved_at)
         values ($1,'order_change',$2,$3,'approved',$4,$5,$6)
         on conflict (business_id, finding_key) where status <> 'cancelled' do nothing returning id`,
        [session.businessId, dropKey(rec.product.key), JSON.stringify({ title: instruction, demand: rec.demand6w, reasons: rec.reasons }),
          JSON.stringify({ instruction, cases: rec.cases, boxes: rec.boxes, price: rec.price, decideBy: rec.decideBy }), session.userId, session.now]);
      if (!row) return false;
      await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details, created_at) values ($1,'user',$2,'drop.approved',$3,$4)`,
        [session.businessId, session.userId, JSON.stringify({ action_id: row.id, instruction }), session.now]);
      return true;
    });
    refresh();
    if (!saved) return { ok: true, message: "This order was already approved." };
    await record(session.businessId, "drop", [key.data]);
    return { ok: true, message: `Approved. Confirm ${rec.cases} ${rec.cases === 1 ? "case" : "cases"} with ${rec.product.supplier ?? "your distributor"} by ${formatDate(rec.decideBy, { weekday: "long", month: "short", day: "numeric" })}; Mise does not place orders.` };
  } catch (err) {
    log.error("drop.approve_failed", { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, message: "The approval was not saved. Nothing changed. Try again." };
  }
}
