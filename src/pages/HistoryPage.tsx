import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { EChartsOption } from 'echarts';
import {
  Activity,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  Clock3,
  Database,
  Gauge,
  HardHat,
  Timer,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { Chart, areaGradient, CHART_COLORS, CHART_FONT, TIME_AXIS_BASE, TOOLTIP_BASE, VALUE_AXIS_BASE } from '@/components/Chart';
import { Segmented } from '@/components/Segmented';
import { DeltaChip } from '@/components/Badges';
import { EmptyState, ErrorState, PanelSkeleton } from '@/components/Feedback';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtCompact, fmtDec, fmtDuration, fmtInt, formatDateTime, formatHM, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import {
  buildCustomWindow,
  HISTORY_RANGE_LABEL,
  HISTORY_RANGE_OPTIONS,
  isLongWindow,
  toBrtInputValue,
  type CustomWindow,
  type HistoryRange,
  type PresetRange,
} from '@/lib/historyRange';
import type { SeriesResponse, SnapshotsResponse } from '@shared/types';

const shortDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });

function spanLabel(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}min`;
  if (seconds < 86400) return `${fmtDec(seconds / 3600, 1)} h`;
  return `${fmtDec(seconds / 86400, 1)} dias`;
}

function tooltipDate(ms: number): string {
  return formatDateTime(new Date(ms).toISOString());
}

function tooltipLine(color: string, label: string, value: string): string {
  return `<div style="display:flex;align-items:center;gap:8px;font-size:12px;margin-top:4px">
    <span style="width:8px;height:8px;border-radius:50%;background:${color};display:inline-block"></span>
    <span style="color:#40566a">${label}</span>
    <b style="margin-left:auto;font-family:'JetBrains Mono Variable',monospace">${value}</b>
  </div>`;
}

export function HistoryPage() {
  const now = useNow(30_000);
  const [range, setRange] = useState<HistoryRange>('24h');
  const [custom, setCustom] = useState<CustomWindow | null>(null);
  const [draftStart, setDraftStart] = useState('');
  const [draftEnd, setDraftEnd] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);

  const usingCustom = range === 'custom' && custom !== null;
  const seriesQuery = useQuery({
    queryKey: QUERY_KEYS.series(usingCustom ? `custom:${custom.start}:${custom.end}` : range),
    queryFn: () =>
      apiGet<SeriesResponse>(
        '/api/series',
        usingCustom ? { start: custom.start, end: custom.end, maxPoints: 600 } : { range, maxPoints: 600 },
      ),
    // Período personalizado é uma janela fechada no passado: não precisa atualizar sozinho.
    refetchInterval: usingCustom ? false : 30_000,
  });
  const snapshotsQuery = useQuery({
    queryKey: QUERY_KEYS.snapshots,
    queryFn: () => apiGet<SnapshotsResponse>('/api/snapshots', { limit: 1 }),
    refetchInterval: 30_000,
  });

  const series = seriesQuery.data;
  const points = series?.points ?? [];
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const totalSnapshots = snapshotsQuery.data?.total ?? 0;
  const latest = snapshotsQuery.data?.items[0] ?? null;
  const changeStats = snapshotsQuery.data?.changeStats;
  const rangeLabel = HISTORY_RANGE_LABEL[range];

  // Preenche os campos de data/hora com a janela atual (em BRT) enquanto a pessoa não mexe neles.
  useEffect(() => {
    if (range === 'custom' || draftStart || draftEnd) return;
    const firstT = series?.first?.collectedAt ?? firstPoint?.t;
    const lastT = series?.last?.collectedAt ?? lastPoint?.t;
    if (!firstT || !lastT) return;
    setDraftStart(toBrtInputValue(firstT));
    setDraftEnd(toBrtInputValue(lastT));
  }, [range, draftStart, draftEnd, series, firstPoint, lastPoint]);

  function choosePreset(next: PresetRange) {
    setRange(next);
    setCustom(null);
    setDateError(null);
    setDraftStart('');
    setDraftEnd('');
  }

  function applyCustom() {
    const { window, error } = buildCustomWindow(draftStart, draftEnd);
    if (!window) {
      setDateError(error);
      return;
    }
    setDateError(null);
    setCustom(window);
    setRange('custom');
  }

  function clearCustom() {
    choosePreset('24h');
  }

  const longWindow = isLongWindow(firstPoint?.t, lastPoint?.t);

  const options = useMemo(() => {
    if (!points.length) return { affected: null as EChartsOption | null, operations: null as EChartsOption | null, chi: null as EChartsOption | null };
    const xAxis = {
      ...TIME_AXIS_BASE,
      axisLabel: { ...TIME_AXIS_BASE.axisLabel, formatter: (value: number) => (longWindow ? shortDate.format(value) : formatHM(value)) },
    };
    const axisPointer = { type: 'line' as const, lineStyle: { color: '#b9c8d3', type: 'dashed' as const } };

    const affected: EChartsOption = {
      animationDuration: 450,
      grid: { left: 58, right: 22, top: 24, bottom: 30 },
      textStyle: { fontFamily: CHART_FONT },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        axisPointer,
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const [ms, value] = p.value as [number, number];
          const point = points.find((item) => Date.parse(item.t) === ms);
          return `<div style="font-size:11px;color:#5f7487;margin-bottom:5px">${tooltipDate(ms)}</div>
            <div style="display:flex;gap:14px;align-items:center;font-size:12px">
              <span style="width:8px;height:8px;border-radius:50%;background:${CHART_COLORS.brand};display:inline-block"></span>
              <span style="color:#40566a">Clientes sem energia</span>
              <b style="margin-left:auto;font-family:'JetBrains Mono Variable',monospace">${fmtInt(value)}</b>
            </div>
            ${point ? `<div style="margin-top:4px;font-size:11px;color:#5f7487">${fmtDec(point.pctWithPower, 3)}% com energia · ${fmtInt(point.occurrences)} ocorrências · ${fmtInt(point.teams)} equipes</div>` : ''}`;
        },
      },
      xAxis,
      yAxis: { ...VALUE_AXIS_BASE, scale: true, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtCompact(value) } },
      series: [
        {
          name: 'Clientes sem energia',
          type: 'line',
          data: points.map((p) => [Date.parse(p.t), p.affected]),
          smooth: 0.25,
          showSymbol: points.length <= 36,
          symbol: 'circle',
          symbolSize: 6,
          lineStyle: { color: CHART_COLORS.brand, width: 2.3 },
          itemStyle: { color: CHART_COLORS.brand, borderColor: '#ffffff', borderWidth: 2 },
          areaStyle: { color: areaGradient(CHART_COLORS.brand, 0.25) },
          markLine:
            points.length > 1
              ? {
                  silent: true,
                  symbol: 'none',
                  lineStyle: { color: 'rgba(208, 95, 0, 0.4)', type: 'dashed', width: 1 },
                  label: { color: '#5f7487', fontSize: 10, formatter: (p: any) => `média ${fmtInt(p.value)}`, position: 'insideEndTop' },
                  data: [{ type: 'average' }],
                }
              : undefined,
        },
      ],
    };

    const operations: EChartsOption = {
      animationDuration: 450,
      grid: { left: 50, right: 50, top: 38, bottom: 30 },
      textStyle: { fontFamily: CHART_FONT },
      legend: {
        top: 2,
        right: 4,
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 16,
        textStyle: { color: '#5f7487', fontSize: 11, fontFamily: CHART_FONT },
        data: ['Ocorrências ativas', 'Equipes mobilizadas'],
      },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        axisPointer,
        formatter: (params: any) => {
          const list = Array.isArray(params) ? params : [params];
          if (!list.length) return '';
          const ms = list[0].value[0] as number;
          const rows = list.map((p: any) => tooltipLine(p.color, p.seriesName, fmtInt(p.value[1]))).join('');
          return `<div style="font-size:11px;color:#5f7487;margin-bottom:4px">${tooltipDate(ms)}</div>${rows}`;
        },
      },
      xAxis,
      yAxis: [
        { ...VALUE_AXIS_BASE, scale: true, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtInt(Math.round(value)) } },
        { ...VALUE_AXIS_BASE, scale: true, splitLine: { show: false }, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtInt(Math.round(value)) } },
      ],
      series: [
        {
          name: 'Ocorrências ativas',
          type: 'line',
          data: points.map((p) => [Date.parse(p.t), p.occurrences]),
          smooth: 0.25,
          showSymbol: points.length <= 36,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { color: CHART_COLORS.blue, width: 2 },
          itemStyle: { color: CHART_COLORS.blue, borderColor: '#ffffff', borderWidth: 1.5 },
          areaStyle: { color: areaGradient(CHART_COLORS.blue, 0.14) },
        },
        {
          name: 'Equipes mobilizadas',
          type: 'line',
          yAxisIndex: 1,
          data: points.map((p) => [Date.parse(p.t), p.teams]),
          smooth: 0.25,
          showSymbol: points.length <= 36,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { color: CHART_COLORS.amber, width: 1.8 },
          itemStyle: { color: CHART_COLORS.amber, borderColor: '#ffffff', borderWidth: 1.5 },
        },
      ],
    };

    const chi: EChartsOption = {
      animationDuration: 450,
      grid: { left: 54, right: 20, top: 24, bottom: 30 },
      textStyle: { fontFamily: CHART_FONT },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        axisPointer,
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const [ms, value] = p.value as [number, number];
          return `<div style="font-size:11px;color:#5f7487;margin-bottom:4px">${tooltipDate(ms)}</div>${tooltipLine(CHART_COLORS.purple, 'Índice CHI', fmtDec(value, 2))}`;
        },
      },
      xAxis,
      yAxis: { ...VALUE_AXIS_BASE, scale: true, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtCompact(value) } },
      series: [
        {
          name: 'Índice CHI',
          type: 'line',
          data: points.map((p) => [Date.parse(p.t), p.chi]),
          smooth: 0.25,
          showSymbol: points.length <= 36,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { color: CHART_COLORS.purple, width: 2 },
          itemStyle: { color: CHART_COLORS.purple, borderColor: '#ffffff', borderWidth: 1.5 },
          areaStyle: { color: areaGradient(CHART_COLORS.purple, 0.16) },
        },
      ],
    };

    return { affected, operations, chi };
  }, [points, longWindow]);

  const windowSubtitle = firstPoint && lastPoint
    ? `${rangeLabel} · ${fmtInt(series?.snapshotsInRange ?? points.length)} coleta${(series?.snapshotsInRange ?? points.length) === 1 ? '' : 's'} · ${formatDateTime(firstPoint.t)} → ${formatDateTime(lastPoint.t)}`
    : rangeLabel;

  const affectedVariation = firstPoint && lastPoint && points.length > 1 ? lastPoint.affected - firstPoint.affected : null;
  const coveredSeconds = firstPoint && lastPoint ? (Date.parse(lastPoint.t) - Date.parse(firstPoint.t)) / 1000 : null;
  const chiValues = points.map((point) => point.chi);
  const minChi = chiValues.length ? Math.min(...chiValues) : null;
  const maxChi = chiValues.length ? Math.max(...chiValues) : null;
  const coversAllHistory = points.length > 0 && totalSnapshots > 0 && (series?.snapshotsInRange ?? 0) >= totalSnapshots;

  return (
    <div className="page-stack">
      <PageHeader
        title="Histórico"
        subtitle="Gráficos das coletas do Monitor Light: acompanhe clientes sem energia, ocorrências, equipes e índice CHI ao longo do tempo e filtre pelo período que quiser."
        actions={
          <>
            <span className="header-chip"><Database size={14} /> {fmtInt(totalSnapshots)} coletas armazenadas</span>
            <span className="header-chip"><Clock3 size={14} /> Última {formatRelative(latest?.collectedAt, now)}</span>
            <Link to="/sistema" className="btn btn-secondary btn-sm"><Database size={14} /> Coletas e execuções</Link>
          </>
        }
      />

      <div className="panel history-filter-bar">
        <div className="history-filter-row">
          <div className="history-filter-presets">
            <span className="history-filter-label"><CalendarRange size={14} /> Período</span>
            <Segmented
              options={HISTORY_RANGE_OPTIONS}
              value={range === 'custom' ? '' : range}
              onChange={(value) => choosePreset(value as PresetRange)}
              ariaLabel="Período do histórico"
            />
          </div>
          <form
            className="history-date-form"
            onSubmit={(event) => {
              event.preventDefault();
              applyCustom();
            }}
          >
            <label className="history-date-field">
              <span>De (BRT)</span>
              <input
                type="datetime-local"
                value={draftStart}
                max={draftEnd || undefined}
                step={60}
                onChange={(event) => setDraftStart(event.target.value)}
                aria-label="Início do período personalizado (horário de Brasília)"
              />
            </label>
            <label className="history-date-field">
              <span>Até (BRT)</span>
              <input
                type="datetime-local"
                value={draftEnd}
                min={draftStart || undefined}
                step={60}
                onChange={(event) => setDraftEnd(event.target.value)}
                aria-label="Fim do período personalizado (horário de Brasília)"
              />
            </label>
            <button type="submit" className="btn btn-primary btn-sm history-date-apply">Aplicar</button>
            {usingCustom ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearCustom}><X size={14} /> Limpar</button>
            ) : null}
          </form>
        </div>
        {dateError ? <p className="history-date-error" role="alert">{dateError}</p> : null}
        {usingCustom && custom ? (
          <p className="history-filter-active">
            <CheckCircle2 size={14} /> Período personalizado: <b>{formatDateTime(custom.start)}</b> até <b>{formatDateTime(custom.end)}</b> (horário de Brasília)
          </p>
        ) : null}
      </div>

      {!points.length ? (
        <Panel title="Séries de acompanhamento" subtitle={windowSubtitle} icon={<Activity size={16} />} bodyClassName="history-state-body">
          {seriesQuery.isLoading ? (
            <PanelSkeleton rows={5} height={320} />
          ) : seriesQuery.isError ? (
            <ErrorState error={seriesQuery.error} onRetry={() => seriesQuery.refetch()} />
          ) : (
            <EmptyState
              icon={<CalendarRange size={22} />}
              title="Nenhuma coleta neste período"
              description={
                usingCustom
                  ? 'Não há coletas dentro do período personalizado. Escolha outras datas ou limpe o filtro.'
                  : 'Não há registros dentro da janela selecionada. Amplie o período para ver as coletas disponíveis.'
              }
              action={
                usingCustom ? (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={clearCustom}>Limpar filtro</button>
                ) : (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => choosePreset('all')}>Ver todo o histórico</button>
                )
              }
            />
          )}
        </Panel>
      ) : (
        <>
          {coversAllHistory && range !== 'all' && !usingCustom ? (
            <p className="chart-note history-range-note">
              O histórico disponível ainda tem {fmtInt(totalSnapshots)} coleta{totalSnapshots === 1 ? '' : 's'}, desde {formatDateTime(firstPoint.t)}.
              Por isso “{rangeLabel}” mostra as mesmas coletas de “Tudo” por enquanto — conforme novas coletas chegam, o período passa a ter dados próprios.
            </p>
          ) : null}

          <div className="mini-stats history-stats">
            <article className="mini-stat panel">
              <span className="mini-stat-icon accent-blue"><Database size={16} /></span>
              <div>
                <span className="mini-stat-label">Coletas na janela</span>
                <strong className="mini-stat-value mono">{fmtInt(series?.snapshotsInRange ?? 0)}</strong>
                <span className="mini-stat-sub">de {fmtInt(totalSnapshots)} no histórico</span>
              </div>
            </article>
            <article className="mini-stat panel">
              <span className="mini-stat-icon accent-teal"><CalendarRange size={16} /></span>
              <div>
                <span className="mini-stat-label">Janela exibida</span>
                <strong className="mini-stat-value mono">{spanLabel(coveredSeconds)}</strong>
                <span className="mini-stat-sub">{formatDateTime(firstPoint.t)} → {formatDateTime(lastPoint.t)}</span>
              </div>
            </article>
            <article className="mini-stat panel">
              <span className="mini-stat-icon accent-amber"><Timer size={16} /></span>
              <div>
                <span className="mini-stat-label">Intervalo médio entre coletas</span>
                <strong className="mini-stat-value mono">{fmtDuration(series?.stats.avgIntervalSeconds ?? null)}</strong>
                <span className="mini-stat-sub">no período selecionado</span>
              </div>
            </article>
            <article className="mini-stat panel">
              <span className="mini-stat-icon accent-brand"><TrendingUp size={16} /></span>
              <div>
                <span className="mini-stat-label">Variação de clientes sem energia</span>
                <div className="mini-stat-delta"><DeltaChip value={affectedVariation} higherIsBetter={false} size="md" /></div>
                <span className="mini-stat-sub">{fmtInt(firstPoint.affected)} → {fmtInt(lastPoint.affected)} na janela</span>
              </div>
            </article>
          </div>

          <Panel
            title="Clientes sem energia"
            subtitle="Consumidores atingidos por interrupções ativas em cada coleta, com a média do período."
            icon={<Zap size={16} />}
            action={
              <div className="chart-head-stats">
                <span><small>Mínimo</small><b className="mono">{fmtInt(series?.stats.minAffected)}</b></span>
                <span><small>Máximo</small><b className="mono">{fmtInt(series?.stats.maxAffected)}</b></span>
                <span><small>Último</small><b className="mono">{fmtInt(lastPoint?.affected)}</b></span>
              </div>
            }
            bodyClassName="history-chart-body"
          >
            {options.affected ? <Chart option={options.affected} height={320} ariaLabel="Clientes sem energia ao longo do tempo" /> : null}
          </Panel>

          <div className="history-chart-duo">
            <Panel
              title="Operação em campo"
              subtitle="Ocorrências ativas e equipes mobilizadas nas mesmas coletas — duas escalas independentes."
              icon={<HardHat size={16} />}
              action={
                <div className="chart-head-stats">
                  <span><small>Ocorrências agora</small><b className="mono">{fmtInt(lastPoint?.occurrences)}</b></span>
                  <span><small>Equipes agora</small><b className="mono">{fmtInt(lastPoint?.teams)}</b></span>
                </div>
              }
              bodyClassName="history-chart-body"
            >
              {options.operations ? <Chart option={options.operations} height={260} ariaLabel="Ocorrências e equipes ao longo do tempo" /> : null}
            </Panel>

            <Panel
              title="Índice CHI"
              subtitle="Impacto acumulado das interrupções (clientes × tempo), como informado pela Light."
              icon={<Gauge size={16} />}
              action={
                <div className="chart-head-stats">
                  <span><small>Mínimo</small><b className="mono">{fmtDec(minChi, 1)}</b></span>
                  <span><small>Máximo</small><b className="mono">{fmtDec(maxChi, 1)}</b></span>
                  <span><small>Último</small><b className="mono">{fmtDec(lastPoint?.chi, 2)}</b></span>
                </div>
              }
              bodyClassName="history-chart-body"
            >
              {options.chi ? <Chart option={options.chi} height={260} ariaLabel="Índice CHI ao longo do tempo" /> : null}
            </Panel>
          </div>

          {points.length === 1 ? (
            <p className="chart-note">O período tem uma única coleta. As linhas serão desenhadas a partir da próxima atualização; amplie o período para ver mais pontos.</p>
          ) : null}
          {seriesQuery.isFetching ? (
            <span className="inline-loading history-updating"><span className="spinner spinner-sm" /> atualizando série</span>
          ) : null}
        </>
      )}

      {changeStats ? (
        <div className="snapshot-change-summary panel" aria-label="Resumo de mudanças entre coletas">
          <div className="snapshot-change-stat">
            <span>Coletas que mudaram</span>
            <strong className="mono">{fmtInt(changeStats.changedCount)} <small>de {fmtInt(totalSnapshots)}</small></strong>
            <p>com mudanças detectadas em relação à coleta anterior</p>
          </div>
          <div className="snapshot-change-stat">
            <span>Coletas iguais</span>
            <strong className="mono">{fmtInt(changeStats.unchangedCount)}</strong>
            <p>repetiram os mesmos dados da coleta anterior</p>
          </div>
          <div className="snapshot-change-stat is-accent">
            <span>Tempo médio para mudar</span>
            <strong className="mono">{changeStats.avgChangeIntervalSeconds === null ? '—' : fmtDuration(changeStats.avgChangeIntervalSeconds)}</strong>
            <p>intervalo médio entre coletas em que os dados realmente mudaram</p>
          </div>
          <div className="snapshot-change-stat">
            <span>Última mudança</span>
            <strong className="mono">{changeStats.lastChangedSnapshotId ? `#${changeStats.lastChangedSnapshotId}` : '—'}</strong>
            <p>{changeStats.lastChangedAt ? `${formatDateTime(changeStats.lastChangedAt)} · ${formatRelative(changeStats.lastChangedAt, now)}` : 'sem mudanças desde a linha de base'}</p>
          </div>
        </div>
      ) : null}

      <footer className="page-footnote">
        <span><strong>Fonte:</strong> Light · totalizador do estado (RJ) para os indicadores e listas por município/bairro para os detalhes. Cada ponto dos gráficos é uma coleta concluída pelo Monitor Light.</span>
        <span><strong>Coletas registradas e execuções do coletor:</strong> a lista completa, com horário, duração, gatilho e falhas, fica em <Link to="/sistema" className="text-link">Fontes e coleta <ArrowRight size={13} /></Link>.</span>
      </footer>
    </div>
  );
}
