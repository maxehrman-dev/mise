// Exact rational arithmetic on bigint for money math. Round once, at the end.
export interface Q { n: bigint; d: bigint }

const abs = (x: bigint) => (x < 0n ? -x : x);
function gcd(a: bigint, b: bigint): bigint { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a || 1n; }

export function q(n: bigint | number, d: bigint | number = 1n): Q {
  let N = BigInt(n), D = BigInt(d);
  if (D === 0n) throw new Error("division by zero");
  if (D < 0n) { N = -N; D = -D; }
  const g = gcd(N, D);
  return { n: N / g, d: D / g };
}
export const add = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Q, b: Q) => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
export const div = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
export const cmp = (a: Q, b: Q) => { const x = a.n * b.d - b.n * a.d; return x === 0n ? 0 : x > 0n ? 1 : -1; };
export const sumQ = (xs: Q[]) => xs.reduce(add, q(0));
export const toNumber = (a: Q) => Number(a.n) / Number(a.d);

/** Round to an integer, half away from zero. */
export function round(a: Q): number {
  const s = a.n < 0n ? -1n : 1n;
  const n = abs(a.n);
  let r = n / a.d;
  if ((n % a.d) * 2n >= a.d) r += 1n;
  const v = Number(s * r);
  if (!Number.isSafeInteger(v)) throw new Error("rounded value out of range");
  return v;
}
