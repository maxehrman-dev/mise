// Pure mapping from Square API objects to Mise rows. No network, fully testable.
// Money arrives as bigint cents in the SDK; quantities as decimal strings.

export interface SqMoney { amount?: bigint | number | null; currency?: string | null }
export interface SqLineItem {
  uid?: string | null; catalogObjectId?: string | null; name?: string | null; quantity?: string | null;
  basePriceMoney?: SqMoney | null; grossSalesMoney?: SqMoney | null; totalDiscountMoney?: SqMoney | null;
  appliedDiscounts?: Array<{ discountUid?: string | null }> | null;
}
export interface SqReturn { sourceOrderId?: string | null; returnLineItems?: Array<{ uid?: string | null; sourceLineItemUid?: string | null; quantity?: string | null; totalMoney?: SqMoney | null; grossReturnMoney?: SqMoney | null; totalTaxMoney?: SqMoney | null }> | null }
export interface SqOrder {
  id?: string | null; locationId?: string | null; state?: string | null; createdAt?: string | null; closedAt?: string | null;
  updatedAt?: string | null; customerId?: string | null; lineItems?: SqLineItem[] | null;
  discounts?: Array<{ uid?: string | null; name?: string | null }> | null;
  totalTaxMoney?: SqMoney | null; totalTipMoney?: SqMoney | null; returns?: SqReturn[] | null;
}
export interface SqCatalogObject {
  type?: string | null; id?: string | null; isDeleted?: boolean | null;
  itemData?: { name?: string | null; categories?: Array<{ id?: string | null }> | null; categoryId?: string | null; variations?: SqCatalogObject[] | null } | null;
  itemVariationData?: { priceMoney?: SqMoney | null } | null;
  categoryData?: { name?: string | null } | null;
}
export interface SqCustomer { id?: string | null; givenName?: string | null; familyName?: string | null; phoneNumber?: string | null }
export interface SqTimecard {
  id?: string | null; teamMemberId?: string | null; locationId?: string | null; startAt?: string | null; endAt?: string | null;
  status?: string | null; wage?: { hourlyRate?: SqMoney | null } | null;
}
export interface SqTeamMember { id?: string | null; givenName?: string | null; familyName?: string | null }

export function cents(m: SqMoney | null | undefined): number {
  const v = m?.amount ?? 0;
  const n = typeof v === "bigint" ? Number(v) : v;
  if (!Number.isSafeInteger(n)) throw new Error(`money amount out of range: ${String(v)}`);
  return n;
}

/** Whole units. Cafés sell whole items; a fractional quantity (sold by weight) rounds to the nearest whole, minimum 1. */
export function wholeQuantity(q: string | null | undefined): number {
  const n = Number(q ?? "1");
  return Number.isFinite(n) && n > 0 ? Math.max(1, Math.round(n)) : 1;
}

