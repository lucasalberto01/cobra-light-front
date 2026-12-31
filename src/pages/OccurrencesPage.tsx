import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Filter,
  RotateCcw,
  Search,
  Siren,
  UserX,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { SituationBadge, TypeBadge } from '@/components/Badges';
import { OccurrenceDrawer } from '@/components/OccurrenceDrawer';
import { EmptyState, ErrorState, PanelSkeleton } from '@/components/Feedback';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { csvDownload, fmtDec, fmtHours, fmtInt, formatDateTime, formatHM, pluralize } from '@/lib/format';
import { useDebouncedValue } from '@/lib/hooks';
import { defaultOccurrenceSortDir, type OccurrenceSortKey } from '@/lib/teams';
import { occurrenceTypeLabel, prettyName, situationLabel } from '@shared/normalize';
import type { OccurrencesResponse } from '@shared/types';

type SortKey = OccurrenceSortKey;
type TeamFilter = 'any' | 'with' | 'without';

interface Filters {
  q: string;
  municipality: string;
  neighborhood: string;
  situation: string;
  type: string;
  team: TeamFilter;
  minAffected: string;
}

const EMPTY_FILTERS: Filters = { q: '', municipality: '', neighborhood: '', situation: '', type: '', team: 'any', minAffected: '' };

const COLUMNS: Array<{ key: SortKey | null; label: string; align?: 'right' | 'left'; sortable?: boolean }> = [
  { key: 'number', label: 'Ocorrência', align: 'left', sortable: true },
  { key: null, label: 'Local', align: 'left' },
  { key: 'situation', label: 'Situação', align: 'left', sortable: true },
  { key: 'type', label: 'Tipo', align: 'left', sortable: true },
  { key: 'affected', label: 'Clientes', align: 'right', sortable: true },
  { key: 'duration', label: 'Duração', align: 'right', sortable: true },
  { key: 'chi', label: 'CHI', align: 'right', sortable: true },
  { key: null, label: 'Equipes', align: 'left' },
  { key: 'reported', label: 'Início', align: 'right', sortable: true },
];

