import { useEffect } from 'react';

export const SITE_URL = 'https://light.cobraploy.online';
export const SITE_NAME = 'Monitor Light · by CobraPloy';

export interface RouteSeo {
  title: string;
  description: string;
}

/** Título e descrição da página inicial: os termos que as pessoas buscam. */
export const HOME_SEO: RouteSeo = {
  title: 'Falta de energia na área da Light | Monitor Light by CobraPloy',
  description:
    'Falta de luz na área da Light (RJ): clientes sem energia, bairros afetados e histórico em tempo real. Painel independente da CobraPloy, com dados públicos da Light.',
};

/** Metadados por rota. O conteúdo de cada página é renderizado no cliente; aqui ficam título, descrição e URL canônica. */
const ROUTE_SEO: Record<string, RouteSeo> = {
  '/': HOME_SEO,
  '/mapa': {
    title: 'Mapa de falta de energia da Light no Rio de Janeiro | Monitor Light',
    description:
      'Mapa interativo com os bairros e municípios sem energia na área da Light: clientes afetados, ocorrências e equipes em campo. Dados públicos atualizados automaticamente.',
  },
  '/municipios': {
    title: 'Municípios com falta de energia da Light | Monitor Light',
    description:
      'Ranking dos municípios da área de concessão da Light por clientes sem energia, com ocorrências, equipes, CHI e variação entre coletas.',
  },
  '/bairros': {
    title: 'Bairros com falta de energia da Light | Monitor Light',
    description:
      'Veja quais bairros estão sem energia na área da Light, quantos clientes são afetados e como a situação mudou desde a coleta anterior.',
  },
  '/ocorrencias': {
    title: 'Ocorrências de falta de energia da Light | Monitor Light',
    description:
      'Lista das ocorrências ativas da Light: bairro, situação, clientes afetados, duração e equipes. Filtre, ordene e acompanhe cada ocorrência.',
  },
  '/equipes': {
    title: 'Equipes em campo da Light | Monitor Light',
    description:
      'Acompanhe as equipes mobilizadas pela Light, os bairros com ocorrências e o histórico de atuação registrado a cada coleta.',
  },
  '/historico': {
    title: 'Histórico de falta de energia da Light | Monitor Light',
    description:
      'Séries e coletas do Monitor Light: clientes sem energia, ocorrências, equipes e índice CHI ao longo do tempo, com as coletas que mudaram.',
  },
  '/timeline': {
    title: 'Mudanças nas ocorrências da Light | Monitor Light',
    description:
      'Linha do tempo das melhoras e pioras detectadas a cada coleta nas ocorrências de energia da Light no Rio de Janeiro.',
  },
  '/sistema': {
    title: 'Fontes e coleta de dados | Monitor Light',
    description:
      'Transparência do Monitor Light: fontes públicas da Light usadas, cobertura dos bairros, saúde do coletor e últimas execuções.',
  },
};

export function seoForPath(pathname: string): RouteSeo & { canonical: string; path: string } {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';
  const known = Object.prototype.hasOwnProperty.call(ROUTE_SEO, clean) ? clean : '/';
  return { ...ROUTE_SEO[known], canonical: `${SITE_URL}${known}`, path: known };
}

function setMeta(selector: string, attrs: Record<string, string>): void {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    document.head.appendChild(el);
  }
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
}

/** Atualiza título, descrição, Open Graph e canônica a cada troca de rota. */
export function useDocumentSeo(pathname: string): void {
  useEffect(() => {
    const seo = seoForPath(pathname);
    document.title = seo.title;
    setMeta('meta[name="description"]', { name: 'description', content: seo.description });
    setMeta('meta[property="og:title"]', { property: 'og:title', content: seo.title });
    setMeta('meta[property="og:description"]', { property: 'og:description', content: seo.description });
    setMeta('meta[property="og:url"]', { property: 'og:url', content: seo.canonical });
    setMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: seo.title });
    setMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: seo.description });
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = seo.canonical;
  }, [pathname]);
}
