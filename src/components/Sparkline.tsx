import { useId, useMemo } from 'react';

interface SparklineProps {
  values: number[];
  color?: string;
  height?: number;
  showDot?: boolean;
  ariaLabel?: string;
}

/** Mini gráfico SVG leve para os cartões de KPI (sem dependências). */
export function Sparkline({ values, color = '#e06a12', height = 34, showDot = true, ariaLabel }: SparklineProps) {
  const rawId = useId();
  const gradientId = `spark-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const model = useMemo(() => {
    const data = values.filter((v) => Number.isFinite(v));
    const width = 100;
    const h = 34;
    const padY = 4;
    if (data.length === 0) return { line: '', area: '', last: null as null | { x: number; y: number } };
    if (data.length === 1) {
      const y = h / 2;
      return { line: `M0 ${y} L${width} ${y}`, area: `M0 ${h} L0 ${y} L${width} ${y} L${width} ${h} Z`, last: { x: width, y } };
    }
    const min = Math.min(...data);
    const max = Math.max(...data);
    const span = max - min || 1;
    const points = data.map((v, i) => ({
      x: (i / (data.length - 1)) * width,
      y: max === min ? h / 2 : padY + (1 - (v - min) / span) * (h - padY * 2),
    }));
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
    const area = `${line} L${width} ${h} L0 ${h} Z`;
    return { line, area, last: points[points.length - 1] };
  }, [values]);

  return (
    <svg
      className="sparkline"
      viewBox="0 0 100 34"
      preserveAspectRatio="none"
      style={{ height }}
      role="img"
      aria-label={ariaLabel ?? 'Tendência recente'}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.24" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {model.area ? <path d={model.area} fill={`url(#${gradientId})`} /> : null}
      {model.line ? (
        <path d={model.line} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      ) : null}
      {showDot && model.last ? (
        <circle cx={model.last.x} cy={model.last.y} r="2.1" fill={color} stroke="#ffffff" strokeWidth="0.9" vectorEffect="non-scaling-stroke" />
      ) : null}
    </svg>
  );
}
