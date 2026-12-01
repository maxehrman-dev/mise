/** Mise mark: three bars lined up, everything in its place. Inherits color from .brand-mark. */
export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <rect x="8" y="9" width="16" height="3" rx="1.5" fill="var(--linen)" />
      <rect x="8" y="14.5" width="11" height="3" rx="1.5" fill="var(--linen)" />
      <rect x="8" y="20" width="13" height="3" rx="1.5" fill="var(--linen)" />
    </svg>
  );
}