export function OccurrencesPage() {
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() => ({
    ...EMPTY_FILTERS,
    q: searchParams.get('q') ?? '',
    municipality: searchParams.get('municipality') ?? '',
    neighborhood: searchParams.get('neighborhood') ?? '',
  }));
  const [sortKey, setSortKey] = useState<SortKey>('affected');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedOccurrence, setSelectedOccurrence] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const debouncedQ = useDebouncedValue(filters.q, 300);

  useEffect(() => {
    if (!filtersOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFiltersOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [filtersOpen]);

  function patchFilters(patch: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...patch }));
  }

  useEffect(() => {
    setPage(1);
  }, [debouncedQ, filters.municipality, filters.neighborhood, filters.situation, filters.type, filters.team, filters.minAffected, sortKey, sortDir, pageSize]);

  const params = useMemo(
    () => ({
      q: debouncedQ.trim() || undefined,
      municipality: filters.municipality || undefined,
      neighborhood: filters.neighborhood || undefined,
      situation: filters.situation || undefined,
      type: filters.type || undefined,
      team: filters.team === 'any' ? undefined : filters.team,
      minAffected: filters.minAffected || undefined,
      sort: sortKey,
      order: sortDir,
      page,
      pageSize,
    }),
    [debouncedQ, filters.municipality, filters.neighborhood, filters.situation, filters.type, filters.team, filters.minAffected, sortKey, sortDir, page, pageSize],
  );

  const query = useQuery({
    queryKey: QUERY_KEYS.occurrences(params),
    queryFn: () => apiGet<OccurrencesResponse>('/api/occurrences', params),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  const data = query.data;
  const facets = data?.facets;

  const neighborhoodOptions = useMemo(() => {
    const all = facets?.neighborhoods ?? [];
    const list = filters.municipality ? all.filter((n) => n.municipalityKey === filters.municipality) : all;
    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [facets, filters.municipality]);

  function changeMunicipality(value: string) {
    setFilters((current) => {
      const currentNeighborhood = facets?.neighborhoods.find((n) => n.key === current.neighborhood);
      const keepNeighborhood = currentNeighborhood && (!value || currentNeighborhood.municipalityKey === value);
      return { ...current, municipality: value, neighborhood: keepNeighborhood ? current.neighborhood : '' };
    });
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(defaultOccurrenceSortDir(key));
    }
  }

  function changeMobileSort(key: SortKey) {
    setSortKey(key);
    setSortDir(defaultOccurrenceSortDir(key));
  }

  const hasActiveFilters = Boolean(filters.q.trim() || filters.municipality || filters.neighborhood || filters.situation || filters.type || filters.team !== 'any' || filters.minAffected);

  const activeChips: Array<{ label: string; onRemove: () => void }> = [];
  if (filters.q.trim()) activeChips.push({ label: `Busca: “${filters.q.trim()}”`, onRemove: () => patchFilters({ q: '' }) });
  if (filters.municipality) activeChips.push({ label: `Município: ${prettyName(facets?.municipalities.find((m) => m.key === filters.municipality)?.name ?? filters.municipality)}`, onRemove: () => setFilters((c) => ({ ...c, municipality: '', neighborhood: '' })) });
  if (filters.neighborhood) activeChips.push({ label: `Bairro: ${prettyName(filters.neighborhood.split('|')[1] ?? filters.neighborhood)}`, onRemove: () => patchFilters({ neighborhood: '' }) });
  if (filters.situation) activeChips.push({ label: `Situação: ${situationLabel(filters.situation)}`, onRemove: () => patchFilters({ situation: '' }) });
  if (filters.type) activeChips.push({ label: `Tipo: ${occurrenceTypeLabel(filters.type)}`, onRemove: () => patchFilters({ type: '' }) });
  if (filters.team !== 'any') activeChips.push({ label: filters.team === 'with' ? 'Com equipe' : 'Sem equipe', onRemove: () => patchFilters({ team: 'any' }) });
  if (filters.minAffected) activeChips.push({ label: `${fmtInt(Number(filters.minAffected))}+ clientes`, onRemove: () => patchFilters({ minAffected: '' }) });

  async function exportCsv() {
    if (exporting) return;
    setExporting(true);
    try {
      const all = await apiGet<OccurrencesResponse>('/api/occurrences', { ...params, page: 1, pageSize: 5000 });
      const header = ['Número', 'Município', 'Bairro', 'Tipo', 'Situação', 'Clientes afetados', 'Início da reclamação', 'Duração (h)', 'CHI', 'Equipes', 'IDs das equipes', 'Status'];
      const rows = all.items.map((o) => [
        o.number,
        prettyName(o.municipality),
        prettyName(o.neighborhood),
        occurrenceTypeLabel(o.type),
        situationLabel(o.situation),
        o.affected,
        o.reportedAt ? formatDateTime(o.reportedAt) : '',
        o.durationHours ?? '',
        o.chi,
        o.teamsCount,
        o.teams.join(', '),
        o.status,
      ]);
      csvDownload(`ocorrencias-cobra-light-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
    } finally {
      setExporting(false);
    }
  }

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <div className="page-stack">
      <PageHeader
        title="Ocorrências"
        subtitle="Consulte, ordene e filtre as ocorrências ativas reportadas pela Light. Clique em uma linha para ver o histórico individual e as mudanças registradas."
        actions={
          <span className="header-chip"><Clock3 size={14} /> Coleta #{data?.snapshotId ?? '—'} · dados ao vivo</span>
        }
      />

      <Panel bodyClassName="occ-filters-body">
        <div className="filter-bar">
          <label className="search-field search-field-grow">
            <Search size={15} />
            <input
              type="search"
              value={filters.q}
              onChange={(event) => patchFilters({ q: event.target.value })}
              placeholder="Buscar por número, bairro, município ou equipe…"
              aria-label="Buscar ocorrências"
            />
            {filters.q ? (
              <button type="button" className="search-clear" onClick={() => patchFilters({ q: '' })} aria-label="Limpar busca">
                <X size={13} />
              </button>
            ) : null}
          </label>

          <button
            type="button"
            className="btn btn-secondary mobile-filter-btn"
            onClick={() => setFiltersOpen(true)}
            aria-expanded={filtersOpen}
            aria-controls="occ-filter-selects"
          >
            <Filter size={15} /> Filtros
            {activeChips.length ? <span className="count-pill">{activeChips.length}</span> : null}
          </button>

          <div id="occ-filter-selects" className={clsx('filter-selects', filtersOpen && 'is-open')}>
            <div className="mobile-sheet-head">
              <strong><Filter size={16} /> Filtrar ocorrências</strong>
              <button type="button" className="icon-btn" onClick={() => setFiltersOpen(false)} aria-label="Fechar filtros">
                <X size={18} />
              </button>
            </div>
            <label className="filter-field">
              <span>Município</span>
              <select value={filters.municipality} onChange={(event) => changeMunicipality(event.target.value)}>
                <option value="">Todos</option>
                {(facets?.municipalities ?? []).map((item) => (
                  <option key={item.key} value={item.key}>{prettyName(item.name)} ({item.count})</option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              <span>Bairro</span>
              <select value={filters.neighborhood} onChange={(event) => patchFilters({ neighborhood: event.target.value })}>
                <option value="">Todos</option>
                {neighborhoodOptions.map((item) => (
                  <option key={item.key} value={item.key}>{prettyName(item.name)} ({item.count})</option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              <span>Situação</span>
              <select value={filters.situation} onChange={(event) => patchFilters({ situation: event.target.value })}>
                <option value="">Todas</option>
                {(facets?.situations ?? []).map((item) => (
                  <option key={item.key} value={item.key}>{situationLabel(item.key)} ({item.count})</option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              <span>Tipo</span>
              <select value={filters.type} onChange={(event) => patchFilters({ type: event.target.value })}>
                <option value="">Todos</option>
                {(facets?.types ?? []).map((item) => (
                  <option key={item.key} value={item.key}>{occurrenceTypeLabel(item.key)} ({item.count})</option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              <span>Equipe</span>
              <select value={filters.team} onChange={(event) => patchFilters({ team: event.target.value as TeamFilter })}>
                <option value="any">Qualquer</option>
                <option value="with">Com equipe</option>
                <option value="without">Sem equipe</option>
              </select>
            </label>
            <label className="filter-field">
              <span>Impacto mínimo</span>
              <select value={filters.minAffected} onChange={(event) => patchFilters({ minAffected: event.target.value })}>
                <option value="">Qualquer</option>
                <option value="10">10+ clientes</option>
                <option value="25">25+ clientes</option>
                <option value="100">100+ clientes</option>
                <option value="500">500+ clientes</option>
              </select>
            </label>
            <div className="mobile-sheet-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setFilters(EMPTY_FILTERS)}>
                <RotateCcw size={14} /> Limpar
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setFiltersOpen(false)}>
                Ver resultados
              </button>
            </div>
          </div>
        </div>

        {hasActiveFilters ? (
          <div className="active-filters">
            <span className="active-filters-label"><Filter size={13} /> Filtros ativos</span>
            {activeChips.map((chip) => (
              <button type="button" key={chip.label} className="filter-chip" onClick={chip.onRemove} title="Remover filtro">
                {chip.label} <X size={12} />
              </button>
            ))}
            <button type="button" className="text-link active-filters-clear" onClick={() => setFilters(EMPTY_FILTERS)}>
              <RotateCcw size={12} /> Limpar todos
            </button>
          </div>
        ) : null}
      </Panel>
      {filtersOpen ? <div className="mobile-sheet-backdrop" onClick={() => setFiltersOpen(false)} aria-hidden="true" /> : null}

      <div className="occ-summary-strip panel">
        <div className="occ-summary-item">
          <span className="occ-summary-icon accent-blue"><Siren size={16} /></span>
          <div>
            <span>{hasActiveFilters ? 'Ocorrências no filtro' : 'Ocorrências ativas'}</span>
            <strong className="mono">{fmtInt(data?.total)}</strong>
            <small>{hasActiveFilters ? `de ${fmtInt(facets?.municipalities.reduce((s, m) => s + m.count, 0) ?? 0)} no total` : 'na coleta atual'}</small>
          </div>
        </div>
        <div className="occ-summary-item">
          <span className="occ-summary-icon accent-brand"><Zap size={16} /></span>
          <div>
            <span>Clientes afetados no filtro</span>
            <strong className="mono">{fmtInt(data?.summary.affected)}</strong>
            <small>soma de clientes atingidos</small>
          </div>
        </div>
        <div className="occ-summary-item">
          <span className="occ-summary-icon accent-teal"><Users size={16} /></span>
          <div>
            <span>Com equipe mobilizada</span>
            <strong className="mono">{fmtInt(data?.summary.withTeams)}</strong>
            <small>{data && data.total > 0 ? `${Math.round((data.summary.withTeams / data.total) * 100)}% do filtro` : '—'}</small>
          </div>
        </div>
        <div className="occ-summary-item">
          <span className="occ-summary-icon accent-amber"><UserX size={16} /></span>
          <div>
            <span>Sem equipe vinculada</span>
            <strong className="mono">{fmtInt(data?.summary.withoutTeams)}</strong>
            <small>{data && data.total > 0 ? `${Math.round((data.summary.withoutTeams / data.total) * 100)}% do filtro` : '—'}</small>
          </div>
        </div>
        <div className="occ-summary-item occ-summary-extra">
          <div>
            <span>Equipes envolvidas</span>
            <strong className="mono">{fmtInt(data?.summary.teams)}</strong>
            <small>vínculos no filtro atual</small>
          </div>
        </div>
      </div>

      <Panel flush bodyClassName="occ-table-body">
        <div className="table-toolbar">
          <div className="toolbar-left">
            <span className="table-context"><Siren size={15} /> {pluralize(total, 'ocorrência', 'ocorrências')} {hasActiveFilters ? 'no filtro' : 'ativas'}</span>
            {query.isFetching && !query.isLoading ? <span className="inline-loading"><span className="spinner spinner-sm" /> atualizando</span> : null}
          </div>
          <div className="toolbar-right">
            <div className="mobile-sort">
              <select value={sortKey} onChange={(event) => changeMobileSort(event.target.value as SortKey)} aria-label="Ordenar ocorrências por">
                {COLUMNS.filter((col) => col.sortable && col.key).map((col) => (
                  <option key={col.key} value={col.key!}>{col.label}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-secondary btn-sm mobile-sort-dir"
                onClick={() => setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))}
                aria-label={sortDir === 'desc' ? 'Ordem decrescente; inverter para crescente' : 'Ordem crescente; inverter para decrescente'}
              >
                {sortDir === 'desc' ? <ArrowDown size={15} /> : <ArrowUp size={15} />}
              </button>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv} disabled={exporting || total === 0} title="Exportar todas as ocorrências do filtro atual para CSV">
              <Download size={14} /> {exporting ? 'Exportando…' : 'Exportar CSV'}
            </button>
          </div>
        </div>

        {query.isLoading ? (
          <PanelSkeleton rows={10} height={520} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<Siren size={22} />}
            title="Nenhuma ocorrência encontrada"
            description="Nenhuma ocorrência ativa atende aos filtros selecionados nesta coleta."
            action={hasActiveFilters ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFilters(EMPTY_FILTERS)}><RotateCcw size={13} /> Limpar filtros</button> : undefined}
          />
        ) : (
          <>
            <div className="table-scroll occ-desktop-table">
              <table className="data-table occ-table">
                <thead>
                  <tr>
                    {COLUMNS.map((col) => (
                      <th key={col.label} className={clsx(col.align === 'right' && 'align-right', col.sortable && sortKey === col.key && 'is-sorted')} aria-sort={col.sortable && sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                        {col.sortable && col.key ? (
                          <button type="button" className="th-sort" onClick={() => toggleSort(col.key as SortKey)}>
                            {col.label}
                            {sortKey === col.key ? sortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} /> : <ArrowUpDown size={12} className="th-sort-idle" />}
                          </button>
                        ) : (
                          col.label
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((occ) => (
                    <tr key={occ.number} className="is-clickable" onClick={() => setSelectedOccurrence(occ.number)}>
                      <td>
                        <button type="button" className="occ-number mono" onClick={(event) => { event.stopPropagation(); setSelectedOccurrence(occ.number); }}>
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
                      <td className="align-right"><strong className="mono occ-affected-count">{fmtInt(occ.affected)}</strong></td>
                      <td className="align-right mono">{fmtHours(occ.durationHours)}</td>
                      <td className="align-right mono">{fmtDec(occ.chi, occ.chi >= 100 ? 0 : 2)}</td>
                      <td>
                        {occ.teams.length ? (
                          <span className="occ-teams" title={occ.teams.join(', ')}>
                            <Users size={13} /> <span className="mono">{occ.teamsCount}</span>
                            <small className="mono">{occ.teams.slice(0, 2).join(', ')}{occ.teams.length > 2 ? ` +${occ.teams.length - 2}` : ''}</small>
                          </span>
                        ) : (
                          <span className="occ-no-team"><UserX size={13} /> sem equipe</span>
                        )}
                      </td>
                      <td className="align-right mono occ-reported" title={occ.reportedAt ? formatDateTime(occ.reportedAt) : 'Data não informada pela fonte'}>
                        {occ.reportedAt ? formatDateTime(occ.reportedAt) : <span className="muted">não informada</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mobile-card-list occ-mobile-list">
              {data.items.map((occ) => (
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
                    <span><small>CHI</small><b className="mono">{fmtDec(occ.chi, occ.chi >= 100 ? 0 : 2)}</b></span>
                    <span><small>Equipes</small><b className="mono">{occ.teamsCount}</b></span>
                    <span className="is-wide">
                      <small>Início</small>
                      <b className="mono">{occ.reportedAt ? formatDateTime(occ.reportedAt) : 'Não informada'}</b>
                    </span>
                  </span>
                  <span className="occ-mobile-foot">
                    {occ.teams.length ? (
                      <span className="occ-teams" title={occ.teams.join(', ')}>
                        <Users size={13} /> <span className="mono">{occ.teamsCount}</span>
                        <small className="mono">{occ.teams.slice(0, 3).join(', ')}{occ.teams.length > 3 ? ` +${occ.teams.length - 3}` : ''}</small>
                      </span>
                    ) : (
                      <span className="occ-no-team"><UserX size={13} /> sem equipe</span>
                    )}
                  </span>
                </button>
              ))}
            </div>

            <footer className="table-footer">
              <div className="pager-left">
                <span className="muted">{fmtInt(from)}–{fmtInt(to)} de {fmtInt(total)}</span>
                <label className="page-size-field">
                  <span>por página</span>
                  <select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </label>
              </div>
              <div className="pager">
                <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(1)} title="Primeira página">«</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} aria-label="Página anterior">
                  <ChevronLeft size={15} />
                </button>
                <span className="pager-info">{fmtInt(page)} / {fmtInt(totalPages)}</span>
                <button type="button" className="btn btn-ghost btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} aria-label="Próxima página">
                  <ChevronRight size={15} />
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={page >= totalPages} onClick={() => setPage(totalPages)} title="Última página">»</button>
              </div>
            </footer>
          </>
        )}
      </Panel>

      <footer className="page-footnote">
        <span><strong>Como ler:</strong> “Clientes” é a quantidade de consumidores atingidos informada em cada ocorrência; “Duração” é o tempo decorrido desde a abertura, em horas, como reportado pela Light. O início pode vir vazio na fonte.</span>
        <span><strong>Situação:</strong> Em preparação → Em deslocamento → Em execução. Uma ocorrência que sai da lista ativa é tratada como possivelmente encerrada na linha do tempo, sem confirmação oficial.</span>
      </footer>

      <OccurrenceDrawer number={selectedOccurrence} onClose={() => setSelectedOccurrence(null)} />
    </div>
  );
}
