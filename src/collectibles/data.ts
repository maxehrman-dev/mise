import type { Sql } from "@/db/client";

// Collectibles data: sealed products, one-of-a-kind singles, and the market
// prices both trade at. Loaded with the rest of the dataset. Everything here is
// read-only input to deterministic code; nothing is estimated by the AI.

export interface Subject { key: string; name: string; sport: string | null; team: string | null; detail: string | null }
export interface MarketEvent { subjectKey: string; date: string; title: string }
export interface PricePoint { date: string; cents: number; sales: number; source: string }
export interface Product {
  id: string; key: string; name: string; sport: string | null; maker: string | null; format: string; tier: "premium" | "mid" | "base";
  releaseOn: string; headliner: string | null; perCase: number; boxCost: number; list: number | null;
  offered: number; taken: number | null; preorders: number; itemId: string | null; supplier: string | null;
}
export interface SealedMove { productId: string; date: string; kind: "received" | "broken" | "returned" | "adjusted"; boxes: number; note: string | null }
export interface Single {
  id: string; title: string; subjectKey: string | null; setName: string | null; grade: string; multiple: number;
  acquiredOn: string; via: string; cost: number; list: number; pricedOn: string;
  soldLineId: string | null; soldOn: string | null; soldCents: number | null;
}

export interface Collect {
  subjects: Map<string, Subject>;
  events: MarketEvent[];
  /** "player:cole-brennan" or "product:apex-chrome-fb" -> points by date, oldest first. */
  prices: Map<string, PricePoint[]>;
  products: Product[];
  moves: SealedMove[];
  singles: Single[];
  /** Boxes asked for after a release sold out, counted at the counter. */
  turnedAway: Record<string, number>;
}

export async function loadCollect(sql: Sql, businessId: string, settings: Record<string, unknown>): Promise<Collect | undefined> {
  const [subjects, events, prices, products, moves, singles] = await Promise.all([
    sql.query<{ key: string; name: string; sport: string | null; team: string | null; detail: string | null }>(
      `select key, name, sport, team, detail from market_subjects where business_id = $1 order by name`, [businessId]),
    sql.query<{ subject_key: string; on_date: string; title: string }>(
      `select subject_key, on_date::text as on_date, title from market_events where business_id = $1 order by on_date`, [businessId]),
    sql.query<{ subject_kind: string; subject_key: string; on_date: string; price_cents: number; sales: number; source: string }>(
      `select subject_kind, subject_key, on_date::text as on_date, price_cents, sales, source from market_prices where business_id = $1 order by on_date`, [businessId]),
    sql.query<{ id: string; key: string; name: string; sport: string | null; maker: string | null; format: string; tier: Product["tier"]; release_on: string;
      headliner_key: string | null; boxes_per_case: number; box_cost_cents: number; list_price_cents: number | null; offered_cases: number; taken_cases: number | null;
      preorders: number; catalog_item_id: string | null; supplier: string | null }>(
      `select p.id, p.key, p.name, p.sport, p.maker, p.format, p.tier, p.release_on::text as release_on, p.headliner_key, p.boxes_per_case, p.box_cost_cents,
              p.list_price_cents, p.offered_cases, p.taken_cases, p.preorders, p.catalog_item_id, s.name as supplier
         from products p left join suppliers s on s.id = p.supplier_id where p.business_id = $1 order by p.release_on`, [businessId]),
    sql.query<{ product_id: string; moved_on: string; kind: SealedMove["kind"]; boxes: number; note: string | null }>(
      `select product_id, moved_on::text as moved_on, kind, boxes, note from sealed_moves where business_id = $1 order by moved_on`, [businessId]),
    sql.query<{ id: string; title: string; subject_key: string | null; set_name: string | null; grade: string; value_multiple: string; acquired_on: string; acquired_via: string;
      cost_cents: number; list_price_cents: number; priced_on: string; sold_line_id: string | null; sold_on: string | null; sold_cents: number | null }>(
      `select id, title, subject_key, set_name, grade, value_multiple::text, acquired_on::text as acquired_on, acquired_via, cost_cents, list_price_cents,
              priced_on::text as priced_on, sold_line_id, sold_on::text as sold_on, sold_cents
         from inventory_items where business_id = $1 order by acquired_on`, [businessId]),
  ]);
  if (!products.length && !singles.length) return undefined;
  const byKey = new Map<string, PricePoint[]>();
  for (const p of prices) {
    const k = `${p.subject_kind}:${p.subject_key}`;
    const list = byKey.get(k) ?? [];
    list.push({ date: p.on_date, cents: p.price_cents, sales: p.sales, source: p.source });
    byKey.set(k, list);
  }
  const turned = settings.turnedAway;
  return {
    subjects: new Map(subjects.map((s) => [s.key, s])),
    events: events.map((e) => ({ subjectKey: e.subject_key, date: e.on_date, title: e.title })),
    prices: byKey,
    products: products.map((p) => ({
      id: p.id, key: p.key, name: p.name, sport: p.sport, maker: p.maker, format: p.format, tier: p.tier, releaseOn: p.release_on, headliner: p.headliner_key,
      perCase: p.boxes_per_case, boxCost: p.box_cost_cents, list: p.list_price_cents, offered: p.offered_cases, taken: p.taken_cases, preorders: p.preorders,
      itemId: p.catalog_item_id, supplier: p.supplier,
    })),
    moves: moves.map((m) => ({ productId: m.product_id, date: m.moved_on, kind: m.kind, boxes: m.boxes, note: m.note })),
    singles: singles.map((s) => ({
      id: s.id, title: s.title, subjectKey: s.subject_key, setName: s.set_name, grade: s.grade, multiple: Number(s.value_multiple), acquiredOn: s.acquired_on,
      via: s.acquired_via, cost: s.cost_cents, list: s.list_price_cents, pricedOn: s.priced_on, soldLineId: s.sold_line_id, soldOn: s.sold_on, soldCents: s.sold_cents,
    })),
    turnedAway: turned && typeof turned === "object" ? Object.fromEntries(Object.entries(turned as Record<string, unknown>).map(([k, v]) => [k, Number(v) || 0])) : {},
  };
}
