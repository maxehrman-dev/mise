// Money is always integer cents. These helpers never accept floats for money.

export type Cents = number;

export function assertCents(value: number, label = "amount"): Cents {
  if (!Number.isSafeInteger(value)) throw new Error(`${label} must be an integer number of cents, got ${value}`);
  return value;
}

/** Exact fraction of integers, used for unit costs such as 360 cents per 192 fl oz. */
export interface Ratio {
  num: number;
  den: number;
}

export function ratio(num: number, den: number): Ratio {
  if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den) || den === 0) {
    throw new Error(`ratio needs integers and a non-zero denominator, got ${num}/${den}`);
  }
  return den < 0 ? { num: -num, den: -den } : { num, den };
}

/** Round a ratio of cents to whole cents, half away from zero. Used once, at the final figure. */
export function roundRatio(r: Ratio): Cents {
  const sign = r.num < 0 ? -1 : 1;
  const n = Math.abs(r.num);
  const q = Math.floor(n / r.den);
  const rem = n - q * r.den;
  return sign * (rem * 2 >= r.den ? q + 1 : q);
}

const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0, minimumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "$1,240" for whole dollars, "$17.83" when cents matter. Sign handled by callers via formatSigned. */
export function formatMoney(cents: Cents, opts: { cents?: boolean } = {}): string {
  assertCents(cents);
  const showCents = opts.cents ?? cents % 100 !== 0;
  return (showCents ? exact : whole).format(cents / 100);
}

/** "+$120" or "−$184". Gain and loss always carry a sign so meaning never depends on color. */
export function formatSigned(cents: Cents, opts: { cents?: boolean } = {}): string {
  const body = formatMoney(Math.abs(cents), opts);
  if (cents > 0) return `+${body}`;
  if (cents < 0) return `−${body}`;
  return body;
}

export type Period = "last 7 days" | "a week" | "this month" | "since September" | string;

/** Every number on screen carries its unit and its period: "$1,240 lost, last 7 days". */
export function moneyWithPeriod(cents: Cents, period: Period, verb?: "lost" | "recovered" | "in sales"): string {
  return [formatMoney(cents), verb, period ? (verb ? `, ${period}` : period) : ""].filter(Boolean).join(verb ? " " : " ").replace(" ,", ",");
}

export function formatPercent(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function sum(values: Iterable<number>): number {
  let t = 0;
  for (const v of values) t += v;
  return t;
}

/** Whole dollars for headline figures ("$619"). Exact cents stay on detail screens. */
export function formatWhole(cents: Cents): string {
  return formatMoney(Math.round(cents / 100) * 100, { cents: false });
}
