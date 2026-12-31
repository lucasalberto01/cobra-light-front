import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, MapPin, Search, X } from 'lucide-react';
import { DeltaChip, ImpactBadge } from './Badges';
import { EmptyState } from './Feedback';
import { csvDownload, fmtDec, fmtHours, fmtInt, fmtSigned } from '@/lib/format';
import { IMPACT_META } from '@shared/impact';
import { normalizeText, prettyName } from '@shared/normalize';
import type { RegionRow } from '@shared/types';

type SortKey = 'name' | 'affected' | 'delta' | 'occurrences' | 'teams' | 'chi' | 'duration' | 'pct';

interface RegionTableProps {
  level: 'municipality' | 'neighborhood';
  regions: RegionRow[];
  initialSort?: SortKey;
  initialDir?: 'asc' | 'desc';
  pageSize?: number;
  showMunicipalityFilter?: boolean;
  exportPrefix?: string;
}

const SORT_LABELS: Record<SortKey, string> = {
  name: 'Região',
  affected: 'Clientes sem energia',
  delta: 'Variação',
  occurrences: 'Ocorrências',
  teams: 'Equipes',
  chi: 'CHI',
  duration: 'Duração',
  pct: '% impactado',
};

const COLUMNS: Array<{ key: SortKey; label: string; align?: 'right' | 'left'; hideSmall?: boolean }> = [
  { key: 'name', label: 'Região', align: 'left' },
  { key: 'affected', label: 'Clientes sem energia', align: 'right' },
  { key: 'delta', label: 'Δ base', align: 'right' },
  { key: 'occurrences', label: 'Ocorrências', align: 'right' },
  { key: 'teams', label: 'Equipes', align: 'right', hideSmall: true },
  { key: 'chi', label: 'CHI', align: 'right', hideSmall: true },
  { key: 'duration', label: 'Duração', align: 'right', hideSmall: true },
  { key: 'pct', label: '% impactado', align: 'right', hideSmall: true },
];

function compareValues(a: RegionRow, b: RegionRow, key: SortKey): number {
  switch (key) {
    case 'name':
      return a.name.localeCompare(b.name, 'pt-BR');
    case 'affected':
      return a.affected - b.affected;
    case 'delta': {
      const da = a.delta?.affected ?? null;
      const db = b.delta?.affected ?? null;
      if (da === null && db === null) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    }
    case 'occurrences':
      return a.occurrences - b.occurrences;
    case 'teams':
      return a.teams - b.teams;
    case 'chi':
      return a.chi - b.chi;
    case 'duration':
      return a.durationHours - b.durationHours;
    case 'pct':
      return a.pctImpacted - b.pctImpacted;
    default:
      return 0;
  }
}

