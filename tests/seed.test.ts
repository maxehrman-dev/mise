import { describe, expect, it } from "vitest";
import { generate } from "../src/seed/generate";
import { CLOSED_DAYS, CROISSANT_DAILY_ORDER, OAT, OVERSTAFF, PROMO } from "../src/seed/cafe";
import { localParts } from "../src/lib/time";

const g = generate();
const tz = g.business.timezone;
const orderById = new Map(g.orders.map((o) => [o.id, o]));
const itemId = (name: string) => g.catalog.find((c) => c.name === name)!.id;

describe("seed: Corner Table Café", () => {
  it("is deterministic", () => {
    const again = generate();
    expect(again.orders.length).toBe(g.orders.length);
    expect(again.lines.reduce((s, l) => s + l.net_cents, 0)).toBe(g.lines.reduce((s, l) => s + l.net_cents, 0));
  });

  it("looks like a real café: 6 months, weekday and weekend patterns, morning rush", () => {
    const days = new Set(g.orders.map((o) => localParts(o.closed_at, tz).date));
    expect(days.size).toBe(182 - CLOSED_DAYS.size);
    const byHour = new Map<number, number>();
    for (const o of g.orders) { const h = localParts(o.closed_at, tz).hour; byHour.set(h, (byHour.get(h) ?? 0) + 1); }
    expect(byHour.get(8)!).toBeGreaterThan(byHour.get(15)! * 3);
    const regulars = g.customers.filter((c) => c.role === "regular").length;
    const oneTime = g.customers.filter((c) => c.role === "one-time").length;
    expect(regulars).toBeGreaterThan(50);
    expect(oneTime).toBeGreaterThan(1000);
    expect(g.orders.some((o) => o.state === "canceled")).toBe(true);
    expect(g.refunds.length).toBeGreaterThan(10);
  });

  it("closes on holidays (zero-sales days)", () => {
    for (const d of CLOSED_DAYS) expect(g.orders.filter((o) => localParts(o.closed_at, tz).date === d)).toHaveLength(0);
  });

  it("plant 1: Tuesdays 2pm to 5pm have three people on the clock", () => {
    const tue = g.shifts.filter((s) => {
      const st = localParts(s.start_at, tz);
      const en = localParts(s.end_at, tz);
      return st.weekday === OVERSTAFF.weekday && st.hour <= 14 && en.hour >= 17 && st.date === "2026-11-24";
    });
    expect(tue.length).toBe(OVERSTAFF.staff);
  });

  it("plant 2: oat milk invoices rise 12% from September, latte price never changes", () => {
    const rows = g.invoices.filter((f) => f.supplier === "Prairie Oat Co.")
      .flatMap((f) => f.text.trim().split("\n").slice(1))
      .map((line) => { const c = line.split(","); return { date: c[1]!, cases: Number(c[5]), amountCents: Math.round(Number(c.at(-1)) * 100) }; });
    expect(rows.length).toBe(26);
    for (const r of rows) {
      const perCase = r.amountCents / r.cases;
      expect(perCase).toBe(r.date >= OAT.changeDate ? OAT.priceAfter : OAT.priceBefore);
    }
    expect(OAT.priceAfter / OAT.priceBefore).toBe(1.12);
    const prices = new Set(g.lines.filter((l) => l.catalog_item_id === itemId("Oat Milk Latte")).map((l) => l.base_price_cents));
    expect([...prices]).toEqual([600]);
  });

  it("plant 3: the pastry promo discounts 20% from 2 November", () => {
    const promoLines = g.lines.filter((l) => l.discount_name === PROMO.name);
    expect(promoLines.length).toBeGreaterThan(1000);
    for (const l of promoLines.slice(0, 50)) {
      expect(l.discount_cents).toBe(Math.round(l.gross_cents * 0.2));
      expect(localParts(orderById.get(l.order_id)!.closed_at, tz).date >= PROMO.start).toBe(true);
    }
  });

  it("plant 4: 14 regulars stop coming in mid October", () => {
    expect(g.facts.lapsedCustomerIds).toHaveLength(14);
    for (const id of g.facts.lapsedCustomerIds) {
      const last = g.orders.filter((o) => o.customer_id === id).map((o) => localParts(o.closed_at, tz).date).sort().at(-1)!;
      expect(last >= "2026-10-01" && last <= "2026-10-23").toBe(true);
    }
  });

  it("plant 5: far more butter croissants bought than sold", () => {
    let sold = 0;
    for (const l of g.lines) {
      if (l.catalog_item_id !== itemId("Butter Croissant")) continue;
      if (localParts(orderById.get(l.order_id)!.closed_at, tz).date >= "2026-11-02") sold += l.quantity;
    }
    const openDays = 27; // 2 to 29 November minus Thanksgiving
    expect(sold / openDays).toBeLessThan(CROISSANT_DAILY_ORDER * 0.75);
  });

  it("edge cases: a renamed item, a deleted item, a refund weeks after the sale", () => {
    const names = new Set(g.lines.filter((l) => l.catalog_item_id === itemId("Cinnamon Roll")).map((l) => l.name_at_sale));
    expect(names).toEqual(new Set(["Morning Bun", "Cinnamon Roll"]));
    expect(g.catalog.find((c) => c.name === "Pumpkin Spice Latte")!.is_deleted).toBe(true);
    const sale = orderById.get(g.facts.lateRefund!.orderId)!;
    expect((g.facts.lateRefund!.refundedAt.getTime() - sale.closed_at.getTime()) / 86_400_000).toBeGreaterThan(20);
  });

  it("uses only fictional 555-01xx phone numbers (no real customer data)", () => {
    for (const c of g.customers) if (c.phone_e164) expect(c.phone_e164).toMatch(/^\+1\d{3}5550[1]\d{2}$/);
  });
});
