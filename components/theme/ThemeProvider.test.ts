// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from './ThemeProvider';
import { THEME_COLORS, themeScript, type Theme } from './theme';

let root: Root;
let current: ReturnType<typeof useTheme>;

function Probe() {
  const state = useTheme();
  useEffect(() => { current = state; }, [state]);
  return null;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  root = createRoot(document.createElement('div'));
  document.head.innerHTML = '<meta name="theme-color">';
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.head.innerHTML = '';
});

function expectTheme(theme: Theme) {
  expect(current.theme).toBe(theme);
  expect(document.documentElement.dataset.theme).toBe(theme);
  expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(THEME_COLORS[theme]);
}

function mount(date: Date, expected: Theme) {
  vi.setSystemTime(date);
  new Function(themeScript)();
  expect(document.documentElement.dataset.theme).toBe(expected);
  act(() => root.render(createElement(ThemeProvider, null, createElement(Probe))));
  expectTheme(expected);
}

describe('ThemeProvider', () => {
  it.each([
    [new Date(2026, 10, 30, 23, 59, 59), 'dark', 'christmas'],
    [new Date(2026, 11, 31, 23, 59, 59), 'christmas', 'dark'],
  ] as const)('switches at local midnight in an open tab on %s', (date, before, after) => {
    mount(date, before);
    act(() => { vi.advanceTimersByTime(1000); });
    expectTheme(after);
    expect(current.preference).toBe('auto');
    expect(localStorage.getItem('theme')).toBeNull();
  });

  it.each(['light', 'dark', 'christmas', 'christmas-green'] as const)('persists %s until Auto is chosen', (theme) => {
    mount(new Date(2026, 11, 31, 23, 59, 59), 'christmas');
    act(() => current.setPreference(theme));
    expect(localStorage.getItem('theme')).toBe(theme);
    act(() => { vi.advanceTimersByTime(1000); });
    expectTheme(theme);
    act(() => current.setPreference('auto'));
    expect(localStorage.getItem('theme')).toBeNull();
    expectTheme('dark');
  });

  it.each([
    ['light', new Date(2026, 11, 1), 'light'],
    ['dark', new Date(2026, 11, 1), 'dark'],
    ['christmas', new Date(2027, 0, 1), 'christmas'],
    ['christmas-green', new Date(2026, 11, 1), 'christmas-green'],
    ['christmas-green', new Date(2027, 0, 1), 'christmas-green'],
    ['unknown', new Date(2026, 11, 1), 'christmas'],
    ['unknown', new Date(2027, 0, 1), 'dark'],
  ] as const)('matches first paint with stored "%s" on %s', (saved, date, expected) => {
    localStorage.setItem('theme', saved);
    mount(date, expected);
    expect(current.preference).toBe(saved === 'unknown' ? 'auto' : saved);
  });
});
