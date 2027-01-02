'use client';

import React, { useEffect, useState } from 'react';
import { THEME_KEY } from '@/lib/theme-script';

type Theme = 'light' | 'dark';
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** The new theme rises from the floor as five columns, the same shape as the week. */
const RISE = Array.from({ length: 25 }, (_, k) => {
  const points = ['0% 100%'];
  for (let i = 0; i < 5; i++) {
    const y = 100 - 100 * ease(Math.min(1, Math.max(0, (k / 24 - i * 0.1) / 0.6)));
    points.push(`${i * 20}% ${y.toFixed(2)}%`, `${(i + 1) * 20 + (i < 4 ? 0.05 : 0)}% ${y.toFixed(2)}%`);
  }
  return `polygon(${[...points, '100% 100%'].join(',')})`;
});

async function switchTo(theme: Theme, after: () => void) {
  const root = document.documentElement;
  const go = () => {
    root.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // A private window may not allow saving. The theme then lasts until the page is closed.
    }
    after();
  };
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return go();
  const change = document.startViewTransition(go);
  try {
    await change.ready;
    root.animate({ clipPath: RISE }, { duration: 620, pseudoElement: '::view-transition-new(root)' });
  } catch {
    // The browser skipped the animation. The theme has still changed.
  }
}

export function ThemeButton({ withText = false }: { withText?: boolean }) {
  const [theme, setTheme] = useState<Theme>('light');
  useEffect(() => setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'), []);

  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  const text = next === 'dark' ? 'Dark mode' : 'Light mode';
  return (
    <button
      type="button"
      className="ic theme"
      data-now={theme}
      aria-label={text}
      onClick={() => void switchTo(next, () => setTheme(next))}
    >
      <svg className="i" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="6.5" />
        <path d="M10 3.5v13a6.500 6.500 0 0 0 0-13z" fill="currentColor" />
      </svg>
      {withText && <span>{text}</span>}
    </button>
  );
}
