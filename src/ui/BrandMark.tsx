/**
 * Mise mark: an even M drawn as a trend line. The last rise keeps going past
 * the right peak into an arrow, the week ahead. 42 by 32, so `size` is its
 * height. Inherits color from .brand-mark.
 */
const M = "M5 29 L13 8 L21 22 L29 8 L37 29";
const SHAFT = "M29 8 L30.98 4.53";
const HEAD = "M32.87 1.23 L33.38 6.59 L28 3.51 Z";

export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="brand-mark" height={size} width={Math.round((size * 42) / 32)} viewBox="0 0 42 32" aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d={M} />
      <path d={SHAFT} />
      <path d={HEAD} fill="currentColor" strokeWidth="1" />
    </svg>
  );
}
