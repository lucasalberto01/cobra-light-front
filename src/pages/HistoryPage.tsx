import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { EChartsOption } from 'echarts';
import { Activity, CalendarRange, CheckCircle2, Clock3, Database, GitCompare, History, RefreshCw, Timer, TrendingUp } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { Chart, areaGradient, CHART_COLORS, CHART_FONT, TIME_AXIS_BASE, TOOLTIP_BASE, VALUE_AXIS_BASE } from '@/components/Chart';
import { Segmented } from '@/components/Segmented';
import { DeltaChip } from '@/components/Badges';
import { EmptyState, ErrorState, PanelSkeleton } from '@/components/Feedback';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtCompact, fmtDec, fmtDuration, fmtInt, formatDateTime, formatHM, formatLatency, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import type { SeriesResponse, SnapshotsResponse, SnapshotOption, SnapshotChangeStatus } from '@shared/types';

type RangeKey = '1h' | '6h' | '12h' | '24h' | '7d' | '30d' | 'all';

const CHANGE_LABEL: Record<SnapshotChangeStatus, string> = {
  baseline: 'Linha de base',
  changed: 'Mudou',
  unchanged: 'Igual à anterior',
};

function changeTitle(snap: SnapshotOption): string {
  if (snap.changeStatus === 'baseline') return 'Primeira coleta do histórico; serve de base para as próximas.';
  if (snap.changeStatus === 'unchanged') return 'Os dados repetem os da coleta anterior — nenhuma mudança detectada.';
  return snap.eventCount
    ? `${snap.eventCount} mudança${snap.eventCount === 1 ? '' : 's'} detectada${snap.eventCount === 1 ? '' : 's'} em relação à coleta anterior.`
    : 'Indicadores diferentes da coleta anterior.';
}

const RANGE_OPTIONS: Array<{ value: RangeKey; label: string }> = [
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '12h', label: '12h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: 'all', label: 'Tudo' },
];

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

