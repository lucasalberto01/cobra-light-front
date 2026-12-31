import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { EChartsOption } from 'echarts';
import clsx from 'clsx';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  Gauge,
  Globe2,
  HardHat,
  Info,
  Layers,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  RotateCcw,
  Search,
  Siren,
  Sun,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Segmented } from '@/components/Segmented';
import { SafeMapView } from '@/components/MapView';
import { DeltaChip, ImpactBadge, SituationBadge } from '@/components/Badges';
import { OccurrenceDrawer } from '@/components/OccurrenceDrawer';
import { ErrorState, EmptyState } from '@/components/Feedback';
import { Chart, areaGradient, CHART_COLORS, CHART_FONT, TIME_AXIS_BASE, TOOLTIP_BASE, VALUE_AXIS_BASE } from '@/components/Chart';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtDec, fmtHours, fmtInt, fmtPct, formatDateTime, formatHM, formatRelative, pluralize } from '@/lib/format';
import { useEscape, useNow } from '@/lib/hooks';
import { MAP_METRICS, type MapMetric, type ImpactThresholds } from '@shared/impact';
import { normalizeText, prettyName } from '@shared/normalize';
import type { RegionDetailResponse, RegionRow, RegionsResponse, SettingsResponse } from '@shared/types';

type Level = 'neighborhood' | 'municipality';

interface SnapshotOption {
  id: number;
  collectedAt: string;
  sourceUpdatedAt: string | null;
  customersAffected: number;
  occurrencesCount: number;
  teamsCount: number;
  chi: number;
  pctWithPower: number;
}

const METRIC_SHORT: Record<MapMetric, string> = {
  impact: 'Impacto',
  affected: 'Clientes sem energia',
  occurrences: 'Ocorrências',
  chi: 'CHI',
  teams: 'Equipes',
  duration: 'Duração',
};

function rowListValue(row: RegionRow, metric: MapMetric): string {
  switch (metric) {
    case 'occurrences':
      return `${fmtInt(row.occurrences)} ocor.`;
    case 'chi':
      return `CHI ${fmtDec(row.chi, row.chi >= 100 ? 0 : 1)}`;
    case 'teams':
      return `${fmtInt(row.teams)} equipes`;
    case 'duration':
      return fmtHours(row.durationHours);
    default:
      return fmtInt(row.affected);
  }
}

