import { addDays } from "@/lib/time";
import type { Dataset } from "@/findings/dataset";
import type { Collect, Product, Single } from "./data";

// Market math for collectibles. A single's market value is its player's
// reference price times the card's multiple (variant and grade), so one price
// series values hundreds of cards and moves them all when the player moves.

/** The latest market price on or before a date, or null if none yet. */
export function priceOn(c: Collect, kind: "player" | "product", key: string, date: string): number | null {
  const pts = c.prices.get(`${kind}:${key}`);
  if (!pts?.length) return null;
  let hit: number | null = null;
  for (const p of pts) { if (p.date > date) break; hit = p.cents; }
  return hit;
}

/** Sold-listing count behind the price in the window, for confidence. */
export function salesBetween(c: Collect, kind: "player" | "product", key: string, from: string, to: string): number {
  return (c.prices.get(`${kind}:${key}`) ?? []).filter((p) => p.date >= from && p.date <= to).reduce((s, p) => s + p.sales, 0);
}

export function singleMarket(c: Collect, s: Single, date: string): number | null {
  if (!s.subjectKey) return null;
  const p = priceOn(c, "player", s.subjectKey, date);
  return p === null ? null : Math.round(p * s.multiple);
}

/** A shelf price: whole dollars minus a cent, the way a shop tags. */
export const tagPrice = (cents: number) => Math.max(99, Math.round(cents / 100) * 100 - 1);

export const isOpen = (s: Single, date: string) => s.acquiredOn <= date && (!s.soldOn || s.soldOn > date);

/** Boxes sold through the register, by date, for one product. */
export function boxSales(ds: Dataset, p: Product): Map<string, number> {
  const out = new Map<string, number>();
  if (!p.itemId) return out;
  for (const l of ds.lines) if (l.itemId === p.itemId) out.set(l.date, (out.get(l.date) ?? 0) + l.qty - l.refundQty);
  return out;
}

export interface BoxLedger { received: number; sold: number; broken: number; other: number; onHand: number; soldBy: (date: string) => number; sellOutDate: string | null }

/** Received minus sold minus opened for breaks, as of a date. */
export function ledger(ds: Dataset, c: Collect, p: Product, date: string): BoxLedger {
  const moves = c.moves.filter((m) => m.productId === p.id && m.date <= date);
  const received = moves.filter((m) => m.kind === "received").reduce((s, m) => s + m.boxes, 0);
  const broken = moves.filter((m) => m.kind === "broken").reduce((s, m) => s + m.boxes, 0);
  const other = moves.filter((m) => m.kind === "returned" || m.kind === "adjusted").reduce((s, m) => s + (m.kind === "returned" ? -m.boxes : m.boxes), 0);
  const sales = boxSales(ds, p);
  const sold = [...sales].filter(([d]) => d <= date).reduce((s, [, n]) => s + n, 0);
  const soldBy = (d: string) => [...sales].filter(([x]) => x <= d).reduce((s, [, n]) => s + n, 0);
  // The day the shelf hit zero, if it did.
  let sellOutDate: string | null = null;
  if (received > 0) {
    const days = [...new Set([...sales.keys(), ...moves.map((m) => m.date)])].filter((d) => d <= date).sort();
    let left = 0;
    for (const d of days) {
      for (const m of moves) if (m.date === d) left += m.kind === "received" ? m.boxes : m.kind === "broken" || m.kind === "returned" ? -m.boxes : m.boxes;
      left -= sales.get(d) ?? 0;
      if (left <= 0) { sellOutDate = d; break; }
    }
  }
  return { received, sold, broken, other, onHand: received + other - sold - broken, soldBy, sellOutDate };
}

/** Percent change of a player's price over a number of days, or null. */
export function change(c: Collect, kind: "player" | "product", key: string, date: string, days: number): number | null {
  const now = priceOn(c, kind, key, date);
  const then = priceOn(c, kind, key, addDays(date, -days));
  return now === null || then === null || then === 0 ? null : now / then - 1;
}
