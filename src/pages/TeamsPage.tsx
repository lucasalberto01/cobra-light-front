import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { EChartsOption } from 'echarts';
import clsx from 'clsx';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  CalendarClock,
  ChevronDown,
  Clock3,
  HardHat,
  Info,
  LogIn,
  LogOut,
  MapPin,
  Search,
  Users,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { Segmented } from '@/components/Segmented';
import { OccurrenceSituationBadge } from '@/components/Badges';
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
  compareTeamOccurrences,
  occurrenceSituationDisplay,
  sortTeamPlaces,
  sortTeams,
  teamSortMeta,
  type PlaceSortMode,
  type TeamActivityRange,
  type TeamSortDir,
  type TeamSortKey,
} from '@/lib/teams';
import { normalizeText, prettyName, situationLabel } from '@shared/normalize';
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
type TeamTab = 'overview' | 'places' | 'occurrences' | 'movements';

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

const TEAM_TABS: Array<{ value: TeamTab; label: string; title: string }> = [
  { value: 'overview', label: 'Visão geral', title: 'Ocorrências ativas e carga ao longo do tempo' },
  { value: 'places', label: 'Bairros', title: 'Bairros por onde a equipe passou' },
  { value: 'occurrences', label: 'Ocorrências', title: 'Todas as ocorrências que a equipe atendeu' },
  { value: 'movements', label: 'Movimentos', title: 'Entradas e saídas detectadas entre as coletas' },
];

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

interface SeriesItem {
  t: string;
  value: number;
  note?: string;
}

