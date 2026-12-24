type RadarProps = { labels: string[]; values: number[] };
type BarProps = { items: Array<{ label: string; value: number }> };

export function RadarChart({ labels, values }: RadarProps) {
  const size = 360;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 120;
  const rings = [1, 2, 3, 4, 5];
  const points = values.map((value, index) => {
    const angle = (Math.PI * 2 * index) / values.length - Math.PI / 2;
    const r = (Math.max(0, Math.min(5, value)) / 5) * radius;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  });
  const polygon = points.map((p) => p.join(",")).join(" ");

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="chart" role="img" aria-label="Parameter radar chart">
      {rings.map((ring) => (
        <circle key={ring} cx={cx} cy={cy} r={(ring / 5) * radius} className="ring" />
      ))}
      {labels.map((label, index) => {
        const angle = (Math.PI * 2 * index) / labels.length - Math.PI / 2;
        const x = cx + (radius + 28) * Math.cos(angle);
        const y = cy + (radius + 28) * Math.sin(angle);
        return (
          <g key={label}>
            <line
              x1={cx}
              y1={cy}
              x2={cx + radius * Math.cos(angle)}
              y2={cy + radius * Math.sin(angle)}
              className="axis"
            />
            <text x={x} y={y} textAnchor="middle" className="chart-label">
              {label}
            </text>
          </g>
        );
      })}
      <polygon points={polygon} className="radar-fill" />
    </svg>
  );
}

export function BarChart({ items }: BarProps) {
  const max = 100;
  return (
    <div className="bars">
      {items.map((item) => (
        <div key={item.label} className="bar-row">
          <span>{item.label}</span>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(item.value / max) * 100}%` }} />
          </div>
          <strong>{item.value.toFixed(1)}</strong>
        </div>
      ))}
    </div>
  );
}

export function ScoreGauge({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="gauge">
      <svg viewBox="0 0 120 70">
        <path d="M10 60 A50 50 0 0 1 110 60" className="gauge-bg" />
        <path
          d="M10 60 A50 50 0 0 1 110 60"
          className="gauge-fg"
          style={{ strokeDasharray: `${(pct / 100) * 157} 157` }}
        />
      </svg>
      <div className="gauge-value">{value.toFixed(1)}</div>
    </div>
  );
}
