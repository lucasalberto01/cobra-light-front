/**
 * Token administrativo opcional (fica apenas nesta aba; nunca vai para o bundle).
 * Sem token, o painel funciona em modo somente leitura.
 */
const KEY = 'cobra-light.admin-token';
let memory: string | null = null;

export function getAdminToken(): string | null {
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage.getItem(KEY) || memory;
  } catch {
    /* sessionStorage indisponível */
  }
  return memory;
}

export function setAdminToken(token: string): void {
  const value = token.trim();
  memory = value || null;
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (value) sessionStorage.setItem(KEY, value);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* mantém apenas em memória */
  }
}

export function clearAdminToken(): void {
  setAdminToken('');
}

export function adminHeader(): Record<string, string> {
  const token = getAdminToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
