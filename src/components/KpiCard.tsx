import type { CSSProperties, ReactNode } from 'react';
import { Info } from 'lucide-react';
import { DeltaChip } from './Badges';
import { Sparkline } from './Sparkline';
import type { DeltaFormat } from '@/lib/format';

interface KpiCardProps {
  label: string;
  value: string;
  unit?: string;
  icon: ReactNode;
  accent: string;
  delta?: number | null;
  deltaFormat?: DeltaFormat;
  higherIsBetter?: boolean;
  deltaLabel?: string;
  sparkValues?: number[];
  hint?: string;
  footer?: ReactNode;
  loading?: boolean;
}

export function KpiCard({
  label,
  value,
  unit,
  icon,
  accent,
  delta,
  deltaFormat = 'int',
  higherIsBetter = true,
  deltaLabel = 'vs. coleta anterior',
  sparkValues,
  hint,
  footer,
  loading,
}: KpiCardProps) {
  return (
    <article className="kpi-card" style={{ '--accent': accent } as CSSProperties}>
      <div className="kpi-head">
        <span className="kpi-icon">{icon}</span>
        <span className="kpi-label">{label}</span>
        {hint ? (
          <span className="kpi-hint" title={hint}>
            <Info size={13} />
          </span>
        ) : null}
      </div>
      {loading ? (
        <div className="skeleton skeleton-kpi" />
      ) : (
        <>
          <div className="kpi-value-row">
            <span className="kpi-value">{value}</span>
            {unit ? <span className="kpi-unit">{unit}</span> : null}
          </div>
          <div className="kpi-bottom">
            <div className="kpi-delta-block">
              {delta === null ? (
                <span className="kpi-no-baseline">sem base anterior</span>
              ) : delta !== undefined ? (
                <DeltaChip value={delta} format={deltaFormat} higherIsBetter={higherIsBetter} tone={delta === 0 ? 'neutral' : undefined} />
              ) : null}
              <span className="kpi-delta-label">{deltaLabel}</span>
            </div>
            {sparkValues ? <Sparkline values={sparkValues} color={accent} height={34} /> : null}
          </div>
          {footer ? <div className="kpi-footer">{footer}</div> : null}
        </>
      )}
      <span className="kpi-glow" aria-hidden="true" />
    </article>
  );
}
