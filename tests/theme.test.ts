import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeTheme, THEME_COLOR, THEME_STORAGE_KEY } from '../src/lib/theme';

const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

function tokens(block: string): Set<string> {
  return new Set([...block.matchAll(/--([a-z0-9-]+)\s*:/g)].map((match) => match[1]));
}

describe('Tema claro/escuro', () => {
  it('normaliza apenas os temas suportados e define a cor da barra do navegador', () => {
    expect(normalizeTheme('dark')).toBe('dark');
    expect(normalizeTheme('light')).toBe('light');
    expect(normalizeTheme('auto')).toBeNull();
    expect(normalizeTheme(null)).toBeNull();
    expect(THEME_COLOR).toEqual({ light: '#ffffff', dark: '#0b131c' });
    expect(THEME_STORAGE_KEY).toBe('monitor-light.theme');
  });

  it('styles.css tem o tema claro em :root e o escuro em [data-theme="dark"] com os mesmos tokens', () => {
    const css = read('src/styles.css');
    const lightStart = css.indexOf(':root {');
    const lightBlock = css.slice(lightStart, css.indexOf('\n}', lightStart));
    const darkStart = css.indexOf('[data-theme="dark"] {');
    expect(lightStart).toBeGreaterThanOrEqual(0);
    expect(darkStart).toBeGreaterThan(lightStart);
    const darkBlock = css.slice(darkStart, css.indexOf('\n}', darkStart));

    const lightTokens = tokens(lightBlock);
    const darkTokens = tokens(darkBlock);
    for (const token of ['bg', 'panel', 'text', 'text-2', 'text-3', 'border', 'brand', 'tint-rgb', 'brand-rgb', 'shadow-rgb', 'chrome', 'map-bg']) {
      expect(lightTokens.has(token)).toBe(true);
      expect(darkTokens.has(token)).toBe(true);
    }
    // Todo token de cor do tema claro precisa ser sobrescrito no escuro (os estruturais podem ficar de fora).
    const structural = new Set(['radius', 'radius-sm', 'font', 'mono', 'grad-light', 'grad-light-pj']);
    const notOverridden = [...lightTokens].filter((token) => !darkTokens.has(token) && !structural.has(token));
    expect(notOverridden).toEqual([]);

    // Nenhum var(--token) usado no CSS pode ficar sem definição no tema claro (exceto --accent, vindo do KpiCard).
    const used = new Set([...css.matchAll(/var\(--([a-z0-9-]+)\)/g)].map((match) => match[1]));
    expect([...used].filter((token) => token !== 'accent' && !lightTokens.has(token))).toEqual([]);
  });

  it('index.html aplica o tema antes da primeira pintura e o botão fica no layout', () => {
    const html = read('index.html');
    expect(html).toContain("localStorage.getItem('monitor-light.theme')");
    expect(html).toContain("document.documentElement.dataset.theme = theme");
    expect(html).toContain("matchMedia('(prefers-color-scheme: dark)')");
    expect(html.indexOf("document.documentElement.dataset.theme")).toBeLessThan(html.indexOf('<div id="root"></div>'));

    const layout = read('src/components/Layout.tsx');
    expect(layout).toContain('useTheme()');
    // O controle aparece no topo (com rótulo no desktop) e também no menu lateral.
    expect(layout).toContain('className="btn btn-secondary btn-sm theme-toggle"');
    expect(layout).toContain('className="theme-toggle-label"');
    expect(layout).toContain('className="btn btn-secondary btn-sm btn-block theme-toggle-side"');
    expect(layout).toContain('Mudar para tema claro');
    expect(layout).toContain('Mudar para tema escuro');

    const css = read('src/styles.css');
    expect(css).toContain('.theme-toggle-side');
    expect(css).toContain('.topbar .theme-toggle');
  });
});
