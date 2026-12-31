import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Clock3, Hash, MapPin, Timer, Users, X, Zap } from 'lucide-react';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtDec, fmtHours, fmtInt, formatDateTime, formatHM, formatRelative } from '@/lib/format';
import { useEscape } from '@/lib/hooks';
import { situationLabel } from '@shared/normalize';
import type { OccurrenceDetailResponse } from '@shared/types';
import { occurrenceSituationDisplay } from '@/lib/teams';
import { ErrorState } from './Feedback';
import { OccurrenceSituationBadge, TypeBadge } from './Badges';
import { Chart, CHART_COLORS, CHART_FONT, TIME_AXIS_BASE, TOOLTIP_BASE, VALUE_AXIS_BASE } from './Chart';
import type { EChartsOption } from 'echarts';

interface OccurrenceDrawerProps {
  number: string | null;
  snapshotId?: number | null;
  onClose: () => void;
}

export function OccurrenceDrawer({ number, snapshotId, onClose }: OccurrenceDrawerProps) {
  const open = Boolean(number);
  useEscape(onClose, open);
  const query = useQuery({
    queryKey: QUERY_KEYS.occurrence(number ?? '', snapshotId),
    queryFn: () => apiGet<OccurrenceDetailResponse>(`/api/occurrences/${encodeURIComponent(number!)}`, { snapshot: snapshotId }),
    enabled: open,
  });

  const option = useMemo<EChartsOption | null>(() => {
    const detail = query.data;
    if (!detail) return null;
    const points = detail.history;
    return {
      grid: { left: 42, right: 14, top: 16, bottom: 26 },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const item = points[p.dataIndex];
          if (!item) return '';
          return `<strong>${formatHM(item.t)}</strong><br/>Clientes afetados: <b>${fmtInt(item.affected)}</b><br/>Situação: ${situationLabel(item.situation)}`;
        },
      },
      xAxis: { ...TIME_AXIS_BASE, axisLabel: { ...TIME_AXIS_BASE.axisLabel, formatter: (value: number) => formatHM(value) } },
      yAxis: { ...VALUE_AXIS_BASE, minInterval: 1, axisLabel: { ...VALUE_AXIS_BASE.axisLabel, formatter: (value: number) => fmtInt(value) } },
      series: [
        {
          type: 'line',
          data: points.map((p) => [Date.parse(p.t), p.affected]),
          smooth: 0.25,
          symbol: 'circle',
          symbolSize: points.length > 40 ? 0 : 5,
          showSymbol: points.length <= 40,
          lineStyle: { color: CHART_COLORS.brand, width: 2 },
          itemStyle: { color: CHART_COLORS.brand, borderColor: '#ffffff', borderWidth: 1.5 },
          areaStyle: { color: 'rgba(208, 95, 0, 0.12)' },
        },
      ],
      textStyle: { fontFamily: CHART_FONT },
    };
  }, [query.data]);

  return (
    <>
      <div className={`drawer-backdrop ${open ? 'is-open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`drawer ${open ? 'is-open' : ''}`} aria-hidden={!open} aria-label="Detalhes da ocorrência">
        {open ? (
          <>
            <header className="drawer-head">
              <div>
                <span className="drawer-eyebrow">Detalhes da ocorrência</span>
                <h2 className="drawer-title mono">#{number}</h2>
              </div>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar detalhes">
                <X size={18} />
              </button>
            </header>
            <div className="drawer-body">
              {query.isLoading ? (
                <div className="drawer-loading">
                  <span className="spinner" /> Carregando histórico da ocorrência…
                </div>
              ) : query.isError ? (
                <ErrorState compact error={query.error} onRetry={() => query.refetch()} />
              ) : query.data ? (
                <OccurrenceDetail detail={query.data} option={option} />
              ) : null}
            </div>
          </>
        ) : null}
      </aside>
    </>
  );
}

function OccurrenceDetail({ detail, option }: { detail: OccurrenceDetailResponse; option: EChartsOption | null }) {
  const o = detail.occurrence;
  return (
    <div className="detail-stack">
      {!detail.active ? (
        <div className="notice notice-warning">
          <AlertTriangle size={15} />
          <span>
            Esta ocorrência saiu da lista ativa da Light e é considerada finalizada. Exibindo o último registro conhecido do histórico
            {occurrenceSituationDisplay(o.situation, false, situationLabel).lastSituation ? ` (última situação registrada: ${situationLabel(o.situation).toLowerCase()})` : ''}.
          </span>
        </div>
      ) : null}

      <div className="detail-hero">
        <div className="detail-hero-icon">
          <Zap size={20} />
        </div>
        <div>
          <div className="detail-hero-label">Clientes afetados</div>
          <div className="detail-hero-value mono">{fmtInt(o.affected)}</div>
          <div className="detail-badges">
            <OccurrenceSituationBadge situation={o.situation} active={detail.active} />
            <TypeBadge type={o.type} />
          </div>
        </div>
      </div>

      <div className="detail-grid">
        <div className="detail-cell">
          <span><MapPin size={13} /> Local</span>
          <strong>{o.neighborhood}</strong>
          <small>{o.municipality}</small>
        </div>
        <div className="detail-cell">
          <span><Timer size={13} /> Duração informada</span>
          <strong>{o.durationHours === null ? 'Não informada' : fmtHours(o.durationHours)}</strong>
          <small>Acumulada desde a abertura</small>
        </div>
        <div className="detail-cell">
          <span><Clock3 size={13} /> Aberta em</span>
          <strong>{o.reportedAt ? formatDateTime(o.reportedAt) : 'Não informada'}</strong>
          <small>{o.reportedAt ? formatRelative(o.reportedAt) : 'Campo vazio na fonte'}</small>
        </div>
        <div className="detail-cell">
          <span><Hash size={13} /> Índice CHI</span>
          <strong className="mono">{fmtDec(o.chi, 2)}</strong>
          <small>Impacto ponderado pela duração</small>
        </div>
      </div>

      <div className="detail-section">
        <h3><Users size={14} /> Equipes em atendimento <span className="count-pill">{o.teamsCount}</span></h3>
        {o.teams.length ? (
          <div className="chip-list">
            {o.teams.map((team) => (
              <span className="team-chip mono" key={team}>{team}</span>
            ))}
          </div>
        ) : (
          <p className="muted detail-muted">Nenhuma equipe vinculada a esta ocorrência na coleta atual.</p>
        )}
      </div>

      <div className="detail-section">
        <h3>Clientes afetados ao longo das coletas</h3>
        {option ? <Chart option={option} height={150} ariaLabel="Histórico de clientes afetados desta ocorrência" /> : null}
        <div className="detail-history-meta">
          <span>Primeira aparição: <b>{formatDateTime(detail.firstSeenAt)}</b></span>
          <span>Registros: <b>{fmtInt(detail.appearances)}</b></span>
        </div>
      </div>

      <div className="detail-section">
        <h3>Mudanças registradas <span className="count-pill">{detail.events.length}</span></h3>
        {detail.events.length ? (
          <ul className="detail-event-list">
            {detail.events.slice(0, 12).map((event) => (
              <li key={event.id}>
                <time title={formatDateTime(event.createdAt)}>{formatDateTime(event.createdAt)}</time>
                <strong>{event.title}</strong>
                <span>{event.description}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted detail-muted">Nenhuma mudança registrada desde a primeira aparição desta ocorrência.</p>
        )}
      </div>
    </div>
  );
}
