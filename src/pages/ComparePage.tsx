import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import type { EChartsOption } from 'echarts';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CircleCheck,
  CircleX,
  Clock3,
  Gauge,
  GitCompare,
  HardHat,
  History,
  MapPin,
  Minus,
  PlugZap,
  Repeat2,
  Siren,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { Segmented } from '@/components/Segmented';
import { DeltaChip, ImpactBadge, SituationBadge, TypeBadge } from '@/components/Badges';
import { OccurrenceDrawer } from '@/components/OccurrenceDrawer';
import { EmptyState, ErrorState, PanelSkeleton, Skeleton } from '@/components/Feedback';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtDec, fmtHours, fmtInt, fmtSigned, formatDateTime, formatHM, pluralize } from '@/lib/format';
import { normalizeText, prettyName, situationLabel } from '@shared/normalize';
import type { DiffResponse, MetricDiff, Occurrence, OccurrenceChange, OccurrenceDiff, RegionDiff } from '@shared/types';

interface SnapshotOption {
  id: number;
  collectedAt: string;
  sourceUpdatedAt: string | null;
  customersAffected: number;
  occurrencesCount: number;
  teamsCount: number;
  chi: number;
  pctWithPower: number;
  durationMs: number;
}

type CompareTab = 'new' | 'closed' | 'changed';

const METRIC_ICONS: Record<string, typeof Zap> = {
  affected: Zap,
  pctWithPower: PlugZap,
  occurrences: Siren,
  teams: HardHat,
  chi: Gauge,
};

function metricDisplay(key: string, value: number): string {
  if (key === 'pctWithPower') return `${fmtDec(value, 4)}%`;
  if (key === 'chi') return fmtDec(value, 2);
  return fmtInt(value);
}

function metricDeltaFormat(key: string): 'pp' | 'chi' | 'int' {
  if (key === 'pctWithPower') return 'pp';
  if (key === 'chi') return 'chi';
  return 'int';
}

