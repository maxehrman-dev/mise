/**
 * Progress ring, in the spirit of Apple's activity rings but in the Mise palette:
 * one ring, one meaning. `value` is 0..1. A dashed track means "no data source".
 */
export function Ring({ value, size = 28, stroke = 3, tone = "ink", dashed = false, label, children }: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: "ink" | "muted" | "linen";
  dashed?: boolean;
  label?: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className={`ring ring-${tone}`} style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeDasharray={dashed ? `${stroke} ${stroke + 1}` : undefined} />
        {v > 0 ? (
          <circle className="ring-value" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeLinecap="round"
            strokeDasharray={`${c * v} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        ) : null}
      </svg>
      {children ? <span className="ring-center">{children}</span> : null}
    </span>
  );
}
