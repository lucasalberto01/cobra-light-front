import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Theme = 'light' | 'dark';

/** Chave usada no localStorage e no script inline do index.html (evita piscar o tema errado). */
export const THEME_STORAGE_KEY = 'monitor-light.theme';

/** Cor da barra do navegador (meta theme-color) em cada tema. */
export const THEME_COLOR: Record<Theme, string> = {
  light: '#ffffff',
  dark: '#0b131c',
};

export function normalizeTheme(value: unknown): Theme | null {
  return value === 'dark' || value === 'light' ? value : null;
}

export function readStoredTheme(): Theme | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function systemTheme(): Theme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Tema inicial: o que já está no <html> (aplicado pelo script inline), senão preferência salva, senão o sistema. */
export function resolveInitialTheme(): Theme {
  if (typeof document !== 'undefined') {
    const fromDom = normalizeTheme(document.documentElement.dataset.theme);
    if (fromDom) return fromDom;
  }
  return readStoredTheme() ?? systemTheme();
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLOR[theme]);
}

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => undefined,
  toggleTheme: () => undefined,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => resolveInitialTheme());
  const [hasStoredChoice, setHasStoredChoice] = useState<boolean>(() => readStoredTheme() !== null);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Sem escolha salva, acompanha a preferência do sistema (claro/escuro) em tempo real.
  useEffect(() => {
    if (hasStoredChoice || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setThemeState(event.matches ? 'dark' : 'light');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [hasStoredChoice]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    setHasStoredChoice(true);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* armazenamento indisponível: o tema vale só para esta aba */
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  const value = useMemo<ThemeContextValue>(() => ({ theme, setTheme, toggleTheme }), [theme, setTheme, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
