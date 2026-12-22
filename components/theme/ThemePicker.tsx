'use client';

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import Icon from '../room/ui/Icon';
import { useTheme } from './ThemeProvider';
import { THEME_COLORS, type ThemePreference } from './theme';

const choices = {
  auto: { name: 'Auto', icon: 'wand' },
  dark: { name: 'Dark', icon: 'moon' },
  light: { name: 'Light', icon: 'sun' },
  christmas: { name: 'Santa Red', icon: 'tree' },
  'christmas-green': { name: 'Pine Green', icon: 'tree' },
} satisfies Record<ThemePreference, { name: string; icon: string }>;

export default function ThemePicker({ label }: { label?: string }) {
  const { theme, preference, setPreference } = useTheme();
  const { name, icon } = choices[theme];
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const button = trigger.current;
    const panel = menu.current;
    if (!open || !button || !panel) return;

    // Settings can place the trigger near the bottom of a scrolling dialog.
    const position = () => {
      const rect = button.getBoundingClientRect();
      const edge = 12;
      const above = rect.top - edge;
      const below = window.innerHeight - rect.bottom - edge;
      const up = below < panel.scrollHeight + edge && above > below;
      const left = Math.min(rect.right, window.innerWidth - edge) - panel.offsetWidth;
      panel.style.left = `${Math.max(edge, left)}px`;
      panel.style.top = up ? 'auto' : `${rect.bottom + 8}px`;
      panel.style.bottom = up ? `${window.innerHeight - rect.top + 8}px` : 'auto';
      panel.style.maxHeight = `${(up ? above : below) - 8}px`;
    };
    const dismiss = (e: Event) => {
      if (e.target instanceof Node && !panel.contains(e.target) && !button.contains(e.target)) {
        setOpen(false);
      }
    };
    position();
    panel.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    // Space activates the focused choice without toggling room playback.
    if (e.key === 'Tab') {
      close();
      return;
    }
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    const items = Array.from(e.currentTarget.querySelectorAll('button'));
    const current = items.findIndex(item => item === document.activeElement);
    let next;
    switch (e.key) {
      case 'ArrowDown': next = (current + 1) % items.length; break;
      case 'ArrowUp': next = (current + items.length - 1) % items.length; break;
      case 'Home': next = 0; break;
      case 'End': next = items.length - 1; break;
      default: return;
    }
    e.preventDefault();
    items[next].focus();
  }

  function option(value: ThemePreference) {
    const selected = preference === value;
    const { name, icon } = choices[value];
    return (
      <button
        type="button"
        role="menuitemradio"
        aria-checked={selected}
        tabIndex={-1}
        className="theme-option"
        onClick={() => { setPreference(value); close(); }}
      >
        <span
          className="theme-swatch"
          data-choice={value}
          style={{ backgroundColor: value === 'auto' ? 'var(--pop-violet)' : THEME_COLORS[value] }}
          aria-hidden
        >
          {value !== 'christmas' && <Icon name={icon} size={16} />}
        </span>
        <span>
          {name}
          {value === 'auto' && <small>Santa Red in December</small>}
        </span>
        {selected && <Icon name="check" size={20} sw={3} style={{ marginLeft: 'auto' }} />}
      </button>
    );
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="btn theme-picker"
        aria-label={`Theme, ${preference === 'auto' ? 'Auto, ' : ''}${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={e => {
          if (e.key === ' ') e.stopPropagation();
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Icon name={icon} size={19} />
        <span>{label ?? name}</span>
        <Icon name="chevD" size={16} />
      </button>
      {open && (
        <div ref={menu} id={id} role="menu" aria-label="Theme" className="pop popin theme-menu scroll" onKeyDown={navigate}>
          {option('auto')}
          {option('dark')}
          {option('light')}
          <div className="display theme-section" role="presentation">Christmas</div>
          {option('christmas')}
          {option('christmas-green')}
        </div>
      )}
    </>
  );
}
