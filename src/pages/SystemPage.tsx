import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CircleAlert,
  CircleCheck,
  Clock3,
  Database,
  ExternalLink,
  Gauge,
  Globe2,
  HardHat,
  KeyRound,
  Lock,
  Map as MapIcon,
  MapPin,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  Zap,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { EmptyState, ErrorState, PanelSkeleton, Skeleton } from '@/components/Feedback';
import { apiGet, apiSend, apiUrl, invalidateLiveData, manualCollectState, QUERY_KEYS } from '@/lib/api';
import { clearAdminToken, setAdminToken } from '@/lib/admin';
import { fmtDec, fmtDuration, fmtInt, formatBytes, formatCountdown, formatDateTime, formatHM, formatLatency, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { useToast } from '@/components/Toast';
import type { SettingsResponse, SystemResponse } from '@shared/types';

interface FormState {
  intervalSeconds: string;
  attention: string;
  high: string;
  critical: string;
  extreme: string;
}

const SOURCE_ICONS: Record<string, typeof Globe2> = {
  state: Gauge,
  municipalities: MapIcon,
  neighborhoods: MapPin,
  geo: Database,
};

const TRIGGER_LABEL: Record<string, string> = {
  auto: 'Automática',
  manual: 'Manual',
  startup: 'Início do servidor',
  cli: 'Linha de comando',
};

function toForm(data: SystemResponse): FormState {
  return {
    intervalSeconds: String(data.intervalSeconds),
    attention: String(data.thresholds.attention),
    high: String(data.thresholds.high),
    critical: String(data.thresholds.critical),
    extreme: String(data.thresholds.extreme),
  };
}

function validateForm(form: FormState): { ok: true; intervalSeconds: number; thresholds: { attention: number; high: number; critical: number; extreme: number } } | { ok: false; error: string } {
  const interval = Number(form.intervalSeconds);
  if (!Number.isFinite(interval) || !Number.isInteger(interval) || interval < 15 || interval > 3600) {
    return { ok: false, error: 'O intervalo de coleta deve ser um número inteiro entre 15 e 3600 segundos.' };
  }
  const values = [form.attention, form.high, form.critical, form.extreme].map((v) => Number(v));
  if (values.some((v) => !Number.isFinite(v) || v < 0 || !Number.isInteger(v))) {
    return { ok: false, error: 'Os limites de impacto devem ser números inteiros maiores ou iguais a zero.' };
  }
  const [attention, high, critical, extreme] = values;
  if (!(attention <= high && high <= critical && critical <= extreme)) {
    return { ok: false, error: 'Os limites precisam ser crescentes: atenção ≤ elevado ≤ crítico ≤ extremo.' };
  }
  return { ok: true, intervalSeconds: interval, thresholds: { attention, high, critical, extreme } };
}

export function SystemPage() {
  const now = useNow(1000);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const settingsQuery = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => apiGet<SettingsResponse>('/api/settings'),
  });
  const canAdmin = Boolean(settingsQuery.data?.admin?.authorized);
  const tokenConfigured = Boolean(settingsQuery.data?.admin?.configured);

  async function unlockAdmin(event: React.FormEvent) {
    event.preventDefault();
    if (!tokenInput.trim()) {
      setAuthError('Informe o token administrativo.');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    setAdminToken(tokenInput);
    try {
      const result = await apiGet<SettingsResponse>('/api/settings');
      if (result.admin.authorized) {
        setTokenInput('');
        invalidateLiveData(queryClient);
        toast('success', 'Administração liberada', 'As ações administrativas valem apenas nesta aba.');
      } else {
        clearAdminToken();
        setAuthError(result.admin.configured ? 'Token inválido.' : 'O backend não tem ADMIN_TOKEN configurado. Defina a variável e reinicie o serviço.');
      }
    } catch (error) {
      clearAdminToken();
      setAuthError(error instanceof Error ? error.message : 'Não foi possível validar o token.');
    } finally {
      setAuthBusy(false);
    }
  }

  function lockAdmin() {
    clearAdminToken();
    setTokenInput('');
    setAuthError(null);
    invalidateLiveData(queryClient);
    toast('info', 'Administração bloqueada', 'O painel voltou ao modo somente leitura nesta aba.');
  }

  const systemQuery = useQuery({
    queryKey: QUERY_KEYS.system,
    queryFn: () => apiGet<SystemResponse>('/api/system'),
    refetchInterval: 15_000,
  });
  const data = systemQuery.data;
  const settingsKey = data ? `${data.intervalSeconds}|${data.thresholds.attention}|${data.thresholds.high}|${data.thresholds.critical}|${data.thresholds.extreme}` : '';
  useEffect(() => {
    if (data) {
      setForm(toForm(data));
      setFormError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsKey]);

  const collect = useMutation({
    mutationFn: () => {
      manualCollectState.lastAt = Date.now();
      return apiSend<{ ok: boolean; snapshotId: number; events: number; durationMs: number; first: boolean }>('/api/collect', 'POST');
    },
    onSuccess: (result) => {
      invalidateLiveData(queryClient);
      toast('success', result.first ? 'Primeira coleta concluída' : `Coleta #${result.snapshotId} concluída`, `${result.durationMs} ms${result.first ? ' · linha de base criada' : ` · ${result.events} evento${result.events === 1 ? '' : 's'} detectado${result.events === 1 ? '' : 's'}`}`);
    },
    onError: (error) => toast('error', 'Não foi possível coletar agora', error instanceof Error ? error.message : 'Tente novamente em instantes.'),
  });

  const save = useMutation({
    mutationFn: (payload: { intervalSeconds: number; thresholds: { attention: number; high: number; critical: number; extreme: number } }) =>
      apiSend<SettingsResponse>('/api/settings', 'PUT', payload),
    onSuccess: (result) => {
      invalidateLiveData(queryClient);
      setForm(toForm({ ...(data as SystemResponse), intervalSeconds: result.intervalSeconds, thresholds: result.thresholds }));
      setFormError(null);
      toast('success', 'Configurações salvas', `Coleta a cada ${result.intervalSeconds}s · limites de impacto atualizados.`);
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Não foi possível salvar as configurações.'),
  });

  function submitSettings(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    const parsed = validateForm(form);
    if (!parsed.ok) {
      setFormError(parsed.error);
      return;
    }
    setFormError(null);
    save.mutate({ intervalSeconds: parsed.intervalSeconds, thresholds: parsed.thresholds });
  }

  function resetDefaults() {
    setForm({ intervalSeconds: '60', attention: '1', high: '25', critical: '100', extreme: '500' });
    setFormError(null);
  }

  if (systemQuery.isLoading) {
    return (
      <div className="page-stack">
        <PageHeader title="Fontes e coleta" subtitle="Saúde das fontes, cobertura do mapa, banco de dados e configurações do coletor." />
        <div className="system-grid-top">
          {Array.from({ length: 3 }).map((_, i) => <div className="panel" key={i}><PanelSkeleton rows={4} height={190} /></div>)}
        </div>
        <Panel><PanelSkeleton rows={5} height={260} /></Panel>
      </div>
    );
  }

  if (systemQuery.isError || !data) {
    return (
      <div className="page-stack">
        <PageHeader title="Fontes e coleta" subtitle="Saúde das fontes, cobertura do mapa, banco de dados e configurações do coletor." />
        <div className="panel"><ErrorState error={systemQuery.error} onRetry={() => systemQuery.refetch()} /></div>
      </div>
    );
  }

  const collector = data.collector;
  const busy = collect.isPending || collector.running;
  const coverage = data.coverage;

  return (
    <div className="page-stack">
      <PageHeader
        title="Fontes e coleta"
        subtitle="Acompanhe a saúde das APIs da Light, a cobertura dos polígonos, o banco local e ajuste o ritmo da coleta e os limites de impacto do mapa."
        actions={
          <>
            <span className="header-chip"><Clock3 size={14} /> Última coleta {formatRelative(collector.lastFinishedAt ?? data.latest?.collectedAt, now)}</span>
            <span className={`official-status ${collector.online ? 'official-normal' : 'official-alert'}`}><i aria-hidden="true" />{collector.online ? 'Coletor saudável' : collector.enabled ? 'Coletor com atenção' : 'Coletor pausado'}</span>
          </>
        }
      />

      {canAdmin ? (
        <div className="notice notice-info admin-bar">
          <ShieldCheck size={15} />
          <span>
            <strong>Modo administrador ativo nesta aba.</strong> Coleta manual e alterações de configuração liberadas.
            {tokenConfigured ? (
              <button type="button" className="btn btn-ghost btn-sm admin-bar-btn" onClick={lockAdmin}>
                <Lock size={13} /> Bloquear
              </button>
            ) : null}
          </span>
        </div>
      ) : (
        <form className="panel admin-bar admin-bar-form" onSubmit={unlockAdmin}>
          <div className="admin-bar-copy">
            <Lock size={15} />
            <span>
              <strong>Painel público somente leitura.</strong> Para coletar agora ou salvar configurações, informe o token administrativo do backend
              {settingsQuery.data && !tokenConfigured ? ' (ADMIN_TOKEN ainda não configurado no servidor).' : '.'}
            </span>
          </div>
          <div className="admin-bar-fields">
            <div className="admin-token-field">
              <KeyRound size={14} aria-hidden="true" />
              <input
                type="password"
                value={tokenInput}
                onChange={(event) => setTokenInput(event.target.value)}
                placeholder="Token administrativo"
                aria-label="Token administrativo"
                autoComplete="off"
                disabled={authBusy}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={authBusy}>
              {authBusy ? 'Validando…' : 'Desbloquear'}
            </button>
          </div>
          {authError ? <p className="admin-bar-error" role="alert">{authError}</p> : null}
        </form>
      )}

      <div className="system-grid-top">
        <Panel
          title="Coletor automático"
          subtitle={collector.enabled ? 'Consultas periódicas às três APIs da Light' : 'Coletor embutido desativado neste processo'}
          icon={<RefreshCw size={16} />}
          action={
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => collect.mutate()}
              disabled={busy || !collector.enabled || !canAdmin}
              title={!canAdmin ? 'Somente leitura: desbloqueie a administração com o token para coletar manualmente' : !collector.enabled ? 'Inicie a API sem DISABLE_COLLECTOR ou use npm run collect' : 'Consultar as fontes agora'}
            >
              {canAdmin ? <Play size={13} /> : <Lock size={13} />} {busy ? 'Coletando…' : 'Coletar agora'}
            </button>
          }
          bodyClassName="collector-body"
        >
          <div className="collector-status-row">
            <span className={`collector-state-dot ${collector.online ? 'is-online' : collector.lastStatus === 'error' ? 'is-error' : 'is-idle'}`} />
            <div>
              <strong>{collector.running ? 'Coleta em andamento…' : collector.online ? 'Operando normalmente' : collector.lastStatus === 'error' ? 'Última coleta falhou' : collector.enabled ? 'Aguardando a primeira coleta' : 'Desativado por configuração'}</strong>
              <span>{collector.enabled ? 'O painel é atualizado automaticamente por SSE quando uma coleta termina.' : 'Use “npm run collect” em outro processo ou remova DISABLE_COLLECTOR=1.'}</span>
            </div>
          </div>

          {collector.lastError ? (
            <div className="notice notice-error">
              <AlertTriangle size={15} />
              <span><strong>Último erro:</strong> {collector.lastError}</span>
            </div>
          ) : null}

          <div className="system-kv-grid">
            <div className="system-kv"><span>Intervalo</span><strong className="mono">{collector.intervalSeconds}s</strong></div>
            <div className="system-kv"><span>Próxima coleta</span><strong className="mono">{collector.enabled ? formatCountdown(collector.nextRunAt, now) : '—'}</strong></div>
            <div className="system-kv"><span>Última conclusão</span><strong className="mono">{collector.lastFinishedAt ? formatHM(collector.lastFinishedAt) : '—'}</strong></div>
            <div className="system-kv"><span>Duração média</span><strong className="mono">{formatLatency(collector.avgDurationMs)}</strong></div>
            <div className="system-kv"><span>Coletas nesta sessão</span><strong className="mono">{fmtInt(collector.totalRuns)}</strong></div>
            <div className="system-kv"><span>Falhas nesta sessão</span><strong className={`mono ${collector.errorRuns > 0 ? 'text-bad' : ''}`}>{fmtInt(collector.errorRuns)}</strong></div>
          </div>
        </Panel>

        <Panel title="Banco de dados" subtitle="PostgreSQL em produção ou SQLite local como fallback" icon={<Database size={16} />} bodyClassName="collector-body">
          <div className="db-size-row">
            <div>
              <span className="detail-hero-label">Tamanho em disco</span>
              <strong className="db-size mono">{formatBytes(data.database.sizeBytes)}</strong>
            </div>
            <span className="db-badge">{data.database.path.startsWith('PostgreSQL') ? 'PostgreSQL' : 'SQLite · WAL'}</span>
          </div>
          <div className="system-kv-grid">
            <div className="system-kv"><span>Coletas</span><strong className="mono">{fmtInt(data.counts.snapshots)}</strong></div>
            <div className="system-kv"><span>Linhas de ocorrências</span><strong className="mono">{fmtInt(data.counts.occurrenceRows)}</strong></div>
            <div className="system-kv"><span>Eventos de mudança</span><strong className="mono">{fmtInt(data.counts.events)}</strong></div>
            <div className="system-kv"><span>Melhoras / pioras</span><strong className="mono"><span className="text-good">{fmtInt(data.counts.positiveEvents)}</span> / <span className="text-bad">{fmtInt(data.counts.negativeEvents)}</span></strong></div>
            <div className="system-kv"><span>Primeira coleta</span><strong className="mono">{data.first ? formatDateTime(data.first.collectedAt) : '—'}</strong></div>
            <div className="system-kv"><span>Última coleta</span><strong className="mono">{data.latest ? formatDateTime(data.latest.collectedAt) : '—'}</strong></div>
          </div>
          <div className="db-path" title={data.database.path}>
            <span>Arquivo</span>
            <code>{data.database.path}</code>
          </div>
          <p className="system-note">Em produção o backend usa PostgreSQL quando <code>DATABASE_URL</code> está configurada e cacheia as leituras no Redis quando <code>REDIS_URL</code> está definida. Sem essas variáveis, ele roda localmente com SQLite.</p>
        </Panel>

        <Panel title="Cobertura geográfica" subtitle="Relação entre os bairros da API e os polígonos oficiais" icon={<MapIcon size={16} />} bodyClassName="collector-body">
          <div className="coverage-head">
            <div>
              <span className="detail-hero-label">Clientes afetados cobertos pelo mapa</span>
              <strong className="db-size mono">{fmtDec(coverage.pctAffectedCovered, 1)}<small>%</small></strong>
            </div>
            <span className="db-badge">{fmtInt(coverage.matchedNeighborhoods)} / {fmtInt(coverage.apiNeighborhoods)} bairros</span>
          </div>
          <div className="coverage-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(coverage.pctAffectedCovered.toFixed(1))} aria-label="Cobertura de clientes afetados">
            <i style={{ width: `${Math.min(100, coverage.pctAffectedCovered)}%` }} />
          </div>
          <div className="system-kv-grid">
            <div className="system-kv"><span>Clientes afetados cobertos</span><strong className="mono">{fmtInt(coverage.affectedCovered)} <small>de {fmtInt(coverage.affectedTotal)}</small></strong></div>
            <div className="system-kv"><span>Ocorrências cobertas</span><strong className="mono">{fmtInt(coverage.occurrencesCovered)} <small>de {fmtInt(coverage.occurrencesTotal)}</small></strong></div>
            <div className="system-kv"><span>Polígonos no GeoJSON</span><strong className="mono">{fmtInt(coverage.polygons)}</strong></div>
            <div className="system-kv"><span>Bairros sem polígono</span><strong className="mono">{fmtInt(coverage.unmatchedNeighborhoods)}</strong></div>
          </div>
          <p className="system-note">Nomes com sufixos como “CENTRO(RJ)” e abreviações foram normalizados; aliases seguros foram aplicados. Bairros sem correspondência confiável permanecem nos totais e na lista abaixo.</p>
        </Panel>
      </div>

      <Panel
        title="Fontes de dados"
        subtitle="Endpoints públicos da Light consumidos pelo coletor e o GeoJSON de bairros"
        icon={<Globe2 size={16} />}
        action={<a href={apiUrl('/api/health')} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">Health check <ExternalLink size={13} /></a>}
        bodyClassName="sources-body"
      >
        <div className="source-grid">
          {data.sources.map((source) => {
            const Icon = SOURCE_ICONS[source.key] ?? Globe2;
            return (
              <article className="source-card" key={source.key}>
                <div className="source-head">
                  <span className={`source-icon ${source.ok ? 'is-ok' : 'is-error'}`}><Icon size={16} /></span>
                  <div className="source-title">
                    <strong>{source.label}</strong>
                    <a href={source.url} target="_blank" rel="noreferrer" className="source-url" title={source.url}>{source.url.replace('https://mapa-ocorrencias.light.com.br', 'light.com.br')} <ExternalLink size={11} /></a>
                  </div>
                  <span className={`source-status ${source.ok ? 'is-ok' : 'is-error'}`}>{source.ok ? <><CircleCheck size={13} /> OK</> : <><CircleAlert size={13} /> falha</>}</span>
                </div>
                <p className="source-desc">{source.description}</p>
                <div className="source-meta">
                  <span><small>Registros</small><b className="mono">{source.records === null ? '—' : fmtInt(source.records)}</b></span>
                  <span><small>Latência</small><b className="mono">{source.latencyMs === null ? (source.key === 'geo' ? 'local' : '—') : formatLatency(source.latencyMs)}</b></span>
                  <span><small>Tamanho</small><b className="mono">{formatBytes(source.bytes)}</b></span>
                  <span><small>Atualização</small><b className="mono" title={formatDateTime(source.updatedAt)}>{source.updatedAt ? formatHM(source.updatedAt) : '—'}</b></span>
                </div>
              </article>
            );
          })}
        </div>
        <p className="system-note sources-note">A latência e o tamanho vêm da última coleta bem-sucedida. O GeoJSON de {formatBytes(data.sources.find((s) => s.key === 'geo')?.bytes ?? 0)} é servido localmente após normalização e simplificação; a fonte oficial tem cerca de 15 MB.</p>
      </Panel>

      <div className="system-grid-bottom">
        <Panel title="Configurações" subtitle="Ajustes do coletor e da classificação de impacto" icon={<SlidersHorizontal size={16} />} bodyClassName="settings-body">
          {form ? (
            <form onSubmit={submitSettings} className="settings-form">
              <div className="settings-group">
                <div className="settings-group-head">
                  <h3><RefreshCw size={14} /> Ritmo da coleta automática</h3>
                  <p>Intervalo entre consultas às APIs da Light, em segundos. Mínimo de 15s e máximo de 3600s (1 hora). O próximo agendamento usa o novo valor imediatamente.</p>
                </div>
                <div className="settings-inline">
                  <label className="settings-field">
                    <span>Intervalo (segundos)</span>
                    <input type="number" min={15} max={3600} step={1} value={form.intervalSeconds} onChange={(event) => setForm({ ...form, intervalSeconds: event.target.value })} />
                  </label>
                  <div className="settings-hint">
                    <Clock3 size={14} />
                    <span>Com {form.intervalSeconds || '—'}s, são cerca de <b>{form.intervalSeconds && Number(form.intervalSeconds) > 0 ? fmtInt(Math.round(86400 / Number(form.intervalSeconds))) : '—'}</b> consultas por dia. Use intervalos maiores para reduzir carga sobre a fonte.</span>
                  </div>
                </div>
              </div>

              <div className="settings-group">
                <div className="settings-group-head">
                  <h3><Zap size={14} /> Limites de impacto (clientes sem energia)</h3>
                  <p>Definem a cor de cada bairro/município no mapa e nos selos de impacto. São uma classificação própria do Monitor Light (CobraPloy), separada do status oficial da Light.</p>
                </div>
                <div className="threshold-grid">
                  <label className="settings-field threshold-attention"><span><i /> Atenção a partir de</span><input type="number" min={0} step={1} value={form.attention} onChange={(event) => setForm({ ...form, attention: event.target.value })} /></label>
                  <label className="settings-field threshold-high"><span><i /> Elevado a partir de</span><input type="number" min={0} step={1} value={form.high} onChange={(event) => setForm({ ...form, high: event.target.value })} /></label>
                  <label className="settings-field threshold-critical"><span><i /> Crítico a partir de</span><input type="number" min={0} step={1} value={form.critical} onChange={(event) => setForm({ ...form, critical: event.target.value })} /></label>
                  <label className="settings-field threshold-extreme"><span><i /> Extremo a partir de</span><input type="number" min={0} step={1} value={form.extreme} onChange={(event) => setForm({ ...form, extreme: event.target.value })} /></label>
                </div>
                <div className="threshold-preview" aria-label="Prévia das faixas de impacto">
                  <span className="impact-badge impact-badge-normal"><i />Normal · 0</span>
                  <span className="impact-badge impact-badge-attention"><i />Atenção</span>
                  <span className="impact-badge impact-badge-high"><i />Elevado</span>
                  <span className="impact-badge impact-badge-critical"><i />Crítico</span>
                  <span className="impact-badge impact-badge-extreme"><i />Extremo</span>
                </div>
              </div>

              {formError ? (
                <div className="notice notice-error">
                  <AlertTriangle size={15} />
                  <span>{formError}</span>
                </div>
              ) : null}

              <div className="settings-actions">
                <button type="submit" className="btn btn-primary" disabled={save.isPending || !canAdmin} title={!canAdmin ? 'Somente leitura: desbloqueie a administração para salvar' : undefined}>
                  {canAdmin ? <Save size={15} /> : <Lock size={15} />} {save.isPending ? 'Salvando…' : canAdmin ? 'Salvar configurações' : 'Salvar (bloqueado)'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={resetDefaults} disabled={save.isPending}>Restaurar padrões</button>
                <span className="settings-saved"><CircleCheck size={13} /> Versão {data.latest ? `da API ${'1.0.0'}` : '1.0.0'} · valores atuais: {data.intervalSeconds}s · {data.thresholds.attention}/{data.thresholds.high}/{data.thresholds.critical}/{data.thresholds.extreme}</span>
              </div>
            </form>
          ) : (
            <Skeleton height={280} />
          )}
        </Panel>

        <Panel
          title="Bairros sem polígono"
          subtitle={`${fmtInt(coverage.unmatchedNeighborhoods)} bairros da API sem correspondência segura no GeoJSON`}
          icon={<MapPin size={16} />}
          action={<span className="header-chip header-chip-sm"><HardHat size={13} /> {fmtDec(coverage.pctAffectedCovered, 1)}% dos afetados cobertos</span>}
          bodyClassName="unmatched-body"
        >
          {coverage.unmatched.length ? (
            <div className="table-scroll unmatched-scroll">
              <table className="data-table unmatched-table">
                <thead>
                  <tr>
                    <th>Bairro</th>
                    <th>Município</th>
                    <th className="align-right">Sem energia</th>
                    <th className="align-right">Ocorrências</th>
                  </tr>
                </thead>
                <tbody>
                  {coverage.unmatched.map((item) => (
                    <tr key={`${item.municipality}|${item.neighborhood}`}>
                      <td><strong>{item.neighborhood}</strong></td>
                      <td className="muted">{item.municipality}</td>
                      <td className="align-right mono">{fmtInt(item.affected)}</td>
                      <td className="align-right mono">{fmtInt(item.occurrences)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={<MapPin size={22} />} title="Todos os bairros têm polígono" description="A API e o GeoJSON estão totalmente conciliados nesta coleta." />
          )}
          <p className="system-note unmatched-note">Esses bairros continuam somando nos indicadores do estado, nas listas e no explorador de ocorrências. Apenas não são pintados no mapa porque não há polígono correspondente no arquivo oficial de bairros.</p>
        </Panel>
      </div>

      <Panel
        title="Últimas execuções do coletor"
        subtitle="Histórico de tentativas de consulta às fontes, incluindo falhas — as mais recentes primeiro"
        icon={<Activity size={16} />}
        flush
        bodyClassName="runs-body"
        action={
          <>
            {data.changeStats.avgChangeIntervalSeconds !== null ? (
              <span className="header-chip header-chip-sm" title="Tempo médio entre coletas em que os dados realmente mudaram">
                <Clock3 size={13} /> Muda a cada {fmtDuration(data.changeStats.avgChangeIntervalSeconds)}
              </span>
            ) : null}
            <span className="header-chip header-chip-sm"><Timer size={13} /> {formatLatency(data.collector.avgDurationMs)} de média</span>
          </>
        }
      >
        {data.runs.length ? (
          <div className="table-scroll">
            <table className="data-table runs-table">
              <thead>
                <tr>
                  <th>Execução</th>
                  <th>Iniciada em</th>
                  <th>Concluída em</th>
                  <th className="align-right">Duração</th>
                  <th className="align-right">Snapshot</th>
                  <th>Resultado da coleta</th>
                  <th>Gatilho</th>
                  <th>Status</th>
                  <th>Erro</th>
                </tr>
              </thead>
              <tbody>
                {data.runs.map((run) => (
                  <tr key={run.id}>
                    <td className="mono">#{run.id}</td>
                    <td className="mono">{formatDateTime(run.startedAt)}</td>
                    <td className="mono muted">{run.finishedAt ? formatDateTime(run.finishedAt) : '—'}</td>
                    <td className="align-right mono">{formatLatency(run.durationMs)}</td>
                    <td className="align-right mono">{run.snapshotId ? `#${run.snapshotId}` : <span className="muted">—</span>}</td>
                    <td className="run-change-cell">
                      {run.snapshotId && run.changeStatus ? (
                        <span
                          className={`snapshot-change-tag is-${run.changeStatus}`}
                          title={
                            run.changeStatus === 'changed'
                              ? `${run.eventCount} mudança${run.eventCount === 1 ? '' : 's'} detectada${run.eventCount === 1 ? '' : 's'} nesta coleta.`
                              : run.changeStatus === 'unchanged'
                                ? 'Os dados repetem os da coleta anterior — nenhuma mudança detectada.'
                                : 'Primeira coleta do histórico; serve de base para as próximas.'
                          }
                        >
                          {run.changeStatus === 'baseline' ? 'Linha de base' : run.changeStatus === 'unchanged' ? 'Igual à anterior' : `Mudou${run.eventCount ? ` · ${run.eventCount}` : ''}`}
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>{TRIGGER_LABEL[run.trigger] ?? run.trigger}</td>
                    <td>
                      {run.status === 'success' ? (
                        <span className="run-status is-ok"><CircleCheck size={13} /> concluída</span>
                      ) : (
                        <span className="run-status is-error"><CircleAlert size={13} /> falhou</span>
                      )}
                    </td>
                    <td className="run-error" title={run.error ?? undefined}>{run.error ?? <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={<Activity size={22} />} title="Nenhuma execução registrada" description="As execuções do coletor aparecem aqui assim que a primeira consulta terminar." />
        )}
      </Panel>

      <footer className="page-footnote">
        <span><strong>Privacidade e uso:</strong> o Monitor Light (painel independente da CobraPloy) consulta apenas endpoints públicos do Mapa de Ocorrências da Light. Não há dados pessoais de consumidores. As ocorrências são números de protocolo, bairro, município, situação, duração, clientes afetados e equipes.</span>
        <span><strong>Arquitetura:</strong> React + Vite no frontend, API Express com PostgreSQL (ou SQLite local sem <code>DATABASE_URL</code>) e cache Redis opcional no backend, ECharts e MapLibre GL sobre OpenStreetMap. Variáveis de ambiente ficam em <code>.env</code> (veja <code>.env.example</code>).</span>
      </footer>
    </div>
  );
}