function nearestSnapshotAtOrBefore(list: SnapshotOption[], targetMs: number): SnapshotOption | null {
  const eligible = list.filter((item) => Date.parse(item.collectedAt) <= targetMs);
  return eligible.length ? eligible[eligible.length - 1] : list[0] ?? null;
}

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [level, setLevel] = useState<'municipality' | 'neighborhood'>('neighborhood');
  const [tab, setTab] = useState<CompareTab | null>(null);
  const [visibleCount, setVisibleCount] = useState(15);
  const [selected, setSelected] = useState<{ number: string; snapshotId: number | null } | null>(null);

  const snapshotsQuery = useQuery({
    queryKey: QUERY_KEYS.snapshots,
    queryFn: () => apiGet<{ items: SnapshotOption[]; total: number }>('/api/snapshots', { limit: 500 }),
    refetchInterval: 30_000,
  });
  const snapshotsDesc = snapshotsQuery.data?.items ?? [];
  const snapshotsAsc = useMemo(() => [...snapshotsDesc].sort((a, b) => a.id - b.id), [snapshotsDesc]);
  const latest = snapshotsDesc[0] ?? null;
  const previousOfLatest = snapshotsAsc.length >= 2 ? snapshotsAsc[snapshotsAsc.length - 2] : null;

  // Sem parâmetros na URL, abre com a janela mais informativa: a coleta mais próxima de 1 hora atrás
  // (ou a primeira coleta, quando o histórico ainda é mais curto que isso).
  const defaultBaseline = useMemo(() => {
    if (!latest) return null;
    const earlier = snapshotsAsc.filter((snap) => snap.id < latest.id);
    if (!earlier.length) return null;
    const target = Date.parse(latest.collectedAt) - 3600_000;
    return nearestSnapshotAtOrBefore(earlier, target)?.id ?? earlier[0].id;
  }, [snapshotsAsc, latest]);

  const fromParam = searchParams.get('from') ? Number(searchParams.get('from')) : null;
  const toParam = searchParams.get('to') ? Number(searchParams.get('to')) : null;
  const effectiveTo = toParam ?? latest?.id ?? null;
  const effectiveFrom = fromParam ?? defaultBaseline;
  const validPair = Boolean(effectiveFrom && effectiveTo && effectiveFrom !== effectiveTo);
  const orderedFrom = validPair ? Math.min(effectiveFrom!, effectiveTo!) : null;
  const orderedTo = validPair ? Math.max(effectiveFrom!, effectiveTo!) : null;

  const diffQuery = useQuery({
    queryKey: QUERY_KEYS.diff(orderedFrom, orderedTo),
    queryFn: () => apiGet<DiffResponse>('/api/diff', { from: orderedFrom, to: orderedTo }),
    enabled: Boolean(orderedFrom && orderedTo),
    refetchInterval: 30_000,
  });

  useEffect(() => {
    setTab(null);
    setVisibleCount(15);
  }, [orderedFrom, orderedTo]);

  function setPair(fromId: number, toId: number) {
    const next = new URLSearchParams(searchParams);
    next.set('from', String(fromId));
    next.set('to', String(toId));
    setSearchParams(next, { replace: true });
  }

  function changeFrom(value: number) {
    const currentTo = orderedTo ?? latest?.id ?? value;
    let nextTo = currentTo;
    if (nextTo <= value) {
      const candidate = snapshotsAsc.find((s) => s.id > value);
      if (candidate) nextTo = candidate.id;
    }
    if (nextTo > value) setPair(value, nextTo);
  }

  function changeTo(value: number) {
    const currentFrom = orderedFrom ?? snapshotsAsc[0]?.id ?? value;
    let nextFrom = currentFrom;
    if (nextFrom >= value) {
      const candidates = snapshotsAsc.filter((s) => s.id < value);
      if (candidates.length) nextFrom = candidates[candidates.length - 1].id;
    }
    if (nextFrom < value) setPair(nextFrom, value);
  }

  function applyPreset(fromId: number, toId: number) {
    if (fromId !== toId) setPair(fromId, toId);
  }

  const data = diffQuery.data;
  const base = data?.from ?? snapshotsDesc.find((s) => s.id === orderedFrom) ?? null;
  const target = data?.to ?? snapshotsDesc.find((s) => s.id === orderedTo) ?? null;

  const presets = useMemo(() => {
    if (snapshotsAsc.length < 2 || !latest) return [];
    const out: Array<{ key: string; label: string; hint: string; from: number; to: number }> = [];
    if (previousOfLatest) out.push({ key: 'last', label: 'Última coleta', hint: `#${previousOfLatest.id} → #${latest.id}`, from: previousOfLatest.id, to: latest.id });
    for (const hours of [1, 6, 24]) {
      const item = nearestSnapshotAtOrBefore(snapshotsAsc, Date.parse(latest.collectedAt) - hours * 3600_000);
      if (item && item.id < latest.id) {
        const key = `${hours}h`;
        if (!out.some((p) => p.from === item.id && p.to === latest.id)) out.push({ key, label: `Últimas ${hours}h`, hint: `#${item.id} → #${latest.id}`, from: item.id, to: latest.id });
      }
    }
    const first = snapshotsAsc[0];
    if (first.id < latest.id && !out.some((p) => p.from === first.id && p.to === latest.id)) {
      out.push({ key: 'all', label: 'Todo o histórico', hint: `#${first.id} → #${latest.id}`, from: first.id, to: latest.id });
    }
    return out;
  }, [snapshotsAsc, latest, previousOfLatest]);

  const movers = useMemo(() => {
    if (!data) return { improved: [] as RegionDiff[], worsened: [] as RegionDiff[], stable: 0, newRegions: 0, goneRegions: 0 };
    const list = level === 'municipality' ? data.municipalities : data.neighborhoods;
    const improved = list.filter((r) => r.direction === 'improved').sort((a, b) => (a.delta?.affected ?? 0) - (b.delta?.affected ?? 0) || (a.delta?.occurrences ?? 0) - (b.delta?.occurrences ?? 0));
    const worsened = list.filter((r) => r.direction === 'worsened').sort((a, b) => (b.delta?.affected ?? 0) - (a.delta?.affected ?? 0) || (b.delta?.occurrences ?? 0) - (a.delta?.occurrences ?? 0));
    return {
      improved,
      worsened,
      stable: list.filter((r) => r.direction === 'stable').length,
      newRegions: list.filter((r) => r.direction === 'new').length,
      goneRegions: list.filter((r) => r.direction === 'gone').length,
    };
  }, [data, level]);

  const counts = data?.occurrences.counts;
  const displayTab: CompareTab = tab ?? (counts && counts.changed > 0 ? 'changed' : counts && counts.new > 0 ? 'new' : counts && counts.closed > 0 ? 'closed' : 'changed');

  if (snapshotsQuery.isLoading) {
    return (
      <div className="page-stack">
        <PageHeader title="Comparador" subtitle="Veja o que mudou entre duas coletas." />
        <div className="panel"><PanelSkeleton rows={5} height={300} /></div>
      </div>
    );
  }

  if (snapshotsQuery.isError) {
    return (
      <div className="page-stack">
        <PageHeader title="Comparador" subtitle="Veja o que mudou entre duas coletas." />
        <div className="panel"><ErrorState error={snapshotsQuery.error} onRetry={() => snapshotsQuery.refetch()} /></div>
      </div>
    );
  }

  const hasTwo = snapshotsAsc.length >= 2;

  return (
    <div className="page-stack">
      <PageHeader
        title="Comparador"
        subtitle="Selecione duas coletas e veja o diff completo: indicadores do estado, regiões que melhoraram ou pioraram e cada ocorrência nova, encerrada ou alterada."
        actions={<span className="header-chip"><History size={14} /> {fmtInt(snapshotsQuery.data?.total ?? snapshotsDesc.length)} coletas disponíveis</span>}
      />

      {!hasTwo ? (
        <div className="panel">
          <EmptyState
            icon={<GitCompare size={24} />}
            title="Ainda não há duas coletas para comparar"
            description={
              latest
                ? `A coleta #${latest.id} (${formatDateTime(latest.collectedAt)}) é a linha de base. Aguarde a próxima coleta automática ou use “Coletar agora” no topo da tela. Assim que houver uma segunda fotografia, o diff aparece aqui.`
                : 'Nenhuma coleta foi registrada ainda. Aguarde a primeira coleta automática ou use “Coletar agora” no topo da tela.'
            }
            action={<Link to="/historico" className="btn btn-secondary btn-sm"><History size={14} /> Ver histórico</Link>}
          />
        </div>
      ) : (
        <>
          <Panel bodyClassName="compare-controls-body">
            <div className="compare-pickers">
              <label className="compare-picker">
                <span className="field-label"><span className="picker-dot picker-dot-from" /> De · coleta base</span>
                <select value={orderedFrom ?? ''} onChange={(event) => changeFrom(Number(event.target.value))}>
                  {snapshotsDesc.filter((s) => s.id !== latest?.id).map((snap) => (
                    <option key={snap.id} value={snap.id}>
                      #{snap.id} · {formatDateTime(snap.collectedAt)} · {fmtInt(snap.customersAffected)} sem energia
                    </option>
                  ))}
                </select>
              </label>
              <span className="compare-arrow" aria-hidden="true"><ArrowRight size={18} /></span>
              <label className="compare-picker">
                <span className="field-label"><span className="picker-dot picker-dot-to" /> Para · coleta alvo</span>
                <select value={orderedTo ?? ''} onChange={(event) => changeTo(Number(event.target.value))}>
                  {snapshotsDesc.filter((s) => s.id > (orderedFrom ?? -1)).map((snap) => (
                    <option key={snap.id} value={snap.id}>
                      #{snap.id} · {formatDateTime(snap.collectedAt)} · {fmtInt(snap.customersAffected)} sem energia
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="compare-presets">
              <span className="field-label">Atalhos</span>
              <div className="preset-row">
                {presets.map((preset) => {
                  const active = orderedFrom === preset.from && orderedTo === preset.to;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      className={clsx('preset-btn', active && 'is-active')}
                      onClick={() => applyPreset(preset.from, preset.to)}
                      title={`Comparar ${preset.hint}`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {base && target ? (
              <div className="compare-window">
                <div className="compare-window-side">
                  <span className="compare-window-tag">Base</span>
                  <strong className="mono">#{base.id}</strong>
                  <span>{formatDateTime(base.collectedAt)}</span>
                  <small>fonte: {formatDateTime(base.sourceUpdatedAt)}</small>
                </div>
                <div className="compare-window-mid">
                  <span className="compare-window-interval"><Clock3 size={13} /> {formatInterval((Date.parse(target.collectedAt) - Date.parse(base.collectedAt)) / 1000)} entre as coletas</span>
                  <span className="compare-window-label">comparação ponta a ponta</span>
                </div>
                <div className="compare-window-side compare-window-side-to">
                  <span className="compare-window-tag">Alvo</span>
                  <strong className="mono">#{target.id}</strong>
                  <span>{formatDateTime(target.collectedAt)}</span>
                  <small>fonte: {formatDateTime(target.sourceUpdatedAt)}</small>
                </div>
              </div>
            ) : null}
          </Panel>

          {diffQuery.isLoading ? (
            <div className="diff-metrics">
              {Array.from({ length: 5 }).map((_, i) => (
                <div className="diff-card panel" key={i}>
                  <Skeleton height={14} width="55%" />
                  <Skeleton height={30} width="75%" />
                  <Skeleton height={12} width="45%" />
                </div>
              ))}
            </div>
          ) : diffQuery.isError ? (
            <div className="panel"><ErrorState error={diffQuery.error} onRetry={() => diffQuery.refetch()} /></div>
          ) : data ? (
            <>
              <div className="diff-metrics">
                {data.state.map((metric) => (
                  <MetricDiffCard key={metric.key} metric={metric} />
                ))}
              </div>

              <div className="compare-grid">
                <Panel
                  title="Quem melhorou e quem piorou"
                  subtitle={`Variação de clientes sem energia entre a coleta #${data.from.id} e a #${data.to.id}`}
                  icon={<TrendingUp size={16} />}
                  action={<Segmented options={[{ value: 'neighborhood', label: 'Bairros' }, { value: 'municipality', label: 'Municípios' }]} value={level} onChange={(value) => setLevel(value as 'municipality' | 'neighborhood')} ariaLabel="Nível geográfico dos movimentadores" />}
                  bodyClassName="movers-body"
                >
                  <div className="movers-summary">
                    <span className="mover-summary-chip is-good"><TrendingDown size={13} /> {fmtInt(movers.improved.length)} {movers.improved.length === 1 ? 'melhorou' : 'melhoraram'}</span>
                    <span className="mover-summary-chip is-bad"><TrendingUp size={13} /> {fmtInt(movers.worsened.length)} {movers.worsened.length === 1 ? 'piorou' : 'pioraram'}</span>
                    <span className="mover-summary-chip is-flat"><Minus size={13} /> {fmtInt(movers.stable)} sem variação</span>
                    {movers.newRegions ? <span className="mover-summary-chip is-flat">+{movers.newRegions} novas</span> : null}
                    {movers.goneRegions ? <span className="mover-summary-chip is-flat">−{movers.goneRegions} ausentes</span> : null}
                  </div>

                  {movers.improved.length === 0 && movers.worsened.length === 0 ? (
                    <EmptyState
                      icon={<Minus size={22} />}
                      title="Nenhuma região mudou entre estas coletas"
                      description="Os clientes sem energia por região ficaram iguais na base e no alvo. Experimente comparar um intervalo maior."
                    />
                  ) : (
                    <div className="movers-grid">
                      <MoverColumn title="Melhoraram" tone="good" icon={<TrendingDown size={14} />} items={movers.improved} level={level} snapshotId={data.to.id} emptyLabel="Nenhuma região reduziu clientes sem energia neste intervalo." />
                      <MoverColumn title="Pioraram" tone="bad" icon={<TrendingUp size={14} />} items={movers.worsened} level={level} snapshotId={data.to.id} emptyLabel="Nenhuma região aumentou clientes sem energia neste intervalo." />
                    </div>
                  )}
                </Panel>

                <Panel
                  title="Mudanças nas ocorrências"
                  subtitle={`${pluralize(data.occurrences.counts.new, 'nova', 'novas')} · ${data.occurrences.counts.closed} ${data.occurrences.counts.closed === 1 ? 'saiu da lista ativa' : 'saíram da lista ativa'} · ${pluralize(data.occurrences.counts.changed, 'alterada', 'alteradas')} · ${fmtInt(data.occurrences.counts.unchanged)} sem mudança`}
                  icon={<Repeat2 size={16} />}
                  action={<span className="header-chip header-chip-sm"><CalendarClock size={13} /> {formatHM(data.to.collectedAt)}</span>}
                  bodyClassName="occ-diff-body"
                >
                  <div className="diff-tabs" role="tablist" aria-label="Tipo de mudança nas ocorrências">
                    <button type="button" role="tab" aria-selected={displayTab === 'changed'} className={clsx('diff-tab', displayTab === 'changed' && 'is-active')} onClick={() => { setTab('changed'); setVisibleCount(15); }}>
                      <Repeat2 size={14} /> Alteradas <span className="count-pill">{fmtInt(data.occurrences.counts.changed)}</span>
                    </button>
                    <button type="button" role="tab" aria-selected={displayTab === 'new'} className={clsx('diff-tab', displayTab === 'new' && 'is-active')} onClick={() => { setTab('new'); setVisibleCount(15); }}>
                      <CircleX size={14} /> Novas <span className="count-pill">{fmtInt(data.occurrences.counts.new)}</span>
                    </button>
                    <button type="button" role="tab" aria-selected={displayTab === 'closed'} className={clsx('diff-tab', displayTab === 'closed' && 'is-active')} onClick={() => { setTab('closed'); setVisibleCount(15); }}>
                      <CircleCheck size={14} /> Encerradas <span className="count-pill">{fmtInt(data.occurrences.counts.closed)}</span>
                    </button>
                  </div>

                  {displayTab === 'changed' ? (
                    <ChangedList items={data.occurrences.changed} visible={visibleCount} onMore={() => setVisibleCount((c) => c + 15)} onOpen={(number) => setSelected({ number, snapshotId: data.to.id })} />
                  ) : displayTab === 'new' ? (
                    <OccurrenceList items={data.occurrences.new} visible={visibleCount} onMore={() => setVisibleCount((c) => c + 15)} onOpen={(number) => setSelected({ number, snapshotId: data.to.id })} emptyTitle="Nenhuma ocorrência nova" emptyDescription="Todas as ocorrências ativas no alvo já existiam na coleta base." />
                  ) : (
                    <OccurrenceList items={data.occurrences.closed} visible={visibleCount} onMore={() => setVisibleCount((c) => c + 15)} onOpen={(number) => setSelected({ number, snapshotId: data.from.id })} emptyTitle="Nenhuma ocorrência saiu da lista" emptyDescription="Todas as ocorrências da coleta base continuam ativas no alvo." closed />
                  )}
                </Panel>
              </div>

              <footer className="page-footnote">
                <span><strong>Como o diff é calculado:</strong> comparamos diretamente as duas fotografias escolhidas. “Encerradas” significa que a ocorrência deixou de aparecer na lista ativa do alvo — a fonte não informa confirmação oficial de normalização.</span>
                <span><strong>Eventos intermediários:</strong> se uma ocorrência nasceu e saiu da lista entre as duas coletas, ela não aparece neste comparador. A <Link to="/timeline" className="text-link">linha do tempo</Link> registra cada passagem entre coletas consecutivas.</span>
              </footer>
            </>
          ) : null}
        </>
      )}

      <OccurrenceDrawer number={selected?.number ?? null} snapshotId={selected?.snapshotId} onClose={() => setSelected(null)} />
    </div>
  );
}

function formatInterval(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}min ${String(Math.round(seconds % 60)).padStart(2, '0')}s`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}min`;
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`;
}

function MetricDiffCard({ metric }: { metric: MetricDiff }) {
  const Icon = METRIC_ICONS[metric.key] ?? Gauge;
  const toneClass = metric.tone === 'positive' ? 'is-good' : metric.tone === 'negative' ? 'is-bad' : 'is-flat';
  return (
    <article className={clsx('diff-card panel', `diff-card-${metric.tone}`)}>
      <div className="diff-card-head">
        <span className={clsx('diff-card-icon', toneClass)}><Icon size={16} /></span>
        <span className="diff-card-label">{metric.label}</span>
      </div>
      <div className="diff-card-values">
        <span className="diff-before mono">{metricDisplay(metric.key, metric.before)}</span>
        <ArrowRight size={14} />
        <strong className="diff-after mono">{metricDisplay(metric.key, metric.after)}</strong>
      </div>
      <div className="diff-card-foot">
        <DeltaChip value={metric.delta} format={metricDeltaFormat(metric.key)} tone={metric.tone} size="lg" />
        <span className="diff-card-pct">
          {metric.delta === 0 ? 'sem variação' : metric.deltaPct !== null ? `${fmtSigned(metric.deltaPct, 2)}% vs. base` : metric.key === 'pctWithPower' ? 'variação em pontos percentuais' : 'base zerada'}
        </span>
      </div>
    </article>
  );
}

function MoverColumn({
  title,
  tone,
  icon,
  items,
  level,
  snapshotId,
  emptyLabel,
}: {
  title: string;
  tone: 'good' | 'bad';
  icon: ReactNode;
  items: RegionDiff[];
  level: 'municipality' | 'neighborhood';
  snapshotId: number;
  emptyLabel: string;
}) {
  return (
    <div className={clsx('mover-column', `mover-column-${tone}`)}>
      <div className="mover-column-head">
        <span className="mover-column-title">{icon} {title}</span>
        <span className="count-pill">{fmtInt(items.length)}</span>
      </div>
      {items.length ? (
        <div className="mover-rows">
          {items.slice(0, 8).map((item, index) => {
            const delta = item.delta?.affected ?? 0;
            const before = item.before?.affected ?? 0;
            const after = item.after?.affected ?? 0;
            const maxAbs = Math.max(1, ...items.slice(0, 8).map((r) => Math.abs(r.delta?.affected ?? 0)));
            return (
              <Link
                key={item.key}
                to={`/mapa?level=${level}&region=${encodeURIComponent(item.key)}&snapshot=${snapshotId}`}
                className="mover-row"
                title={`Abrir ${prettyName(item.name)} no mapa (coleta #${snapshotId})`}
              >
                <span className="mover-rank mono">{String(index + 1).padStart(2, '0')}</span>
                <div className="mover-main">
                  <div className="mover-line">
                    <div className="mover-name">
                      <strong>{prettyName(item.name)}</strong>
                      {level === 'neighborhood' && item.municipality ? <span>{prettyName(item.municipality)}</span> : null}
                    </div>
                    <div className="mover-numbers">
                      <span className="mono muted">{fmtInt(before)} → <b>{fmtInt(after)}</b></span>
                      <DeltaChip value={delta} higherIsBetter={false} size="sm" />
                    </div>
                  </div>
                  <span className="bar-track bar-track-wide" aria-hidden="true">
                    <i style={{ width: `${Math.max(3, (Math.abs(delta) / maxAbs) * 100)}%` }} />
                  </span>
                </div>
                <ArrowUpRight size={14} className="mover-link-icon" />
              </Link>
            );
          })}
          {items.length > 8 ? <span className="mover-more">+ {fmtInt(items.length - 8)} outras regiões nesta condição</span> : null}
        </div>
      ) : (
        <p className="mover-empty">{emptyLabel}</p>
      )}
    </div>
  );
}

