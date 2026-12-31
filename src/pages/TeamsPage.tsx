import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { EChartsOption } from 'echarts';
import clsx from 'clsx';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  ChevronDown,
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
import { Chart, areaGradient, CHART_COLORS, CHART_FONT, TIME_AXIS_BASE, TOOLTIP_BASE, VALUE_AXIS_BASE } from '@/components/Chart';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtDec, fmtHours, fmtInt, formatDateTime, formatHM, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { isLongWindow } from '@/lib/historyRange';
import {
  TEAM_ACTIVITY_RANGE_LABEL,
  TEAM_ACTIVITY_RANGE_OPTIONS,
  TEAM_SORT_OPTIONS,
  sortTeamPlaces,
  sortTeams,
  teamSortMeta,
  type PlaceSortMode,
  type TeamActivityRange,
  type TeamSortDir,
  type TeamSortKey,
} from '@/lib/teams';
import { normalizeText, prettyName } from '@shared/normalize';
import type {
  RegionRow,
  TeamActivityResponse,
  TeamDetailResponse,
  TeamMovement,
  TeamOccurrenceHistory,
  TeamSummary,
  TeamsActivityResponse,
  TeamsResponse,
} from '@shared/types';

type ListFilter = 'active' | 'all';

const TEAM_MAP_LABELS: MapLabelOverrides = {
  legendTitle: 'Atuações da equipe por bairro',
  affected: 'Clientes afetados (soma)',
  occurrences: 'Atuações da equipe',
  teams: 'Ativas agora',
  chi: 'CHI médio',
  empty: 'Este bairro não teve atuação desta equipe no histórico.',
};

const shortDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
const longDayFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const AXIS_POINTER = { type: 'line' as const, lineStyle: { color: '#b9c8d3', type: 'dashed' as const } };

function occurrencesLabel(count: number): string {
  return `${fmtInt(count)} ocorrência${count === 1 ? '' : 's'}`;
}

function tooltipDate(ms: number): string {
  return formatDateTime(new Date(ms).toISOString());
}

