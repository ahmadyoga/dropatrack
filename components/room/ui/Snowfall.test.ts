// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../theme/ThemeProvider';
import Snowfall from './Snowfall';

class Motion {
  playState = 'running';
  pause() { this.playState = 'paused'; }
  play() { this.playState = 'running'; }
  cancel() { this.playState = 'idle'; }
}

let host: HTMLDivElement;
let root: Root;
let resize: (width: number, height: number) => void;
let reduced: EventTarget & { matches: boolean };
const animate = vi.fn(() => new Motion());
const disconnect = vi.fn();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
  reduced = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => reduced);
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: (entries: { contentRect: DOMRect }[]) => void) {
      resize = (w, h) => callback([{ contentRect: new DOMRect(0, 0, w, h) }]);
    }
    observe() {}
    disconnect = disconnect;
  });
  Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate });
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  Reflect.deleteProperty(Element.prototype, 'animate');
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

function mount(theme: string, compact = false) {
  localStorage.setItem('theme', theme);
  act(() => root.render(createElement(ThemeProvider, null, createElement(Snowfall, { compact }))));
  return host.querySelector('.snowfall');
}

describe('Snowfall', () => {
  it.each(['dark', 'light'])('stays inactive in %s mode', (theme) => {
    expect(mount(theme)).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it.each(['christmas', 'christmas-green'])('caps the population on large displays in %s', (theme) => {
    const layer = mount(theme)!;
    resize(7680, 4320);
    expect(layer.childElementCount).toBe(120);
  });

  it('limits the extra player layer and batches consecutive size changes', () => {
    vi.useFakeTimers();
    const layer = mount('christmas', true)!;
    resize(1280, 720);
    expect(layer.childElementCount).toBe(24);
    resize(720, 480);
    resize(360, 270);
    expect(animate).toHaveBeenCalledTimes(24);
    vi.advanceTimersByTime(200);
    expect(layer.childElementCount).toBe(12);
    expect(animate).toHaveBeenCalledTimes(36);
    resize(0, 0);
    expect(layer.childElementCount).toBe(0);
  });

  it('pauses in hidden tabs or reduced motion and stops when leaving a Christmas theme', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    mount('christmas');
    resize(640, 480);
    const motions = animate.mock.results.map(result => result.value);
    expect(motions.length).toBeGreaterThan(0);
    expect(motions.every(m => m.playState === 'running')).toBe(true);
    hidden.mockReturnValue(true);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(motions.every(m => m.playState === 'paused')).toBe(true);
    reduced.matches = true;
    reduced.dispatchEvent(new Event('change'));
    hidden.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(motions.every(m => m.playState === 'paused')).toBe(true);
    reduced.matches = false;
    reduced.dispatchEvent(new Event('change'));
    expect(motions.every(m => m.playState === 'running')).toBe(true);

    localStorage.setItem('theme', 'dark');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'theme' })); });
    expect(host.querySelector('.snowfall')).toBeNull();
    expect(disconnect).toHaveBeenCalled();
    expect(motions.every(m => m.playState === 'idle')).toBe(true);
  });
});
