import { describe, expect, it } from 'vitest';
import { buildUrl, normalizeBaseUrl } from '../src/lib/url';

describe('URL da API configurável por VITE_API_URL', () => {
  it('normaliza a URL base', () => {
    expect(normalizeBaseUrl(' https://api.cobra-light.dev/ ')).toBe('https://api.cobra-light.dev');
    expect(normalizeBaseUrl('https://api.cobra-light.dev///')).toBe('https://api.cobra-light.dev');
    expect(normalizeBaseUrl('')).toBe('');
    expect(normalizeBaseUrl(null)).toBe('');
    expect(normalizeBaseUrl(undefined)).toBe('');
  });

  it('mantém caminho relativo quando a base está vazia (proxy da mesma origem)', () => {
    expect(buildUrl('/api/overview')).toBe('/api/overview');
    expect(buildUrl('/api/overview', undefined, '')).toBe('/api/overview');
    expect(buildUrl('/api/occurrences', { page: 2, search: '' })).toBe('/api/occurrences?page=2');
  });

  it('prefixa a base pública do backend e monta a query string', () => {
    const base = 'https://cobra-light-back.cobraploy.net/';
    expect(buildUrl('/api/overview', undefined, base)).toBe('https://cobra-light-back.cobraploy.net/api/overview');
    expect(buildUrl('/api/diff', { from: 1, to: 2 }, base)).toBe('https://cobra-light-back.cobraploy.net/api/diff?from=1&to=2');
    expect(buildUrl('/api/occurrences', { q: 'são joão', team: 'with', page: 1, empty: '', none: null, undef: undefined }, base)).toBe(
      'https://cobra-light-back.cobraploy.net/api/occurrences?q=s%C3%A3o+jo%C3%A3o&team=with&page=1',
    );
  });

  it('preserva booleanos, caminhos absolutos e query string já existente', () => {
    expect(buildUrl('/api/test', { flag: false, active: true }, 'https://api.example.com')).toBe('https://api.example.com/api/test?flag=false&active=true');
    expect(buildUrl('https://outro.example.com/geo.json', { v: 2 }, 'https://api.example.com')).toBe('https://outro.example.com/geo.json?v=2');
    expect(buildUrl('/api/stream?foo=1', { bar: 2 }, '')).toBe('/api/stream?foo=1&bar=2');
  });
});