function ChangedList({ items, visible, onMore, onOpen }: { items: OccurrenceDiff[]; visible: number; onMore: () => void; onOpen: (number: string) => void }) {
  if (!items.length) {
    return <EmptyState icon={<Repeat2 size={22} />} title="Nenhuma ocorrência mudou de estado, clientes ou equipe" description="As ocorrências presentes nas duas coletas permanecem com os mesmos atributos operacionais." />;
  }
  return (
    <>
      <div className="changed-list">
        {items.slice(0, visible).map((item) => (
          <button type="button" key={item.number} className={clsx('changed-row', `changed-${item.tone}`)} onClick={() => onOpen(item.number)}>
            <div className="changed-head">
              <span className="occ-number mono">#{item.number}</span>
              <div className="occ-place">
                <strong>{prettyName(item.neighborhood)}</strong>
                <span>{prettyName(item.municipality)}</span>
              </div>
              <span className="changed-open">ver detalhes <ArrowUpRight size={13} /></span>
            </div>
            <div className="change-chips">
              {item.changes.map((change, index) => (
                <ChangeChip change={change} key={`${change.field}-${index}`} />
              ))}
            </div>
          </button>
        ))}
      </div>
      {items.length > visible ? (
        <div className="diff-more"><button type="button" className="btn btn-secondary btn-sm" onClick={onMore}>Mostrar mais ({fmtInt(visible)} de {fmtInt(items.length)})</button></div>
      ) : null}
    </>
  );
}

