/**
 * Mise mark: an even M drawn as a trend line, then the forecast. The M (what
 * already happened) is solid; the arrow past the right peak (the week ahead)
 * is lighter, the way charts draw a projection. `size` is its height.
 * Inherits color from .brand-mark.
 */
const W = 33.6;
const H = 29;
const M = "M1.8 27.2 L9.3 11.2 L16.8 22.2 L24.3 11.2 L31.8 27.2";
const SHAFT = "M24.3 11.2 L28.86 4.5";
const HEAD = "M31.12 1.2 L31.17 6.8 L25.88 3.2 Z";

export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="brand-mark" height={size} width={Math.round((size * W) / H)} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d={M} />
      <g opacity="0.55">
        <path d={SHAFT} strokeLinecap="butt" />
        <path d={HEAD} fill="currentColor" strokeWidth="1" />
      </g>
    </svg>
  );
}
