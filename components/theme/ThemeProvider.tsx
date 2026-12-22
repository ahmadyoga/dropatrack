'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { readPreference, seasonalTheme, THEME_COLORS, type Theme, type ThemePreference } from './theme';

interface ThemeContextType {
  theme: Theme;
  preference: ThemePreference;
  setPreference: (value: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setChoice] = useState<ThemePreference | null>(null);
  const [automatic, setAutomatic] = useState<Theme>('dark');
  const theme = !preference || preference === 'auto' ? automatic : preference;

  useEffect(() => {
    const restore = () => setChoice(readPreference());
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'theme' || event.key === null) restore();
    };
    restore();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    // A room may stay open across the start or end of December.
    let timer: number;
    const refresh = () => {
      const now = new Date();
      setAutomatic(seasonalTheme(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  useEffect(() => {
    if (!preference) return;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
  }, [theme, preference]);

  const setPreference = (value: ThemePreference) => {
    setChoice(value);
    try {
      if (value === 'auto') localStorage.removeItem('theme');
      else localStorage.setItem('theme', value);
    } catch {
      // The selection still applies for this visit.
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, preference: preference ?? 'auto', setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
