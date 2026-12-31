import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, GitCompare, Layers, Map as MapIcon, MapPin, TrendingUp, Users, Zap } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { RegionTable } from '@/components/RegionTable';
import { DeltaChip } from '@/components/Badges';
import { ErrorState, PanelSkeleton } from '@/components/Feedback';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtDec, fmtInt, formatDateTime, formatHM } from '@/lib/format';
import { prettyName } from '@shared/normalize';
import { IMPACT_META } from '@shared/impact';
import type { RegionsResponse } from '@shared/types';

export function RegionsPage({ level }: { level: 'municipality' | 'neighborhood' }) {
  const title = level === 'municipality' ? 'Municípios' : 'Bairros';
  const noun = level === 'municipality' ? 'município' : 'bairro';
  const plural = level === 'municipality' ? 'municípios' : 'bairros';

  const query = useQuery({
    queryKey: QUERY_KEYS.regions(level),
    queryFn: () => apiGet<RegionsResponse>('/api/regions', { level }),
    refetchInterval: 30_000,
  });

  const data = query.data;
  const regions = data?.regions ?? [];
  const stats = useMemo(() => {
    if (!data) return null;
    const withAffected = regions.filter((r) => r.affected > 0);
    const worst = [...regions].sort((a, b) => b.affected - a.affected)[0] ?? null;
    const withDelta = regions.filter((r) => r.delta);
    const biggestRise = [...withDelta].sort((a, b) => (b.delta?.affected ?? 0) - (a.delta?.affected ?? 0))[0] ?? null;
    const biggestDrop = [...withDelta].sort((a, b) => (a.delta?.affected ?? 0) - (b.delta?.affected ?? 0))[0] ?? null;
    const totalDelta = data.compareSnapshot ? regions.reduce((sum, r) => sum + (r.delta?.affected ?? 0), 0) : null;
    return {
      withAffected: withAffected.length,
      worst,
      biggestRise: biggestRise && (biggestRise.delta?.affected ?? 0) > 0 ? biggestRise : null,
      biggestDrop: biggestDrop && (biggestDrop.delta?.affected ?? 0) < 0 ? biggestDrop : null,
      totalDelta,
    };
  }, [data, regions]);

  if (query.isLoading) {
    return (
      <div className="page-stack">
        <PageHeader title={title} subtitle={`Ranking e indicadores por ${noun}.`} />
        <div className="mini-stats">
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="mini-stat panel" key={i}><PanelSkeleton rows={2} height={70} /></div>
          ))}
        </div>
        <Panel><PanelSkeleton rows={8} height={420} /></Panel>
      </div>
    );
  }

  if (query.isError || !data || !stats) {
    return (
      <div className="page-stack">
        <PageHeader title={title} subtitle={`Ranking e indicadores por ${noun}.`} />
        <div className="panel"><ErrorState error={query.error} onRetry={() => query.refetch()} /></div>
      </div>
    );
  }

  const prev = data.compareSnapshot;
  const worstColor = stats.worst ? IMPACT_META[stats.worst.impact].color : 'var(--border-2)';

  return (
    <div className="page-stack">
      <PageHeader
        title={title}
        subtitle={
          level === 'municipality'
            ? 'Ranking dos municípios da área de concessão por clientes sem energia, com ocorrências, equipes, CHI e variação entre coletas.'
            : 'Ranking dos bairros por clientes sem energia. O percentual impactado usa os clientes informados para o bairro, não o total do município.'
        }
        actions={
          <>
            <span className="header-chip"><Layers size={14} /> Coleta #{data.snapshot.id} · {formatDateTime(data.snapshot.collectedAt)}</span>
            <Link to={`/mapa?level=${level}`} className="btn btn-secondary btn-sm"><MapIcon size={14} /> Abrir no mapa</Link>
          </>
        }
      />

      <div className="mini-stats">
        <article className="mini-stat panel">
          <span className="mini-stat-icon accent-blue"><Layers size={16} /></span>
          <div>
            <span className="mini-stat-label">{plural === 'municípios' ? 'Municípios monitorados' : 'Bairros com dados'}</span>
            <strong className="mini-stat-value mono">{fmtInt(regions.length)}</strong>
            <span className="mini-stat-sub">{fmtInt(stats.withAffected)} com clientes sem energia · {fmtInt(data.totals.occurrences)} ocorrências somadas</span>
          </div>
        </article>
        <article className="mini-stat panel">
          <span className="mini-stat-icon accent-brand"><Zap size={16} /></span>
          <div>
            <span className="mini-stat-label">Clientes sem energia</span>
            <strong className="mini-stat-value mono">{fmtInt(data.totals.affected)}</strong>
            <span className="mini-stat-sub">
              {stats.totalDelta !== null ? <DeltaChip value={stats.totalDelta} higherIsBetter={false} size="sm" /> : null}
              {prev ? ` vs. coleta #${prev.id} · ${formatHM(prev.collectedAt)}` : 'sem base anterior'}
            </span>
          </div>
        </article>
        <article className="mini-stat panel">
          <span className="mini-stat-icon" style={{ color: worstColor, background: `${worstColor}1a` }}><MapPin size={16} /></span>
          <div>
            <span className="mini-stat-label">Maior impacto agora</span>
            <strong className="mini-stat-value mini-stat-name">{stats.worst ? prettyName(stats.worst.name) : '—'}</strong>
            <span className="mini-stat-sub">
              {stats.worst ? <>{fmtInt(stats.worst.affected)} clientes sem energia{level === 'neighborhood' && stats.worst.municipality ? ` · ${prettyName(stats.worst.municipality)}` : ''}</> : 'sem dados'}
            </span>
          </div>
        </article>
        <article className="mini-stat panel">
          <span className="mini-stat-icon accent-red"><TrendingUp size={16} /></span>
          <div>
            <span className="mini-stat-label">Maior alta entre coletas</span>
            {stats.biggestRise ? (
              <>
                <strong className="mini-stat-value mini-stat-name">{prettyName(stats.biggestRise.name)}</strong>
                <span className="mini-stat-sub">
                  <DeltaChip value={stats.biggestRise.delta?.affected} higherIsBetter={false} size="sm" /> clientes sem energia
                  {stats.biggestRise.delta ? ` · ${fmtInt(stats.biggestRise.delta.occurrences)} ocorrências` : ''}
                </span>
              </>
            ) : (
              <>
                <strong className="mini-stat-value mono">—</strong>
                <span className="mini-stat-sub">{prev ? 'Nenhuma região piorou nesta comparação' : 'Aguardando a próxima coleta'}</span>
              </>
            )}
          </div>
        </article>
      </div>

      {!prev ? (
        <div className="notice notice-info notice-block">
          <GitCompare size={16} />
          <span><strong>Primeira coleta é a linha de base.</strong> As colunas de variação e os destaques de melhora/piora aparecem após a próxima coleta automática{data.snapshot && data.snapshot.id === 1 ? '' : ' com base nas coletas já registradas'}.</span>
        </div>
      ) : stats.biggestDrop ? (
        <div className="recovery-strip">
          <span className="recovery-label"><TrendingUp size={14} style={{ transform: 'rotate(180deg)' }} /> Maior recuperação entre coletas</span>
          <strong>{prettyName(stats.biggestDrop.name)}</strong>
          {level === 'neighborhood' && stats.biggestDrop.municipality ? <span className="muted">· {prettyName(stats.biggestDrop.municipality)}</span> : null}
          <DeltaChip value={stats.biggestDrop.delta?.affected} higherIsBetter={false} size="sm" />
          <span className="muted">clientes sem energia · agora {fmtInt(stats.biggestDrop.affected)}</span>
          <Link to={`/comparador`} className="text-link recovery-link">Ver comparador completo</Link>
        </div>
      ) : null}

      <Panel flush bodyClassName="region-panel-body">
        <RegionTable
          level={level}
          regions={regions}
          showMunicipalityFilter={level === 'neighborhood'}
          initialSort="affected"
          initialDir="desc"
          pageSize={15}
          exportPrefix={level === 'municipality' ? 'municipios' : 'bairros'}
        />
      </Panel>

      <footer className="page-footnote">
        <span><strong>Fonte:</strong> Light · {level === 'municipality' ? 'ocorrências por município' : 'ocorrências por bairro'} · atualizado em {formatDateTime(level === 'municipality' ? data.snapshot.municipalitiesUpdatedAt : data.snapshot.neighborhoodsUpdatedAt)}</span>
        <span>
          {level === 'municipality'
            ? 'O percentual com energia é calculado pela Light como 100% − clientes sem energia / total de clientes do município.'
            : 'Na API da Light, o percentual de bairro usa o total de clientes do município como denominador. Aqui o percentual impactado é recalculado com os clientes informados para o próprio bairro; a base ainda é municipal e pode variar entre bairros.'}
        </span>
      </footer>
    </div>
  );
}