/** Linha de tempo com área, usada nos dois gráficos de carga de equipes. */
function seriesOption(items: SeriesItem[], seriesName: string, color: string, longWindow: boolean): EChartsOption {
  const byTime = new Map<number, SeriesItem>(items.map((item): [number, SeriesItem] => [Date.parse(item.t), item]));
  return {
    animationDuration: 450,
    grid: { left: 40, right: 12, top: 12, bottom: 24 },
    textStyle: { fontFamily: CHART_FONT },
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'axis',
      axisPointer: AXIS_POINTER,
      formatter: (params: any) => {
        const p = Array.isArray(params) ? params[0] : params;
        const [ms, value] = p.value as [number, number];
        const item = byTime.get(ms);
        return `<div style="font-size:11px;color:#5f7487;margin-bottom:4px">${tooltipDate(ms)}</div>
          <div style="display:flex;align-items:center;gap:8px;font-size:12px">
            <span style="width:8px;height:8px;border-radius:50%;background:${color};display:inline-block"></span>
            <span style="color:#40566a">${seriesName}</span>
            <b style="margin-left:auto;font-family:'JetBrains Mono Variable',monospace">${fmtInt(value)}</b>
          </div>
          ${item?.note ? `<div style="margin-top:4px;font-size:11px;color:#5f7487">${item.note}</div>` : ''}`;
      },
    },
    xAxis: { ...TIME_AXIS_BASE, axisLabel: { ...TIME_AXIS_BASE.axisLabel, formatter: axisLabelFormatter(longWindow) } },
    yAxis: { ...VALUE_AXIS_BASE, min: 0, minInterval: 1, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtInt(Math.round(value)) } },
    series: [
      {
        name: seriesName,
        type: 'line',
        data: items.map((item) => [Date.parse(item.t), item.value]),
        smooth: 0.25,
        showSymbol: items.length <= 36,
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: { color, width: 2.2 },
        itemStyle: { color, borderColor: '#ffffff', borderWidth: 1.5 },
        areaStyle: { color: areaGradient(color, 0.2) },
      },
    ],
  };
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
        subtitle="Carga das equipes de campo agora e ao longo do tempo. Escolha uma equipe para ver onde atuou e quando."
        actions={
          data?.snapshot ? (
            <span className="header-chip team-live"><i aria-hidden="true" />Coleta #{data.snapshot.id} · {formatDateTime(data.snapshot.collectedAt)}</span>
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
        <Panel><PanelSkeleton rows={9} height={520} /></Panel>
      ) : teamsQuery.isError || !data ? (
        <div className="panel"><ErrorState error={teamsQuery.error} onRetry={() => teamsQuery.refetch()} /></div>
      ) : (
        <>
          <div className="teams-overview">
            <Panel
              title="Panorama agora"
              subtitle={hasRegionFilter ? `Recorte: ${filterLabel}` : 'Situação da coleta mais recente'}
              bodyClassName="team-panorama-body"
            >
              <div className="team-panorama">
                <div className="team-stat">
                  <span>{hasRegionFilter ? 'Equipes na região' : 'Equipes ativas'}</span>
                  <strong className="mono">{fmtInt(data.totals.activeTeams)}</strong>
                  <small>{hasRegionFilter ? `atuando em ${filterLabel} agora` : `de ${fmtInt(data.totals.teams)} vistas no histórico`}</small>
                </div>
                <div className="team-stat">
                  <span>Vínculos equipe × ocorrência</span>
                  <strong className="mono">{fmtInt(data.totals.currentAssignments)}</strong>
                  <small>em {fmtInt(data.totals.occurrencesWithTeams)} ocorrências com equipe</small>
                </div>
                <div className="team-stat">
                  <span>Duração média</span>
                  <strong className="mono">{data.totals.avgDurationHours === null ? '—' : fmtHours(data.totals.avgDurationHours)}</strong>
                  <small>informada pela Light nas ocorrências ativas</small>
                </div>
                <div className="team-stat">
                  <span>Equipes no histórico</span>
                  <strong className="mono">{fmtInt(data.totals.teams)}</strong>
                  <small>{hasRegionFilter ? 'com atuação nesta região' : 'em todas as coletas guardadas'}</small>
                </div>
              </div>
            </Panel>

            <TeamsActivityChart municipality={filterMunicipality} neighborhood={filterNeighborhood} filterLabel={filterLabel} />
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
              <div className="team-list-col">
                <Panel
                  title="Equipes"
                  subtitle={
                    hasRegionFilter
                      ? `${fmtInt(data.totals.activeTeams)} em ${filterLabel} agora`
                      : `${fmtInt(data.totals.activeTeams)} ativas · ${fmtInt(data.totals.teams)} no histórico`
                  }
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
                        placeholder="Buscar código (ex.: V42161)"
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
                        {sortDir === 'desc' ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowUp size={13} aria-hidden="true" />}
                        <span>{sortDir === 'desc' ? 'Maior' : 'Menor'}</span>
                      </button>
                    </div>
                    {historySortOnActiveOnly ? (
                      <p className="team-list-note">Entre as ativas, só aparecem equipes com ocorrências abertas. Use “Todas” para o histórico completo.</p>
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
              </div>

              <div className="team-detail-slot" aria-live="polite">
                {detailQuery.isLoading ? (
                  <Panel><PanelSkeleton rows={9} height={560} /></Panel>
                ) : detailQuery.isError || !detailQuery.data ? (
                  <Panel>
                    <ErrorState error={detailQuery.error ?? new Error('Não foi possível carregar a equipe.')} onRetry={() => detailQuery.refetch()} />
                  </Panel>
                ) : (
                  <TeamDetailContent key={detailQuery.data.team.team} detail={detailQuery.data} now={now} onOccurrence={setSelectedOccurrence} />
                )}
              </div>
            </div>
          )}
        </>
      )}

      <OccurrenceDrawer number={selectedOccurrence} onClose={() => setSelectedOccurrence(null)} />
    </div>
  );
}

