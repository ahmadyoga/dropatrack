export const THEME_COLORS = {
  dark: '#14101f',
  light: '#f7ead0',
  christmas: '#a3132b',
  'christmas-green': '#081f20',
} as const;

export type Theme = keyof typeof THEME_COLORS;
export type ThemePreference = Theme | 'auto';

const themes = Object.keys(THEME_COLORS) as Theme[];

export function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem('theme');
    return themes.find((theme) => theme === saved) ?? 'auto';
  } catch {
    // Private browsing can disable storage.
    return 'auto';
  }
}

export function seasonalTheme(date: Date): Theme {
  return date.getMonth() === 11 ? 'christmas' : 'dark';
}

// Run before the first paint, even on statically rendered pages. Use the
// device's local calendar, just as the provider does for rooms open overnight.
export const themeScript = `(function () {
  var saved;
  try { saved = localStorage.getItem('theme'); } catch {}
  document.documentElement.dataset.theme =
    ${JSON.stringify(themes)}.includes(saved)
      ? saved
      : new Date().getMonth() === 11 ? 'christmas' : 'dark';
})();`;