export function e164(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (phone.trim().startsWith("+") && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export function displayName(c: { givenName?: string | null; familyName?: string | null }): string {
  const first = (c.givenName ?? "").trim();
  const last = (c.familyName ?? "").trim();
  return [first, last ? `${last[0]}.` : ""].filter(Boolean).join(" ").slice(0, 80);
}

export interface MappedOrder {
  external_id: string; location_external_id: string; state: "completed" | "canceled"; closed_at: Date;
  customer_external_id: string | null; tax_cents: number; tip_cents: number;
  lines: Array<{
    external_uid: string; variation_id: string | null; name_at_sale: string; quantity: number; base_price_cents: number;
    gross_cents: number; discount_cents: number; discount_name: string | null; net_cents: number;
  }>;
}

/** Returns null for orders that are still open (not yet sales). */
export function mapOrder(o: SqOrder): MappedOrder | null {
  if (!o.id || !o.locationId) return null;
  const state = o.state === "COMPLETED" ? "completed" : o.state === "CANCELED" ? "canceled" : null;
  if (!state) return null;
  const when = o.closedAt ?? o.updatedAt ?? o.createdAt;
  if (!when) return null;
  const discountNames = new Map((o.discounts ?? []).map((d) => [d.uid ?? "", d.name ?? "Discount"]));
  const lines = (o.lineItems ?? []).map((li, i) => {
    const quantity = wholeQuantity(li.quantity);
    const base = cents(li.basePriceMoney);
    const gross = li.grossSalesMoney ? cents(li.grossSalesMoney) : base * quantity;
    // Square already allocates order-level discounts to each line in totalDiscountMoney.
    const discount = Math.min(gross, cents(li.totalDiscountMoney));
    const names = (li.appliedDiscounts ?? []).map((a) => discountNames.get(a.discountUid ?? "")).filter(Boolean);
    return {
      external_uid: li.uid ?? `line-${i}`, variation_id: li.catalogObjectId ?? null,
      name_at_sale: (li.name ?? "Custom amount").slice(0, 200), quantity, base_price_cents: base, gross_cents: gross,
      discount_cents: discount, discount_name: names.length ? names.join(", ").slice(0, 200) : null, net_cents: gross - discount,
    };
  });
  return {
    external_id: o.id, location_external_id: o.locationId, state, closed_at: new Date(when),
    customer_external_id: o.customerId ?? null, tax_cents: cents(o.totalTaxMoney), tip_cents: cents(o.totalTipMoney), lines,
  };
}

/** A return order refunds lines of earlier orders. Amount excludes tax (tax is never revenue). */
export function mapReturns(o: SqOrder): Array<{ external_id: string; source_order_id: string; source_line_uid: string | null; quantity: number; amount_cents: number; refunded_at: Date }> {
  const at = new Date(o.closedAt ?? o.updatedAt ?? o.createdAt ?? 0);
  const out = [];
  for (const ret of o.returns ?? []) {
    if (!ret.sourceOrderId) continue;
    for (const rli of ret.returnLineItems ?? []) {
      const total = cents(rli.totalMoney) - cents(rli.totalTaxMoney);
      if (total <= 0) continue;
      out.push({ external_id: `${o.id}:${rli.uid ?? ""}`, source_order_id: ret.sourceOrderId, source_line_uid: rli.sourceLineItemUid ?? null,
        quantity: wholeQuantity(rli.quantity), amount_cents: total, refunded_at: at });
    }
  }
  return out;
}

export function mapCatalog(objects: SqCatalogObject[]): Array<{ external_id: string; name: string; category: string; current_price_cents: number | null; variation_ids: string[]; is_deleted: boolean }> {
  const categories = new Map(objects.filter((o) => o.type === "CATEGORY").map((o) => [o.id ?? "", o.categoryData?.name ?? "Other"]));
  return objects.filter((o) => o.type === "ITEM" && o.id && o.itemData).map((o) => {
    const variations = o.itemData!.variations ?? [];
    const catId = o.itemData!.categories?.[0]?.id ?? o.itemData!.categoryId ?? "";
    const price = variations[0]?.itemVariationData?.priceMoney;
    return {
      external_id: o.id!, name: (o.itemData!.name ?? "Unnamed item").slice(0, 200), category: categories.get(catId) ?? "Other",
      current_price_cents: price ? cents(price) : null, variation_ids: variations.map((v) => v.id ?? "").filter(Boolean),
      is_deleted: Boolean(o.isDeleted),
    };
  });
}

export function mapTimecard(t: SqTimecard) {
  if (!t.id || !t.teamMemberId || !t.locationId || !t.startAt || !t.endAt || t.status === "OPEN") return null;
  const start = new Date(t.startAt);
  const end = new Date(t.endAt);
  if (!(end > start)) return null;
  return { external_id: t.id, team_member_external_id: t.teamMemberId, location_external_id: t.locationId, start_at: start, end_at: end, hourly_wage_cents: cents(t.wage?.hourlyRate) };
}