/** Equipes distintas com ocorrências ativas em cada coleta (visão da página inteira). */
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
    return seriesOption(
      points.map((point) => ({
        t: point.t,
        value: point.activeTeams,
        note: `${fmtInt(point.assignments)} vínculo${point.assignments === 1 ? '' : 's'} equipe × ocorrência`,
      })),
      'Equipes ativas',
      CHART_COLORS.teal,
      longWindow,
    );
  }, [points, longWindow]);

  return (
    <Panel
      title="Equipes ativas ao longo do tempo"
      subtitle={filterLabel ? `Por coleta, em ${filterLabel}` : 'Equipes distintas com ocorrência ativa, a cada coleta'}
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
        <PanelSkeleton rows={2} height={150} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !points.length ? (
        <EmptyState
          icon={<Activity size={22} />}
          title="Sem coletas neste período"
          description="Amplie o período para ver a evolução das equipes ativas."
          action={
            range !== 'all' ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRange('all')}>Ver todo o histórico</button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="team-chart-meta">
            <div className="team-chart-left">
              <span className="team-chart-window">
                {fmtInt(data?.snapshotsInRange ?? 0)} coleta{(data?.snapshotsInRange ?? 0) === 1 ? '' : 's'} · {formatDateTime(firstPoint.t)} → {formatDateTime(lastPoint.t)}
              </span>
              {coversAllHistory && range !== 'all' ? (
                <span
                  className="team-chart-tag"
                  title={`O histórico começou em ${formatDateTime(data?.historyStartsAt)}. Por isso “${TEAM_ACTIVITY_RANGE_LABEL[range]}” mostra o mesmo intervalo de “Tudo”.`}
                >
                  Histórico curto · igual a “Tudo”
                </span>
              ) : null}
            </div>
            <div className="chart-head-stats">
              <span><small>Mín.</small><b className="mono">{fmtInt(minValue)}</b></span>
              <span><small>Máx.</small><b className="mono">{fmtInt(maxValue)}</b></span>
              <span><small>Média</small><b className="mono">{fmtDec(avgValue, 1)}</b></span>
              <span><small>Último</small><b className="mono">{fmtInt(lastValue)}</b></span>
            </div>
          </div>
          {option ? <Chart option={option} height={150} ariaLabel="Equipes ativas ao longo do tempo" /> : null}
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
  const [tab, setTab] = useState<TeamTab>('overview');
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
    return seriesOption(
      loadPoints.map((point) => ({
        t: point.t,
        value: point.occurrences,
        note: point.occurrences > 0 && point.affected > 0 ? `${fmtInt(point.affected)} clientes sem energia nessas ocorrências` : undefined,
      })),
      'Ocorrências simultâneas',
      CHART_COLORS.blue,
      loadLong,
    );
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
      list.sort(compareTeamOccurrences);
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

  const tabOptions = [
    { ...TEAM_TABS[0], label: 'Visão geral' },
    { ...TEAM_TABS[1], label: `Bairros · ${fmtInt(places.length)}` },
    { ...TEAM_TABS[2], label: `Ocorrências · ${fmtInt(occurrences.length)}` },
    { ...TEAM_TABS[3], label: `Movimentos · ${fmtInt(movements.length)}` },
  ];

  return (
    <section className="panel team-detail">
      <header className="team-detail-head">
        <div className="team-detail-id">
          <span className="team-detail-avatar" aria-hidden="true"><HardHat size={20} /></span>
          <div className="team-detail-title">
            <span className="team-detail-eyebrow">Equipe em campo</span>
            <h2 className="mono">{team.team}</h2>
            <span className={clsx('team-detail-status', team.active && 'is-active')}>
              <i className="team-presence" aria-hidden="true" />
              {team.active ? 'Em campo agora' : `Sem ocorrências ativas · última atuação ${formatRelative(team.lastSeenAt, now)}`}
            </span>
            <span className="team-detail-since"><Clock3 size={11} aria-hidden="true" /> Desde {formatDateTime(team.firstSeenAt)}</span>
          </div>
        </div>
        <dl className="team-figures">
          <div>
            <dt>Ativas agora</dt>
            <dd className="mono">{fmtInt(team.currentOccurrences)}</dd>
            <small>{fmtInt(team.currentAffected)} clientes sem energia</small>
          </div>
          <div>
            <dt>Duração média</dt>
            <dd className="mono">{team.avgDurationHours === null ? '—' : fmtHours(team.avgDurationHours)}</dd>
            <small>informada pela Light</small>
          </div>
          <div>
            <dt>No histórico</dt>
            <dd className="mono">{fmtInt(team.totalOccurrences)}</dd>
            <small>{fmtInt(team.placesCount)} bairro{team.placesCount === 1 ? '' : 's'} · {fmtInt(team.municipalitiesCount)} município{team.municipalitiesCount === 1 ? '' : 's'}</small>
          </div>
        </dl>
      </header>

      <div className="team-tabs">
        <Segmented options={tabOptions} value={tab} onChange={(value) => setTab(value as TeamTab)} ariaLabel="Seções da equipe" />
      </div>

      <div className="team-tab-body">
        {tab === 'overview' ? (
          <div className="team-overview">
            <section className="team-block">
              <div className="team-block-head">
                <h3 className="team-block-title">Ativas agora <span className="team-count">{fmtInt(current.length)}</span></h3>
              </div>
              {current.length ? (
                <div className="team-current-list">
                  {current.map((occ) => (
                    <button type="button" key={occ.number} className="team-current-row" onClick={() => onOccurrence(occ.number)}>
                      <span className="team-current-top">
                        <b className="mono team-current-number">#{occ.number}</b>
                        <OccurrenceSituationBadge situation={occ.situation} active />
                      </span>
                      <span className="team-current-place">
                        <strong>{prettyName(occ.neighborhood)}</strong>
                        <span>{prettyName(occ.municipality)}</span>
                      </span>
                      <span className="team-current-stats">
                        <span>Clientes <b className="mono">{fmtInt(occ.affected)}</b></span>
                        <span>Duração <b className="mono">{fmtHours(occ.durationHours)}</b></span>
                        <span><Users size={11} aria-hidden="true" /> <b>{occ.teams.join(', ') || '—'}</b></span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="team-empty-line">Sem ocorrências ativas para esta equipe na coleta #{snapshot.id}.</div>
              )}
            </section>

            <section className="team-block">
              <div className="team-block-head">
                <h3 className="team-block-title">Ocorrências simultâneas</h3>
                <Segmented
                  options={TEAM_ACTIVITY_RANGE_OPTIONS}
                  value={loadRange}
                  onChange={(value) => setLoadRange(value as TeamActivityRange)}
                  ariaLabel="Período do gráfico da equipe"
                />
              </div>
              {loadQuery.isLoading ? (
                <PanelSkeleton rows={2} height={150} />
              ) : loadQuery.isError ? (
                <ErrorState error={loadQuery.error} onRetry={() => loadQuery.refetch()} />
              ) : !loadPoints.length ? (
                <EmptyState
                  icon={<Activity size={22} />}
                  title="Sem coletas neste período"
                  description="Escolha outro período para ver a carga desta equipe."
                  action={
                    loadRange !== 'all' ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLoadRange('all')}>Ver todo o histórico</button>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <div className="team-chart-meta">
                    <span className="team-chart-window">
                      {TEAM_ACTIVITY_RANGE_LABEL[loadRange]} · {formatDateTime(loadFirst.t)} → {formatDateTime(loadLast.t)}
                    </span>
                    <div className="chart-head-stats">
                      <span><small>Máx.</small><b className="mono">{fmtInt(loadMax)}</b></span>
                      <span><small>Média</small><b className="mono">{fmtDec(loadAvg, 1)}</b></span>
                      <span><small>Agora</small><b className="mono">{fmtInt(loadLastValue)}</b></span>
                    </div>
                  </div>
                  {loadOption ? <Chart option={loadOption} height={168} ariaLabel={`Ocorrências simultâneas da equipe ${team.team} ao longo do tempo`} /> : null}
                </>
              )}
            </section>
          </div>
        ) : null}

        {tab === 'places' ? (
          places.length ? (
            <>
              <div className="team-tab-toolbar">
                <span className="team-tab-count">{fmtInt(places.length)} bairro{places.length === 1 ? '' : 's'} com atuação registrada</span>
                {places.length > 1 ? (
                  <Segmented
                    options={[
                      { value: 'occurrences', label: 'Por ocorrências', title: 'Bairros com mais ocorrências primeiro' },
                      { value: 'recent', label: 'Mais recentes', title: 'Bairros com registro mais recente primeiro' },
                    ]}
                    value={placeSort}
                    onChange={(value) => setPlaceSort(value as PlaceSortMode)}
                    ariaLabel="Ordenar bairros"
                  />
                ) : null}
              </div>
              <div className="team-places">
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
                          <span className="team-place-pin" aria-hidden="true"><MapPin size={13} /></span>
                          <span className="team-place-copy">
                            <strong>{prettyName(place.neighborhood)}</strong>
                            <span>{prettyName(place.municipality)}</span>
                            <span className="team-place-dates">
                              <span><small>Primeiro</small><b>{formatDateTime(place.firstSeenAt)}</b></span>
                              <span><small>Último</small><b>{formatDateTime(place.lastSeenAt)}</b></span>
                            </span>
                          </span>
                          <span className="team-place-meta">
                            <b className="mono">{occurrencesLabel(place.occurrences)}</b>
                            <small>{place.currentOccurrences ? `${place.currentOccurrences} ativa${place.currentOccurrences === 1 ? '' : 's'}` : 'nenhuma ativa'}</small>
                            <span className="team-place-toggle">
                              {open ? 'Ocultar' : 'Protocolos'}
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
                                  <OccurrenceSituationBadge situation={occ.situation} active={occ.active} />
                                  {occ.active ? <span className="team-state-tag is-active">Ativa agora</span> : null}
                                </span>
                                <span className="team-place-occ-meta">
                                  <span><CalendarClock size={11} aria-hidden="true" /> {formatDateTime(occ.enteredAt)} → {occ.active ? 'agora' : occ.leftAt ? formatDateTime(occ.leftAt) : '—'}</span>
                                  <span>{fmtInt(occ.affected)} clientes · {fmtInt(occ.appearances)} coleta{occ.appearances === 1 ? '' : 's'}</span>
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
            </>
          ) : (
            <div className="team-empty-line">Nenhum lugar registrado para esta equipe.</div>
          )
        ) : null}

        {tab === 'occurrences' ? (
          occurrences.length ? (
            <div className="team-history-grid">
              {[...occurrences].sort(compareTeamOccurrences).map((occ) => (
                <button type="button" key={occ.number} className="team-history-card" onClick={() => onOccurrence(occ.number)}>
                  <span className="team-history-head">
                    <span className="mono team-history-number">#{occ.number}</span>
                    <OccurrenceSituationBadge situation={occ.situation} active={occ.active} />
                    {occ.active ? <span className="team-state-tag is-active">Ativa agora</span> : null}
                    {occurrenceSituationDisplay(occ.situation, occ.active, situationLabel).lastSituation ? (
                      <span className="team-history-last">última situação: {situationLabel(occ.situation).toLowerCase()}</span>
                    ) : null}
                  </span>
                  <span className="team-history-place">
                    <strong>{prettyName(occ.neighborhood)}</strong>
                    <span>{prettyName(occ.municipality)}</span>
                  </span>
                  <span className="team-history-stats">
                    <span><small>Clientes</small><b className="mono">{fmtInt(occ.affected)}</b></span>
                    <span><small>Duração</small><b className="mono">{fmtHours(occ.durationHours)}</b></span>
                    <span><small>Coletas</small><b className="mono">{occ.appearances}</b></span>
                    <span><small>Entradas</small><b className="mono">{occ.visits}</b></span>
                  </span>
                  <span className="team-history-times">
                    <span><LogIn size={12} aria-hidden="true" /><small>Entrou</small><b>{formatDateTime(occ.enteredAt)}</b></span>
                    <span><LogOut size={12} aria-hidden="true" /><small>Saiu</small><b>{occ.leftAt ? formatDateTime(occ.leftAt) : 'Ainda na ocorrência'}</b></span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="team-empty-line">Nenhuma ocorrência atendida registrada para esta equipe.</div>
          )
        ) : null}

        {tab === 'movements' ? (
          movements.length ? (
            <>
              <div className="team-tab-toolbar">
                <span className="team-tab-count">
                  {fmtInt(movementCounts.entries)} entrada{movementCounts.entries === 1 ? '' : 's'} e {fmtInt(movementCounts.exits)} saída{movementCounts.exits === 1 ? '' : 's'} detectadas entre as coletas
                </span>
              </div>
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
                            {movement.type === 'entered' ? <LogIn size={13} /> : <LogOut size={13} />}
                          </span>
                          <span className="team-movement-copy">
                            <strong>
                              {movement.type === 'entered' ? 'Entrou em' : 'Saiu de'}{' '}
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
          )
        ) : null}
      </div>

      <details className="team-explain">
        <summary><Info size={13} aria-hidden="true" /> Como ler estes números</summary>
        <p>
          A duração vem da Light e se refere à ocorrência inteira, não ao trabalho da equipe. Entradas e saídas são detectadas comparando as coletas:
          há saída quando a equipe não aparece naquela ocorrência na coleta seguinte (mesmo que volte depois) ou quando a ocorrência deixa a lista ativa.
        </p>
      </details>
    </section>
  );
}
