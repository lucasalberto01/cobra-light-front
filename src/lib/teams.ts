import type { TeamOccurrenceHistory, TeamPlace, TeamSummary } from '@shared/types';

/** Ordenação da lista de equipes (cliente). A API devolve todas as equipes do recorte; a ordem fica na interface. */
export type TeamSortKey = 'currentOccurrences' | 'currentAffected' | 'totalOccurrences';
export type TeamSortDir = 'desc' | 'asc';

export interface TeamSortOption {
  value: TeamSortKey;
  label: string;
  /** Rótulo curto do número em destaque no cartão da equipe. */
  unit: string;
}

export const TEAM_SORT_OPTIONS: TeamSortOption[] = [
  { value: 'currentOccurrences', label: 'Ocorrências agora', unit: 'ocorrências agora' },
  { value: 'currentAffected', label: 'Clientes sem energia agora', unit: 'clientes agora' },
  { value: 'totalOccurrences', label: 'Ocorrências no histórico', unit: 'no histórico' },
];

export function teamSortMeta(key: TeamSortKey): TeamSortOption {
  return TEAM_SORT_OPTIONS.find((option) => option.value === key) ?? TEAM_SORT_OPTIONS[0];
}

/** Equipes com ocorrência em deslocamento/execução (2), com alguma ocorrência ativa (1) e sem ocorrência aberta (0). */
export function teamPresenceRank(team: TeamSummary): number {
  if (team.fieldOccurrences > 0) return 2;
  return team.active ? 1 : 0;
}

/**
 * Equipes em deslocamento ou execução ficam sempre no topo, depois as demais ativas,
 * em qualquer métrica ou sentido. Dentro de cada grupo, ordena pela métrica escolhida;
 * empates seguem por mais ocorrências agora, mais histórico e código.
 */
export function sortTeams(teams: TeamSummary[], sortKey: TeamSortKey, sortDir: TeamSortDir): TeamSummary[] {
  const factor = sortDir === 'desc' ? -1 : 1;
  return [...teams].sort((a, b) => {
    const presence = teamPresenceRank(b) - teamPresenceRank(a);
    if (presence !== 0) return presence;
    const primary = (a[sortKey] - b[sortKey]) * factor;
    if (primary !== 0) return primary;
    return b.currentOccurrences - a.currentOccurrences || b.totalOccurrences - a.totalOccurrences || a.team.localeCompare(b.team);
  });
}

export type PlaceSortMode = 'occurrences' | 'recent';

/**
 * Bairros por onde a equipe passou: os que têm ocorrência em deslocamento/execução vêm primeiro,
 * depois os que têm alguma ocorrência ativa; então, mais ocorrências ou registro mais recente.
 */
export function sortTeamPlaces(places: TeamPlace[], mode: PlaceSortMode): TeamPlace[] {
  return [...places].sort((a, b) => {
    const presence = Number(b.fieldOccurrences > 0) - Number(a.fieldOccurrences > 0) || Number(b.currentOccurrences > 0) - Number(a.currentOccurrences > 0);
    if (presence !== 0) return presence;
    if (mode === 'recent') {
      return b.lastSeenAt.localeCompare(a.lastSeenAt) || b.occurrences - a.occurrences || a.neighborhood.localeCompare(b.neighborhood);
    }
    return (
      b.occurrences - a.occurrences ||
      b.currentOccurrences - a.currentOccurrences ||
      b.lastSeenAt.localeCompare(a.lastSeenAt) ||
      a.neighborhood.localeCompare(b.neighborhood)
    );
  });
}

/** Posição de uma ocorrência na lista da equipe: em deslocamento/execução, em preparação, outras ativas e, por último, o histórico. */
export function occurrenceRank(occ: Pick<TeamOccurrenceHistory, 'active' | 'situationKey'>): number {
  if (!occ.active) return 3;
  if (occ.situationKey === 'EM_DESLOCAMENTO' || occ.situationKey === 'EM_EXECUCAO') return 0;
  return occ.situationKey === 'EM_PREPARACAO' ? 1 : 2;
}

const CLOSED_SITUATIONS = new Set(['CONCLUIDA', 'ENCERRADA', 'NORMALIZADA']);

/**
 * Como mostrar a situação de uma ocorrência. A fonte da Light só publica estados abertos:
 * quando a ocorrência sai da lista ativa, a última situação gravada fica congelada no histórico.
 * Fora da lista, mostra "Finalizada" e guarda a última situação apenas como observação.
 */
export function occurrenceSituationDisplay(
  situation: string,
  active: boolean,
  label: (value: string) => string,
): { finalized: boolean; text: string; lastSituation: string | null; title: string } {
  const key = situation.toUpperCase().replace(/\s+/g, '_');
  const last = label(situation);
  if (active) return { finalized: false, text: last, lastSituation: null, title: last };
  if (CLOSED_SITUATIONS.has(key)) return { finalized: false, text: last, lastSituation: null, title: last };
  return {
    finalized: true,
    text: 'Finalizada',
    lastSituation: last,
    title: `Saiu da lista ativa da Light. Última situação registrada: ${last}.`,
  };
}

/** Ordem das ocorrências da equipe: as em campo primeiro, depois a última atuação, o impacto e o número. */
export function compareTeamOccurrences(a: TeamOccurrenceHistory, b: TeamOccurrenceHistory): number {
  return occurrenceRank(a) - occurrenceRank(b) || b.lastSeenAt.localeCompare(a.lastSeenAt) || b.affected - a.affected || a.number.localeCompare(b.number);
}

/** Colunas ordenáveis da tabela de ocorrências. */
export type OccurrenceSortKey = 'affected' | 'duration' | 'chi' | 'reported' | 'number' | 'situation' | 'type';

/** Sentido inicial ao escolher uma coluna: texto e tempo começam crescentes; impacto e grandeza, decrescentes. */
export function defaultOccurrenceSortDir(key: OccurrenceSortKey): 'asc' | 'desc' {
  return key === 'reported' || key === 'number' || key === 'situation' || key === 'type' ? 'asc' : 'desc';
}

/** Períodos oferecidos nos gráficos de equipes. */
export type TeamActivityRange = '24h' | '7d' | 'all';

export const TEAM_ACTIVITY_RANGE_OPTIONS: Array<{ value: TeamActivityRange; label: string; title: string }> = [
  { value: '24h', label: '24h', title: 'Últimas 24 horas' },
  { value: '7d', label: '7 dias', title: 'Últimos 7 dias' },
  { value: 'all', label: 'Tudo', title: 'Todo o histórico' },
];

export const TEAM_ACTIVITY_RANGE_LABEL: Record<TeamActivityRange, string> = {
  '24h': 'Últimas 24 horas',
  '7d': 'Últimos 7 dias',
  all: 'Todo o histórico',
};