export function MapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const now = useNow(1000);
  const level: Level = searchParams.get('level') === 'municipality' ? 'municipality' : 'neighborhood';
  const selectedKey = searchParams.get('region');
  const snapshotId = searchParams.get('snapshot') ? Number(searchParams.get('snapshot')) : null;
  const [metric, setMetric] = useState<MapMetric>('impact');
  const [basemap, setBasemap] = useState<'dark' | 'light'>('dark');
  const [query, setQuery] = useState('');
  const [selectedOccurrence, setSelectedOccurrence] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const stageRef = useRef<HTMLElement>(null);
  useEscape(() => setExpanded(false), expanded);

  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [expanded]);

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  }

  const regionsQuery = useQuery({
    queryKey: QUERY_KEYS.regions(level, snapshotId),
    queryFn: () => apiGet<RegionsResponse>('/api/regions', { level, snapshot: snapshotId }),
    refetchInterval: snapshotId ? false : 30_000,
  });
  const snapshotsQuery = useQuery({
    queryKey: QUERY_KEYS.snapshots,
    queryFn: () => apiGet<{ items: SnapshotOption[]; total: number }>('/api/snapshots', { limit: 300 }),
  });
  const settingsQuery = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => apiGet<SettingsResponse>('/api/settings'),
  });
  const detailQuery = useQuery({
    queryKey: QUERY_KEYS.regionDetail(level, selectedKey ?? '', snapshotId),
    queryFn: () => apiGet<RegionDetailResponse>('/api/region-detail', { level, key: selectedKey!, snapshot: snapshotId }),
    enabled: Boolean(selectedKey),
  });

  // No mobile o mapa fica acima da lista; ao escolher pela lista, rola até o mapa para revelar os detalhes.
  function selectFromList(key: string) {
    updateParams({ region: key });
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1120px)').matches) {
      window.setTimeout(() => {
        document.querySelector('.map-stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }

  const regions = regionsQuery.data?.regions ?? [];
  const snapshot = regionsQuery.data?.snapshot;
  const compareSnapshot = regionsQuery.data?.compareSnapshot ?? null;
  const isHistorical = Boolean(snapshotId && snapshotsQuery.data && snapshotsQuery.data.items[0]?.id !== snapshotId);

  const listRows = useMemo(() => {
    const needle = normalizeText(query);
    return [...regions]
      .sort((a, b) => b.affected - a.affected || b.occurrences - a.occurrences || a.name.localeCompare(b.name, 'pt-BR'))
      .filter((row) => {
        if (!needle) return true;
        return normalizeText(`${row.name} ${row.municipality ?? ''}`).includes(needle);
      });
  }, [regions, query]);

  const visibleRows = listRows.slice(0, 80);
  const selectedRegion = regions.find((row) => row.key === selectedKey) ?? null;
  const thresholds: ImpactThresholds | undefined = settingsQuery.data?.thresholds;

  const historyOption = useMemo<EChartsOption | null>(() => {
    const detail = detailQuery.data;
    if (!detail) return null;
    return {
      grid: { left: 44, right: 10, top: 12, bottom: 24 },
      textStyle: { fontFamily: CHART_FONT },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const [ms, value] = p.value as [number, number];
          return `<div style="font-size:11px;color:#93a5ba;margin-bottom:3px">${formatDateTime(new Date(ms).toISOString())}</div><b style="font-family:'JetBrains Mono Variable',monospace">${fmtInt(value)}</b> clientes sem energia`;
        },
      },
      xAxis: { ...TIME_AXIS_BASE, axisLabel: { ...TIME_AXIS_BASE.axisLabel, formatter: (value: number) => formatHM(value), hideOverlap: true } },
      yAxis: { ...VALUE_AXIS_BASE, scale: true, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtInt(value) } },
      series: [
        {
          type: 'line',
          data: detail.history.map((point) => [Date.parse(point.t), point.affected]),
          smooth: 0.25,
          showSymbol: detail.history.length <= 24,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { color: CHART_COLORS.brand, width: 2 },
          itemStyle: { color: CHART_COLORS.brand, borderColor: '#0e141d', borderWidth: 1.5 },
          areaStyle: { color: areaGradient(CHART_COLORS.brand, 0.22) },
        },
      ],
    };
  }, [detailQuery.data]);

  const activeLabel = level === 'municipality' ? 'município' : 'bairro';

  return (
    <div className="page-stack map-page">
      <PageHeader
        title="Mapa operacional"
        subtitle={
          <>
            Explore {level === 'municipality' ? 'os municípios' : 'os bairros'} da área de concessão da Light. Polígonos oficiais sobre OpenStreetMap, com impacto, histórico e ocorrências por região.
          </>
        }
        actions={
          <>
            <span className="header-chip"><Globe2 size={14} /> OpenStreetMap</span>
            {snapshot ? (
              <span className="header-chip"><CalendarClock size={14} /> Coleta #{snapshot.id} · {formatDateTime(snapshot.collectedAt)}</span>
            ) : null}
          </>
        }
      />

      <div className="map-workspace">
        <aside className="map-side panel">
          <div className="map-side-section">
            <span className="field-label">Nível geográfico</span>
            <Segmented
              options={[
                { value: 'neighborhood', label: 'Bairros', title: 'Colorir pelos polígonos de bairros' },
                { value: 'municipality', label: 'Municípios', title: 'Agrupar os bairros por município' },
              ]}
              value={level}
              onChange={(value) => updateParams({ level: value, region: null })}
              ariaLabel="Nível geográfico"
              size="md"
            />
          </div>

          <div className="map-side-section">
            <span className="field-label"><Layers size={13} /> Camada do mapa</span>
            <div className="metric-grid">
              {MAP_METRICS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={clsx('metric-chip', metric === option.id && 'is-active')}
                  onClick={() => setMetric(option.id)}
                  title={option.unit}
                  aria-pressed={metric === option.id}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="map-side-section map-side-row">
            <label className="field-label" htmlFor="map-snapshot">Momento</label>
            <select
              id="map-snapshot"
              className="select-field select-full"
              value={snapshotId ?? ''}
              onChange={(event) => updateParams({ snapshot: event.target.value || null })}
            >
              <option value="">Agora (coleta mais recente)</option>
              {(snapshotsQuery.data?.items ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  #{item.id} · {formatDateTime(item.collectedAt)} · {fmtInt(item.customersAffected)} sem energia
                </option>
              ))}
            </select>
            {isHistorical ? (
              <button type="button" className="btn btn-secondary btn-sm btn-block" onClick={() => updateParams({ snapshot: null })}>
                <RotateCcw size={13} /> Voltar para o agora
              </button>
            ) : null}
          </div>

          <div className="map-side-section map-side-grow">
            <div className="map-list-head">
              <span className="field-label"><MapPin size={13} /> {level === 'municipality' ? 'Municípios' : 'Bairros'} ({fmtInt(regions.length)})</span>
              <span className="muted map-list-hint">por clientes sem energia</span>
            </div>
            <label className="search-field search-field-full">
              <Search size={15} />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={`Buscar ${activeLabel}…`}
                aria-label={`Buscar ${activeLabel}`}
              />
              {query ? (
                <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Limpar busca">
                  <X size={13} />
                </button>
              ) : null}
            </label>
            <div className="map-region-list" role="listbox" aria-label={`${level === 'municipality' ? 'Municípios' : 'Bairros'} no mapa`}>
              {regionsQuery.isLoading ? (
                <div className="map-list-loading"><span className="spinner" /> Carregando regiões…</div>
              ) : visibleRows.length ? (
                visibleRows.map((row, index) => (
                  <button
                    key={row.key}
                    type="button"
                    role="option"
                    aria-selected={row.key === selectedKey}
                    className={clsx('map-region-row', row.key === selectedKey && 'is-active')}
                    onClick={() => selectFromList(row.key)}
                  >
                    <span className="map-region-rank mono">{String(index + 1).padStart(2, '0')}</span>
                    <span className="map-region-copy">
                      <strong>{prettyName(row.name)}</strong>
                      {level === 'neighborhood' ? <small>{prettyName(row.municipality ?? '')}</small> : <small>{fmtInt(row.occurrences)} ocorrências · {fmtInt(row.teams)} equipes</small>}
                    </span>
                    <span className="map-region-value">
                      <b className="mono" style={{ color: row.affected > 0 ? undefined : 'var(--text-3)' }}>{rowListValue(row, metric)}</b>
                      {row.delta ? <DeltaChip value={row.delta.affected} higherIsBetter={false} size="sm" /> : null}
                    </span>
                  </button>
                ))
              ) : (
                <div className="map-list-empty">Nenhum {activeLabel} encontrado para “{query}”.</div>
              )}
            </div>
            {listRows.length > visibleRows.length ? (
              <span className="map-list-more">Mostrando {visibleRows.length} de {fmtInt(listRows.length)}. Refine a busca para encontrar outros.</span>
            ) : null}
          </div>

          <div className="map-side-foot">
            <Info size={13} />
            <span>O impacto usa limites próprios de clientes sem energia. Os dados e o status oficial são da Light.</span>
          </div>
        </aside>

        <section ref={stageRef} className={clsx('map-stage panel', expanded && 'is-expanded')} aria-label="Mapa interativo">
          <div className="map-floating-bar">
            <div className="map-floating-info">
              <span className={clsx('map-mode-pill', metric === 'impact' && 'is-impact')}>
                <i aria-hidden="true" />
                {METRIC_SHORT[metric]}
              </span>
              {snapshot ? (
                <span className="map-snapshot-label">
                  {isHistorical ? `Histórico · coleta #${snapshot.id}` : 'Coleta atual'} · {formatDateTime(snapshot.collectedAt)}
                </span>
              ) : (
                <span className="map-snapshot-label">Carregando…</span>
              )}
              {compareSnapshot ? (
                <span className="map-compare-label">Δ vs. coleta #{compareSnapshot.id} · {formatHM(compareSnapshot.collectedAt)}</span>
              ) : null}
            </div>
            <div className="map-floating-actions">
              {isHistorical ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateParams({ snapshot: null })}>
                  <RotateCcw size={13} /> Agora
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setBasemap((current) => (current === 'dark' ? 'light' : 'dark'))}
                title="Alternar entre basemap escuro (CARTO/OSM) e OpenStreetMap padrão"
                aria-label={basemap === 'dark' ? 'Usar mapa claro' : 'Usar mapa escuro'}
              >
                {basemap === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
                <span className="map-action-label">{basemap === 'dark' ? 'Mapa claro' : 'Mapa escuro'}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setExpanded((current) => !current)}
                title={expanded ? 'Sair da tela cheia (Esc)' : 'Abrir o mapa em tela cheia'}
                aria-label={expanded ? 'Sair da tela cheia' : 'Abrir o mapa em tela cheia'}
                aria-pressed={expanded}
              >
                {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                <span className="map-action-label">{expanded ? 'Sair' : 'Tela cheia'}</span>
              </button>
            </div>
          </div>

          {isHistorical ? (
            <div className="map-history-banner">
              <CalendarClock size={14} /> Você está explorando uma coleta histórica. As ações de coleta não alteram esta visualização.
            </div>
          ) : null}

          <div className="map-canvas-wrap">
            {regionsQuery.isError ? (
              <div className="map-stage-error">
                <ErrorState error={regionsQuery.error} onRetry={() => regionsQuery.refetch()} />
              </div>
            ) : (
              <SafeMapView
                regions={regions}
                level={level}
                metric={metric}
                thresholds={thresholds}
                basemap={basemap}
                selectedKey={selectedKey}
                onSelect={(key) => updateParams({ region: key })}
                showLegend
              />
            )}

            {regionsQuery.isLoading ? (
              <div className="map-loading-overlay"><span className="spinner" /> Carregando coleta…</div>
            ) : null}

            {!selectedKey ? (
              <div className="map-empty-hint">
                <MapIcon size={16} />
                <span>Clique em um {activeLabel} no mapa ou escolha na lista para abrir os detalhes.</span>
              </div>
            ) : null}

            {selectedKey ? (
              <aside className="region-drawer" aria-label={`Detalhes de ${selectedRegion ? prettyName(selectedRegion.name) : activeLabel}`}>
                {detailQuery.isLoading ? (
                  <div className="region-drawer-loading"><span className="spinner" /> Carregando detalhes da região…</div>
                ) : detailQuery.isError || !detailQuery.data ? (
                  <div className="region-drawer-error">
                    <button type="button" className="icon-btn region-drawer-close" onClick={() => updateParams({ region: null })} aria-label="Fechar detalhes">
                      <X size={17} />
                    </button>
                    <ErrorState
                      compact
                      error={detailQuery.error ?? new Error('Região não encontrada nesta coleta.')}
                      onRetry={detailQuery.error instanceof Error && 'status' in detailQuery.error && (detailQuery.error as { status?: number }).status === 404 ? undefined : () => detailQuery.refetch()}
                    />
                    {detailQuery.error && (detailQuery.error as { status?: number }).status === 404 ? (
                      <button type="button" className="btn btn-secondary btn-sm btn-block" onClick={() => updateParams({ region: null })}>
                        Limpar seleção
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <RegionPanel
                    detail={detailQuery.data}
                    level={level}
                    notes={detailQuery.data.region.matched ? null : 'Este bairro não tem polígono correspondente no GeoJSON oficial da Light. Os indicadores continuam disponíveis.'}
                    onClose={() => updateParams({ region: null })}
                    onOccurrence={setSelectedOccurrence}
                  />
                )}
              </aside>
            ) : null}
          </div>
        </section>
      </div>

      <OccurrenceDrawer number={selectedOccurrence} snapshotId={snapshotId} onClose={() => setSelectedOccurrence(null)} />
    </div>
  );
}

function RegionPanel({
  detail,
  level,
  notes,
  onClose,
  onOccurrence,
}: {
  detail: RegionDetailResponse;
  level: Level;
  notes: string | null;
  onClose: () => void;
  onOccurrence: (number: string) => void;
}) {
  const region = detail.region;
  const compare = detail.compareSnapshot;
  const occurrencesHref =
    level === 'municipality'
      ? `/ocorrencias?municipality=${encodeURIComponent(region.key)}`
      : `/ocorrencias?municipality=${encodeURIComponent(region.municipalityKey ?? '')}&neighborhood=${encodeURIComponent(region.key)}`;
  const teamsHref =
    level === 'municipality'
      ? `/equipes?municipality=${encodeURIComponent(region.municipalityKey ?? region.key)}`
      : `/equipes?municipality=${encodeURIComponent(region.municipalityKey ?? '')}&neighborhood=${encodeURIComponent(region.key)}`;
  return (
    <div className="region-panel">
      <span className="region-sheet-handle" aria-hidden="true" />
      <header className="region-panel-head">
        <div className="region-panel-title">
          <span className="region-panel-eyebrow">{level === 'municipality' ? 'Município' : 'Bairro'}</span>
          <h2>{prettyName(region.name)}</h2>
          {level === 'neighborhood' ? <span className="region-panel-sub">{prettyName(region.municipality ?? '')}</span> : null}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar detalhes">
          <X size={17} />
        </button>
      </header>

      <div className="region-panel-scroll">
        {notes ? (
          <div className="notice notice-info">
            <Info size={15} />
            <span>{notes}</span>
          </div>
        ) : null}

        <div className="region-panel-hero">
          <div>
            <span className="detail-hero-label">Clientes sem energia</span>
            <div className="region-panel-value mono">{fmtInt(region.affected)}</div>
          </div>
          <div className="region-panel-delta">
            {region.delta ? (
              <>
                <DeltaChip value={region.delta.affected} higherIsBetter={false} size="lg" />
                <span>{compare ? `vs. coleta #${compare.id} · ${formatHM(compare.collectedAt)}` : 'sem base de comparação'}</span>
              </>
            ) : (
              <span className="muted">sem base de comparação</span>
            )}
          </div>
        </div>

        <div className="region-panel-badges">
          <ImpactBadge impact={region.impact} />
          <span className="official-status official-normal"><i aria-hidden="true" />Status Light: {region.status}</span>
        </div>

        <div className="region-metrics-grid">
          <div className="region-metric">
            <span><Siren size={13} /> Ocorrências</span>
            <strong className="mono">
              <Link to={occurrencesHref} className="region-metric-link" title={`Ver as ${fmtInt(region.occurrences)} ocorrências de ${prettyName(region.name)}`}>
                {fmtInt(region.occurrences)} <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </strong>
            {region.delta ? <DeltaChip value={region.delta.occurrences} higherIsBetter={false} size="sm" /> : null}
          </div>
          <div className="region-metric">
            <span><Users size={13} /> Equipes</span>
            <strong className="mono">
              <Link to={teamsHref} className="region-metric-link" title={`Ver as ${fmtInt(region.teams)} equipes de ${prettyName(region.name)}`}>
                {fmtInt(region.teams)} <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </strong>
            {region.delta ? <DeltaChip value={region.delta.teams} higherIsBetter size="sm" /> : null}
          </div>
          <div className="region-metric">
            <span><Gauge size={13} /> CHI</span>
            <strong className="mono">{fmtDec(region.chi, region.chi >= 100 ? 0 : 1)}</strong>
            {region.delta ? <DeltaChip value={region.delta.chi} format="chi" higherIsBetter={false} size="sm" /> : null}
          </div>
          <div className="region-metric">
            <span><Timer size={13} /> Duração</span>
            <strong className="mono">{fmtHours(region.durationHours)}</strong>
            {region.delta ? <DeltaChip value={region.delta.durationHours} format="hours" higherIsBetter={false} size="sm" /> : null}
          </div>
          <div className="region-metric">
            <span><MapPin size={13} /> % impactado</span>
            <strong className="mono">{fmtDec(region.pctImpacted, region.pctImpacted < 0.1 ? 3 : 2)}%</strong>
            <small>do total de clientes informado</small>
          </div>
          <div className="region-metric">
            <span><Building2 size={13} /> {level === 'neighborhood' ? 'Clientes de referência' : 'Clientes na concessão'}</span>
            <strong className="mono">{fmtInt(region.clients)}</strong>
            <small>{level === 'neighborhood' ? 'base municipal informada pela Light' : `com energia: ${fmtPct(region.pctWithPower, 2)}`}</small>
          </div>
        </div>

        <div className="region-panel-section">
          <h3>Histórico de clientes sem energia</h3>
          {detail.history.length ? (
            <>
              <Chart option={historyChartOption(detail)} height={136} ariaLabel={`Histórico de clientes sem energia em ${prettyName(region.name)}`} />
              <div className="region-panel-note">
                {detail.history.length === 1 ? 'Primeiro ponto do histórico desta região. A linha aparece na próxima coleta.' : `${pluralize(detail.history.length, 'coleta', 'coletas')} no histórico desta região.`}
              </div>
            </>
          ) : (
            <p className="muted detail-muted">Sem histórico disponível para esta região.</p>
          )}
        </div>

        <div className="region-panel-section">
          <div className="region-occurrences-head">
            <h3><Siren size={14} /> Ocorrências nesta região <span className="count-pill">{detail.occurrences.length}{detail.occurrences.length >= 50 ? '+' : ''}</span></h3>
            <Link to={occurrencesHref} className="text-link">
              Ver todas <ArrowRight size={13} />
            </Link>
          </div>
          {detail.occurrences.length ? (
            <div className="region-occ-list">
              {detail.occurrences.slice(0, 8).map((occ) => (
                <button type="button" className="region-occ-row" key={occ.number} onClick={() => onOccurrence(occ.number)}>
                  <span className="region-occ-icon"><Siren size={14} /></span>
                  <span className="region-occ-copy">
                    <strong className="mono">#{occ.number}</strong>
                    <small>{prettyName(occ.neighborhood)} · {fmtHours(occ.durationHours)}</small>
                  </span>
                  <span className="region-occ-right">
                    <b className="mono">{fmtInt(occ.affected)}</b>
                    <SituationBadge situation={occ.situation} label={shortSituationLabel(occ.situationKey)} />
                  </span>
                </button>
              ))}
              {detail.occurrences.length > 8 ? (
                <Link to={occurrencesHref} className="region-occ-more">
                  + {fmtInt(detail.occurrences.length - 8)} ocorrências nesta região — abrir no explorador <ArrowRight size={13} />
                </Link>
              ) : null}
            </div>
          ) : (
            <EmptyState title="Nenhuma ocorrência ativa" description="Não há ocorrências desta região na coleta selecionada." icon={<Siren size={20} />} />
          )}
        </div>
      </div>
    </div>
  );
}

function shortSituationLabel(key: string): string {
  if (key === 'EM_PREPARACAO') return 'Preparação';
  if (key === 'EM_DESLOCAMENTO') return 'Deslocamento';
  if (key === 'EM_EXECUCAO') return 'Execução';
  return key.replace(/_/g, ' ').toLowerCase();
}

function historyChartOption(detail: RegionDetailResponse): EChartsOption {
  return {
    grid: { left: 44, right: 10, top: 12, bottom: 24 },
    textStyle: { fontFamily: CHART_FONT },
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'axis',
      formatter: (params: any) => {
        const p = Array.isArray(params) ? params[0] : params;
        const [ms, value] = p.value as [number, number];
        return `<div style="font-size:11px;color:#93a5ba;margin-bottom:3px">${formatDateTime(new Date(ms).toISOString())}</div><b style="font-family:'JetBrains Mono Variable',monospace">${fmtInt(value)}</b> clientes sem energia`;
      },
    },
    xAxis: { ...TIME_AXIS_BASE, axisLabel: { ...TIME_AXIS_BASE.axisLabel, formatter: (value: number) => formatHM(value), hideOverlap: true } },
    yAxis: { ...VALUE_AXIS_BASE, scale: true, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtInt(value) } },
    series: [
      {
        type: 'line',
        data: detail.history.map((point) => [Date.parse(point.t), point.affected]),
        smooth: 0.25,
        showSymbol: detail.history.length <= 24,
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: { color: CHART_COLORS.brand, width: 2 },
        itemStyle: { color: CHART_COLORS.brand, borderColor: '#0e141d', borderWidth: 1.5 },
        areaStyle: { color: areaGradient(CHART_COLORS.brand, 0.22) },
      },
    ],
  };
}
