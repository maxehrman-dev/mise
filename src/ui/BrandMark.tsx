/**
 * Mise mark: an M drawn as a trend line. The last stroke keeps rising past the
 * M into an arrow, the week ahead. 46 by 32, so `size` is its height.
 * Inherits color from .brand-mark.
 */
const MARK_PATHS = {
  m: "M3 29 L15.5 8.6 L24.5 22.7 L36.7 8.1 L41 29",
  shaft: "M36.7 8.1 L39.3 5",
  head: "M41.84 1.95 L36.34 3.22 L41.56 7.58 Z",
};

export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="brand-mark" height={size} width={Math.round((size * 46) / 32)} viewBox="0 0 46 32" aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d={MARK_PATHS.m} />
      <path d={MARK_PATHS.shaft} />
      <path d={MARK_PATHS.head} fill="currentColor" strokeWidth="1" />
    </svg>
  );
}
