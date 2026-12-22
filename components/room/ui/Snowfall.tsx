'use client';

import { memo, useEffect, useRef } from 'react';
import { useTheme } from '../../theme/ThemeProvider';

const random = (min: number, max: number) => min + Math.random() * (max - min);

// Animate transforms outside React. Each new fall gets a fresh path and speed.
function fall(flake: HTMLElement, height: number, initial: boolean): Animation {
  const depth = Math.random();
  const crystal = Math.random() < .16;
  const size = crystal ? 10 + depth * 15 : 2 + depth * 5;
  const distance = height + 48;
  const duration = 1000 * distance / (30 + depth * 46 + random(0, 20));
  const drift = random(-58, 58);
  const sway = random(8, 30);
  // Cap the number of turns on tall screens so the browser only needs a short path.
  const cycles = Math.min(2.5, duration / random(4500, 9000));
  const phase = random(0, Math.PI * 2);
  const spin = random(-220, 220);

  flake.className = crystal ? 'snow-crystal' : 'snow-dot';
  flake.style.width = `${size}px`;
  flake.style.left = `${random(0, 100)}%`;
  flake.style.opacity = String(.36 + depth * .54);

  const steps = Math.max(4, Math.ceil(cycles * 8));
  const transform = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const x = drift * t + sway * Math.sin(phase + t * cycles * 2 * Math.PI);
    const position = `translate(${x.toFixed(1)}px, ${(distance * t - 24).toFixed(1)}px)`;
    return crystal ? `${position} rotate(${Math.round(spin * t)}deg)` : position;
  });
  const animation = flake.animate({ transform }, duration);
  // Populate the whole view immediately, including when motion is reduced.
  if (initial) animation.currentTime = random(0, duration);
  return animation;
}

function Snowfall({ compact = false }: { compact?: boolean }) {
  const { theme } = useTheme();
  const active = theme === 'christmas' || theme === 'christmas-green';
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = ref.current;
    if (!active || !layer) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const animations = new Map<HTMLElement, Animation>();
    const paused = () => reduced.matches || document.hidden;
    const syncMotion = () => {
      const shouldPause = paused();
      for (const motion of animations.values()) {
        if (shouldPause) motion.pause();
        else motion.play();
      }
    };

    function start(flake: HTMLElement, height: number, initial: boolean) {
      const motion = fall(flake, height, initial);
      animations.set(flake, motion);
      if (paused()) motion.pause();
      motion.onfinish = () => start(flake, height, false);
    }

    const clear = () => {
      for (const motion of animations.values()) {
        motion.onfinish = null;
        motion.cancel();
      }
      animations.clear();
      layer.replaceChildren();
    };
    const populate = (width: number, height: number) => {
      clear();
      if (!width || !height) return;
      const count = Math.min(compact ? 24 : 120, Math.max(12, Math.round(width * height / 8100)));
      for (let i = 0; i < count; i++) {
        const flake = document.createElement('span');
        layer.appendChild(flake);
        start(flake, height, true);
      }
    };
    // Wait for a resize to settle (e.g. the mobile address bar collapsing).
    let resizeTimer: number | undefined;
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      window.clearTimeout(resizeTimer);
      if (!animations.size || !width || !height) populate(width, height);
      else resizeTimer = window.setTimeout(() => populate(width, height), 150);
    });
    observer.observe(layer);
    document.addEventListener('visibilitychange', syncMotion);
    reduced.addEventListener('change', syncMotion);
    return () => {
      observer.disconnect();
      window.clearTimeout(resizeTimer);
      document.removeEventListener('visibilitychange', syncMotion);
      reduced.removeEventListener('change', syncMotion);
      clear();
    };
  }, [active, compact]);

  return active ? <div ref={ref} className="snowfall" aria-hidden /> : null;
}

export default memo(Snowfall);
