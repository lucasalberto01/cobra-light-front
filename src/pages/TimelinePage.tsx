import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Activity,
  ArrowRight,
  CircleCheck,
  CirclePlus,
  History,
  Info,
  ListTree,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { Segmented } from '@/components/Segmented';
import { EventRow } from '@/components/EventRow';
import { EmptyState, ErrorState, PanelSkeleton } from '@/components/Feedback';
import { apiGet } from '@/lib/api';
import { dayHeading, dayKey, fmtInt, formatLongDate, formatRelative, pluralize } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import type { EventItem, EventsResponse } from '@shared/types';

type SeverityFilter = 'all' | 'positive' | 'negative';

const CATEGORY_TABS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'Tudo' },
  { key: 'new', label: 'Novas' },
  { key: 'closed', label: 'Encerradas' },
  { key: 'status', label: 'Situação' },
  { key: 'affected', label: 'Clientes' },
  { key: 'teams', label: 'Equipes' },
  { key: 'region', label: 'Regiões' },
  { key: 'state', label: 'Estado' },
];

const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORY_TABS.map((t) => [t.key, t.label]));

export function TimelinePage() {
  const now = useNow(30_000);
  const [category, setCategory] = useState('all');
  const [severity, setSeverity] = useState<SeverityFilter>('all');

  const query = useInfiniteQuery({
    queryKey: ['events', { category, severity }],
    queryFn: ({ pageParam }) =>
      apiGet<EventsResponse>('/api/events', {
        limit: 40,
        before: pageParam ?? undefined,
        category,
        severity: severity === 'all' ? undefined : severity,
      }),
    initialPageParam: null as number | null,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextBefore : undefined),
    refetchInterval: 30_000,
  });

  const firstPage = query.data?.pages[0];
  const events = useMemo(() => {
    const all = query.data?.pages.flatMap((page) => page.items) ?? [];
    const seen = new Set<number>();
    return all.filter((event) => {
      if (seen.has(event.id)) return false;
      seen.add(event.id);
      return true;
    });
  }, [query.data]);

  const grouped = useMemo(() => {
    const groups: Array<{ day: string; items: EventItem[] }> = [];
    for (const event of events) {
      const key = dayKey(event.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.day === key) last.items.push(event);
      else groups.push({ day: key, items: [event] });
    }
    return groups;
  }, [events]);

  const counts = firstPage?.counts ?? { positive: 0, negative: 0, neutral: 0, info: 0 };
  const total = firstPage?.total ?? 0;
  const categories = firstPage?.categories ?? {};
  const hasFilters = category !== 'all' || severity !== 'all';
  const activeCategoryLabel = CATEGORY_LABEL[category] ?? category;

  return (
    <div className="page-stack">
      <PageHeader
        title="Linha do tempo"
        subtitle="O registro cronológico de tudo o que muda entre as coletas: novas ocorrências, saídas da lista ativa, avanço de situação, clientes, equipes, regiões e indicadores do estado."
        actions={
          <>
            <span className="header-chip"><ListTree size={14} /> {fmtInt(categories.all ?? 0)} eventos registrados</span>
            <span className="header-chip"><History size={14} /> Último {formatRelative(firstPage?.items[0]?.createdAt, now)}</span>
          </>
        }
      />

      <div className="timeline-layout">
        <div className="timeline-main">
          <Panel bodyClassName="timeline-filters-body">
            <div className="timeline-tabs" role="tablist" aria-label="Categoria do evento">
              {CATEGORY_TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={category === item.key}
                  className={clsx('timeline-tab', category === item.key && 'is-active')}
                  onClick={() => setCategory(item.key)}
                >
                  {item.label}
                  <span className="count-pill">{fmtInt(categories[item.key] ?? 0)}</span>
                </button>
              ))}
            </div>
            <div className="timeline-filter-row">
              <Segmented
                options={[
                  { value: 'all', label: 'Tudo' },
                  { value: 'positive', label: 'Melhoras' },
                  { value: 'negative', label: 'Pioras' },
                ]}
                value={severity}
                onChange={(value) => setSeverity(value as SeverityFilter)}
                ariaLabel="Filtrar por tipo de impacto"
              />
              <span className="muted timeline-filter-note">
                {hasFilters ? `${activeCategoryLabel}${severity !== 'all' ? ` · ${severity === 'positive' ? 'melhoras' : 'pioras'}` : ''}` : 'Todas as mudanças detectadas'} · {pluralize(total, 'evento', 'eventos')}
              </span>
            </div>
          </Panel>

          <div className="timeline-summary panel">
            <div className="timeline-summary-total">
              <span>Eventos no recorte</span>
              <strong className="mono">{fmtInt(total)}</strong>
              <small>de {fmtInt(categories.all ?? 0)} no histórico</small>
            </div>
            <div className="timeline-summary-bars">
              <div className="timeline-summary-stat is-good"><TrendingDown size={14} /><span>Melhoras</span><b className="mono">{fmtInt(counts.positive)}</b></div>
              <div className="timeline-summary-stat is-bad"><TrendingUp size={14} /><span>Pioras</span><b className="mono">{fmtInt(counts.negative)}</b></div>
              <div className="timeline-summary-stat is-flat"><span className="stat-dot" /><span>Neutros</span><b className="mono">{fmtInt(counts.neutral)}</b></div>
              <div className="timeline-summary-stat is-info"><Info size={14} /><span>Informativos</span><b className="mono">{fmtInt(counts.info)}</b></div>
            </div>
          </div>

          {query.isLoading ? (
            <Panel><PanelSkeleton rows={7} height={480} /></Panel>
          ) : query.isError ? (
            <Panel><ErrorState error={query.error} onRetry={() => query.refetch()} /></Panel>
          ) : events.length === 0 ? (
            <Panel>
              {hasFilters ? (
                <EmptyState
                  icon={<ListTree size={24} />}
                  title="Nenhum evento neste recorte"
                  description="Não há mudanças nesta categoria e neste tipo de impacto. Tente outra aba ou visualize todas as mudanças."
                  action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => { setCategory('all'); setSeverity('all'); }}>Ver todos os eventos</button>}
                />
              ) : (
                <EmptyState
                  icon={<ListTree size={24} />}
                  title="Linha de base registrada — nenhuma mudança ainda"
                  description="A primeira coleta é a referência. Quando a próxima coleta detectar novas ocorrências, encerramentos, mudanças de situação, clientes ou equipes, cada mudança aparece aqui em ordem cronológica. Você também pode usar “Coletar agora” no topo da tela."
                  action={<Link to="/comparador" className="btn btn-secondary btn-sm"><ArrowRight size={14} /> Abrir comparador</Link>}
                />
              )}
            </Panel>
          ) : (
            <div className="timeline-groups">
              {grouped.map((group) => {
                const firstMs = Date.parse(group.items[0].createdAt);
                const heading = dayHeading(firstMs, now);
                return (
                  <section className="timeline-day" key={group.day}>
                    <header className="timeline-day-head">
                      <span className="timeline-day-dot" aria-hidden="true" />
                      <h2>{heading}</h2>
                      <span className="timeline-day-date">{heading === 'Hoje' || heading === 'Ontem' ? formatLongDate(firstMs) : ''}</span>
                      <span className="timeline-day-count">{pluralize(group.items.length, 'evento', 'eventos')}</span>
                    </header>
                    <div className="panel timeline-day-panel">
                      <ul className="event-list timeline-event-list">
                        {group.items.map((event) => (
                          <EventRow key={event.id} event={event} timeMode="clock" showDay={false} />
                        ))}
                      </ul>
                    </div>
                  </section>
                );
              })}

              <div className="timeline-more">
                {query.hasNextPage ? (
                  <button type="button" className="btn btn-secondary" onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage}>
                    <RefreshCw size={14} className={clsx(query.isFetchingNextPage && 'spin')} />
                    {query.isFetchingNextPage ? 'Carregando…' : 'Carregar eventos mais antigos'}
                  </button>
                ) : (
                  <span className="muted">Você chegou ao início do histórico — {pluralize(events.length, 'evento exibido', 'eventos exibidos')}.</span>
                )}
                {query.isFetching && !query.isFetchingNextPage && !query.isLoading ? <span className="inline-loading"><span className="spinner spinner-sm" /> verificando novas mudanças</span> : null}
              </div>
            </div>
          )}
        </div>

        <aside className="timeline-rail">
          <Panel title="O que entra aqui" icon={<Activity size={16} />} bodyClassName="rail-body">
            <ul className="rail-legend">
              <li><span className="rail-icon event-informative"><CirclePlus size={14} /></span><div><strong>Novas ocorrências</strong><span>Entraram na lista ativa desde a coleta anterior.</span></div></li>
              <li><span className="rail-icon event-positive"><CircleCheck size={14} /></span><div><strong>Saíram da lista ativa</strong><span>Possivelmente encerradas — a fonte não confirma a normalização.</span></div></li>
              <li><span className="rail-icon event-positive"><ArrowRight size={14} /></span><div><strong>Situação</strong><span>Avanço ou retrocesso entre preparação, deslocamento e execução.</span></div></li>
              <li><span className="rail-icon event-negative"><TrendingUp size={14} /></span><div><strong>Clientes afetados</strong><span>Mais ou menos consumidores atingidos em uma ocorrência.</span></div></li>
              <li><span className="rail-icon event-info"><Users size={14} /></span><div><strong>Equipes</strong><span>Reforço, redução ou realocação de equipes.</span></div></li>
              <li><span className="rail-icon event-negative"><TrendingUp size={14} /></span><div><strong>Regiões</strong><span>Municípios e bairros que mais pioraram ou recuperaram clientes.</span></div></li>
              <li><span className="rail-icon event-neutral"><Activity size={14} /></span><div><strong>Estado</strong><span>Variação dos indicadores agregados do Rio de Janeiro.</span></div></li>
            </ul>
          </Panel>

          <Panel title="Como ler as cores" icon={<Info size={16} />} bodyClassName="rail-body">
            <ul className="rail-color-key">
              <li><i className="key-good" /> <span><b>Verde</b> — melhora: menos clientes sem energia, mais equipes ou avanço de situação.</span></li>
              <li><i className="key-bad" /> <span><b>Vermelho</b> — piora: mais clientes afetados, novas ocorrências ou aumento de regiões críticas.</span></li>
              <li><i className="key-info" /> <span><b>Azul</b> — contexto: ocorrência nova de baixo impacto ou mudança sem julgamento.</span></li>
              <li><i className="key-flat" /> <span><b>Cinza</b> — neutro: realocações e ajustes sem efeito líquido.</span></li>
            </ul>
          </Panel>

          <Panel title="Limites da leitura" icon={<Info size={16} />} bodyClassName="rail-body">
            <p className="rail-note">
              Os eventos comparam coletas <b>consecutivas</b>. Se algo mudar e voltar ao estado anterior entre duas coletas, não aparece aqui. As APIs da Light informam o horário de atualização da fonte, mas não o instante exato de cada mudança.
            </p>
            <Link to="/comparador" className="btn btn-secondary btn-sm btn-block"><ArrowRight size={14} /> Comparar duas coletas</Link>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
