import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Activity,
  Building2,
  ChevronRight,
  Clock3,
  Database,
  GitCompare,
  LayoutDashboard,
  ListTree,
  Map as MapIcon,
  MapPin,
  Menu,
  RefreshCw,
  Siren,
  X,
  Zap,
} from 'lucide-react';
import { apiGet, apiSend, apiUrl, invalidateLiveData, manualCollectState, QUERY_KEYS } from '@/lib/api';
import { formatClock, formatCountdown, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { useToast } from './Toast';
import type { SettingsResponse, SystemResponse } from '@shared/types';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  hint?: string;
}

const NAV_SECTIONS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Monitoramento',
    items: [
      { to: '/', label: 'Visão geral', icon: LayoutDashboard, end: true, hint: 'Panorama operacional em tempo real' },
      { to: '/mapa', label: 'Mapa operacional', icon: MapIcon, hint: 'Mapa interativo por bairro e município' },
      { to: '/municipios', label: 'Municípios', icon: Building2, hint: 'Ranking e indicadores por município' },
      { to: '/bairros', label: 'Bairros', icon: MapPin, hint: 'Ranking e indicadores por bairro' },
      { to: '/ocorrencias', label: 'Ocorrências', icon: Siren, hint: 'Lista detalhada das ocorrências ativas' },
    ],
  },
  {
    title: 'Inteligência',
    items: [
      { to: '/historico', label: 'Histórico', icon: Activity, hint: 'Séries temporais e coletas' },
      { to: '/comparador', label: 'Comparador', icon: GitCompare, hint: 'Diff entre duas coletas' },
      { to: '/timeline', label: 'Linha do tempo', icon: ListTree, hint: 'Mudanças de melhora e piora' },
    ],
  },
  {
    title: 'Sistema',
    items: [{ to: '/sistema', label: 'Fontes e coleta', icon: Database, hint: 'Saúde das fontes, banco e configurações' }],
  },
];

const ALL_ITEMS = NAV_SECTIONS.flatMap((section) => section.items);

function Sidebar({
  open,
  onClose,
  system,
  now,
}: {
  open: boolean;
  onClose: () => void;
  system: SystemResponse | undefined;
  now: number;
}) {
  const collector = system?.collector;
  const online = Boolean(collector?.online);
  const failed = collector?.lastStatus === 'error';
  return (
    <>
      <div className={clsx('sidebar-backdrop', open && 'is-open')} onClick={onClose} aria-hidden="true" />
      <aside className={clsx('sidebar', open && 'is-open')} aria-label="Navegação principal">
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            <Zap size={19} strokeWidth={2.5} />
          </span>
          <div className="brand-copy">
            <strong>
              cobra<span>light</span>
            </strong>
            <small>central de operações</small>
          </div>
          <button type="button" className="icon-btn sidebar-close" onClick={onClose} aria-label="Fechar menu">
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAV_SECTIONS.map((section) => (
            <div className="nav-section" key={section.title}>
              <span className="nav-section-title">{section.title}</span>
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onClose}
                    className={({ isActive }) => clsx('nav-item', isActive && 'is-active')}
                    title={item.hint}
                  >
                    <Icon size={17} strokeWidth={1.9} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className={clsx('collector-card', online ? 'is-online' : failed ? 'is-error' : 'is-waiting')}>
            <div className="collector-head">
              <span className="collector-dot" aria-hidden="true" />
              <span className="collector-title">
                {online ? 'Coleta ao vivo' : failed ? 'Falha na coleta' : collector?.enabled ? 'Conectando…' : 'Coletor pausado'}
              </span>
              <span className="collector-interval">{collector ? `${collector.intervalSeconds}s` : '—'}</span>
            </div>
            <div className="collector-meta">
              <span>
                <Clock3 size={11} /> Última {formatRelative(collector?.lastFinishedAt ?? system?.latest?.collectedAt, now)}
              </span>
              <span>Próxima {collector?.enabled ? formatCountdown(collector.nextRunAt, now) : '—'}</span>
            </div>
          </div>
          <div className="sidebar-signature">
            <span>v1.0 · Dados públicos Light</span>
            <span>REN 1137</span>
          </div>
        </div>
      </aside>
    </>
  );
}

function Topbar({ system, now, onMenu }: { system: SystemResponse | undefined; now: number; onMenu: () => void }) {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const settingsQuery = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => apiGet<SettingsResponse>('/api/settings'),
    refetchInterval: 30_000,
  });
  const canAdmin = Boolean(settingsQuery.data?.admin?.authorized);
  const current = useMemo(() => {
    const path = location.pathname;
    if (path === '/') return ALL_ITEMS[0];
    return ALL_ITEMS.find((item) => path === item.to || path.startsWith(`${item.to}/`)) ?? ALL_ITEMS[0];
  }, [location.pathname]);

  const collect = useMutation({
    mutationFn: () => {
      manualCollectState.lastAt = Date.now();
      return apiSend<{ ok: boolean; snapshotId: number; events: number; durationMs: number; first: boolean }>('/api/collect', 'POST');
    },
    onSuccess: (result) => {
      invalidateLiveData(queryClient);
      toast(
        'success',
        result.first ? 'Primeira coleta concluída' : 'Coleta concluída',
        `${result.durationMs} ms${result.first ? ' · linha de base criada' : ` · ${result.events} mudança${result.events === 1 ? '' : 's'} detectada${result.events === 1 ? '' : 's'}`}`,
      );
    },
    onError: (error) => {
      toast('error', 'Não foi possível coletar agora', error instanceof Error ? error.message : 'Tente novamente em instantes.');
    },
  });

  const collector = system?.collector;
  const online = Boolean(collector?.online);
  const busy = collect.isPending || Boolean(collector?.running);
  const latestAt = system?.latest?.collectedAt;

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="icon-btn topbar-menu" onClick={onMenu} aria-label="Abrir menu">
          <Menu size={19} />
        </button>
        <div className="topbar-breadcrumb">
          <span>Central de operações</span>
          <ChevronRight size={13} />
          <strong>{current.label}</strong>
        </div>
      </div>
      <div className="topbar-right">
        <span className="topbar-updated" title={latestAt ? `Última coleta em ${formatRelative(latestAt, now)}` : undefined}>
          Atualizado {formatRelative(latestAt, now)}
        </span>
        <span className={clsx('live-pill', online ? 'is-online' : collector?.lastStatus === 'error' ? 'is-error' : 'is-waiting')}>
          <i aria-hidden="true" />
          {online ? 'Ao vivo' : collector?.lastStatus === 'error' ? 'Fonte instável' : 'Conectando'}
        </span>
        <span className="topbar-clock" title="Horário de Brasília">
          {formatClock(now)} <small>BRT</small>
        </span>
        {canAdmin ? (
          <button type="button" className="btn btn-primary btn-collect" onClick={() => collect.mutate()} disabled={busy} title="Consultar as fontes da Light agora">
            <RefreshCw size={15} className={clsx(busy && 'spin')} />
            <span>{busy ? 'Coletando…' : 'Coletar agora'}</span>
          </button>
        ) : null}
      </div>
    </header>
  );
}