export function RegionTable({
  level,
  regions,
  initialSort = 'affected',
  initialDir = 'desc',
  pageSize = 15,
  showMunicipalityFilter,
  exportPrefix,
}: RegionTableProps) {
  const [query, setQuery] = useState('');
  const [municipality, setMunicipality] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>(initialSort);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(initialDir);
  const [page, setPage] = useState(1);

  const municipalityOptions = useMemo(() => {
    const map = new Map<string, { key: string; name: string; count: number }>();
    for (const row of regions) {
      if (!row.municipalityKey) continue;
      const existing = map.get(row.municipalityKey);
      if (existing) existing.count++;
      else map.set(row.municipalityKey, { key: row.municipalityKey, name: row.municipality ?? row.name, count: 1 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'));
  }, [regions]);

  useEffect(() => {
    setPage(1);
  }, [query, municipality, sortKey, sortDir, regions.length]);

  const filtered = useMemo(() => {
    const needle = normalizeText(query);
    return regions.filter((row) => {
      if (showMunicipalityFilter && municipality !== 'all' && row.municipalityKey !== municipality) return false;
      if (!needle) return true;
      return normalizeText(`${row.name} ${row.municipality ?? ''}`).includes(needle);
    });
  }, [regions, query, municipality, showMunicipalityFilter]);

  const sorted = useMemo(() => {
    const direction = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const aNull = sortKey === 'delta' && (a.delta?.affected ?? null) === null;
      const bNull = sortKey === 'delta' && (b.delta?.affected ?? null) === null;
      if (aNull && !bNull) return 1;
      if (bNull && !aNull) return -1;
      return compareValues(a, b, sortKey) * direction;
    });
  }, [filtered, sortKey, sortDir]);

  const maxAffected = useMemo(() => Math.max(1, ...regions.map((r) => r.affected)), [regions]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((dir) => (dir === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  }

  function exportCsv() {
    const header = ['Posição', 'Região', 'Município', 'Clientes sem energia', 'Variação vs base', 'Ocorrências', 'Equipes mobilizadas', 'CHI', 'Duração (h)', '% impactado', 'Impacto'];
    const rows = sorted.map((row, index) => [
      index + 1,
      prettyName(row.name),
      level === 'neighborhood' ? prettyName(row.municipality ?? '') : '',
      row.affected,
      row.delta ? row.delta.affected : '',
      row.occurrences,
      row.teams,
      row.chi,
      row.durationHours,
      row.pctImpacted.toFixed(4),
      IMPACT_META[row.impact].label,
    ]);
    csvDownload(`${exportPrefix ?? level}-cobra-light.csv`, [header, ...rows]);
  }

  if (!regions.length) {
    return <EmptyState title="Nenhuma região nesta coleta" description="Aguarde a próxima coleta ou escolha outro momento no histórico." icon={<MapPin size={22} />} />;
  }

  return (
    <div className="region-table-wrap">
      <div className="table-toolbar">
        <div className="toolbar-left">
          <label className="search-field">
            <Search size={15} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={level === 'neighborhood' ? 'Buscar bairro ou município…' : 'Buscar município…'}
              aria-label="Buscar região"
            />
            {query ? (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Limpar busca">
                <X size={13} />
              </button>
            ) : null}
          </label>
          {showMunicipalityFilter ? (
            <select className="select-field" value={municipality} onChange={(event) => setMunicipality(event.target.value)} aria-label="Filtrar por município">
              <option value="all">Todos os municípios</option>
              {municipalityOptions.map((item) => (
                <option key={item.key} value={item.key}>
                  {prettyName(item.name)} ({item.count})
                </option>
              ))}
            </select>
          ) : null}
        </div>
        <div className="toolbar-right">
          <span className="toolbar-count">
            {fmtInt(sorted.length)} de {fmtInt(regions.length)} regiões
          </span>
          <div className="mobile-sort">
            <select
              value={sortKey}
              onChange={(event) => {
                const key = event.target.value as SortKey;
                setSortKey(key);
                setSortDir(key === 'name' ? 'asc' : 'desc');
              }}
              aria-label="Ordenar regiões por"
            >
              {COLUMNS.map((col) => (
                <option key={col.key} value={col.key}>{SORT_LABELS[col.key]}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-sort-dir"
              onClick={() => setSortDir((dir) => (dir === 'desc' ? 'asc' : 'desc'))}
              aria-label={sortDir === 'desc' ? 'Ordem decrescente; inverter para crescente' : 'Ordem crescente; inverter para decrescente'}
              title={sortDir === 'desc' ? 'Maiores primeiro' : 'Menores primeiro'}
            >
              {sortDir === 'desc' ? <ArrowDown size={15} /> : <ArrowUp size={15} />}
            </button>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv} title="Exportar a tabela filtrada para CSV">
            <Download size={14} /> CSV
          </button>
        </div>
      </div>

      <div className="table-scroll region-desktop-table">
        <table className="data-table region-table">
          <thead>
            <tr>
              <th className="col-rank">#</th>
              {COLUMNS.map((col) => (
                <th
                  key={col.key}
                  className={clsx(col.align === 'right' ? 'align-right' : 'align-left', col.hideSmall && 'col-secondary', sortKey === col.key && 'is-sorted')}
                  aria-sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button type="button" className="th-sort" onClick={() => toggleSort(col.key)}>
                    {col.label}
                    {sortKey === col.key ? sortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} /> : <ArrowUpDown size={12} className="th-sort-idle" />}
                  </button>
                </th>
              ))}
              <th className="align-right col-impact">Impacto</th>
              <th className="col-action"><span className="sr-only">Abrir no mapa</span></th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row, index) => {
              const rank = (safePage - 1) * pageSize + index + 1;
              const color = IMPACT_META[row.impact].color;
              const center = sorted.length ? sorted[Math.floor(sorted.length / 2)].affected : 1;
              return (
                <tr key={row.key}>
                  <td className="col-rank">{String(rank).padStart(2, '0')}</td>
                  <td>
                    <div className="region-name-cell">
                      <span className="region-marker" style={{ background: color }} aria-hidden="true" />
                      <div>
                        <strong className="region-name">{prettyName(row.name)}</strong>
                        {level === 'neighborhood' ? <span className="region-sub">{prettyName(row.municipality ?? '')}</span> : null}
                      </div>
                    </div>
                  </td>
                  <td className="align-right">
                    <div className="affected-cell">
                      <span className="mono affected-value">{fmtInt(row.affected)}</span>
                      <span className="bar-track" aria-hidden="true">
                        <i style={{ width: `${Math.max(row.affected > 0 ? 3 : 0, (row.affected / maxAffected) * 100)}%`, background: color }} />
                      </span>
                    </div>
                  </td>
                  <td className="align-right">
                    {row.delta ? (
                      <DeltaChip value={row.delta.affected} higherIsBetter={false} size="sm" title={`Variação de clientes sem energia em relação à coleta de base`} />
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="align-right mono">{fmtInt(row.occurrences)}</td>
                  <td className="align-right mono col-secondary">{fmtInt(row.teams)}</td>
                  <td className="align-right mono col-secondary">{fmtDec(row.chi, center >= 1000 ? 0 : 1)}</td>
                  <td className="align-right mono col-secondary">{fmtHours(row.durationHours)}</td>
                  <td className="align-right mono col-secondary">{fmtDec(row.pctImpacted, row.pctImpacted < 0.1 ? 3 : 2)}%</td>
                  <td className="align-right col-impact">
                    <ImpactBadge impact={row.impact} compact />
                  </td>
                  <td className="col-action">
                    <Link
                      to={`/mapa?level=${level}&region=${encodeURIComponent(row.key)}`}
                      className="icon-link"
                      title={`Abrir ${prettyName(row.name)} no mapa`}
                      aria-label={`Abrir ${prettyName(row.name)} no mapa`}
                    >
                      <MapPin size={15} />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pageRows.length ? (
        <div className="mobile-card-list region-mobile-list">
          {pageRows.map((row, index) => {
            const rank = (safePage - 1) * pageSize + index + 1;
            const color = IMPACT_META[row.impact].color;
            const center = sorted.length ? sorted[Math.floor(sorted.length / 2)].affected : 1;
            return (
              <article className="mobile-card region-mobile-card" key={row.key}>
                <div className="mobile-card-head">
                  <span className="mobile-card-rank mono">{String(rank).padStart(2, '0')}</span>
                  <div className="mobile-card-title">
                    <strong>{prettyName(row.name)}</strong>
                    {level === 'neighborhood' ? <span>{prettyName(row.municipality ?? '')}</span> : <span>{fmtInt(row.occurrences)} ocorrências ativas</span>}
                  </div>
                </div>
                <div className="mobile-card-primary">
                  <div>
                    <span>Clientes sem energia</span>
                    <strong className="mono">{fmtInt(row.affected)}</strong>
                  </div>
                  {row.delta ? <DeltaChip value={row.delta.affected} higherIsBetter={false} size="md" /> : <span className="muted mobile-card-no-delta">sem base anterior</span>}
                </div>
                <span className="bar-track bar-track-wide" aria-hidden="true">
                  <i style={{ width: `${Math.max(row.affected > 0 ? 3 : 0, (row.affected / maxAffected) * 100)}%`, background: color }} />
                </span>
                <div className="mobile-card-stats">
                  <span><small>Ocorrências</small><b className="mono">{fmtInt(row.occurrences)}</b></span>
                  <span><small>Equipes</small><b className="mono">{fmtInt(row.teams)}</b></span>
                  <span><small>CHI</small><b className="mono">{fmtDec(row.chi, center >= 1000 ? 0 : 1)}</b></span>
                  <span><small>Duração</small><b className="mono">{fmtHours(row.durationHours)}</b></span>
                  <span><small>% impactado</small><b className="mono">{fmtDec(row.pctImpacted, row.pctImpacted < 0.1 ? 3 : 2)}%</b></span>
                </div>
                <div className="mobile-card-foot">
                  <ImpactBadge impact={row.impact} />
                  <Link to={`/mapa?level=${level}&region=${encodeURIComponent(row.key)}`} className="btn btn-secondary btn-sm mobile-card-map">
                    <MapPin size={14} /> Abrir no mapa
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="Nenhum resultado"
          description="Nenhuma região corresponde aos filtros atuais. Tente limpar a busca ou trocar o município."
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setQuery(''); setMunicipality('all'); }}>
              Limpar filtros
            </button>
          }
        />
      )}

      <footer className="table-footer">
        <span className="muted">
          {sorted.length === 0 ? 'Nenhum registro' : `${fmtInt((safePage - 1) * pageSize + 1)}–${fmtInt(Math.min(safePage * pageSize, sorted.length))} de ${fmtInt(sorted.length)}`}
          {filtered.length !== regions.length ? ` · ${fmtInt(regions.length)} no total` : ''}
        </span>
        <div className="pager">
          <button type="button" className="btn btn-ghost btn-sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} aria-label="Página anterior">
            <ChevronLeft size={15} />
          </button>
          <span className="pager-info">
            {safePage} / {totalPages}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} aria-label="Próxima página">
            <ChevronRight size={15} />
          </button>
        </div>
      </footer>
    </div>
  );
}

export function regionCsvSummary(row: RegionRow): string {
  return `${prettyName(row.name)}: ${fmtInt(row.affected)} sem energia (${fmtSigned(row.delta?.affected ?? 0)})`;
}
