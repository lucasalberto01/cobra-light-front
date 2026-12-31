import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const imageDir = path.join(root, 'public', 'icons');

function pngSize(file: string): { width: number; height: number } {
  const buffer = fs.readFileSync(path.join(imageDir, file));
  expect(buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

describe('PWA do Monitor Light', () => {
  it('tem manifest instalável com nome, cores, escopo e modo standalone', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public', 'manifest.json'), 'utf8'));
    expect(manifest.name).toBe('Monitor Light · by CobraPloy');
    expect(manifest.short_name).toBe('Monitor Light');
    expect(manifest.description).toContain('Painel independente da CobraPloy');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#ffffff');
    expect(manifest.background_color).toBe('#f3f6f8');
    expect(manifest.lang).toBe('pt-BR');
    expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable')).toBe(true);
  });

  it('entrega ícones PNG nos tamanhos declarados', () => {
    expect(pngSize('icon-192.png')).toEqual({ width: 192, height: 192 });
    expect(pngSize('icon-512.png')).toEqual({ width: 512, height: 512 });
    expect(pngSize('icon-maskable-512.png')).toEqual({ width: 512, height: 512 });
    expect(pngSize('apple-touch-icon.png')).toEqual({ width: 180, height: 180 });
  });

  it('index.html aponta para manifest, ícones e modo aplicativo no iPhone', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(html).toContain('rel="manifest" href="/manifest.json"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="theme-color" content="#ffffff"');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('name="apple-mobile-web-app-title" content="Monitor Light"');
  });

  it('service worker versiona o cache, atualiza sozinho e protege o SSE', () => {
    const sw = fs.readFileSync(path.join(root, 'pwa', 'sw.template.js'), 'utf8');
    expect(sw).toContain('__PRECACHE__');
    expect(sw).toContain('__CACHE_NAME__');
    expect(sw).toContain('__API_ORIGIN__');
    expect(sw).toContain('caches.open(CACHE_NAME)');
    expect(sw).toContain('self.skipWaiting()');
    expect(sw).toContain("self.clients.claim()");
    expect(sw).toContain("key !== CACHE_NAME");
    expect(sw).toContain("url.pathname === '/api/stream'");
    expect(sw).toContain('networkFirstApi');
    expect(sw).toContain('handleNavigation');
    expect(sw).toContain("cache.match('/index.html')");
    expect(sw).toContain("'X-Cobra-Light-Offline': '1'");
  });
});
