import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import clsx from 'clsx';
import { IMPACT_META, type ImpactLevel } from '@shared/impact';
import { situationLabel, occurrenceTypeLabel } from '@shared/normalize';
import { formatDeltaValue, toneForDelta, type DeltaFormat } from '@/lib/format';
import { occurrenceSituationDisplay } from '@/lib/teams';

interface DeltaChipProps {
  value: number | null | undefined;
  format?: DeltaFormat;
  higherIsBetter?: boolean;
  tone?: 'positive' | 'negative' | 'neutral';
  size?: 'sm' | 'md' | 'lg';
  zeroLabel?: string;
  title?: string;
}

export function DeltaChip({ value, format = 'int', higherIsBetter = true, tone, size = 'md', zeroLabel, title }: DeltaChipProps) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return <span className={clsx('delta-chip', `delta-${size}`, 'delta-neutral')} title="Sem base de comparação"><Minus size={12} />—</span>;
  }
  const n = Number(value);
  const effectiveTone = tone ?? toneForDelta(n, higherIsBetter);
  const isZero = Math.abs(n) < 1e-9;
  const display = isZero ? (zeroLabel ?? '0') : formatDeltaValue(n, format);
  const Icon = isZero ? Minus : n > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={clsx('delta-chip', `delta-${size}`, `delta-${effectiveTone}`)} title={title ?? `${n > 0 ? 'Aumento' : n < 0 ? 'Redução' : 'Estável'} em relação à base`}>
      <Icon size={size === 'lg' ? 15 : 12} strokeWidth={2.4} />
      {display}
    </span>
  );
}

export function ImpactBadge({ impact, compact = false }: { impact: ImpactLevel; compact?: boolean }) {
  const meta = IMPACT_META[impact] ?? IMPACT_META.normal;
  return (
    <span className={clsx('impact-badge', `impact-badge-${impact}`, compact && 'impact-badge-compact')}>
      <i aria-hidden="true" />
      {compact ? meta.short : meta.label}
    </span>
  );
}

const SITUATION_CLASS: Record<string, string> = {
  EM_PREPARACAO: 'sit-preparacao',
  EM_DESLOCAMENTO: 'sit-deslocamento',
  EM_EXECUCAO: 'sit-execucao',
  CONCLUIDA: 'sit-concluida',
  ENCERRADA: 'sit-concluida',
  NORMALIZADA: 'sit-concluida',
};

export function SituationBadge({ situation, label }: { situation: string; label?: string }) {
  const key = situation.toUpperCase().replace(/\s+/g, '_');
  return (
    <span className={clsx('situation-badge', SITUATION_CLASS[key] ?? 'sit-outro')}>
      <i aria-hidden="true" />
      {label ?? situationLabel(situation)}
    </span>
  );
}

/**
 * Situação de uma ocorrência considerando se ela ainda está na lista ativa:
 * fora da lista, aparece como Finalizada (veja occurrenceSituationDisplay).
 */
export function OccurrenceSituationBadge({ situation, active }: { situation: string; active: boolean }) {
  const display = occurrenceSituationDisplay(situation, active, situationLabel);
  if (!display.finalized) return <SituationBadge situation={situation} />;
  return (
    <span className="situation-badge sit-concluida" title={display.title}>
      <i aria-hidden="true" />
      {display.text}
    </span>
  );
}

export function TypeBadge({ type }: { type: string }) {
  return <span className={clsx('type-badge', type === 'PROGRAMADA' ? 'type-programada' : 'type-nao-programada')}>{occurrenceTypeLabel(type)}</span>;
}

export function OfficialStatus({ status }: { status: string }) {
  const normal = status.toLowerCase() === 'normal';
  return (
    <span className={clsx('official-status', normal ? 'official-normal' : 'official-alert')}>
      <i aria-hidden="true" />
      {status}
    </span>
  );
}
