'use client';

import { useEffect, useCallback } from 'react';
import { useUIStore } from '@/stores/ui-store';

// ── Theme Provider ───────────────────────────────────────────
// Reads theme from the UI store, applies 'dark' class to <html>,
// listens for system preference changes when theme is 'system',
// and persists to localStorage (handled by zustand persist).

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useUIStore((s) => s.theme);

  const applyTheme = useCallback((resolvedTheme: 'light' | 'dark') => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, []);

  useEffect(() => {
    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const resolved = mq.matches ? 'dark' : 'light';
      applyTheme(resolved);

      const handler = (e: MediaQueryListEvent) => {
        applyTheme(e.matches ? 'dark' : 'light');
      };
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }

    applyTheme(theme);
  }, [theme, applyTheme]);

  // Prevent flash of wrong theme on initial load by applying immediately
  // via a script-like effect that runs before paint
  useEffect(() => {
    // On mount, apply the theme synchronously
    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      applyTheme(mq.matches ? 'dark' : 'light');
    } else {
      applyTheme(theme);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <>{children}</>;
}