function formatDayLabel(ms: number): string {
  const raw = longDayFmt.format(ms);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function movementDayKey(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? dayKeyFmt.format(new Date(ms)) : iso;
}

/** Texto secundário do cartão da equipe: destaca o que não é a métrica principal da ordenação. */
function teamRowSecondary(team: TeamSummary, sortKey: TeamSortKey, now: number): string {
  const history = `${fmtInt(team.totalOccurrences)} no histórico`;
  if (!team.active) {
    return sortKey === 'totalOccurrences' ? `Sem ocorrências ativas · última ${formatRelative(team.lastSeenAt, now)}` : `Sem ocorrências ativas · ${history}`;
  }
  if (sortKey === 'currentOccurrences') return `${fmtInt(team.currentAffected)} clientes agora · ${history}`;
  if (sortKey === 'currentAffected') return `${occurrencesLabel(team.currentOccurrences)} agora · ${history}`;
  return `${occurrencesLabel(team.currentOccurrences)} agora · ${fmtInt(team.currentAffected)} clientes`;
}

function axisLabelFormatter(longWindow: boolean) {
  return (value: number) => (longWindow ? shortDate.format(value) : formatHM(value));
}

export function TeamsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const now = useNow(30_000);
  const [query, setQuery] = useState('');
  const [listFilter, setListFilter] = useState<ListFilter>('active');
  const [sortKey, setSortKey] = useState<TeamSortKey>('currentOccurrences');
  const [sortDir, setSortDir] = useState<TeamSortDir>('desc');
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
    const matches = teams.filter((team) => {
      if (listFilter === 'active' && !team.active) return false;
      if (!needle) return true;
      return normalizeText(team.team).includes(needle);
    });
    return sortTeams(matches, sortKey, sortDir);
  }, [teams, listFilter, query, sortKey, sortDir]);
  const visibleTeams = filteredTeams.slice(0, visibleCount);
  const sortMeta = teamSortMeta(sortKey);
  const historySortOnActiveOnly = sortKey === 'totalOccurrences' && listFilter === 'active';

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
    setSortKey('currentOccurrences');
    setSortDir('desc');
    setVisibleCount(60);
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="page-stack teams-page">
      <PageHeader
        title="Equipes"
        subtitle="Acompanhe a carga das equipes de campo: ocorrências ativas ao longo do tempo, ranking por ocorrências e clientes, bairros por onde passaram com datas e movimentações registradas."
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
                <span className="mini-stat-label">Duração média das ocorrências</span>
                <strong className="mini-stat-value mono">{data.totals.avgDurationHours === null ? '—' : fmtHours(data.totals.avgDurationHours)}</strong>
                <span className="mini-stat-sub">duração informada pela Light nas ocorrências ativas com equipe</span>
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

          <TeamsActivityChart municipality={filterMunicipality} neighborhood={filterNeighborhood} filterLabel={filterLabel} />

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
                  <div className="team-sort-row">
                    <label className="team-sort-field">
                      <span>Ordenar por</span>
                      <select
                        className="select-field select-full team-sort-select"
                        value={sortKey}
                        onChange={(event) => {
                          setSortKey(event.target.value as TeamSortKey);
                          setVisibleCount(60);
                        }}
                        aria-label="Ordenar equipes por"
                      >
                        {TEAM_SORT_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm team-sort-dir"
                      onClick={() => {
                        setSortDir((current) => (current === 'desc' ? 'asc' : 'desc'));
                        setVisibleCount(60);
                      }}
                      title={sortDir === 'desc' ? 'Do maior para o menor (clique para inverter)' : 'Do menor para o maior (clique para inverter)'}
                      aria-label={sortDir === 'desc' ? 'Ordem do maior para o menor; clique para inverter' : 'Ordem do menor para o maior; clique para inverter'}
                    >
                      {sortDir === 'desc' ? <ArrowDown size={14} aria-hidden="true" /> : <ArrowUp size={14} aria-hidden="true" />}
                      <span>{sortDir === 'desc' ? 'Maior primeiro' : 'Menor primeiro'}</span>
                    </button>
                  </div>
                  {historySortOnActiveOnly ? (
                    <p className="team-list-note">
                      Ordenando só entre as equipes ativas. Mude para “Todas” para incluir quem está sem ocorrências abertas no ranking do histórico.
                    </p>
                  ) : null}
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
                        <small>{teamRowSecondary(team, sortKey, now)}</small>
                      </span>
                      <span className="team-row-meta">
                        <b className="mono">{fmtInt(team[sortKey])}</b>
                        <small>{sortMeta.unit}</small>
                      </span>
                    </button>
                  ))}
                  {visibleTeams.length === 0 ? (
                    <div className="team-list-empty">
                      {query.trim()
                        ? `Nenhuma equipe encontrada para “${query.trim()}”.`
                        : listFilter === 'active'
                          ? 'Nenhuma equipe ativa nesta coleta. Veja “Todas” para o histórico.'
                          : 'Nenhuma equipe registrada nesta coleta.'}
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

/** Gráfico geral: quantas equipes distintas tinham ocorrências ativas em cada coleta. */
function TeamsActivityChart({
  municipality,
  neighborhood,
  filterLabel,
}: {
  municipality: string;
  neighborhood: string;
  filterLabel: string | null;
}) {
  const [range, setRange] = useState<TeamActivityRange>('24h');
  const query = useQuery({
    queryKey: QUERY_KEYS.teamsActivity(range, municipality || undefined, neighborhood || undefined),
    queryFn: () =>
      apiGet<TeamsActivityResponse>('/api/teams/activity', {
        range,
        municipality: municipality || undefined,
        neighborhood: neighborhood || undefined,
      }),
    refetchInterval: 30_000,
  });
  const data = query.data;
  const points = data?.points ?? [];
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const longWindow = isLongWindow(firstPoint?.t, lastPoint?.t);
  const values = points.map((point) => point.activeTeams);
  const minValue = values.length ? Math.min(...values) : null;
  const maxValue = values.length ? Math.max(...values) : null;
  const avgValue = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const lastValue = values.length ? values[values.length - 1] : null;
  const coversAllHistory = Boolean(data && data.totalSnapshots > 0 && data.snapshotsInRange >= data.totalSnapshots);

  const option = useMemo<EChartsOption | null>(() => {
    if (!points.length) return null;
    return {
      animationDuration: 450,
      grid: { left: 46, right: 18, top: 20, bottom: 28 },
      textStyle: { fontFamily: CHART_FONT },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        axisPointer: AXIS_POINTER,
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const [ms, value] = p.value as [number, number];
          const point = points.find((item) => Date.parse(item.t) === ms);
          return `<div style="font-size:11px;color:#5f7487;margin-bottom:4px">${tooltipDate(ms)}</div>
            <div style="display:flex;align-items:center;gap:8px;font-size:12px">
              <span style="width:8px;height:8px;border-radius:50%;background:${CHART_COLORS.teal};display:inline-block"></span>
              <span style="color:#40566a">Equipes ativas</span>
              <b style="margin-left:auto;font-family:'JetBrains Mono Variable',monospace">${fmtInt(value)}</b>
            </div>
            ${point ? `<div style="margin-top:4px;font-size:11px;color:#5f7487">${fmtInt(point.assignments)} vínculo${point.assignments === 1 ? '' : 's'} equipe × ocorrência</div>` : ''}`;
        },
      },
      xAxis: { ...TIME_AXIS_BASE, axisLabel: { ...TIME_AXIS_BASE.axisLabel, formatter: axisLabelFormatter(longWindow) } },
      yAxis: { ...VALUE_AXIS_BASE, min: 0, minInterval: 1, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtInt(Math.round(value)) } },
      series: [
        {
          name: 'Equipes ativas',
          type: 'line',
          data: points.map((point) => [Date.parse(point.t), point.activeTeams]),
          smooth: 0.25,
          showSymbol: points.length <= 36,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { color: CHART_COLORS.teal, width: 2.2 },
          itemStyle: { color: CHART_COLORS.teal, borderColor: '#ffffff', borderWidth: 1.5 },
          areaStyle: { color: areaGradient(CHART_COLORS.teal, 0.22) },
        },
      ],
    };
  }, [points, longWindow]);

  return (
    <Panel
      title="Equipes ativas ao longo do tempo"
      subtitle={
        filterLabel
          ? `Equipes distintas com pelo menos uma ocorrência ativa em ${filterLabel} por coleta`
          : 'Equipes distintas com pelo menos uma ocorrência ativa em cada coleta'
      }
      icon={<Activity size={16} />}
      action={
        <Segmented
          options={TEAM_ACTIVITY_RANGE_OPTIONS}
          value={range}
          onChange={(value) => setRange(value as TeamActivityRange)}
          ariaLabel="Período do gráfico de equipes ativas"
        />
      }
      bodyClassName="team-activity-body"
    >
      {query.isLoading ? (
        <PanelSkeleton rows={3} height={220} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !points.length ? (
        <EmptyState
          icon={<Activity size={22} />}
          title="Sem coletas neste período"
          description="Não há registros dentro da janela escolhida. Amplie o período para ver a evolução das equipes ativas."
          action={
            range !== 'all' ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRange('all')}>Ver todo o histórico</button>
            ) : undefined
          }
        />
      ) : (
        <>
          {coversAllHistory && range !== 'all' ? (
            <p className="chart-note team-activity-note">
              O histórico disponível ainda tem {fmtInt(data?.totalSnapshots ?? 0)} coleta{(data?.totalSnapshots ?? 0) === 1 ? '' : 's'}, desde {formatDateTime(data?.historyStartsAt)}.
              Por isso “{TEAM_ACTIVITY_RANGE_LABEL[range]}” mostra o mesmo período de “Tudo” por enquanto.
            </p>
          ) : null}
          <div className="team-activity-top">
            <span className="team-activity-window">
              {TEAM_ACTIVITY_RANGE_LABEL[range]} · {fmtInt(data?.snapshotsInRange ?? 0)} coleta{(data?.snapshotsInRange ?? 0) === 1 ? '' : 's'} · {formatDateTime(firstPoint.t)} → {formatDateTime(lastPoint.t)}
            </span>
            <div className="chart-head-stats">
              <span><small>Mínimo</small><b className="mono">{fmtInt(minValue)}</b></span>
              <span><small>Máximo</small><b className="mono">{fmtInt(maxValue)}</b></span>
              <span><small>Média</small><b className="mono">{fmtDec(avgValue, 1)}</b></span>
              <span><small>Último</small><b className="mono">{fmtInt(lastValue)}</b></span>
            </div>
          </div>
          {option ? <Chart option={option} height={236} ariaLabel="Equipes ativas ao longo do tempo" /> : null}
        </>
      )}
    </Panel>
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
  const [loadRange, setLoadRange] = useState<TeamActivityRange>('24h');
  const [placeSort, setPlaceSort] = useState<PlaceSortMode>('occurrences');
  const [expandedPlace, setExpandedPlace] = useState<string | null>(null);
  const { team, current, occurrences, movements, movementCounts, places, snapshot } = detail;

  const loadQuery = useQuery({
    queryKey: QUERY_KEYS.teamActivity(team.team, loadRange),
    queryFn: () => apiGet<TeamActivityResponse>(`/api/teams/${encodeURIComponent(team.team)}/activity`, { range: loadRange }),
    refetchInterval: 30_000,
  });
  const loadData = loadQuery.data;
  const loadPoints = loadData?.points ?? [];
  const loadFirst = loadPoints[0];
  const loadLast = loadPoints[loadPoints.length - 1];
  const loadLong = isLongWindow(loadFirst?.t, loadLast?.t);
  const loadValues = loadPoints.map((point) => point.occurrences);
  const loadMax = loadValues.length ? Math.max(...loadValues) : null;
  const loadAvg = loadValues.length ? loadValues.reduce((sum, value) => sum + value, 0) / loadValues.length : null;
  const loadLastValue = loadValues.length ? loadValues[loadValues.length - 1] : null;

  const loadOption = useMemo<EChartsOption | null>(() => {
    if (!loadPoints.length) return null;
    return {
      animationDuration: 450,
      grid: { left: 42, right: 18, top: 20, bottom: 28 },
      textStyle: { fontFamily: CHART_FONT },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        axisPointer: AXIS_POINTER,
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const [ms, value] = p.value as [number, number];
          const point = loadPoints.find((item) => Date.parse(item.t) === ms);
          return `<div style="font-size:11px;color:#5f7487;margin-bottom:4px">${tooltipDate(ms)}</div>
            <div style="display:flex;align-items:center;gap:8px;font-size:12px">
              <span style="width:8px;height:8px;border-radius:50%;background:${CHART_COLORS.blue};display:inline-block"></span>
              <span style="color:#40566a">Ocorrências simultâneas</span>
              <b style="margin-left:auto;font-family:'JetBrains Mono Variable',monospace">${fmtInt(value)}</b>
            </div>
            ${point && value > 0 ? `<div style="margin-top:4px;font-size:11px;color:#5f7487">${fmtInt(point.affected)} clientes sem energia nessas ocorrências</div>` : ''}`;
        },
      },
      xAxis: { ...TIME_AXIS_BASE, axisLabel: { ...TIME_AXIS_BASE.axisLabel, formatter: axisLabelFormatter(loadLong) } },
      yAxis: { ...VALUE_AXIS_BASE, min: 0, minInterval: 1, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtInt(Math.round(value)) } },
      series: [
        {
          name: 'Ocorrências simultâneas',
          type: 'line',
          data: loadPoints.map((point) => [Date.parse(point.t), point.occurrences]),
          smooth: 0.25,
          showSymbol: loadPoints.length <= 36,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { color: CHART_COLORS.blue, width: 2.1 },
          itemStyle: { color: CHART_COLORS.blue, borderColor: '#ffffff', borderWidth: 1.5 },
          areaStyle: { color: areaGradient(CHART_COLORS.blue, 0.18) },
        },
      ],
    };
  }, [loadPoints, loadLong]);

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

  const sortedPlaces = useMemo(() => sortTeamPlaces(places, placeSort), [places, placeSort]);
  const occurrencesByPlace = useMemo(() => {
    const map = new Map<string, TeamOccurrenceHistory[]>();
    for (const occ of occurrences) {
      const list = map.get(occ.neighborhoodKey);
      if (list) list.push(occ);
      else map.set(occ.neighborhoodKey, [occ]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => Number(b.active) - Number(a.active) || b.lastSeenAt.localeCompare(a.lastSeenAt) || a.number.localeCompare(b.number));
    }
    return map;
  }, [occurrences]);

  const visibleMovements = showAllMovements ? movements : movements.slice(0, 12);
  const movementGroups = useMemo(() => {
    const groups: Array<{ key: string; label: string; items: TeamMovement[] }> = [];
    const index = new Map<string, number>();
    for (const movement of visibleMovements) {
      const key = movementDayKey(movement.at);
      let position = index.get(key);
      if (position === undefined) {
        position = groups.length;
        index.set(key, position);
        const ms = Date.parse(movement.at);
        groups.push({ key, label: Number.isFinite(ms) ? formatDayLabel(ms) : movement.at.slice(0, 10), items: [] });
      }
      groups[position].items.push(movement);
    }
    return groups;
  }, [visibleMovements]);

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
            <span>Duração média das ocorrências</span>
            <strong className="mono">{team.avgDurationHours === null ? '—' : fmtHours(team.avgDurationHours)}</strong>
            <small>duração informada pela Light na última coleta de cada ocorrência atendida</small>
          </div>
          <div className="team-kpi">
            <span>Ocorrências atendidas</span>
            <strong className="mono">{fmtInt(team.totalOccurrences)}</strong>
            <small>ocorrências distintas em todo o histórico de coletas</small>
          </div>
          <div className="team-kpi">
            <span>Bairros por onde passou</span>
            <strong className="mono">{fmtInt(team.placesCount)}</strong>
            <small>{fmtInt(team.municipalitiesCount)} município{team.municipalitiesCount === 1 ? '' : 's'}</small>
          </div>
          <div className="team-kpi">
            <span>Entradas em ocorrências</span>
            <strong className="mono">{fmtInt(movementCounts.entries)}</strong>
            <small>primeira vez ou retorno após ausência</small>
          </div>
          <div className="team-kpi">
            <span>Saídas de ocorrências</span>
            <strong className="mono">{fmtInt(movementCounts.exits)}</strong>
            <small>por ausência na coleta seguinte ou fim da ocorrência</small>
          </div>
        </div>

        <p className="team-summary-note">
          <Info size={13} aria-hidden="true" />
          <span>Os tempos de duração vêm da Light e se referem à ocorrência inteira, não ao trabalho da equipe. Entradas e saídas são detectadas comparando as coletas: há saída quando a equipe não aparece naquela ocorrência na coleta seguinte (mesmo que volte depois) ou quando a ocorrência deixa a lista ativa.</span>
        </p>
      </Panel>

      <Panel
        title="Equipe ao longo do tempo"
        subtitle="Em quantas ocorrências distintas esta equipe aparecia em cada coleta (zero quando não estava em nenhuma)"
        icon={<Activity size={16} />}
        action={
          <Segmented
            options={TEAM_ACTIVITY_RANGE_OPTIONS}
            value={loadRange}
            onChange={(value) => setLoadRange(value as TeamActivityRange)}
            ariaLabel="Período do gráfico da equipe"
          />
        }
        bodyClassName="team-activity-body"
      >
        {loadQuery.isLoading ? (
          <PanelSkeleton rows={3} height={200} />
        ) : loadQuery.isError ? (
          <ErrorState error={loadQuery.error} onRetry={() => loadQuery.refetch()} />
        ) : !loadPoints.length ? (
          <EmptyState
            icon={<Activity size={22} />}
            title="Sem coletas neste período"
            description="Escolha outro período para ver a carga desta equipe ao longo do tempo."
            action={
              loadRange !== 'all' ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLoadRange('all')}>Ver todo o histórico</button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="team-activity-top">
              <span className="team-activity-window">
                {TEAM_ACTIVITY_RANGE_LABEL[loadRange]} · {fmtInt(loadData?.snapshotsInRange ?? 0)} de {fmtInt(loadData?.totalSnapshots ?? 0)} coletas · {formatDateTime(loadFirst.t)} → {formatDateTime(loadLast.t)}
              </span>
              <div className="chart-head-stats">
                <span><small>Máximo simultâneo</small><b className="mono">{fmtInt(loadMax)}</b></span>
                <span><small>Média</small><b className="mono">{fmtDec(loadAvg, 1)}</b></span>
                <span><small>Agora</small><b className="mono">{fmtInt(loadLastValue)}</b></span>
              </div>
            </div>
            {loadOption ? <Chart option={loadOption} height={220} ariaLabel={`Ocorrências simultâneas da equipe ${team.team} ao longo do tempo`} /> : null}
          </>
        )}
      </Panel>

      <Panel
        title="Lugares por onde passou"
        subtitle={`${fmtInt(places.length)} bairro${places.length === 1 ? '' : 's'} com atuação registrada · coleta #${snapshot.id}`}
        icon={<MapIcon size={16} />}
        action={
          places.length > 1 ? (
            <Segmented
              options={[
                { value: 'occurrences', label: 'Por ocorrências', title: 'Bairros com mais ocorrências primeiro' },
                { value: 'recent', label: 'Mais recentes', title: 'Bairros com registro mais recente primeiro' },
              ]}
              value={placeSort}
              onChange={(value) => setPlaceSort(value as PlaceSortMode)}
              ariaLabel="Ordenar bairros"
            />
          ) : undefined
        }
        bodyClassName="team-places-body"
      >
        {places.length ? (
          <div className="team-places-grid">
            <div className="team-map-wrap">
              <SafeMapView regions={placeRegions} level="neighborhood" metric="occurrences" showLegend labels={TEAM_MAP_LABELS} />
            </div>
            <div className="team-place-list">
              {sortedPlaces.map((place) => {
                const open = expandedPlace === place.regionKey;
                const placeOccurrences = occurrencesByPlace.get(place.regionKey) ?? [];
                return (
                  <div className={clsx('team-place-item', open && 'is-open')} key={place.regionKey}>
                    <button
                      type="button"
                      className="team-place-row"
                      onClick={() => setExpandedPlace(open ? null : place.regionKey)}
                      aria-expanded={open}
                    >
                      <span className="team-place-pin" aria-hidden="true"><MapPin size={14} /></span>
                      <span className="team-place-copy">
                        <strong>{prettyName(place.neighborhood)}</strong>
                        <span>{prettyName(place.municipality)}</span>
                        <span className="team-place-dates">
                          <span><small>Primeiro registro</small><b>{formatDateTime(place.firstSeenAt)}</b></span>
                          <span><small>Último registro</small><b>{formatDateTime(place.lastSeenAt)}</b></span>
                        </span>
                      </span>
                      <span className="team-place-meta">
                        <b className="mono">{occurrencesLabel(place.occurrences)}</b>
                        <small>{place.currentOccurrences ? `${place.currentOccurrences} ativa${place.currentOccurrences === 1 ? '' : 's'} agora` : 'nenhuma ativa agora'}</small>
                        <span className="team-place-toggle">
                          {open ? 'Ocultar protocolos' : 'Ver protocolos'}
                          <ChevronDown size={12} className={clsx(open && 'is-open')} aria-hidden="true" />
                        </span>
                      </span>
                    </button>
                    {open ? (
                      <div className="team-place-occ-list">
                        {placeOccurrences.map((occ) => (
                          <button type="button" key={occ.number} className="team-place-occ" onClick={() => onOccurrence(occ.number)}>
                            <span className="team-place-occ-head">
                              <b className="mono">#{occ.number}</b>
                              <SituationBadge situation={occ.situation} />
                              {occ.active ? <span className="team-state-tag is-active">Ativa agora</span> : null}
                            </span>
                            <span className="team-place-occ-meta">
                              <span>
                                <CalendarClock size={11} aria-hidden="true" /> {formatDateTime(occ.enteredAt)} → {occ.active ? 'agora' : occ.leftAt ? formatDateTime(occ.leftAt) : '—'}
                              </span>
                              <span>{fmtInt(occ.affected)} clientes · {fmtInt(occ.appearances)} coleta{occ.appearances === 1 ? '' : 's'} acompanhada{occ.appearances === 1 ? '' : 's'}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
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
            <div className="team-movement-timeline">
              {movementGroups.map((group) => (
                <div className="team-movement-group" key={group.key}>
                  <h4 className="team-movement-day">
                    <CalendarClock size={13} aria-hidden="true" /> {group.label}
                  </h4>
                  <ol className="team-movement-list">
                    {group.items.map((movement, index) => (
                      <li
                        key={`${group.key}-${movement.type}-${movement.occurrenceNumber}-${movement.at}-${index}`}
                        className={clsx('team-movement', movement.type === 'entered' ? 'is-in' : 'is-out')}
                      >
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
                </div>
              ))}
            </div>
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

// Mantém o tipo usado em tempo de compilação para os cartões da lista.
export type _Team = TeamSummary;
