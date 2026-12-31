import { describe, expect, it } from 'vitest';
import type { TeamPlace, TeamSummary } from '../src/shared/types';
import { sortTeamPlaces, sortTeams, teamSortMeta, TEAM_SORT_OPTIONS } from '../src/lib/teams';

function team(partial: Partial<TeamSummary> & { team: string }): TeamSummary {
  return {
    active: true,
    currentOccurrences: 1,
    currentAffected: 10,
    currentRegions: 1,
    totalOccurrences: 1,
    placesCount: 1,
    municipalitiesCount: 1,
    avgDurationHours: 1,
    firstSeenAt: '2026-12-31T17:00:00.000Z',
    lastSeenAt: '2026-12-31T17:00:00.000Z',
    ...partial,
  };
}

function place(partial: Partial<TeamPlace> & { neighborhood: string }): TeamPlace {
  return {
    regionKey: `RIO DE JANEIRO|${partial.neighborhood}`,
    municipalityKey: 'RIO DE JANEIRO',
    municipality: 'RIO DE JANEIRO',
    occurrences: 1,
    currentOccurrences: 0,
    affectedSum: 10,
    avgChi: 10,
    avgDurationHours: 1,
    firstSeenAt: '2026-12-31T17:00:00.000Z',
    lastSeenAt: '2026-12-31T17:00:00.000Z',
    ...partial,
  };
}

const teams = [
  team({ team: 'V00300', active: false, currentOccurrences: 0, currentAffected: 0, totalOccurrences: 26, lastSeenAt: '2026-12-31T19:00:00.000Z' }),
  team({ team: 'V00251', currentOccurrences: 7, currentAffected: 129, totalOccurrences: 7 }),
  team({ team: 'V03836', currentOccurrences: 7, currentAffected: 8, totalOccurrences: 8 }),
  team({ team: 'V42161', currentOccurrences: 3, currentAffected: 552, totalOccurrences: 5 }),
  team({ team: 'V01000', active: false, currentOccurrences: 0, currentAffected: 0, totalOccurrences: 12 }),
];

describe('ordenação de equipes', () => {
  it('ordena por ocorrências agora, clientes agora e ocorrências no histórico', () => {
    expect(sortTeams(teams, 'currentOccurrences', 'desc').map((t) => t.team)).toEqual(['V03836', 'V00251', 'V42161', 'V00300', 'V01000']);
    expect(sortTeams(teams, 'currentAffected', 'desc').map((t) => t.team)).toEqual(['V42161', 'V00251', 'V03836', 'V00300', 'V01000']);
    expect(sortTeams(teams, 'totalOccurrences', 'desc').map((t) => t.team)).toEqual(['V03836', 'V00251', 'V42161', 'V00300', 'V01000']);
  });

  it('mantém equipes em campo sempre no topo, mesmo com ordem crescente', () => {
    expect(sortTeams(teams, 'totalOccurrences', 'asc').map((t) => t.team)).toEqual(['V42161', 'V00251', 'V03836', 'V01000', 'V00300']);
    expect(sortTeams(teams, 'currentAffected', 'asc').map((t) => t.team)).toEqual(['V03836', 'V00251', 'V42161', 'V00300', 'V01000']);
  });

  it('inverte o sentido da métrica dentro de cada grupo e desempata pelas ocorrências agora e código', () => {
    // Empate em 7 ocorrências agora: V03836 (8 no histórico) antes de V00251 (7 no histórico).
    expect(sortTeams(teams, 'currentOccurrences', 'desc').slice(0, 2).map((t) => t.team)).toEqual(['V03836', 'V00251']);
  });

  it('não altera a lista original e expõe rótulos para a interface', () => {
    const original = teams.map((t) => t.team);
    const sorted = sortTeams(teams, 'totalOccurrences', 'asc');
    expect(teams.map((t) => t.team)).toEqual(original);
    expect(sorted).not.toBe(teams);
    expect(TEAM_SORT_OPTIONS.map((o) => o.value)).toEqual(['currentOccurrences', 'currentAffected', 'totalOccurrences']);
    expect(teamSortMeta('currentAffected').label).toBe('Clientes sem energia agora');
    expect(teamSortMeta('totalOccurrences').unit).toBe('no histórico');
  });
});

describe('ordenação de bairros por onde a equipe passou', () => {
  const places = [
    place({ neighborhood: 'CENTRO', occurrences: 1, currentOccurrences: 1, lastSeenAt: '2026-12-31T20:57:00.000Z', firstSeenAt: '2026-12-31T19:46:00.000Z' }),
    place({ neighborhood: 'CERAMICA', occurrences: 5, currentOccurrences: 2, lastSeenAt: '2026-12-31T20:57:00.000Z', firstSeenAt: '2026-12-31T18:44:00.000Z' }),
    place({ neighborhood: 'BOTAFOGO', occurrences: 2, currentOccurrences: 0, lastSeenAt: '2026-12-31T19:48:00.000Z', firstSeenAt: '2026-12-31T18:14:00.000Z' }),
  ];

  it('ordena por ocorrências (padrão) e por registro mais recente, com bairros em atuação ativa sempre no topo', () => {
    expect(sortTeamPlaces(places, 'occurrences').map((p) => p.neighborhood)).toEqual(['CERAMICA', 'CENTRO', 'BOTAFOGO']);
    expect(sortTeamPlaces(places, 'recent').map((p) => p.neighborhood)).toEqual(['CERAMICA', 'CENTRO', 'BOTAFOGO']);
    expect(places.map((p) => p.neighborhood)).toEqual(['CENTRO', 'CERAMICA', 'BOTAFOGO']);
  });
});