function LiveBridge() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const lastErrorToast = useRef(0);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const source = new EventSource(apiUrl('/api/stream'));
    const onSnapshot = (event: MessageEvent) => {
      let payload: { id?: number; events?: number; first?: boolean } = {};
      try {
        payload = JSON.parse(event.data);
      } catch {
        payload = {};
      }
      invalidateLiveData(queryClient);
      const isManual = Date.now() - manualCollectState.lastAt < 20_000;
      if (!isManual && payload.id) {
        toast(
          'info',
          payload.first ? 'Linha de base criada' : 'Dados atualizados',
          payload.first
            ? 'A primeira fotografia das ocorrências foi registrada.'
            : payload.events
              ? `${payload.events} mudança${payload.events === 1 ? '' : 's'} detectada${payload.events === 1 ? '' : 's'} na nova coleta.`
              : 'Nova coleta registrada sem alterações nos indicadores.',
        );
      }
    };
    const onError = (event: MessageEvent) => {
      if (Date.now() - lastErrorToast.current < 120_000) return;
      lastErrorToast.current = Date.now();
      let message = 'A fonte da Light não respondeu como esperado.';
      try {
        const parsed = JSON.parse(event.data) as { message?: string };
        if (parsed.message) message = parsed.message;
      } catch {
        /* usa mensagem padrão */
      }
      invalidateLiveData(queryClient);
      toast('error', 'A coleta automática falhou', message);
    };
    source.addEventListener('snapshot', onSnapshot as EventListener);
    source.addEventListener('collection_error', onError as EventListener);
    return () => {
      source.removeEventListener('snapshot', onSnapshot as EventListener);
      source.removeEventListener('collection_error', onError as EventListener);
      source.close();
    };
  }, [queryClient, toast]);

  return null;
}

export function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const now = useNow(1000);
  const location = useLocation();
  const systemQuery = useQuery({
    queryKey: QUERY_KEYS.system,
    queryFn: () => apiGet<SystemResponse>('/api/system'),
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  }, []);

  return (
    <div className="app-shell">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} system={systemQuery.data} now={now} />
      <div className="app-main">
        <Topbar system={systemQuery.data} now={now} onMenu={() => setSidebarOpen(true)} />
        <main className="page-content" key={location.pathname}>
          <Outlet />
        </main>
      </div>
      <LiveBridge />
    </div>
  );
}
