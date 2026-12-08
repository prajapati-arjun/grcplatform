'use client';

import { useState, useEffect } from 'react';

// ── Breakpoints (match Tailwind defaults) ─────────────────────
export const BREAKPOINTS = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
} as const;

/**
 * Reactive hook that tracks whether a CSS media query matches.
 * Returns `false` during SSR and on first server render to avoid hydration mismatches.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mediaQueryList = window.matchMedia(query);
    setMatches(mediaQueryList.matches);

    const handler = (event: MediaQueryListEvent) => {
      setMatches(event.matches);
    };

    mediaQueryList.addEventListener('change', handler);
    return () => mediaQueryList.removeEventListener('change', handler);
  }, [query]);

  return matches;
}

/** True when viewport < 640px (mobile phone) */
export function useIsMobile(): boolean {
  return !useMediaQuery(`(min-width: ${BREAKPOINTS.sm}px)`);
}

/** True when viewport is 640–1023px (tablet) */
export function useIsTablet(): boolean {
  const aboveSm = useMediaQuery(`(min-width: ${BREAKPOINTS.sm}px)`);
  const belowLg = !useMediaQuery(`(min-width: ${BREAKPOINTS.lg}px)`);
  return aboveSm && belowLg;
}

/** True when viewport >= 1024px (desktop) */
export function useIsDesktop(): boolean {
  return useMediaQuery(`(min-width: ${BREAKPOINTS.lg}px)`);
}

/** Returns device category for responsive logic */
export function useDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  const isMobile = useIsMobile();
  const isDesktop = useIsDesktop();
  if (isMobile) return 'mobile';
  if (isDesktop) return 'desktop';
  return 'tablet';
}
