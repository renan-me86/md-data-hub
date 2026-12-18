import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type AppTheme = 'light' | 'dark';
const STORAGE_KEY = 'mdhub-theme';

interface ThemeCtx {
  theme: AppTheme;
  toggleTheme: () => void;
}

const Ctx = createContext<ThemeCtx>({ theme: 'light', toggleTheme: () => {} });

function readInitial(): AppTheme {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Tema da interface (menus, painéis, tabela). Os gráficos têm tema próprio e continuam claros. */
export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<AppTheme>(readInitial);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* armazenamento indisponível: vale só nesta sessão */
    }
  }, [theme]);

  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), []);
  return <Ctx.Provider value={{ theme, toggleTheme }}>{children}</Ctx.Provider>;
};

export const useTheme = () => useContext(Ctx);
