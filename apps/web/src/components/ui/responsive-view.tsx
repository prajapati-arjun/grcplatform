'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

// ── Types ───────────────────────────────────────────────────

interface ResponsiveViewProps {
  /** Content rendered below the breakpoint */
  mobile: React.ReactNode;
  /** Content rendered at or above the breakpoint */
  desktop: React.ReactNode;
  /** Tailwind breakpoint for the switch. Default: 'lg' */
  breakpoint?: 'sm' | 'md' | 'lg';
  className?: string;
}

// ── Breakpoint class map ────────────────────────────────────

const breakpointClasses: Record<
  NonNullable<ResponsiveViewProps['breakpoint']>,
  { mobile: string; desktop: string }
> = {
  sm: { mobile: 'block sm:hidden', desktop: 'hidden sm:block' },
  md: { mobile: 'block md:hidden', desktop: 'hidden md:block' },
  lg: { mobile: 'block lg:hidden', desktop: 'hidden lg:block' },
};

// ── Component ───────────────────────────────────────────────

/**
 * Renders different content based on viewport width using pure CSS breakpoints.
 * Both trees are present in the DOM; visibility is toggled via Tailwind classes,
 * ensuring no layout shift or hydration mismatch.
 */
export function ResponsiveView({
  mobile,
  desktop,
  breakpoint = 'lg',
  className,
}: ResponsiveViewProps) {
  const classes = breakpointClasses[breakpoint];

  return (
    <>
      <div className={cn(classes.mobile, className)}>{mobile}</div>
      <div className={cn(classes.desktop, className)}>{desktop}</div>
    </>
  );
}
