// BarChart — lightweight horizontal bar chart built with Tailwind (no external
// chart library). Each bar's width is proportional to its value relative to the
// chart's scale. Intended for small, self-contained dashboards.
interface Bar {
  label: string;
  value: number;
  // Optional custom text to show next to the bar (e.g. "3/5").
  valueLabel?: string;
  // Optional CSS color for the fill; defaults to the foreground token.
  color?: string;
}

export function BarChart({ bars, max }: { bars: Bar[]; max?: number }) {
  const scale = max ?? Math.max(...bars.map((b) => b.value), 1);
  if (bars.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhuma informação disponível.</p>;
  }
  return (
    <div className="space-y-3">
      {bars.map((b) => {
        const pct = scale > 0 ? Math.min(100, (b.value / scale) * 100) : 0;
        return (
          <div key={b.label} className="flex items-center gap-3">
            <div className="w-14 shrink-0 text-sm text-muted-foreground">{b.label}</div>
            <div className="flex-1 overflow-hidden rounded-md bg-muted">
              <div
                className="h-8 rounded-md"
                style={{ width: `${pct}%`, backgroundColor: b.color ?? "var(--foreground)" }}
              />
            </div>
            <div className="w-10 shrink-0 text-right text-sm">{b.valueLabel ?? b.value}</div>
          </div>
        );
      })}
    </div>
  );
}

export default BarChart;
