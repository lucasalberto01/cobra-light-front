import { describe, expect, it } from 'vitest';
import type { TeamOccurrenceHistory, TeamPlace, TeamSummary } from '../src/shared/types';
import { compareTeamOccurrences, defaultOccurrenceSortDir, occurrenceSituationDisplay, sortTeamPlaces, sortTeams, teamSortMeta, TEAM_SORT_OPTIONS } from '../src/lib/teams';
import { situationLabel } from '../src/shared/normalize';

function team(partial: Partial<TeamSummary> & { team: string }): TeamSummary {
  return {
    active: true,
    currentOccurrences: 1,
    fieldOccurrences: 0,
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
    fieldOccurrences: 0,
    affectedSum: 10,
    avgChi: 10,
    avgDurationHours: 1,
    firstSeenAt: '2026-12-31T17:00:00.000Z',
    lastSeenAt: '2026-12-31T17:00:00.000Z',
    ...partial,
  };
}

function occurrence(partial: Partial<TeamOccurrenceHistory> & { number: string }): TeamOccurrenceHistory {
  return {
    municipality: 'RIO DE JANEIRO',
    municipalityKey: 'RIO DE JANEIRO',
    neighborhood: 'GAVEA',
    neighborhoodKey: 'RIO DE JANEIRO|GAVEA',
    type: 'NAO_PROGRAMADA',
    situation: 'EM EXECUCAO',
    situationKey: 'EM_EXECUCAO',
    affected: 10,
    durationHours: 1,
    chi: 10,
    teams: ['V00251'],
    firstSeenAt: '2026-12-31T17:00:00.000Z',
    lastSeenAt: '2026-12-31T17:00:00.000Z',
    appearances: 1,
    active: true,
    enteredAt: '2026-12-31T17:00:00.000Z',
    leftAt: null,
    visits: 1,
    ...partial,
  };
}

// V00251 é a única em deslocamento/execução: deve aparecer antes de qualquer outra, em qualquer métrica.
const teams = [
  team({ team: 'V00300', active: false, currentOccurrences: 0, currentAffected: 0, totalOccurrences: 26, lastSeenAt: '2026-12-31T19:00:00.000Z' }),
  team({ team: 'V00251', currentOccurrences: 7, fieldOccurrences: 2, currentAffected: 129, totalOccurrences: 7 }),
  team({ team: 'V03836', currentOccurrences: 7, currentAffected: 8, totalOccurrences: 8 }),
  team({ team: 'V42161', currentOccurrences: 3, currentAffected: 552, totalOccurrences: 5 }),
  team({ team: 'V01000', active: false, currentOccurrences: 0, currentAffected: 0, totalOccurrences: 12 }),
];