function ChangeChip({ change }: { change: OccurrenceChange }) {
  const toneClass = change.tone === 'positive' ? 'is-good' : change.tone === 'negative' ? 'is-bad' : 'is-flat';
  return (
    <span className={clsx('change-chip', toneClass)}>
      <small>{change.label}</small>
      <span className="change-values">
        <span>{change.from ?? '—'}</span>
        <ArrowRight size={11} />
        <b>{change.to ?? '—'}</b>
      </span>
    </span>
  );
}

function OccurrenceList({
  items,
  visible,
  onMore,
  onOpen,
  emptyTitle,
  emptyDescription,
  closed,
}: {
  items: Occurrence[];
  visible: number;
  onMore: () => void;
  onOpen: (number: string) => void;
  emptyTitle: string;
  emptyDescription: string;
  closed?: boolean;
}) {
  if (!items.length) {
    return <EmptyState icon={<Siren size={22} />} title={emptyTitle} description={emptyDescription} />;
  }
  return (
    <>
      <div className="table-scroll diff-occ-table-wrap">
        <table className="data-table diff-occ-table">
          <thead>
            <tr>
              <th>Ocorrência</th>
              <th>Local</th>
              <th>{closed ? 'Situação na base' : 'Situação'}</th>
              <th className="align-right">Clientes</th>
              <th className="align-right">Duração</th>
              <th>Equipe</th>
            </tr>
          </thead>
          <tbody>
            {items.slice(0, visible).map((occ) => (
              <tr key={occ.number} className="is-clickable" onClick={() => onOpen(occ.number)}>
                <td>
                  <button type="button" className="occ-number mono" onClick={(event) => { event.stopPropagation(); onOpen(occ.number); }}>#{occ.number}</button>
                </td>
                <td>
                  <div className="occ-place">
                    <strong>{prettyName(occ.neighborhood)}</strong>
                    <span>{prettyName(occ.municipality)}</span>
                  </div>
                </td>
                <td><SituationBadge situation={occ.situation} /></td>
                <td className="align-right mono"><strong>{fmtInt(occ.affected)}</strong></td>
                <td className="align-right mono">{fmtHours(occ.durationHours)}</td>
                <td>{occ.teams.length ? <span className="occ-teams"><span className="mono">{occ.teamsCount}</span><small className="mono">{occ.teams.slice(0, 2).join(', ')}</small></span> : <span className="occ-no-team">sem equipe</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {items.length > visible ? (
        <div className="diff-more"><button type="button" className="btn btn-secondary btn-sm" onClick={onMore}>Mostrar mais ({fmtInt(visible)} de {fmtInt(items.length)})</button></div>
      ) : null}
    </>
  );
}
