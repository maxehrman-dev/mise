// Unit handling for invoices and recipes. Quantities are integers in thousandths
// ("milli") so 2.5 lb is 2500. Conversions are exact ratios to a base unit per
// dimension: fluid ounces for volume, ounces for weight, each for count.
// Volume never converts to weight.

export type Dimension = "volume" | "weight" | "count";
export type Unit =
  | "each" | "case" | "dozen"
  | "fl_oz" | "cup" | "pint" | "quart" | "half_gallon" | "gallon" | "ml" | "liter"
  | "oz" | "lb" | "g" | "kg";

interface UnitDef { dim: Dimension; num: bigint; den: bigint } // base units per 1 unit = num/den

const DEFS: Record<Exclude<Unit, "case">, UnitDef> = {
  each: { dim: "count", num: 1n, den: 1n },
  dozen: { dim: "count", num: 12n, den: 1n },
  fl_oz: { dim: "volume", num: 1n, den: 1n },
  cup: { dim: "volume", num: 8n, den: 1n },
  pint: { dim: "volume", num: 16n, den: 1n },
  quart: { dim: "volume", num: 32n, den: 1n },
  half_gallon: { dim: "volume", num: 64n, den: 1n },
  gallon: { dim: "volume", num: 128n, den: 1n },
  ml: { dim: "volume", num: 33814n, den: 1_000_000n },
  liter: { dim: "volume", num: 33814n, den: 1000n },
  oz: { dim: "weight", num: 1n, den: 1n },
  lb: { dim: "weight", num: 16n, den: 1n },
  g: { dim: "weight", num: 10000n, den: 283495n },
  kg: { dim: "weight", num: 10_000_000n, den: 283495n },
};

const ALIASES: Record<string, Unit> = {
  each: "each", ea: "each", unit: "each", units: "each", pc: "each", pcs: "each", piece: "each",
  case: "case", cs: "case", cases: "case", box: "case", ctn: "case", carton: "case", pack: "case",
  dozen: "dozen", dz: "dozen", doz: "dozen",
  "fl oz": "fl_oz", "fl. oz": "fl_oz", floz: "fl_oz", fl_oz: "fl_oz", "fluid ounce": "fl_oz",
  cup: "cup", cups: "cup", pint: "pint", pt: "pint", quart: "quart", qt: "quart", qts: "quart",
  "half gallon": "half_gallon", "1/2 gal": "half_gallon", half_gallon: "half_gallon",
  gallon: "gallon", gal: "gallon", gals: "gallon", gallons: "gallon",
  ml: "ml", milliliter: "ml", l: "liter", liter: "liter", litre: "liter", lt: "liter",
  oz: "oz", ounce: "oz", ounces: "oz", lb: "lb", lbs: "lb", pound: "lb", pounds: "lb",
  g: "g", gram: "g", grams: "g", kg: "kg", kilo: "kg", kilogram: "kg",
};

export function normalizeUnit(raw: string | undefined | null): Unit | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "");
  return ALIASES[key] ?? null;
}

export function dimensionOf(unit: Unit): Dimension | null {
  return unit === "case" ? null : DEFS[unit].dim;
}

/** Exact ratio (bigint) of base units contained in an amount expressed in milli-units. */
export interface BigRatio { num: bigint; den: bigint }

export function toBase(milli: bigint, unit: Exclude<Unit, "case">): BigRatio {
  const d = DEFS[unit];
  return { num: milli * d.num, den: 1000n * d.den };
}

/**
 * Total base units on an invoice line: quantity x pack_count x pack_size, in the pack unit.
 * "2 cases of 6 x 32 fl oz" = quantity 2 case, pack_count 6, pack_size 32, pack_unit fl_oz.
 * Returns null when the pack unit is missing or the line is in cases with no pack size.
 */
export function lineBaseUnits(line: {
  quantity_milli: number; unit: string; pack_count: number; pack_size_milli: number; pack_unit: string;
}): { dim: Dimension; amount: BigRatio } | null {
  const unit = normalizeUnit(line.unit);
  if (!unit) return null;
  if (unit !== "case") {
    // Sold by the unit itself: 3 gallon, 12 each.
    return { dim: DEFS[unit].dim, amount: toBase(BigInt(line.quantity_milli), unit) };
  }
  const packUnit = normalizeUnit(line.pack_unit);
  if (!packUnit || packUnit === "case") return null;
  const perCase = toBase(BigInt(line.pack_size_milli) * BigInt(line.pack_count), packUnit);
  return {
    dim: DEFS[packUnit].dim,
    amount: { num: perCase.num * BigInt(line.quantity_milli), den: perCase.den * 1000n },
  };
}

/** Usage per menu item (e.g. 12 fl oz) to base units, or null if it cannot convert to dim. */
export function usageBase(usageMilli: number, usageUnit: string, dim: Dimension): BigRatio | null {
  const u = normalizeUnit(usageUnit);
  if (!u || u === "case" || DEFS[u].dim !== dim) return null;
  return toBase(BigInt(usageMilli), u);
}

/** Parse "2.5" or "1,200" into milli-units without floating point. */
export function parseMilli(raw: string): bigint | null {
  const s = raw.trim().replace(/,/g, "");
  const m = s.match(/^(\d+)(?:\.(\d{1,3}))?$/);
  if (!m) return null;
  return BigInt(m[1]!) * 1000n + BigInt((m[2] ?? "").padEnd(3, "0"));
}

/** Parse "$1,234.56", "1234.5", "(12.00)" into integer cents without floating point. */
export function parseCents(raw: string): bigint | null {
  let s = raw.trim().replace(/[$,\s]/g, "");
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.startsWith("-")) { neg = true; s = s.slice(1); }
  const m = s.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  const v = BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0"));
  return neg ? -v : v;
}
