/** Helpers do filtro de período do Histórico. Datas são sempre tratadas em horário de Brasília (UTC-3). */

export type PresetRange = '1h' | '6h' | '12h' | '24h' | '7d' | '30d' | 'all';
export type HistoryRange = PresetRange | 'custom';

export interface CustomWindow {
  /** Início em ISO 8601 (UTC). */
  start: string;
  /** Fim em ISO 8601 (UTC). */
  end: string;
}

export const HISTORY_RANGE_OPTIONS: Array<{ value: PresetRange; label: string; title: string }> = [
  { value: '1h', label: '1h', title: 'Última 1 hora' },
  { value: '6h', label: '6h', title: 'Últimas 6 horas' },
  { value: '12h', label: '12h', title: 'Últimas 12 horas' },
  { value: '24h', label: '24h', title: 'Últimas 24 horas' },
  { value: '7d', label: '7d', title: 'Últimos 7 dias' },
  { value: '30d', label: '30d', title: 'Últimos 30 dias' },
  { value: 'all', label: 'Tudo', title: 'Todo o histórico' },
];

export const HISTORY_RANGE_LABEL: Record<HistoryRange, string> = {
  '1h': 'Última 1 hora',
  '6h': 'Últimas 6 horas',
  '12h': 'Últimas 12 horas',
  '24h': 'Últimas 24 horas',
  '7d': 'Últimos 7 dias',
  '30d': 'Últimos 30 dias',
  all: 'Todo o histórico',
  custom: 'Período personalizado',
};

const BRT_OFFSET = '-03:00';
const BRT_TIME_ZONE = 'America/Sao_Paulo';

/** Converte um instante ISO para o valor de um input datetime-local no horário de Brasília. */
export function toBrtInputValue(iso: string | null | undefined): string {
  const ms = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BRT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** Interpreta o valor de um input datetime-local como horário de Brasília e devolve ISO em UTC. */
export function brtInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}:00${BRT_OFFSET}`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** Valida o período personalizado (entradas no horário de Brasília). */
export function buildCustomWindow(startInput: string, endInput: string): { window: CustomWindow | null; error: string | null } {
  if (!startInput || !endInput) return { window: null, error: 'Informe a data e hora de início e de fim.' };
  const start = brtInputToIso(startInput);
  const end = brtInputToIso(endInput);
  if (!start || !end) return { window: null, error: 'Data inválida. Use o formato dia/mês/ano e hora.' };
  if (Date.parse(start) > Date.parse(end)) return { window: null, error: 'A data inicial precisa ser anterior à data final.' };
  return { window: { start, end }, error: null };
}

/** Só usa rótulos dd/MM no eixo quando a janela de dados realmente passa de 24 horas. */
export function isLongWindow(firstIso: string | null | undefined, lastIso: string | null | undefined): boolean {
  const first = firstIso ? Date.parse(firstIso) : NaN;
  const last = lastIso ? Date.parse(lastIso) : NaN;
  return Number.isFinite(first) && Number.isFinite(last) && last - first > 24 * 3600 * 1000;
}