describe('ordenação de equipes', () => {
  it('ordena por ocorrências agora, clientes agora e ocorrências no histórico, com a equipe em campo no topo', () => {
    expect(sortTeams(teams, 'currentOccurrences', 'desc').map((t) => t.team)).toEqual(['V00251', 'V03836', 'V42161', 'V00300', 'V01000']);
    expect(sortTeams(teams, 'currentAffected', 'desc').map((t) => t.team)).toEqual(['V00251', 'V42161', 'V03836', 'V00300', 'V01000']);
    expect(sortTeams(teams, 'totalOccurrences', 'desc').map((t) => t.team)).toEqual(['V00251', 'V03836', 'V42161', 'V00300', 'V01000']);
  });

  it('mantém a equipe em campo no topo mesmo com ordem crescente', () => {
    expect(sortTeams(teams, 'totalOccurrences', 'asc').map((t) => t.team)).toEqual(['V00251', 'V42161', 'V03836', 'V01000', 'V00300']);
    expect(sortTeams(teams, 'currentAffected', 'asc').map((t) => t.team)).toEqual(['V00251', 'V03836', 'V42161', 'V00300', 'V01000']);
  });

  it('ordena pelas ativas antes das sem ocorrência aberta, mesmo sem ninguém em campo', () => {
    const noField = teams.map((t) => ({ ...t, fieldOccurrences: 0 }));
    expect(sortTeams(noField, 'currentOccurrences', 'desc').map((t) => t.team)).toEqual(['V03836', 'V00251', 'V42161', 'V00300', 'V01000']);
  });

  it('desempata pelo código quando a métrica e o grupo são iguais', () => {
    const tied = [team({ team: 'V0002', currentOccurrences: 2, totalOccurrences: 3 }), team({ team: 'V0001', currentOccurrences: 2, totalOccurrences: 3 })];
    expect(sortTeams(tied, 'currentOccurrences', 'desc').map((t) => t.team)).toEqual(['V0001', 'V0002']);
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
    place({ neighborhood: 'CENTRO', occurrences: 1, currentOccurrences: 1, fieldOccurrences: 1, lastSeenAt: '2026-12-31T20:57:00.000Z', firstSeenAt: '2026-12-31T19:46:00.000Z' }),
    place({ neighborhood: 'CERAMICA', occurrences: 5, currentOccurrences: 2, lastSeenAt: '2026-12-31T20:57:00.000Z', firstSeenAt: '2026-12-31T18:44:00.000Z' }),
    place({ neighborhood: 'BOTAFOGO', occurrences: 2, currentOccurrences: 0, lastSeenAt: '2026-12-31T19:48:00.000Z', firstSeenAt: '2026-12-31T18:14:00.000Z' }),
  ];

  it('põe o bairro em campo primeiro, mesmo com menos ocorrências, nos dois modos de ordenação', () => {
    expect(sortTeamPlaces(places, 'occurrences').map((p) => p.neighborhood)).toEqual(['CENTRO', 'CERAMICA', 'BOTAFOGO']);
    expect(sortTeamPlaces(places, 'recent').map((p) => p.neighborhood)).toEqual(['CENTRO', 'CERAMICA', 'BOTAFOGO']);
    expect(places.map((p) => p.neighborhood)).toEqual(['CENTRO', 'CERAMICA', 'BOTAFOGO']);
  });
});

describe('ordem das ocorrências da equipe', () => {
  it('coloca deslocamento e execução antes de preparação, de outras ativas e do histórico', () => {
    const list = [
      occurrence({ number: '1', active: false, situationKey: 'EM_EXECUCAO', lastSeenAt: '2026-12-31T20:00:00.000Z', affected: 50 }),
      occurrence({ number: '2', active: true, situationKey: 'EM_PREPARACAO', lastSeenAt: '2026-12-31T21:00:00.000Z', affected: 10 }),
      occurrence({ number: '3', active: true, situationKey: 'EM_EXECUCAO', lastSeenAt: '2026-12-31T19:00:00.000Z', affected: 5 }),
      occurrence({ number: '4', active: true, situationKey: 'EM_DESLOCAMENTO', lastSeenAt: '2026-12-31T18:00:00.000Z', affected: 1 }),
      occurrence({ number: '5', active: true, situationKey: 'CONCLUIDA', lastSeenAt: '2026-12-31T21:30:00.000Z', affected: 3 }),
    ];
    expect([...list].sort(compareTeamOccurrences).map((o) => o.number)).toEqual(['3', '4', '2', '5', '1']);
  });
});

describe('situação de ocorrências fora da lista ativa', () => {
  it('mostra a situação real enquanto a ocorrência está ativa', () => {
    const active = occurrenceSituationDisplay('EM EXECUCAO', true, situationLabel);
    expect(active).toMatchObject({ finalized: false, text: 'Em execução', lastSituation: null });
  });

  it('mostra Finalizada quando a ocorrência sai da lista, guardando a última situação como observação', () => {
    const ended = occurrenceSituationDisplay('EM EXECUCAO', false, situationLabel);
    expect(ended).toMatchObject({ finalized: true, text: 'Finalizada', lastSituation: 'Em execução' });
    expect(ended.title).toContain('Em execução');
    expect(occurrenceSituationDisplay('EM PREPARACAO', false, situationLabel).text).toBe('Finalizada');
    expect(occurrenceSituationDisplay('EM DESLOCAMENTO', false, situationLabel).lastSituation).toBe('Em deslocamento');
  });

  it('não reclassifica uma situação que já é finalizada na fonte', () => {
    const closed = occurrenceSituationDisplay('CONCLUIDA', false, situationLabel);
    expect(closed).toMatchObject({ finalized: false, text: 'Concluída', lastSituation: null });
  });
});

describe('ordenação da tabela de ocorrências', () => {
  it('começa pela ordem do fluxo em situação e A→Z em tipo; impacto começa decrescente', () => {
    expect(defaultOccurrenceSortDir('situation')).toBe('asc');
    expect(defaultOccurrenceSortDir('type')).toBe('asc');
    expect(defaultOccurrenceSortDir('reported')).toBe('asc');
    expect(defaultOccurrenceSortDir('number')).toBe('asc');
    expect(defaultOccurrenceSortDir('affected')).toBe('desc');
    expect(defaultOccurrenceSortDir('duration')).toBe('desc');
    expect(defaultOccurrenceSortDir('chi')).toBe('desc');
  });
});
