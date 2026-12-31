import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  Clock3,
  HardHat,
  History,
  Info,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  Search,
  Siren,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { Segmented } from '@/components/Segmented';
import { SituationBadge } from '@/components/Badges';
import { SafeMapView, type MapLabelOverrides } from '@/components/MapView';
import { OccurrenceDrawer } from '@/components/OccurrenceDrawer';
import { EmptyState, ErrorState, PanelSkeleton } from '@/components/Feedback';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtHours, fmtInt, formatDateTime, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { normalizeText, prettyName } from '@shared/normalize';
import type { RegionRow, TeamDetailResponse, TeamsResponse, TeamSummary } from '@shared/types';

type ListFilter = 'active' | 'all';

const TEAM_MAP_LABELS: MapLabelOverrides = {
  legendTitle: 'Atuações da equipe por bairro',
  affected: 'Clientes afetados (soma)',
  occurrences: 'Atuações da equipe',
  teams: 'Ativas agora',
  chi: 'CHI médio',
  empty: 'Este bairro não teve atuação desta equipe no histórico.',
};

function occurrencesLabel(count: number): string {
  return `${fmtInt(count)} ocorrência${count === 1 ? '' : 's'}`;
}

export function TeamsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const now = useNow(30_000);
  const [query, setQuery] = useState('');
  const [listFilter, setListFilter] = useState<ListFilter>('active');
  const [visibleCount, setVisibleCount] = useState(60);
  const [selectedOccurrence, setSelectedOccurrence] = useState<string | null>(null);
  const filterMunicipality = searchParams.get('municipality') ?? '';
  const filterNeighborhood = searchParams.get('neighborhood') ?? '';
  const hasRegionFilter = Boolean(filterMunicipality || filterNeighborhood);
  const filterLabel = filterNeighborhood
    ? prettyName(filterNeighborhood.split('|').pop() ?? filterNeighborhood)
    : filterMunicipality
      ? prettyName(filterMunicipality)
      : null;

  const teamsQuery = useQuery({
    queryKey: QUERY_KEYS.teams({ municipality: filterMunicipality || undefined, neighborhood: filterNeighborhood || undefined }),
    queryFn: () =>
      apiGet<TeamsResponse>('/api/teams', {
        municipality: filterMunicipality || undefined,
        neighborhood: filterNeighborhood || undefined,
      }),
    refetchInterval: 30_000,
  });
  const data = teamsQuery.data;
  const teams = data?.teams ?? [];
  const teamFromUrl = searchParams.get('team');
  const activeTeam = teamFromUrl ?? teams[0]?.team ?? null;
  const detailQuery = useQuery({
    queryKey: QUERY_KEYS.team(activeTeam ?? ''),
    queryFn: () => apiGet<TeamDetailResponse>(`/api/teams/${encodeURIComponent(activeTeam!)}`),
    enabled: Boolean(activeTeam),
    refetchInterval: 30_000,
  });

  const filteredTeams = useMemo(() => {
    const needle = normalizeText(query.trim());
    return teams.filter((team) => {
      if (listFilter === 'active' && !team.active) return false;
      if (!needle) return true;
      return normalizeText(team.team).includes(needle);
    });
  }, [teams, listFilter, query]);
  const visibleTeams = filteredTeams.slice(0, visibleCount);

  function selectTeam(team: string) {
    const next = new URLSearchParams(searchParams);
    next.set('team', team);
    setSearchParams(next, { replace: true });
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1120px)').matches) {
      window.setTimeout(() => {
        document.querySelector('.team-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 70);
    }
  }

  function clearRegionFilter() {
    const next = new URLSearchParams(searchParams);
    next.delete('municipality');
    next.delete('neighborhood');
    next.delete('team');
    setQuery('');
    setListFilter('active');
    setVisibleCount(60);
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="page-stack teams-page">
      <PageHeader
        title="Equipes"
        subtitle="Acompanhe o trabalho das equipes de campo: ocorrências atendidas, entradas e saídas, bairros por onde passaram e tempo médio em cada ocorrência."
        actions={
          data?.snapshot ? (
            <span className="header-chip"><CalendarClock size={14} /> Coleta #{data.snapshot.id} · {formatDateTime(data.snapshot.collectedAt)}</span>
          ) : undefined
        }
      />

      {hasRegionFilter && data ? (
        <div className="teams-filter-bar panel">
          <span className="teams-filter-copy">
            <MapPin size={15} aria-hidden="true" /> Mostrando{' '}
            <strong>{fmtInt(data.totals.activeTeams)} {data.totals.activeTeams === 1 ? 'equipe' : 'equipes'}</strong> com{' '}
            <strong>{fmtInt(data.totals.currentAssignments)} {data.totals.currentAssignments === 1 ? 'atuação ativa' : 'atuações ativas'}</strong> em{' '}
            <strong>{filterLabel}</strong>
          </span>
          <button type="button" className="filter-chip" onClick={clearRegionFilter} title="Remover filtro de região">
            Limpar filtro de região <X size={12} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {teamsQuery.isLoading ? (
        <Panel><PanelSkeleton rows={9} height={560} /></Panel>
      ) : teamsQuery.isError || !data ? (
        <div className="panel"><ErrorState error={teamsQuery.error} onRetry={() => teamsQuery.refetch()} /></div>
      ) : (
        <>
          <div className="mini-stats team-stats">
            <article className="mini-stat panel">
              <span className="mini-stat-icon accent-brand"><HardHat size={16} /></span>
              <div>
                <span className="mini-stat-label">{hasRegionFilter ? 'Equipes ativas na região' : 'Equipes ativas agora'}</span>
                <strong className="mini-stat-value mono">{fmtInt(data.totals.activeTeams)}</strong>
                <span className="mini-stat-sub">{hasRegionFilter ? `atuando em ${filterLabel} agora` : `de ${fmtInt(data.totals.teams)} já vistas no histórico`}</span>
              </div>
            </article>
            <article className="mini-stat panel">
              <span className="mini-stat-icon accent-blue"><Users size={16} /></span>
              <div>
                <span className="mini-stat-label">Vínculos ativos (equipe × ocorrência)</span>
                <strong className="mini-stat-value mono">{fmtInt(data.totals.currentAssignments)}</strong>
                <span className="mini-stat-sub">em {fmtInt(data.totals.occurrencesWithTeams)} ocorrências com equipe na coleta atual</span>
              </div>
            </article>
            <article className="mini-stat panel">
              <span className="mini-stat-icon accent-teal"><Timer size={16} /></span>
              <div>
                <span className="mini-stat-label">Tempo médio em ocorrência</span>
                <strong className="mini-stat-value mono">{data.totals.avgDurationHours === null ? '—' : fmtHours(data.totals.avgDurationHours)}</strong>
                <span className="mini-stat-sub">duração informada nas ocorrências ativas com equipe</span>
              </div>
            </article>
            <article className="mini-stat panel">
              <span className="mini-stat-icon accent-amber"><History size={16} /></span>
              <div>
                <span className="mini-stat-label">{hasRegionFilter ? 'Equipes no recorte' : 'Equipes no histórico'}</span>
                <strong className="mini-stat-value mono">{fmtInt(data.totals.teams)}</strong>
                <span className="mini-stat-sub">{hasRegionFilter ? 'com ocorrências ativas nesta região' : 'considerando todas as coletas guardadas'}</span>
              </div>
            </article>
          </div>

          {teams.length === 0 ? (
            <div className="panel">
              <EmptyState
                title={hasRegionFilter ? 'Nenhuma equipe atuando nesta região agora' : 'Nenhuma equipe registrada'}
                description={
                  hasRegionFilter
                    ? `Não há equipes com ocorrências ativas em ${filterLabel} nesta coleta. Limpe o filtro para ver todas as equipes.`
                    : 'As equipes aparecem aqui assim que a fonte da Light informar equipes nas ocorrências.'
                }
                icon={<HardHat size={22} />}
                action={
                  hasRegionFilter ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={clearRegionFilter}>
                      <X size={13} /> Limpar filtro de região
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="teams-layout">
              <Panel
                title="Equipes em campo"
                subtitle={
                  hasRegionFilter
                    ? `${fmtInt(data.totals.activeTeams)} atuando em ${filterLabel} agora · indicadores de cada equipe são globais`
                    : `${fmtInt(data.totals.activeTeams)} ativas agora · ${fmtInt(data.totals.teams)} no histórico`
                }
                icon={<HardHat size={16} />}
                bodyClassName="team-list-body"
              >
                <div className="team-list-tools">
                  <label className="search-field search-field-full">
                    <Search size={15} />
                    <input
                      type="search"
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setVisibleCount(60);
                      }}
                      placeholder="Buscar código da equipe (ex.: V42161)"
                      aria-label="Buscar equipe"
                    />
                    {query ? (
                      <button type="button" className="search-clear" onClick={() => { setQuery(''); setVisibleCount(60); }} aria-label="Limpar busca">
                        <X size={13} />
                      </button>
                    ) : null}
                  </label>
                  <Segmented
                    options={[
                      { value: 'active', label: `Ativas (${fmtInt(data.totals.activeTeams)})` },
                      { value: 'all', label: `Todas (${fmtInt(data.totals.teams)})` },
                    ]}
                    value={listFilter}
                    onChange={(value) => {
                      setListFilter(value as ListFilter);
                      setVisibleCount(60);
                    }}
                    ariaLabel="Filtrar equipes"
                  />
                </div>

                <div className="team-list" role="listbox" aria-label="Equipes">
                  {visibleTeams.map((team) => (
                    <button
                      key={team.team}
                      type="button"
                      role="option"
                      aria-selected={activeTeam === team.team}
                      className={clsx('team-row', activeTeam === team.team && 'is-active')}
                      onClick={() => selectTeam(team.team)}
                    >
                      <span className={clsx('team-presence', team.active && 'is-active')} aria-hidden="true" />
                      <span className="team-row-copy">
                        <strong className="mono">{team.team}</strong>
                        <small>
                          {team.active
                            ? `${occurrencesLabel(team.currentOccurrences)} agora · ${fmtInt(team.currentAffected)} clientes`
                            : `Última atuação ${formatRelative(team.lastSeenAt, now)}`}
                        </small>
                      </span>
                      <span className="team-row-meta">
                        <b className="mono">{fmtInt(team.totalOccurrences)}</b>
                        <small>no histórico</small>
                      </span>
                    </button>
                  ))}
                  {visibleTeams.length === 0 ? (
                    <div className="team-list-empty">
                      {query.trim() ? `Nenhuma equipe encontrada para “${query.trim()}”.` : 'Nenhuma equipe ativa nesta coleta. Veja “Todas” para o histórico.'}
                    </div>
                  ) : null}
                </div>

                {filteredTeams.length > visibleTeams.length ? (
                  <button type="button" className="btn btn-secondary btn-sm btn-block team-more" onClick={() => setVisibleCount((count) => count + 60)}>
                    Mostrar mais {Math.min(60, filteredTeams.length - visibleTeams.length)} de {fmtInt(filteredTeams.length)}
                  </button>
                ) : null}
              </Panel>

              <section className="team-detail" aria-live="polite">
                {detailQuery.isLoading ? (
                  <Panel><PanelSkeleton rows={9} height={620} /></Panel>
                ) : detailQuery.isError || !detailQuery.data ? (
                  <Panel>
                    <ErrorState error={detailQuery.error ?? new Error('Não foi possível carregar a equipe.')} onRetry={() => detailQuery.refetch()} />
                  </Panel>
                ) : (
                  <TeamDetailContent key={detailQuery.data.team.team} detail={detailQuery.data} now={now} onOccurrence={setSelectedOccurrence} />
                )}
              </section>
            </div>
          )}
        </>
      )}

      <OccurrenceDrawer number={selectedOccurrence} onClose={() => setSelectedOccurrence(null)} />
    </div>
  );
}

function TeamDetailContent({
  detail,
  now,
  onOccurrence,
}: {
  detail: TeamDetailResponse;
  now: number;
  onOccurrence: (number: string) => void;
}) {
  const [showAllMovements, setShowAllMovements] = useState(false);
  const { team, current, occurrences, movements, movementCounts, places, snapshot } = detail;

  // Regiões sintéticas para reaproveitar o mesmo mapa do dashboard: cada bairro
  // visitado é colorido pelo número de atuações da equipe no histórico.
  const placeRegions = useMemo<RegionRow[]>(
    () =>
      places.map((place) => ({
        level: 'neighborhood',
        key: place.regionKey,
        name: place.neighborhood,
        municipality: place.municipality,
        municipalityKey: place.municipalityKey,
        geoKey: place.regionKey,
        matched: true,
        occurrences: place.occurrences,
        affected: place.affectedSum,
        clients: 0,
        pctWithPower: 0,
        pctImpacted: 0,
        chi: place.avgChi,
        durationHours: place.avgDurationHours ?? 0,
        teams: place.currentOccurrences,
        status: '—',
        impact: 'normal',
        delta: null,
        compare: null,
      })),
    [places],
  );

  const visibleMovements = showAllMovements ? movements : movements.slice(0, 12);

  return (
    <>
      <Panel bodyClassName="team-summary-body">
        <div className="team-summary-head">
          <span className="team-summary-avatar" aria-hidden="true"><HardHat size={22} /></span>
          <div className="team-summary-title">
            <span className="team-summary-eyebrow">Equipe em campo</span>
            <h2 className="mono">{team.team}</h2>
            <span className={clsx('team-summary-status', team.active && 'is-active')}>
              <i className="team-presence" aria-hidden="true" />
              {team.active ? `Em campo agora · ${occurrencesLabel(team.currentOccurrences)}` : `Sem ocorrências ativas · última atuação ${formatRelative(team.lastSeenAt, now)}`}
            </span>
          </div>
          <span className="header-chip header-chip-sm team-since"><Clock3 size={13} /> Desde {formatDateTime(team.firstSeenAt)}</span>
        </div>

        <div className="team-kpis">
          <div className="team-kpi">
            <span>Ocorrências ativas</span>
            <strong className="mono">{fmtInt(team.currentOccurrences)}</strong>
            <small>{fmtInt(team.currentAffected)} clientes sem energia agora</small>
          </div>
          <div className="team-kpi">
            <span>Tempo médio em ocorrência</span>
            <strong className="mono">{team.avgDurationHours === null ? '—' : fmtHours(team.avgDurationHours)}</strong>
            <small>na última coleta de cada ocorrência atendida</small>
          </div>
          <div className="team-kpi">
            <span>Ocorrências atendidas</span>
            <strong className="mono">{fmtInt(team.totalOccurrences)}</strong>
            <small>histórico completo de coletas</small>
          </div>
          <div className="team-kpi">
            <span>Bairros por onde passou</span>
            <strong className="mono">{fmtInt(team.placesCount)}</strong>
            <small>{fmtInt(team.municipalitiesCount)} município{team.municipalitiesCount === 1 ? '' : 's'}</small>
          </div>
          <div className="team-kpi">
            <span>Entradas em ocorrências</span>
            <strong className="mono">{fmtInt(movementCounts.entries)}</strong>
            <small>contadas desde a primeira coleta</small>
          </div>
          <div className="team-kpi">
            <span>Saídas de ocorrências</span>
            <strong className="mono">{fmtInt(movementCounts.exits)}</strong>
            <small>inclui ocorrências que saíram da lista ativa</small>
          </div>
        </div>

        <p className="team-summary-note">
          <Info size={13} aria-hidden="true" />
          <span>O tempo médio usa a duração informada pela Light na última coleta em que a equipe estava na ocorrência. Entradas e saídas são detectadas comparando as coletas; quando a ocorrência deixa a lista ativa, isso também conta como saída.</span>
        </p>
      </Panel>

      <Panel
        title="Lugares por onde passou"
        subtitle={`${fmtInt(places.length)} bairro${places.length === 1 ? '' : 's'} com atuação registrada · coleta #${snapshot.id}`}
        icon={<MapIcon size={16} />}
        bodyClassName="team-places-body"
      >
        {places.length ? (
          <div className="team-places-grid">
            <div className="team-map-wrap">
              <SafeMapView regions={placeRegions} level="neighborhood" metric="occurrences" showLegend labels={TEAM_MAP_LABELS} />
            </div>
            <div className="team-place-list">
              {places.map((place) => (
                <div className="team-place-row" key={place.regionKey}>
                  <span className="team-place-pin" aria-hidden="true"><MapPin size={14} /></span>
                  <div className="team-place-copy">
                    <strong>{prettyName(place.neighborhood)}</strong>
                    <span>{prettyName(place.municipality)} · última atuação {formatRelative(place.lastSeenAt, now)}</span>
                  </div>
                  <div className="team-place-meta">
                    <b className="mono">{occurrencesLabel(place.occurrences)}</b>
                    <small>{place.currentOccurrences ? `${place.currentOccurrences} ativa${place.currentOccurrences === 1 ? '' : 's'} agora` : 'nenhuma ativa agora'}</small>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="team-empty-line">Nenhum lugar registrado para esta equipe.</div>
        )}
      </Panel>

      <Panel
        title="Ativas agora"
        subtitle={current.length ? `${occurrencesLabel(current.length)} com esta equipe na coleta #${snapshot.id}` : `Esta equipe não aparece em ocorrências ativas na coleta #${snapshot.id}`}
        icon={<Siren size={16} />}
        flush
        bodyClassName="team-current-body"
      >
        {current.length ? (
          <div className="team-current-list">
            {current.map((occ) => (
              <button type="button" key={occ.number} className="team-current-row" onClick={() => onOccurrence(occ.number)}>
                <span className="team-current-number mono">#{occ.number}</span>
                <span className="team-current-place">
                  <strong>{prettyName(occ.neighborhood)}</strong>
                  <span>{prettyName(occ.municipality)}</span>
                </span>
                <SituationBadge situation={occ.situation} />
                <span className="team-current-stats">
                  <span className="team-current-stat"><small>Clientes</small><b className="mono">{fmtInt(occ.affected)}</b></span>
                  <span className="team-current-stat"><small>Duração</small><b className="mono">{fmtHours(occ.durationHours)}</b></span>
                  <span className="team-current-team"><Users size={12} aria-hidden="true" /> {occ.teams.join(', ')}</span>
                </span>
                <ArrowRight size={15} className="team-current-arrow" aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : (
          <div className="team-empty-line">Sem ocorrências ativas para esta equipe nesta coleta. O histórico abaixo continua disponível.</div>
        )}
      </Panel>

      <Panel
        title="Histórico de ocorrências atendidas"
        subtitle="Cada ocorrência que a equipe atendeu, quando entrou, quando saiu e quantas coletas acompanhou"
        icon={<History size={16} />}
        flush
        bodyClassName="team-history-body"
      >
        <div className="team-occ-history-list">
          {occurrences.map((occ) => (
            <button type="button" key={occ.number} className="team-history-card" onClick={() => onOccurrence(occ.number)}>
              <span className="team-history-head">
                <span className="mono team-history-number">#{occ.number}</span>
                <span className={clsx('team-state-tag', occ.active && 'is-active')}>{occ.active ? 'Ativa agora' : 'Fora da lista ativa'}</span>
                <SituationBadge situation={occ.situation} />
              </span>
              <span className="team-history-place">
                <strong>{prettyName(occ.neighborhood)}</strong>
                <span>{prettyName(occ.municipality)}</span>
              </span>
              <span className="team-history-stats">
                <span><small>Clientes (última)</small><b className="mono">{fmtInt(occ.affected)}</b></span>
                <span><small>Duração</small><b className="mono">{fmtHours(occ.durationHours)}</b></span>
                <span><small>Coletas acompanhadas</small><b className="mono">{occ.appearances}</b></span>
                <span><small>Entradas nesta ocorrência</small><b className="mono">{occ.visits}</b></span>
              </span>
              <span className="team-history-times">
                <span><LogIn size={13} aria-hidden="true" /><small>Entrou</small><b>{formatDateTime(occ.enteredAt)}</b></span>
                <span><LogOut size={13} aria-hidden="true" /><small>Saiu</small><b>{occ.leftAt ? formatDateTime(occ.leftAt) : 'Ainda na ocorrência'}</b></span>
                <span><Users size={13} aria-hidden="true" /><small>Equipe na última coleta</small><b>{occ.teams.join(', ') || '—'}</b></span>
              </span>
            </button>
          ))}
        </div>
      </Panel>

      <Panel
        title="Entradas e saídas"
        subtitle={`${fmtInt(movementCounts.entries)} entrada${movementCounts.entries === 1 ? '' : 's'} e ${fmtInt(movementCounts.exits)} saída${movementCounts.exits === 1 ? '' : 's'} detectadas nas coletas`}
        icon={<Activity size={16} />}
        bodyClassName="team-movements-body"
      >
        {movements.length ? (
          <>
            <ol className="team-movement-list">
              {visibleMovements.map((movement, index) => (
                <li key={`${movement.type}-${movement.occurrenceNumber}-${movement.at}-${index}`} className={clsx('team-movement', movement.type === 'entered' ? 'is-in' : 'is-out')}>
                  <span className="team-movement-icon" aria-hidden="true">
                    {movement.type === 'entered' ? <LogIn size={14} /> : <LogOut size={14} />}
                  </span>
                  <span className="team-movement-copy">
                    <strong>
                      {movement.type === 'entered' ? 'Entrou na ocorrência' : 'Saiu da ocorrência'}{' '}
                      <button type="button" className="team-movement-link mono" onClick={() => onOccurrence(movement.occurrenceNumber)}>#{movement.occurrenceNumber}</button>
                    </strong>
                    <span>{prettyName(movement.neighborhood)} · {prettyName(movement.municipality)}</span>
                  </span>
                  <time className="mono" dateTime={movement.at}>{formatDateTime(movement.at)}</time>
                </li>
              ))}
            </ol>
            {movements.length > 12 ? (
              <button type="button" className="btn btn-secondary btn-sm team-movements-more" onClick={() => setShowAllMovements((value) => !value)}>
                {showAllMovements ? 'Mostrar menos' : `Ver todas as ${fmtInt(movements.length)} movimentações`}
              </button>
            ) : null}
          </>
        ) : (
          <div className="team-empty-line">Nenhuma entrada ou saída registrada para esta equipe.</div>
        )}
      </Panel>
    </>
  );
}

// Mantém o tipo usado em tempo de compilação para o filtro da lista.
export type _Team = TeamSummary;
