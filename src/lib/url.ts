export type QueryParamValue = string | number | boolean | null | undefined;

/** Remove espaços e barras finais para concatenar caminhos com segurança. */
export function normalizeBaseUrl(base: string | null | undefined): string {
  return String(base ?? '').trim().replace(/\/+$/, '');
}

/**
 * Monta a URL final da API.
 * - Com `base` vazio, retorna caminho relativo (mesma origem / proxy do Vite).
 * - Com `base` definido (ex.: https://api.exemplo.com), prefixa o caminho.
 * - Caminhos absolutos (http/https) são preservados.
 * - Parâmetros nulos, indefinidos ou vazios são omitidos.
 */
export function buildUrl(path: string, params?: Record<string, QueryParamValue>, base: string | null | undefined = ''): string {
  const isAbsolute = /^https?:\/\//i.test(path);
  const prefix = isAbsolute ? '' : normalizeBaseUrl(base);
  const target = `${prefix}${path}`;
  if (!params) return target;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  if (!qs) return target;
  return `${target}${target.includes('?') ? '&' : '?'}${qs}`;
}
