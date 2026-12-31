import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { HOME_SEO, SITE_URL, seoForPath } from '../src/lib/seo';

const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('SEO do Monitor Light', () => {
  it('usa título e descrição claros na página inicial', () => {
    expect(HOME_SEO.title).toBe('Falta de energia na área da Light | Monitor Light by CobraPloy');
    expect(HOME_SEO.title.length).toBeLessThanOrEqual(65);
    expect(HOME_SEO.description).toContain('Painel independente da CobraPloy');
    expect(HOME_SEO.description).toContain('dados públicos da Light');
    expect(HOME_SEO.description.length).toBeLessThanOrEqual(180);
  });

  it('index.html traz título, descrição, canônica, Open Graph e dados estruturados', () => {
    const html = read('index.html');
    expect(html).toContain(`<title>${HOME_SEO.title}</title>`);
    expect(html).toContain(`<meta\n      name="description"\n      content="${HOME_SEO.description}"`);
    expect(html).toContain('<link rel="canonical" href="https://light.cobraploy.online/" />');
    expect(html).toContain('<meta property="og:title" content="Falta de energia na área da Light | Monitor Light by CobraPloy" />');
    expect(html).toContain('<meta property="og:image" content="https://light.cobraploy.online/og-image.png" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('<meta name="robots" content="index, follow, max-image-preview:large" />');
    expect(html).toContain('"@type": "WebSite"');
    expect(html).toContain('"@type": "WebApplication"');
    expect(html).toContain('<h1 style="margin:0 0 10px;font-size:32px;letter-spacing:-.03em;line-height:1.15">Falta de energia na área da Light (RJ)</h1>');
    expect(html).not.toContain('Cobra Light · Central de Operações');
    // O fallback de SEO fica dentro de <noscript>; o #root nasce vazio para não piscar texto sem estilo antes do React/CSS carregar.
    expect(html).toContain('<div id="root"></div>');
    expect(html).toMatch(/<noscript>[\s\S]*<h1[\s\S]*<\/noscript>/);
    expect(html.indexOf('<div id="root"></div>')).toBeLessThan(html.indexOf('<noscript>'));
  });

  it('cada rota tem título e URL canônica próprios', () => {
    const home = seoForPath('/');
    expect(home.canonical).toBe(`${SITE_URL}/`);
    expect(home.title).toBe(HOME_SEO.title);

    const mapa = seoForPath('/mapa/');
    expect(mapa.canonical).toBe(`${SITE_URL}/mapa`);
    expect(mapa.title).toContain('Mapa de falta de energia da Light');

    const bairros = seoForPath('/bairros');
    expect(bairros.title).toContain('Bairros com falta de energia');

    const desconhecida = seoForPath('/pagina-que-nao-existe');
    expect(desconhecida.canonical).toBe(`${SITE_URL}/`);
    expect(desconhecida.title).toBe(HOME_SEO.title);

    const titulos = ['/', '/mapa', '/municipios', '/bairros', '/ocorrencias', '/equipes', '/historico', '/timeline', '/sistema'].map(
      (rota) => seoForPath(rota).title,
    );
    expect(new Set(titulos).size).toBe(titulos.length);
    for (const rota of ['/mapa', '/municipios', '/bairros', '/ocorrencias', '/equipes', '/historico', '/timeline', '/sistema']) {
      expect(seoForPath(rota).description.length).toBeGreaterThan(60);
    }
  });

  it('publica robots.txt, sitemap.xml e imagem de compartilhamento', () => {
    const robots = read('public/robots.txt');
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Sitemap: https://light.cobraploy.online/sitemap.xml');

    const sitemap = read('public/sitemap.xml');
    for (const rota of ['/', '/mapa', '/municipios', '/bairros', '/ocorrencias', '/equipes', '/historico', '/timeline', '/sistema']) {
      expect(sitemap).toContain(`<loc>${SITE_URL}${rota}</loc>`);
    }

    const png = fs.readFileSync(path.join(root, 'public', 'og-image.png'));
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });
});