export function HistoryPage() {
  const now = useNow(30_000);
  const [range, setRange] = useState<RangeKey>('24h');
  const [visibleSnapshots, setVisibleSnapshots] = useState(20);

  const seriesQuery = useQuery({
    queryKey: QUERY_KEYS.series(range),
    queryFn: () => apiGet<SeriesResponse>('/api/series', { range, maxPoints: 600 }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const snapshotsQuery = useQuery({
    queryKey: QUERY_KEYS.snapshots,
    queryFn: () => apiGet<SnapshotsResponse>('/api/snapshots', { limit: 1000 }),
    refetchInterval: 30_000,
  });

  const series = seriesQuery.data;
  const points = series?.points ?? [];
  const isLong = ['7d', '30d', 'all'].includes(range);

  const options = useMemo(() => {
    if (!points.length) return { affected: null as EChartsOption | null, operations: null as EChartsOption | null };
    const xAxis = {
      ...TIME_AXIS_BASE,
      axisLabel: { ...TIME_AXIS_BASE.axisLabel, formatter: (value: number) => (isLong ? shortDate.format(value) : formatHM(value)) },
    };
    const affected: EChartsOption = {
      animationDuration: 450,
      grid: { left: 58, right: 22, top: 24, bottom: 30 },
      textStyle: { fontFamily: CHART_FONT },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: '#42566f', type: 'dashed' } },
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const [ms, value] = p.value as [number, number];
          const point = points.find((item) => Date.parse(item.t) === ms);
          return `<div style="font-size:11px;color:#93a5ba;margin-bottom:5px">${tooltipDate(ms)}</div>
            <div style="display:flex;gap:14px;align-items:center;font-size:12px">
              <span style="width:8px;height:8px;border-radius:50%;background:${CHART_COLORS.brand};display:inline-block"></span>
              <span style="color:#c9d5e3">Clientes sem energia</span>
              <b style="margin-left:auto;font-family:'JetBrains Mono Variable',monospace">${fmtInt(value)}</b>
            </div>
            ${point ? `<div style="margin-top:4px;font-size:11px;color:#93a5ba">${fmtDec(point.pctWithPower, 3)}% com energia · ${fmtInt(point.occurrences)} ocorrências · ${fmtInt(point.teams)} equipes</div>` : ''}`;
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
          itemStyle: { color: CHART_COLORS.brand, borderColor: '#0d141d', borderWidth: 2 },
          areaStyle: { color: areaGradient(CHART_COLORS.brand, 0.25) },
          markLine:
            points.length > 1
              ? {
                  silent: true,
                  symbol: 'none',
                  lineStyle: { color: 'rgba(197, 242, 77, 0.4)', type: 'dashed', width: 1 },
                  label: { color: '#9fb0c5', fontSize: 10, formatter: (p: any) => `média ${fmtInt(p.value)}`, position: 'insideEndTop' },
                  data: [{ type: 'average' }],
                }
              : undefined,
        },
      ],
    };

    const operations: EChartsOption = {
      animationDuration: 450,
      grid: { left: 50, right: 50, top: 34, bottom: 30 },
      textStyle: { fontFamily: CHART_FONT },
      legend: {
        top: 0,
        right: 4,
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 16,
        textStyle: { color: '#93a5ba', fontSize: 11, fontFamily: CHART_FONT },
        data: ['Ocorrências ativas', 'Equipes mobilizadas'],
      },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: '#42566f', type: 'dashed' } },
        formatter: (params: any) => {
          const list = Array.isArray(params) ? params : [params];
          if (!list.length) return '';
          const ms = list[0].value[0] as number;
          const rows = list
            .map(
              (p: any) =>
                `<div style="display:flex;align-items:center;gap:8px;font-size:12px;margin-top:4px"><span style="width:8px;height:8px;border-radius:50%;background:${p.color};display:inline-block"></span><span style="color:#c9d5e3">${p.seriesName}</span><b style="margin-left:auto;font-family:'JetBrains Mono Variable',monospace">${fmtInt(p.value[1])}</b></div>`,
            )
            .join('');
          return `<div style="font-size:11px;color:#93a5ba;margin-bottom:4px">${tooltipDate(ms)}</div>${rows}`;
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
          itemStyle: { color: CHART_COLORS.blue, borderColor: '#0d141d', borderWidth: 1.5 },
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
          itemStyle: { color: CHART_COLORS.amber, borderColor: '#0d141d', borderWidth: 1.5 },
        },
      ],
    };
    return { affected, operations };
  }, [points, isLong]);

  const snapshots = snapshotsQuery.data?.items ?? [];
  const changeStats = snapshotsQuery.data?.changeStats;
  const ascending = useMemo(() => [...snapshots].sort((a, b) => a.id - b.id), [snapshots]);
  const previousMap = useMemo(() => {
    const map = new Map<number, SnapshotOption>();
    for (let i = 1; i < ascending.length; i++) map.set(ascending[i].id, ascending[i - 1]);
    return map;
  }, [ascending]);
  const latest = snapshots[0] ?? null;
  const first = ascending[0] ?? null;
  const coveredSeconds = latest && first ? (Date.parse(latest.collectedAt) - Date.parse(first.collectedAt)) / 1000 : null;

  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const affectedVariation = firstPoint && lastPoint && points.length > 1 ? lastPoint.affected - firstPoint.affected : null;

  return (
    <div className="page-stack">
      <PageHeader
        title="Histórico"
        subtitle="Cada coleta é uma fotografia dos indicadores da Light. Aqui estão as séries temporais, as variações e o registro de cada atualização — o histórico começa na primeira coleta do Cobra Light."
        actions={
          <>
            <span className="header-chip"><Database size={14} /> {fmtInt(snapshotsQuery.data?.total ?? 0)} coletas armazenadas</span>
            <span className="header-chip"><Clock3 size={14} /> Última {formatRelative(latest?.collectedAt, now)}</span>
          </>
        }
      />

      <div className="notice notice-info notice-block">
        <History size={16} />
        <span>
          <strong>O histórico é construído por nós.</strong> As APIs públicas da Light retornam o estado atual das ocorrências, sem série histórica. A partir da segunda coleta, cada mudança passa a ser comparada com a anterior e registrada na linha do tempo.
        </span>
      </div>

      <div className="mini-stats history-stats">
        <article className="mini-stat panel">
          <span className="mini-stat-icon accent-blue"><Database size={16} /></span>
          <div>
            <span className="mini-stat-label">Coletas registradas</span>
            <strong className="mini-stat-value mono">{fmtInt(snapshotsQuery.data?.total ?? 0)}</strong>
            <span className="mini-stat-sub">{first ? `desde ${formatDateTime(first.collectedAt)}` : 'aguardando a primeira coleta'}</span>
          </div>
        </article>
        <article className="mini-stat panel">
          <span className="mini-stat-icon accent-teal"><CalendarRange size={16} /></span>
          <div>
            <span className="mini-stat-label">Janela coberta</span>
            <strong className="mini-stat-value mono">{spanLabel(coveredSeconds)}</strong>
            <span className="mini-stat-sub">da coleta #{first?.id ?? '—'} à #{latest?.id ?? '—'}</span>
          </div>
        </article>
        <article className="mini-stat panel">
          <span className="mini-stat-icon accent-amber"><Timer size={16} /></span>
          <div>
            <span className="mini-stat-label">Intervalo médio no período</span>
            <strong className="mini-stat-value mono">{fmtDuration(series?.stats.avgIntervalSeconds ?? null)}</strong>
            <span className="mini-stat-sub">{fmtInt(series?.snapshotsInRange ?? 0)} coletas na janela selecionada</span>
          </div>
        </article>
        <article className="mini-stat panel">
          <span className="mini-stat-icon accent-brand"><TrendingUp size={16} /></span>
          <div>
            <span className="mini-stat-label">Variação de clientes sem energia</span>
            <div className="mini-stat-delta"><DeltaChip value={affectedVariation} higherIsBetter={false} size="md" /></div>
            <span className="mini-stat-sub">
              {firstPoint && lastPoint ? `${fmtInt(firstPoint.affected)} → ${fmtInt(lastPoint.affected)} na janela` : 'sem dados no período'}
            </span>
          </div>
        </article>
      </div>

      <Panel
        title="Séries de acompanhamento"
        subtitle={`${range === 'all' ? 'Todo o histórico' : `Últimas ${range === '1h' ? '1 hora' : range === '6h' ? '6 horas' : range === '12h' ? '12 horas' : range === '24h' ? '24 horas' : range === '7d' ? '7 dias' : '30 dias'}`} · ${fmtInt(series?.snapshotsInRange ?? 0)} coleta${(series?.snapshotsInRange ?? 0) === 1 ? '' : 's'} · ${fmtInt(points.length)} ponto${points.length === 1 ? '' : 's'} no gráfico`}
        icon={<Activity size={16} />}
        action={<Segmented options={RANGE_OPTIONS} value={range} onChange={setRange} ariaLabel="Período do histórico" />}
        bodyClassName="history-chart-body"
      >
        {seriesQuery.isLoading ? (
          <PanelSkeleton rows={5} height={520} />
        ) : seriesQuery.isError ? (
          <ErrorState error={seriesQuery.error} onRetry={() => seriesQuery.refetch()} />
        ) : points.length === 0 ? (
          <EmptyState
            icon={<CalendarRange size={22} />}
            title="Nenhuma coleta neste período"
            description="Não há registros dentro da janela selecionada. Amplie o período para ver as coletas disponíveis."
            action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setRange('all')}>Ver todo o histórico</button>}
          />
        ) : (
          <>
            <div className="chart-block-head">
              <div>
                <h3>Clientes sem energia</h3>
                <p>Evolução do total de consumidores atingidos por interrupções ativas, com a média do período.</p>
              </div>
              <div className="chart-head-stats">
                <span><small>Mínimo</small><b className="mono">{fmtInt(series?.stats.minAffected)}</b></span>
                <span><small>Máximo</small><b className="mono">{fmtInt(series?.stats.maxAffected)}</b></span>
                <span><small>Último</small><b className="mono">{fmtInt(lastPoint?.affected)}</b></span>
              </div>
            </div>
            {options.affected ? <Chart option={options.affected} height={310} ariaLabel="Clientes sem energia ao longo do tempo" /> : null}

            <div className="chart-divider" />

            <div className="chart-block-head">
              <div>
                <h3>Operação em campo</h3>
                <p>Ocorrências ativas e equipes mobilizadas nas mesmas coletas — duas escalas independentes.</p>
              </div>
              <div className="chart-head-stats">
                <span><small>Ocorrências agora</small><b className="mono">{fmtInt(lastPoint?.occurrences)}</b></span>
                <span><small>Equipes agora</small><b className="mono">{fmtInt(lastPoint?.teams)}</b></span>
              </div>
            </div>
            {options.operations ? <Chart option={options.operations} height={250} ariaLabel="Ocorrências e equipes ao longo do tempo" /> : null}

            {points.length === 1 ? (
              <p className="chart-note">A janela tem apenas uma coleta. As linhas serão desenhadas a partir da próxima atualização; escolha “Tudo” para ver todas as coletas disponíveis.</p>
            ) : null}
            {seriesQuery.isFetching ? <span className="inline-loading chart-updating"><span className="spinner spinner-sm" /> atualizando série</span> : null}
          </>
        )}
      </Panel>

      {changeStats ? (
        <div className="snapshot-change-summary panel" aria-label="Resumo de mudanças entre coletas">
          <div className="snapshot-change-stat">
            <span>Coletas que mudaram</span>
            <strong className="mono">{fmtInt(changeStats.changedCount)} <small>de {fmtInt(snapshotsQuery.data?.total ?? 0)}</small></strong>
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

      <Panel
        title="Coletas registradas"
        subtitle="Registro cronológico das fotografias, com a variação de cada indicador em relação à coleta imediatamente anterior"
        icon={<Database size={16} />}
        action={<Link to="/comparador" className="btn btn-secondary btn-sm"><GitCompare size={14} /> Abrir comparador</Link>}
        flush
        bodyClassName="history-table-body"
      >
        {snapshotsQuery.isLoading ? (
          <PanelSkeleton rows={8} height={420} />
        ) : snapshotsQuery.isError ? (
          <ErrorState error={snapshotsQuery.error} onRetry={() => snapshotsQuery.refetch()} />
        ) : snapshots.length === 0 ? (
          <EmptyState icon={<Database size={22} />} title="Nenhuma coleta registrada" description="A primeira coleta será exibida aqui." />
        ) : (
          <>
            <div className="table-scroll history-desktop-table">
              <table className="data-table history-table">
                <thead>
                  <tr>
                    <th>Coleta</th>
                    <th>Registrada em</th>
                    <th>Fonte atualizada</th>
                    <th className="align-right">Sem energia</th>
                    <th className="align-right">Δ anterior</th>
                    <th className="align-right">Ocorrências</th>
                    <th className="align-right">Equipes</th>
                    <th className="align-right">CHI</th>
                    <th className="align-right">Tempo de coleta</th>
                    <th><span className="sr-only">Comparar</span></th>
                  </tr>
                </thead>
                <tbody>
                  {snapshots.slice(0, visibleSnapshots).map((snap) => {
                    const prev = previousMap.get(snap.id);
                    return (
                      <tr key={snap.id}>
                        <td>
                          <span className="snapshot-id mono">#{snap.id}</span>
                          <span className={`snapshot-change-tag is-${snap.changeStatus}`} title={changeTitle(snap)}>
                            {CHANGE_LABEL[snap.changeStatus]}
                            {snap.changeStatus === 'changed' && snap.eventCount ? ` · ${snap.eventCount}` : ''}
                          </span>
                        </td>
                        <td className="mono">{formatDateTime(snap.collectedAt)}</td>
                        <td className="mono muted">{formatDateTime(snap.sourceUpdatedAt)}</td>
                        <td className="align-right mono"><strong>{fmtInt(snap.customersAffected)}</strong></td>
                        <td className="align-right">{prev ? <DeltaChip value={snap.customersAffected - prev.customersAffected} higherIsBetter={false} size="sm" /> : <span className="muted">—</span>}</td>
                        <td className="align-right mono">
                          {fmtInt(snap.occurrencesCount)}
                          {prev && snap.occurrencesCount !== prev.occurrencesCount ? (
                            <DeltaChip value={snap.occurrencesCount - prev.occurrencesCount} higherIsBetter={false} size="sm" />
                          ) : null}
                        </td>
                        <td className="align-right mono">{fmtInt(snap.teamsCount)}</td>
                        <td className="align-right mono">{fmtDec(snap.chi, 1)}</td>
                        <td className="align-right mono">{formatLatency(snap.durationMs)}</td>
                        <td className="align-right">
                          {prev ? (
                            <Link to={`/comparador?from=${prev.id}&to=${snap.id}`} className="btn btn-ghost btn-sm" title={`Comparar coleta #${prev.id} com #${snap.id}`}>
                              <GitCompare size={14} /> comparar
                            </Link>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mobile-card-list history-mobile-list">
              {snapshots.slice(0, visibleSnapshots).map((snap) => {
                const prev = previousMap.get(snap.id);
                return (
                  <article className="mobile-card history-mobile-card" key={snap.id}>
                    <div className="mobile-card-head">
                      <div className="mobile-card-title">
                        <strong className="mono snapshot-id">#{snap.id}</strong>
                        <span className={`snapshot-change-tag is-${snap.changeStatus}`} title={changeTitle(snap)}>
                          {CHANGE_LABEL[snap.changeStatus]}
                          {snap.changeStatus === 'changed' && snap.eventCount ? ` · ${snap.eventCount} evento${snap.eventCount === 1 ? '' : 's'}` : ''}
                        </span>
                      </div>
                      <time className="mono mobile-card-date" dateTime={snap.collectedAt}>{formatDateTime(snap.collectedAt)}</time>
                    </div>
                    <div className="mobile-card-primary">
                      <div>
                        <span>Clientes sem energia</span>
                        <strong className="mono">{fmtInt(snap.customersAffected)}</strong>
                      </div>
                      {prev ? <DeltaChip value={snap.customersAffected - prev.customersAffected} higherIsBetter={false} size="md" /> : null}
                    </div>
                    <div className="mobile-card-stats">
                      <span><small>Ocorrências</small><b className="mono">{fmtInt(snap.occurrencesCount)}</b></span>
                      <span><small>Equipes</small><b className="mono">{fmtInt(snap.teamsCount)}</b></span>
                      <span><small>CHI</small><b className="mono">{fmtDec(snap.chi, 1)}</b></span>
                      <span><small>Tempo de coleta</small><b className="mono">{formatLatency(snap.durationMs)}</b></span>
                      <span className="is-wide"><small>Fonte atualizada</small><b className="mono">{formatDateTime(snap.sourceUpdatedAt)}</b></span>
                    </div>
                    {prev ? (
                      <Link to={`/comparador?from=${prev.id}&to=${snap.id}`} className="btn btn-secondary btn-sm btn-block mobile-card-action">
                        <GitCompare size={14} /> Comparar com a coleta #{prev.id}
                      </Link>
                    ) : null}
                  </article>
                );
              })}
            </div>
            <footer className="table-footer">
              <span className="muted">Mostrando {Math.min(visibleSnapshots, snapshots.length)} de {fmtInt(snapshotsQuery.data?.total ?? snapshots.length)} coletas concluídas · {first ? `primeira em ${formatDateTime(first.collectedAt)}` : ''}</span>
              {visibleSnapshots < snapshots.length ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setVisibleSnapshots((value) => value + 30)}>
                  <RefreshCw size={13} /> Ver mais coletas
                </button>
              ) : null}
            </footer>
          </>
        )}
      </Panel>

      <footer className="page-footnote">
        <span><strong>Fonte:</strong> Light · totalizador do estado (RJ) para os indicadores e listas por município/bairro para os detalhes. Cada linha representa uma consulta bem-sucedida às três APIs.</span>
        <span><strong>Duração da coleta:</strong> tempo total para baixar e gravar as três fontes (normalmente menos de 1 segundo). O horário “Fonte atualizada” é o informado pela Light e pode ficar alguns minutos atrás do horário da coleta.</span>
      </footer>
    </div>
  );
}
