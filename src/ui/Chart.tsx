"use client";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ChartSpec } from "@/findings/types";

// Recharts restyled to the tokens (dataviz skill): thin marks, the series the
// story is about in slate, comparison in the border tone, hairline grid, one
// axis, tooltip as a convenience only (every value is also in the table below).

const fmt = (unit: ChartSpec["unit"]) => (v: number) =>
  unit === "cents" ? `$${Math.round(v / 100).toLocaleString("en-US")}` : unit === "cents_per_unit" ? `${v.toFixed(1)}¢` : String(v);

export function Chart({ spec }: { spec: ChartSpec }) {
  const f = fmt(spec.unit);
  const axis = { stroke: "var(--border)", tick: { fill: "var(--muted)", fontSize: "var(--text-sm)" }, tickLine: false };
  const tooltip = (
    <Tooltip
      cursor={{ fill: "var(--linen)" }}
      formatter={(v, name) => [f(Number(v)), spec.series.find((s) => s.key === String(name))?.label ?? String(name)]}
      contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: "var(--text-sm)" }}
      labelStyle={{ color: "var(--muted)" }}
      itemStyle={{ color: "var(--ink)" }}
    />
  );
  const highlight = new Set(spec.highlight ?? []);
  return (
    <figure className="stack figure-reset">
      <figcaption className="spread">
        <span className="strong">{spec.title}</span>
        {spec.series.length > 1 ? (
          <ul className="legend">
            {spec.series.map((s) => <li key={s.key}><span className={`swatch swatch-${s.role}`} aria-hidden="true" />{s.label}</li>)}
          </ul>
        ) : null}
      </figcaption>
      <div className="chart" role="img" aria-label={`${spec.title}. The table below lists every value.`}>
        <ResponsiveContainer width="100%" height="100%">
          {spec.kind === "line" ? (
            <LineChart data={spec.points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey={spec.x} {...axis} minTickGap={24} />
              <YAxis {...axis} axisLine={false} tickFormatter={f} width={56} domain={["auto", "auto"]} />
              {tooltip}
              {spec.series.map((s) => (
                <Line key={s.key} type="stepAfter" dataKey={s.key} stroke={s.role === "primary" ? "var(--slate)" : "var(--border)"} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
              ))}
            </LineChart>
          ) : (
            <BarChart data={spec.points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }} barGap={2} barCategoryGap="24%">
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey={spec.x} {...axis} interval="preserveStartEnd" />
              <YAxis {...axis} axisLine={false} tickFormatter={f} width={56} allowDecimals={false} />
              {tooltip}
              {spec.series.map((s) => (
                <Bar key={s.key} dataKey={s.key} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}
                  fill={s.role === "primary" ? "var(--slate)" : "var(--border)"}>
                  {s.role === "primary" && highlight.size
                    ? spec.points.map((p, i) => <Cell key={i} fill={highlight.has(String(p[spec.x])) ? "var(--loss)" : "var(--slate)"} />)
                    : null}
                </Bar>
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
