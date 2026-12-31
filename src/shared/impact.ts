export type ImpactLevel = 'normal' | 'attention' | 'high' | 'critical' | 'extreme';

export interface ImpactThresholds {
  /** A partir de quantos clientes sem energia a região entra em atenção. */
  attention: number;
  high: number;
  critical: number;
  extreme: number;
}

export const DEFAULT_THRESHOLDS: ImpactThresholds = {
  attention: 1,
  high: 25,
  critical: 100,
  extreme: 500,
};

export const IMPACT_LEVELS: ImpactLevel[] = ['normal', 'attention', 'high', 'critical', 'extreme'];

export const IMPACT_META: Record<ImpactLevel, { label: string; color: string; short: string }> = {
  normal: { label: 'Normal', short: 'Normal', color: '#2DBE9A' },
  attention: { label: 'Atenção', short: 'Atenção', color: '#E8C547' },
  high: { label: 'Elevado', short: 'Elevado', color: '#F59B4B' },
  critical: { label: 'Crítico', short: 'Crítico', color: '#F0645A' },
  extreme: { label: 'Extremo', short: 'Extremo', color: '#B685F5' },
};

export function impactFor(affected: number, thresholds: ImpactThresholds = DEFAULT_THRESHOLDS): ImpactLevel {
  const value = Number(affected) || 0;
  if (value <= 0) return 'normal';
  if (value >= thresholds.extreme) return 'extreme';
  if (value >= thresholds.critical) return 'critical';
  if (value >= thresholds.high) return 'high';
  if (value >= thresholds.attention) return 'attention';
  return 'normal';
}

export function validateThresholds(value: unknown): ImpactThresholds | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const nums = ['attention', 'high', 'critical', 'extreme'].map((key) => Number(raw[key]));
  if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 1_000_000)) return null;
  const [attention, high, critical, extreme] = nums;
  if (!(attention <= high && high <= critical && critical <= extreme)) return null;
  return { attention, high, critical, extreme };
}

/** Escala sequencial para métricas alternativas do mapa (além do modo impacto). */
export type MapMetric = 'impact' | 'affected' | 'occurrences' | 'chi' | 'teams' | 'duration';

export const MAP_METRICS: Array<{ id: MapMetric; label: string; unit: string }> = [
  { id: 'impact', label: 'Impacto', unit: 'clientes sem energia' },
  { id: 'occurrences', label: 'Ocorrências', unit: 'ocorrências' },
  { id: 'chi', label: 'CHI', unit: 'índice CHI' },
  { id: 'teams', label: 'Equipes', unit: 'equipes' },
  { id: 'duration', label: 'Duração', unit: 'horas' },
];
