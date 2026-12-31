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
  Download,
  HardHat,
  LayoutDashboard,
  ListTree,
  Map as MapIcon,
  MapPin,
  Menu,
  Moon,
  MoreHorizontal,
  RefreshCw,
  Share,
  Siren,
  Sun,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { apiGet, apiSend, apiUrl, invalidateLiveData, manualCollectState, QUERY_KEYS } from '@/lib/api';
import { formatClock, formatCountdown, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { useDocumentSeo } from '@/lib/seo';
import { useTheme } from '@/lib/theme';
import { isIosDevice, isStandalone, useInstallPrompt, useOnlineStatus } from '@/lib/pwa';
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
      { to: '/equipes', label: 'Equipes', icon: HardHat, hint: 'Histórico de atuação das equipes em campo' },
    ],
  },
  {
    title: 'Inteligência',
    items: [
      { to: '/historico', label: 'Histórico', icon: Activity, hint: 'Séries temporais e coletas' },
      { to: '/timeline', label: 'Linha do tempo', icon: ListTree, hint: 'Mudanças de melhora e piora' },
    ],
  },
  {
    title: 'Sistema',
    items: [{ to: '/sistema', label: 'Fontes e coleta', icon: Database, hint: 'Saúde das fontes, banco e configurações' }],
  },
];

const ALL_ITEMS = NAV_SECTIONS.flatMap((section) => section.items);

const MOBILE_NAV: Array<{ to: string; label: string; icon: typeof LayoutDashboard; end?: boolean }> = [
  { to: '/', label: 'Início', icon: LayoutDashboard, end: true },
  { to: '/mapa', label: 'Mapa', icon: MapIcon },
  { to: '/bairros', label: 'Bairros', icon: MapPin },
  { to: '/historico', label: 'Histórico', icon: Activity },
];

function MobileNav({ moreActive, onMore }: { moreActive: boolean; onMore: () => void }) {
  return (
    <nav className="mobile-nav" aria-label="Navegação principal no celular">
      {MOBILE_NAV.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => clsx('mobile-nav-item', isActive && 'is-active')}>
            <Icon size={21} strokeWidth={1.9} />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
      <button type="button" className={clsx('mobile-nav-item', moreActive && 'is-active')} onClick={onMore} aria-label="Abrir todos os módulos">
        <MoreHorizontal size={22} strokeWidth={1.9} />
        <span>Mais</span>
      </button>
    </nav>
  );
}

function MobileFreshness({ system, now, online }: { system: SystemResponse | undefined; now: number; online: boolean }) {
  const collector = system?.collector;
  const latestAt = system?.latest?.collectedAt;
  const next = collector?.enabled ? `Próxima ${formatCountdown(collector.nextRunAt, now)}` : 'Coletor pausado';
  return (
    <div className={clsx('mobile-freshness', !online && 'is-offline')} role="status">
      <span>
        <RefreshCw size={12} aria-hidden="true" /> {online ? `Atualizado ${formatRelative(latestAt, now)}` : `Offline · último dado ${formatRelative(latestAt, now)}`}
      </span>
      <span>{online ? next : 'sem conexão'}</span>
    </div>
  );
}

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
  const install = useInstallPrompt();
  const showIosHint = !install.available && isIosDevice() && !isStandalone();
  const { theme, toggleTheme } = useTheme();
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
              Monitor <span>Light</span>
            </strong>
            <small>
              by <b>CobraPloy</b>
            </small>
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
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-block theme-toggle-side"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
            aria-pressed={theme === 'dark'}
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            <span>{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</span>
          </button>
          {install.available ? (
            <button type="button" className="btn btn-secondary btn-sm btn-block install-app-btn" onClick={() => void install.install()} disabled={install.installing}>
              <Download size={14} /> {install.installing ? 'Abrindo…' : 'Instalar aplicativo'}
            </button>
          ) : showIosHint ? (
            <p className="install-hint">
              <Share size={13} aria-hidden="true" /> No iPhone: toque em Compartilhar → Adicionar à Tela de Início.
            </p>
          ) : null}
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
            <span>Painel independente · dados públicos da Light</span>
            <span>REN 1137</span>
          </div>
        </div>
      </aside>
    </>
  );
}

function Topbar({ system, now, online: networkOnline, onMenu }: { system: SystemResponse | undefined; now: number; online: boolean; onMenu: () => void }) {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();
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
    <>
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="icon-btn topbar-menu" onClick={onMenu} aria-label="Abrir menu">
          <Menu size={19} />
        </button>
        <div className="topbar-breadcrumb">
          <span>Monitor Light</span>
          <ChevronRight size={13} />
          <strong>{current.label}</strong>
        </div>
      </div>
      <div className="topbar-right">
        <span className="topbar-updated" title={latestAt ? `Última coleta em ${formatRelative(latestAt, now)}` : undefined}>
          Atualizado {formatRelative(latestAt, now)}
        </span>
        <span className={clsx('live-pill', !networkOnline ? 'is-error' : online ? 'is-online' : collector?.lastStatus === 'error' ? 'is-error' : 'is-waiting')}>
          <i aria-hidden="true" />
          {!networkOnline ? 'Sem conexão' : online ? 'Ao vivo' : collector?.lastStatus === 'error' ? 'Fonte instável' : 'Conectando'}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm theme-toggle"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
          aria-pressed={theme === 'dark'}
          title={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          <span className="theme-toggle-label">{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</span>
        </button>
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
    <MobileFreshness system={system} now={now} online={online} />
    </>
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
  const [restored, setRestored] = useState(false);
  const now = useNow(1000);
  const location = useLocation();
  useDocumentSeo(location.pathname);
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const wasOffline = useRef(!online);
  const systemQuery = useQuery({
    queryKey: QUERY_KEYS.system,
    queryFn: () => apiGet<SystemResponse>('/api/system'),
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      setRestored(false);
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    invalidateLiveData(queryClient);
    setRestored(true);
    const timeout = window.setTimeout(() => setRestored(false), 5000);
    return () => window.clearTimeout(timeout);
  }, [online, queryClient]);

  const moreActive = !['/', '/mapa', '/bairros', '/historico'].includes(location.pathname);

  return (
    <div className="app-shell">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} system={systemQuery.data} now={now} />
      <div className="app-main">
        <Topbar system={systemQuery.data} now={now} online={online} onMenu={() => setSidebarOpen(true)} />
        {!online ? (
          <div className="connection-banner is-offline" role="status">
            <WifiOff size={15} aria-hidden="true" />
            <span><strong>Sem conexão.</strong> Exibindo os últimos dados salvos — podem estar desatualizados.</span>
          </div>
        ) : restored ? (
          <div className="connection-banner is-restored" role="status">
            <Wifi size={15} aria-hidden="true" />
            <span><strong>Conexão restabelecida.</strong> Atualizando os dados automaticamente…</span>
          </div>
        ) : null}
        <main className="page-content" key={location.pathname}>
          <Outlet />
        </main>
      </div>
      <MobileNav moreActive={moreActive} onMore={() => setSidebarOpen(true)} />
      <LiveBridge />
    </div>
  );
}
