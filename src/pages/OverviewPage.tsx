import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { EChartsOption } from 'echarts';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Clock3,
  Gauge,
  HardHat,
  ListTree,
  Map as MapIcon,
  MapPin,
  MousePointerClick,
  PieChart,
  PlugZap,
  Siren,
  Users,
  Zap,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { KpiCard } from '@/components/KpiCard';
import { OfficialStatus, SituationBadge, DeltaChip, ImpactBadge, TypeBadge } from '@/components/Badges';
import { SafeMapView } from '@/components/MapView';
import { Chart, areaGradient, CHART_COLORS, CHART_FONT, TIME_AXIS_BASE, TOOLTIP_BASE, VALUE_AXIS_BASE, withAlpha } from '@/components/Chart';
import { Segmented } from '@/components/Segmented';
import { EventRow } from '@/components/EventRow';
import { OccurrenceDrawer } from '@/components/OccurrenceDrawer';
import { NearbyRegionCard } from '@/components/NearbyRegionCard';
import { ErrorState, EmptyState, Skeleton, PanelSkeleton } from '@/components/Feedback';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import {
  fmtCompact,
  fmtDec,
  fmtHours,
  fmtInt,
  fmtPct,
  formatCountdown,
  formatDateTime,
  formatHM,
  formatRelative,
} from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { IMPACT_META } from '@shared/impact';
import { prettyName, situationLabel } from '@shared/normalize';
import type { OverviewResponse, RegionRow, RegionsResponse, SeriesResponse } from '@shared/types';

type TrendMetric = 'affected' | 'occurrences' | 'teams' | 'chi';
type TrendRange = '1h' | '6h' | '12h' | '24h' | '7d' | '30d' | 'all';

const TREND_META: Record<TrendMetric, { label: string; color: string; higherIsBetter: boolean }> = {
  affected: { label: 'Clientes sem energia', color: CHART_COLORS.brand, higherIsBetter: false },
  occurrences: { label: 'Ocorrências ativas', color: CHART_COLORS.blue, higherIsBetter: false },
  teams: { label: 'Equipes mobilizadas', color: CHART_COLORS.amber, higherIsBetter: true },
  chi: { label: 'Índice CHI', color: CHART_COLORS.purple, higherIsBetter: false },
};

const RANGE_OPTIONS: Array<{ value: TrendRange; label: string }> = [
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '12h', label: '12h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: 'all', label: 'Tudo' },
];

const SITUATION_COLORS: Record<string, string> = {
  EM_PREPARACAO: '#e8c547',
  EM_DESLOCAMENTO: '#63b3ed',
  EM_EXECUCAO: '#c5f24d',
};

const AGING_COLORS: Record<string, string> = {
  'Até 1h': '#2dbe9a',
  '1h a 6h': '#63b3ed',
  '6h a 24h': '#e8c547',
  '24h a 72h': '#f59b4b',
  'Mais de 72h': '#ee5f55',
  'Sem duração': '#6e8096',
};

const shortDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });

function metricAxisLabel(metric: TrendMetric, value: number): string {
  if (metric === 'chi') return fmtCompact(value);
  return fmtInt(value);
}

function trendValue(metric: TrendMetric, point: SeriesResponse['points'][number]): number {
  return point[metric];
}

