import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';

interface ChartProps {
  option: EChartsOption;
  height?: number | string;
  className?: string;
  /** Eventos ECharts, ex.: { click: (params) => ... } */
  onEvents?: Record<string, (params: any) => void>;
  ariaLabel?: string;
}

/** Wrapper fino do ECharts com resize automático e tema escuro. */
export function Chart({ option, height = 280, className, onEvents, ariaLabel }: ChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const eventsRef = useRef(onEvents);
  eventsRef.current = onEvents;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;

    const bound: Record<string, (params: any) => void> = {};
    for (const name of Object.keys(eventsRef.current ?? {})) {
      bound[name] = (params: any) => eventsRef.current?.[name]?.(params);
      chart.on(name, bound[name]);
    }

    const observer = new ResizeObserver(() => {
      chart.resize();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option]);

  useEffect(() => {
    chartRef.current?.resize();
  }, [height]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ width: '100%', height: typeof height === 'number' ? `${height}px` : height }}
      role="img"
      aria-label={ariaLabel ?? 'Gráfico'}
    />
  );
}

export const CHART_FONT = "Inter Variable, Inter, system-ui, sans-serif";

export const CHART_COLORS = {
  brand: '#c5f24d',
  brandSoft: 'rgba(197, 242, 77, 0.16)',
  teal: '#2dbe9a',
  green: '#3ddc97',
  blue: '#63b3ed',
  amber: '#e8c547',
  orange: '#f59b4b',
  red: '#f0645a',
  purple: '#b685f5',
  muted: '#7f90a6',
  grid: 'rgba(143, 160, 181, 0.1)',
  axis: '#6e8096',
  text: '#c9d5e3',
};

export function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function areaGradient(hex: string, topAlpha = 0.26): Record<string, unknown> {
  return {
    type: 'linear',
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: withAlpha(hex, topAlpha) },
      { offset: 1, color: withAlpha(hex, 0) },
    ],
  };
}

export const TOOLTIP_BASE = {
  backgroundColor: 'rgba(12, 19, 29, 0.96)',
  borderColor: '#2a3a4f',
  borderWidth: 1,
  padding: [10, 12] as [number, number],
  textStyle: { color: '#e8eff7', fontSize: 12, fontFamily: CHART_FONT },
  extraCssText: 'border-radius: 10px; box-shadow: 0 14px 40px rgba(0,0,0,.45); backdrop-filter: blur(8px);',
  confine: true,
};

export const AXIS_LABEL_BASE = {
  color: CHART_COLORS.axis,
  fontSize: 11,
  fontFamily: CHART_FONT,
};

export const VALUE_AXIS_BASE = {
  type: 'value' as const,
  axisLine: { show: false },
  axisTick: { show: false },
  axisLabel: { ...AXIS_LABEL_BASE, margin: 10 },
  splitLine: { lineStyle: { color: CHART_COLORS.grid, type: 'dashed' as const } },
};

export const TIME_AXIS_BASE = {
  type: 'time' as const,
  axisLine: { lineStyle: { color: 'rgba(143,160,181,0.16)' } },
  axisTick: { show: false },
  axisLabel: { ...AXIS_LABEL_BASE, hideOverlap: true, margin: 12 },
  splitLine: { show: false },
};
