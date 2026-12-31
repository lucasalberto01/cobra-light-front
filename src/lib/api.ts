import { buildUrl, normalizeBaseUrl, type QueryParamValue } from './url';
import { adminHeader } from './admin';

/**
 * URL pública do backend (cobra-light-back), definida em build-time por VITE_API_URL.
 * Vazia = mesma origem: em desenvolvimento o Vite faz proxy de /api para localhost:8787.
 */
export const API_BASE_URL = normalizeBaseUrl(import.meta.env.VITE_API_URL ?? '');

/** Monta a URL absoluta/relativa da API respeitando VITE_API_URL. */
export function apiUrl(path: string, params?: Record<string, QueryParamValue>): string {
  return buildUrl(path, params, API_BASE_URL);
}

export class ApiClientError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type ParamValue = QueryParamValue;

export async function apiGet<T>(path: string, params?: Record<string, ParamValue>, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path, params), { headers: { Accept: 'application/json', ...adminHeader() }, signal });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiClientError('Não foi possível falar com a API do Monitor Light. Verifique se o backend está em execução e se VITE_API_URL aponta para ele.', 0);
  }
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `Erro HTTP ${res.status}`;
    throw new ApiClientError(message, res.status);
  }
  return payload as T;
}

export async function apiSend<T>(path: string, method: 'POST' | 'PUT', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...adminHeader() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiClientError('Não foi possível falar com a API do Monitor Light.', 0);
  }
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `Erro HTTP ${res.status}`;
    throw new ApiClientError(message, res.status);
  }
  return payload as T;
}

export const QUERY_KEYS = {
  overview: ['overview'] as const,
  series: (range: string) => ['series', range] as const,
  regions: (level: string, snapshotId?: number | null, compareId?: number | null, compare?: string) =>
    ['regions', level, snapshotId ?? 'latest', compareId ?? 'auto', compare ?? 'previous'] as const,
  regionDetail: (level: string, key: string, snapshotId?: number | null, compareId?: number | null) =>
    ['region-detail', level, key, snapshotId ?? 'latest', compareId ?? 'auto'] as const,
  occurrences: (params: Record<string, unknown>) => ['occurrences', params] as const,
  occurrence: (number: string, snapshotId?: number | null) => ['occurrence', number, snapshotId ?? 'latest'] as const,
  events: (params: Record<string, unknown>) => ['events', params] as const,
  teams: (filters: { municipality?: string; neighborhood?: string } = {}) =>
    ['teams', filters.municipality ?? '', filters.neighborhood ?? ''] as const,
  team: (team: string) => ['team', team] as const,
  teamsActivity: (range: string, municipality?: string, neighborhood?: string) =>
    ['teams-activity', range, municipality ?? '', neighborhood ?? ''] as const,
  teamActivity: (team: string, range: string) => ['team-activity', team, range] as const,
  diff: (fromId?: number | null, toId?: number | null) => ['diff', fromId ?? 'auto', toId ?? 'latest'] as const,
  snapshots: ['snapshots'] as const,
  system: ['system'] as const,
  settings: ['settings'] as const,
  geojson: ['geojson'] as const,
};

export function invalidateLiveData(queryClient: { invalidateQueries: (filters?: { queryKey?: readonly unknown[] }) => Promise<void> }): void {
  const keys = ['overview', 'series', 'regions', 'region-detail', 'occurrences', 'occurrence', 'events', 'teams', 'team', 'teams-activity', 'team-activity', 'diff', 'snapshots', 'system', 'settings'];
  for (const key of keys) void queryClient.invalidateQueries({ queryKey: [key] });
}

/** Timestamp da última coleta manual disparada por esta aba (evita toast duplicado via SSE). */
export const manualCollectState = { lastAt: 0 };