export function OverviewPage() {
  const navigate = useNavigate();
  const now = useNow(1000);
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('affected');
  const [trendRange, setTrendRange] = useState<TrendRange>('24h');
  const [selectedOccurrence, setSelectedOccurrence] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: QUERY_KEYS.overview,
    queryFn: () => apiGet<OverviewResponse>('/api/overview'),
    refetchInterval: 30_000,
  });
  const regionsQuery = useQuery({
    queryKey: QUERY_KEYS.regions('neighborhood'),
    queryFn: () => apiGet<RegionsResponse>('/api/regions', { level: 'neighborhood' }),
    refetchInterval: 30_000,
  });
  const seriesQuery = useQuery({
    queryKey: QUERY_KEYS.series(trendRange),
    queryFn: () => apiGet<SeriesResponse>('/api/series', { range: trendRange }),
    placeholderData: keepPreviousData,
  });

  const data = overviewQuery.data;

  const trendOption = useMemo<EChartsOption | null>(() => {
    const series = seriesQuery.data;
    if (!series || series.points.length === 0) return null;
    const meta = TREND_META[trendMetric];
    const isLong = ['7d', '30d', 'all'].includes(trendRange);
    return {
      animationDuration: 450,
      grid: { left: 54, right: 18, top: 18, bottom: 28 },
      textStyle: { fontFamily: CHART_FONT },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: '#42566f', type: 'dashed' } },
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const [ms, value] = p.value as [number, number];
          return `<div style="font-size:11px;color:#93a5ba;margin-bottom:4px">${formatDateTime(new Date(ms).toISOString())}</div>
            <div style="display:flex;align-items:center;gap:8px;font-size:12px">
              <span style="width:8px;height:8px;border-radius:50%;background:${meta.color};display:inline-block"></span>
              <span style="color:#c9d5e3">${meta.label}</span>
              <b style="margin-left:auto;font-family:'JetBrains Mono Variable',monospace">${trendMetric === 'chi' ? fmtDec(value, 2) : fmtInt(value)}</b>
            </div>`;
        },
      },
      xAxis: {
        ...TIME_AXIS_BASE,
        axisLabel: {
          ...TIME_AXIS_BASE.axisLabel,
          formatter: (value: number) => (isLong ? shortDate.format(value) : formatHM(value)),
        },
      },
      yAxis: {
        ...VALUE_AXIS_BASE,
        scale: true,
        axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => metricAxisLabel(trendMetric, value) },
      },
      series: [
        {
          name: meta.label,
          type: 'line',
          data: series.points.map((point) => [Date.parse(point.t), trendValue(trendMetric, point)]),
          smooth: 0.28,
          showSymbol: series.points.length <= 36,
          symbol: 'circle',
          symbolSize: 6,
          lineStyle: { color: meta.color, width: 2.2 },
          itemStyle: { color: meta.color, borderColor: '#0d141d', borderWidth: 2 },
          areaStyle: { color: areaGradient(meta.color, 0.24) },
          emphasis: { focus: 'series' },
        },
      ],
    };
  }, [seriesQuery.data, trendMetric, trendRange]);

  const donutOption = useMemo<EChartsOption | null>(() => {
    if (!data) return null;
    return {
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'item',
        formatter: (p: any) => `<strong>${p.name}</strong><br/>${fmtInt(p.value)} ocorrências · ${fmtDec(p.percent, 1)}%<br/>${fmtInt(p.data.affected)} clientes afetados`,
      },
      series: [
        {
          type: 'pie',
          radius: ['66%', '90%'],
          center: ['50%', '50%'],
          padAngle: 2,
          itemStyle: { borderRadius: 4, borderColor: '#0e141d', borderWidth: 2 },
          label: { show: false },
          labelLine: { show: false },
          emphasis: { scale: true, scaleSize: 3 },
          data: data.situationBreakdown.map((item) => ({
            name: item.situation,
            value: item.count,
            affected: item.affected,
            itemStyle: { color: SITUATION_COLORS[item.situationKey] ?? '#6e8096' },
          })),
        },
      ],
    };
  }, [data]);

  if (overviewQuery.isLoading) {
    return (
      <div className="page-stack">
        <PageHeader title="Visão geral" subtitle="Panorama operacional das ocorrências de energia da Light no Rio de Janeiro." />
        <div className="kpi-grid">
          {Array.from({ length: 5 }).map((_, i) => (
            <div className="kpi-card" key={i}>
              <Skeleton height={14} width="55%" />
              <Skeleton height={34} width="65%" />
              <Skeleton height={12} width="45%" />
            </div>
          ))}
        </div>
        <div className="overview-grid overview-grid-main">
          <Panel title="Mapa de impacto"><PanelSkeleton height={400} /></Panel>
          <Panel title="Onde a rede está mais afetada"><PanelSkeleton height={400} /></Panel>
        </div>
      </div>
    );
  }

  if (overviewQuery.isError || !data) {
    return (
      <div className="page-stack">
        <PageHeader title="Visão geral" subtitle="Panorama operacional das ocorrências de energia da Light no Rio de Janeiro." />
        <div className="panel">
          <ErrorState error={overviewQuery.error} onRetry={() => overviewQuery.refetch()} />
        </div>
      </div>
    );
  }

  const s = data.snapshot;
  const prev = data.baselineForDelta ?? data.previous;
  const deltaLabel = data.previous && prev && prev.id !== data.previous.id ? `vs. coleta #${prev.id}` : 'vs. coleta anterior';
  const history = data.history;
  const deltaAffected = prev ? s.customersAffected - prev.customersAffected : null;
  const deltaPctPower = prev ? s.pctWithPower - prev.pctWithPower : null;
  const deltaOccurrences = prev ? s.occurrencesCount - prev.occurrencesCount : null;
  const deltaTeams = prev ? s.teamsCount - prev.teamsCount : null;
  const deltaChi = prev ? s.chi - prev.chi : null;
  const series = seriesQuery.data;
  const maxRanking = Math.max(1, ...data.topNeighborhoods.map((r) => r.affected));
  const totalSituations = data.situationBreakdown.reduce((sum, item) => sum + item.count, 0);
  const maxAging = Math.max(1, ...data.aging.map((item) => item.count));
  const seriesPoints = series?.points ?? [];
  const firstPoint = seriesPoints[0];
  const lastPoint = seriesPoints[seriesPoints.length - 1];
  const variation = firstPoint && lastPoint && seriesPoints.length > 1 ? trendValue(trendMetric, lastPoint) - trendValue(trendMetric, firstPoint) : null;
  const metricValues = seriesPoints.map((point) => trendValue(trendMetric, point));
  const minMetric = metricValues.length ? Math.min(...metricValues) : null;
  const maxMetric = metricValues.length ? Math.max(...metricValues) : null;
  const trendMeta = TREND_META[trendMetric];
  const mapRegions: RegionRow[] = regionsQuery.data?.regions ?? [];

  return (
    <div className="page-stack">
      <PageHeader
        title="Visão geral"
        subtitle={
          <>
            Panorama das ocorrências de energia no Rio de Janeiro · coleta <b className="mono">#{s.id}</b> em {formatDateTime(s.collectedAt)}
          </>
        }
        actions={
          <>
            <span className="header-chip" title="Horário de atualização informado pela fonte">
              <Clock3 size={14} /> Fonte: {formatRelative(s.stateUpdatedAt, now)}
            </span>
            <OfficialStatus status={s.status} />
          </>
        }
      />

      <NearbyRegionCard />

      <div className="kpi-grid">
        <KpiCard
          label="Clientes sem energia"
          value={fmtInt(s.customersAffected)}
          icon={<Zap size={18} />}
          accent={CHART_COLORS.brand}
          delta={deltaAffected}
          deltaLabel={deltaLabel}
          higherIsBetter={false}
          sparkValues={history.map((p) => p.affected)}
          hint="Consumidores atingidos por interrupções ativas, segundo o totalizador do estado."
          footer={<>de {fmtInt(s.customersTotal)} clientes na concessão</>}
        />
        <KpiCard
          label="Clientes com energia"
          value={fmtPct(s.pctWithPower, 2)}
          icon={<PlugZap size={18} />}
          accent={CHART_COLORS.green}
          delta={deltaPctPower}
          deltaFormat="pp"
          deltaLabel={deltaLabel}
          higherIsBetter
          sparkValues={history.map((p) => p.pctWithPower)}
          hint="Percentual de clientes com energia informado pela Light (100% − clientes afetados / total)."
          footer={<>{fmtDec(100 - s.pctWithPower, 4)}% da base sem energia</>}
        />
        <KpiCard
          label="Ocorrências ativas"
          value={fmtInt(s.occurrencesCount)}
          icon={<Siren size={18} />}
          accent={CHART_COLORS.blue}
          delta={deltaOccurrences}
          deltaLabel={deltaLabel}
          higherIsBetter={false}
          sparkValues={history.map((p) => p.occurrences)}
          hint="Total de ocorrências em aberto na concessão (totalizador do estado)."
          footer={<>{fmtInt(data.situationBreakdown.find((i) => i.situationKey === 'EM_EXECUCAO')?.count ?? 0)} em execução · {fmtInt(data.situationBreakdown.find((i) => i.situationKey === 'EM_DESLOCAMENTO')?.count ?? 0)} em desloc.</>}
        />
        <KpiCard
          label="Equipes mobilizadas"
          value={fmtInt(s.teamsCount)}
          icon={<HardHat size={18} />}
          accent={CHART_COLORS.amber}
          delta={deltaTeams}
          deltaLabel={deltaLabel}
          higherIsBetter
          sparkValues={history.map((p) => p.teams)}
          hint="Equipes em campo ou em deslocamento mobilizadas para o atendimento."
          footer={<>{fmtDec(s.occurrencesCount > 0 ? s.teamsCount / s.occurrencesCount : 0, 2)} equipes por ocorrência ativa</>}
        />
        <KpiCard
          label="Índice CHI"
          value={fmtInt(s.chi)}
          icon={<Gauge size={18} />}
          accent={CHART_COLORS.purple}
          delta={deltaChi}
          deltaFormat="chi"
          deltaLabel={deltaLabel}
          higherIsBetter={false}
          sparkValues={history.map((p) => p.chi)}
          hint="CHI é o indicador de impacto acumulado das interrupções (clientes × tempo de exposição), como reportado pela Light."
          footer={<>impacto acumulado (CHI)</>}
        />
      </div>

      <div className="overview-meta">
        <span><Clock3 size={13} /> Última coleta {formatRelative(s.collectedAt, now)}</span>
        <span><MapIcon size={13} /> {fmtInt(data.coverage.matchedNeighborhoods)} de {fmtInt(data.coverage.apiNeighborhoods)} bairros com polígono · {fmtPct(data.coverage.pctAffectedCovered, 1)} dos clientes afetados cobertos</span>
        <span><Activity size={13} /> {fmtInt(history.length)} ponto{history.length === 1 ? '' : 's'} no histórico recente</span>
        <span><Clock3 size={13} /> Próxima coleta em {data.collector.enabled ? formatCountdown(data.collector.nextRunAt, now) : '—'}</span>
        {data.previous && data.baselineForDelta && data.baselineForDelta.id !== data.previous.id ? (
          <span><ListTree size={13} /> Fonte sem nova atualização desde a coleta #{data.baselineForDelta.id}; os indicadores comparam com essa base</span>
        ) : null}
      </div>

      <Panel
        className="overview-recent-panel"
        title="Mudanças recentes"
        subtitle="Diff automático entre as coletas"
        icon={<ListTree size={16} />}
        action={<Link to="/timeline" className="btn btn-ghost btn-sm">Linha do tempo <ArrowRight size={14} /></Link>}
        bodyClassName="events-body"
      >
        {data.recentEvents.length ? (
          <>
            <ul className="event-list">
              {data.recentEvents.slice(0, 6).map((event) => (
                <EventRow key={event.id} event={event} timeMode="relative" now={now} />
              ))}
            </ul>
            <div className="events-foot">
              <Link to="/comparador" className="text-link">Abrir comparador completo <ArrowRight size={13} /></Link>
            </div>
          </>
        ) : prev ? (
          <div className="empty-inline">
            <span className="empty-inline-icon"><Activity size={20} /></span>
            <strong>Sem mudanças entre as duas últimas coletas</strong>
            <p>Os indicadores estão estáveis. A próxima coleta é consultada automaticamente em {data.collector.enabled ? Math.max(1, Math.round(((Date.parse(data.collector.nextRunAt ?? '') || now) - now) / 1000)) : '—'}s.</p>
          </div>
        ) : (
          <div className="empty-inline">
            <span className="empty-inline-icon"><ListTree size={20} /></span>
            <strong>Linha de base registrada</strong>
            <p>A primeira coleta é a referência. A partir da próxima, novas ocorrências, encerramentos e bairros que melhoram ou pioram aparecem aqui automaticamente.</p>
          </div>
        )}
      </Panel>

      <div className="overview-grid overview-grid-main">
        <Panel
          className="overview-map-panel"
          title="Mapa de impacto"
          subtitle="Clientes sem energia por bairro · geometria oficial da Light sobre OpenStreetMap"
          icon={<MapIcon size={16} />}
          action={<Link to="/mapa" className="btn btn-secondary btn-sm">Abrir mapa completo <ArrowUpRight size={14} /></Link>}
          flush
        >
          <div className="overview-map-wrap">
            <SafeMapView
              regions={mapRegions}
              level="neighborhood"
              metric="impact"
              thresholds={data.thresholds}
              basemap="dark"
              onSelect={(key) => {
                if (key) navigate(`/mapa?level=neighborhood&region=${encodeURIComponent(key)}`);
              }}
            />
            <div className="map-corner-hint">
              <MousePointerClick size={13} /> Clique em um bairro para abrir no mapa
            </div>
            {regionsQuery.isError ? <div className="map-inline-error">Não foi possível carregar os polígonos agora.</div> : null}
          </div>
        </Panel>

        <Panel
          title="Onde a rede está mais afetada"
          subtitle="Bairros ordenados por clientes sem energia nesta coleta"
          icon={<MapPin size={16} />}
          action={<Link to="/bairros" className="btn btn-ghost btn-sm">Ranking <ArrowRight size={14} /></Link>}
          bodyClassName="ranking-body"
        >
          {data.topNeighborhoods.length ? (
            <div className="ranking-list">
              {data.topNeighborhoods.slice(0, 7).map((row, index) => (
                <Link
                  key={row.key}
                  to={`/mapa?level=neighborhood&region=${encodeURIComponent(row.key)}`}
                  className="ranking-row"
                  title={`Abrir ${prettyName(row.name)} no mapa`}
                >
                  <span className="ranking-index mono">{String(index + 1).padStart(2, '0')}</span>
                  <div className="ranking-main">
                    <div className="ranking-line">
                      <div className="ranking-name">
                        <strong>{prettyName(row.name)}</strong>
                        <span>{prettyName(row.municipality ?? '')}</span>
                      </div>
                      <div className="ranking-value">
                        <span className="mono">{fmtInt(row.affected)}</span>
                        <DeltaChip value={row.delta?.affected ?? null} higherIsBetter={false} size="sm" />
                      </div>
                    </div>
                    <span className="bar-track bar-track-wide" aria-hidden="true">
                      <i style={{ width: `${Math.max(row.affected > 0 ? 2 : 0, (row.affected / maxRanking) * 100)}%`, background: IMPACT_META[row.impact].color }} />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState title="Sem bairros com dados" description="Aguardando a primeira coleta por bairro." />
          )}
          <div className="ranking-foot">
            <span><i className="dot dot-extreme" /> {fmtInt(data.coverage.affectedTotal)} clientes sem energia no total</span>
            <Link to="/comparador">Comparar coletas <ArrowRight size={13} /></Link>
          </div>
        </Panel>
      </div>

      <div className="overview-grid overview-grid-secondary">
        <Panel
          title="Evolução dos indicadores"
          subtitle={`${trendMeta.label} · ${trendRange === 'all' ? 'todo o histórico' : `últimas ${trendRange === '1h' ? '1 hora' : trendRange === '6h' ? '6 horas' : trendRange === '12h' ? '12 horas' : trendRange === '24h' ? '24 horas' : trendRange === '7d' ? '7 dias' : '30 dias'}`}`}
          icon={<Activity size={16} />}
          action={<Segmented options={RANGE_OPTIONS} value={trendRange} onChange={setTrendRange} ariaLabel="Período do gráfico" />}
          bodyClassName="trend-body"
        >
          <div className="trend-toolbar">
            <Segmented
              options={[
                { value: 'affected', label: 'Sem energia' },
                { value: 'occurrences', label: 'Ocorrências' },
                { value: 'teams', label: 'Equipes' },
                { value: 'chi', label: 'CHI' },
              ]}
              value={trendMetric}
              onChange={(value) => setTrendMetric(value as TrendMetric)}
              ariaLabel="Indicador do gráfico"
              size="md"
            />
            {seriesQuery.isFetching && !seriesQuery.isLoading ? <span className="inline-loading"><span className="spinner spinner-sm" /> atualizando</span> : null}
          </div>

          {trendOption && seriesPoints.length > 0 ? (
            <>
              <Chart option={trendOption} height={264} ariaLabel={`Evolução de ${trendMeta.label}`} />
              <div className="chart-stats">
                <div className="chart-stat">
                  <span>Mínimo no período</span>
                  <strong className="mono">{minMetric === null ? '—' : trendMetric === 'chi' ? fmtDec(minMetric, 2) : fmtInt(minMetric)}</strong>
                </div>
                <div className="chart-stat">
                  <span>Máximo no período</span>
                  <strong className="mono">{maxMetric === null ? '—' : trendMetric === 'chi' ? fmtDec(maxMetric, 2) : fmtInt(maxMetric)}</strong>
                </div>
                <div className="chart-stat">
                  <span>Último valor</span>
                  <strong className="mono">{lastPoint ? (trendMetric === 'chi' ? fmtDec(lastPoint.chi, 2) : fmtInt(lastPoint[trendMetric])) : '—'}</strong>
                </div>
                <div className="chart-stat">
                  <span>Variação {trendRange === 'all' ? 'no histórico' : 'no período'}</span>
                  <DeltaChip value={variation} format={trendMetric === 'chi' ? 'chi' : 'int'} higherIsBetter={trendMeta.higherIsBetter} size="sm" />
                </div>
              </div>
              {seriesPoints.length === 1 ? (
                <p className="chart-note">Há apenas uma coleta neste período. A linha será desenhada a partir da próxima coleta.</p>
              ) : null}
            </>
          ) : seriesQuery.isLoading ? (
            <div className="chart-placeholder"><span className="spinner" /> Carregando série histórica…</div>
          ) : (
            <div className="chart-empty-inline">
              <EmptyState
                title="Sem coletas neste período"
                description="O histórico começa na primeira coleta. Escolha um período maior ou veja todo o histórico."
                action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setTrendRange('all')}>Ver todo o histórico</button>}
              />
            </div>
          )}
        </Panel>

        <Panel
          title="Situação das ocorrências"
          subtitle={`${fmtInt(totalSituations)} ocorrências ativas por estágio e faixa de duração`}
          icon={<PieChart size={16} />}
          bodyClassName="status-body"
        >
          <div className="stage-block">
            <div className="donut-chart">
              {donutOption ? <Chart option={donutOption} height={152} ariaLabel="Distribuição das ocorrências por situação" /> : null}
              <div className="donut-center">
                <strong className="mono">{fmtInt(totalSituations)}</strong>
                <span>ativas</span>
              </div>
            </div>
            <div className="stage-legend">
              {data.situationBreakdown.map((item) => (
                <div key={item.situationKey} className="stage-legend-row">
                  <i style={{ background: SITUATION_COLORS[item.situationKey] ?? '#6e8096' }} aria-hidden="true" />
                  <div className="stage-legend-copy">
                    <strong>{item.situation}</strong>
                    <span>{fmtInt(item.affected)} clientes afetados</span>
                  </div>
                  <div className="stage-legend-value">
                    <b className="mono">{fmtInt(item.count)}</b>
                    <span>{totalSituations ? fmtDec((item.count / totalSituations) * 100, 1) : '0,0'}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="aging-block">
            <div className="subsection-head">
              <h3>Tempo de duração</h3>
              <span className="muted">ocorrências por faixa</span>
            </div>
            <div className="aging-list">
              {data.aging.map((item) => (
                <div className="aging-row" key={item.bucket}>
                  <span className="aging-label">{item.bucket}</span>
                  <div className="aging-bar">
                    <span className="bar-track bar-track-wide" aria-hidden="true">
                      <i style={{ width: `${Math.max(item.count > 0 ? 2 : 0, (item.count / maxAging) * 100)}%`, background: AGING_COLORS[item.bucket] ?? '#6e8096' }} />
                    </span>
                  </div>
                  <span className="aging-count mono">{fmtInt(item.count)}</span>
                  <span className="aging-affected mono" title="Clientes afetados nesta faixa">{fmtInt(item.affected)}</span>
                </div>
              ))}
            </div>
          </div>
        </Panel>
      </div>

      <Panel
          className="overview-top-occurrences-panel"
          title="Ocorrências de maior impacto"
          subtitle="As que mais afetam clientes nesta coleta — clique para ver o histórico individual"
          icon={<Siren size={16} />}
          action={<Link to="/ocorrencias" className="btn btn-ghost btn-sm">Ver todas <ArrowRight size={14} /></Link>}
          flush
          bodyClassName="overview-table-body"
        >
          {data.topOccurrences.length ? (
            <>
            <div className="table-scroll overview-desktop-table">
              <table className="data-table occurrence-mini-table">
                <thead>
                  <tr>
                    <th>Ocorrência</th>
                    <th>Local</th>
                    <th>Situação</th>
                    <th>Tipo</th>
                    <th className="align-right">Clientes</th>
                    <th className="align-right">Duração</th>
                    <th className="align-right">Equipes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topOccurrences.map((occ) => (
                    <tr key={occ.number} className="is-clickable" onClick={() => setSelectedOccurrence(occ.number)}>
                      <td>
                        <button type="button" className="occ-number mono" onClick={() => setSelectedOccurrence(occ.number)}>
                          #{occ.number}
                        </button>
                      </td>
                      <td>
                        <div className="occ-place">
                          <strong>{prettyName(occ.neighborhood)}</strong>
                          <span>{prettyName(occ.municipality)}</span>
                        </div>
                      </td>
                      <td><SituationBadge situation={occ.situation} /></td>
                      <td><TypeBadge type={occ.type} /></td>
                      <td className="align-right mono">
                        <strong>{fmtInt(occ.affected)}</strong>
                      </td>
                      <td className="align-right mono">{fmtHours(occ.durationHours)}</td>
                      <td className="align-right mono">{occ.teams.length ? occ.teams.slice(0, 2).join(', ') : <span className="muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mobile-card-list overview-mobile-list">
              {data.topOccurrences.map((occ) => (
                <button
                  type="button"
                  key={occ.number}
                  className="mobile-card occ-mobile-card"
                  onClick={() => setSelectedOccurrence(occ.number)}
                  aria-label={`Abrir detalhes da ocorrência ${occ.number}`}
                >
                  <span className="occ-mobile-head">
                    <span className="occ-number mono">#{occ.number}</span>
                    <SituationBadge situation={occ.situation} />
                  </span>
                  <span className="occ-mobile-place">
                    <strong>{prettyName(occ.neighborhood)}</strong>
                    <span>{prettyName(occ.municipality)}</span>
                  </span>
                  <span className="occ-mobile-primary">
                    <span>
                      <small>Clientes afetados</small>
                      <strong className="mono">{fmtInt(occ.affected)}</strong>
                    </span>
                    <TypeBadge type={occ.type} />
                  </span>
                  <span className="mobile-card-stats">
                    <span><small>Duração</small><b className="mono">{fmtHours(occ.durationHours)}</b></span>
                    <span className="is-wide"><small>Equipes</small><b className="mono">{occ.teams.length ? occ.teams.slice(0, 3).join(', ') : '—'}</b></span>
                  </span>
                </button>
              ))}
            </div>
            </>
          ) : (
            <EmptyState title="Nenhuma ocorrência ativa" description="A fonte não retornou ocorrências nesta coleta." />
          )}
      </Panel>

      <footer className="page-footnote">
        <span><strong>Fonte:</strong> Light · Mapa de Ocorrências (dados públicos, REN 1137) · atualização da fonte em {formatDateTime(s.stateUpdatedAt)}</span>
        <span><strong>Nota:</strong> o índice de impacto do Cobra Light é uma classificação própria baseada em clientes sem energia; não substitui o status oficial da distribuidora.</span>
      </footer>

      <OccurrenceDrawer number={selectedOccurrence} onClose={() => setSelectedOccurrence(null)} />
    </div>
  );
}
