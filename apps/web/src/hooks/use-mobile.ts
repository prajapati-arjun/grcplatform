'use client';

import { useMediaQuery } from '@/hooks/use-media-query';

// ── Breakpoints (aligned with Tailwind defaults) ────────────

export const BREAKPOINTS = {
  mobile: 640,
  tablet: 1024,
} as const;

// ── Hook ────────────────────────────────────────────────────

interface UseMobileReturn {
  /** Viewport width < 640px */
  isMobile: boolean;
  /** Viewport width >= 640px and < 1024px */
  isTablet: boolean;
  /** Viewport width >= 1024px */
  isDesktop: boolean;
}

/**
 * Returns reactive booleans for the current device-class based on viewport width.
 *
 * - Mobile:  < 640px
 * - Tablet:  640 - 1023px
 * - Desktop: >= 1024px
 */
export function useMobile(): UseMobileReturn {
  const isMobile = useMediaQuery(`(max-width: ${BREAKPOINTS.mobile - 1}px)`);
  const isDesktop = useMediaQuery(`(min-width: ${BREAKPOINTS.tablet}px)`);
  const isTablet = !isMobile && !isDesktop;

  return { isMobile, isTablet, isDesktop };
}
