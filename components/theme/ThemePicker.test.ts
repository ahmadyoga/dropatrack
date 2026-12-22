// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ThemePicker from './ThemePicker';
import { ThemeProvider } from './ThemeProvider';

let host: HTMLDivElement;
let root: Root;
let trigger: HTMLButtonElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root.render(createElement(ThemeProvider, null, createElement(ThemePicker))));
  trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!;
  trigger.focus();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  localStorage.removeItem('theme');
  delete document.documentElement.dataset.theme;
});

const options = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));

function press(key: string) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  act(() => { document.activeElement!.dispatchEvent(event); });
  return event;
}

describe('ThemePicker', () => {
  it.each([
    ['Santa Red', 'christmas'],
    ['Pine Green', 'christmas-green'],
  ])('saves %s and focuses the only checked option when reopened', (name, theme) => {
    act(() => trigger.click());
    const choice = () => options().find(item => item.textContent === name)!;
    act(() => choice().click());
    expect(localStorage.getItem('theme')).toBe(theme);
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    act(() => trigger.click());
    expect(options().filter(item => item.getAttribute('aria-checked') === 'true')).toEqual([choice()]);
    expect(document.activeElement).toBe(choice());
  });

  it('moves focus with arrows, Home and End, then cancels with Escape', () => {
    press('ArrowDown');
    const items = options();
    expect(document.activeElement).toBe(items[0]);
    press('ArrowUp');
    expect(document.activeElement).toBe(items.at(-1));
    press('ArrowDown');
    expect(document.activeElement).toBe(items[0]);
    press('End');
    expect(document.activeElement).toBe(items.at(-1));
    press('Home');
    expect(document.activeElement).toBe(items[0]);
    press('ArrowDown');
    expect(document.activeElement).toBe(items[1]);
    press('Escape');
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(localStorage.getItem('theme')).toBeNull();
  });

  it('dismisses on an outside pointer press', () => {
    act(() => trigger.click());
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    act(() => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it('keeps Space available for button activation without triggering room playback', () => {
    const roomShortcut = vi.fn();
    window.addEventListener('keydown', roomShortcut);
    try {
      expect(press(' ').defaultPrevented).toBe(false);
      act(() => trigger.click());
      expect(press(' ').defaultPrevented).toBe(false);
      expect(roomShortcut).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', roomShortcut);
    }
  });
});
