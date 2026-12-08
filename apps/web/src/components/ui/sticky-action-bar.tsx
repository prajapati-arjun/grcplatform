'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

// ── Types ───────────────────────────────────────────────────

interface StickyActionBarProps {
  children: React.ReactNode;
  /** Controls visibility. Default: true */
  visible?: boolean;
  className?: string;
}

// ── Component ───────────────────────────────────────────────

/**
 * Sticky bottom action bar for mobile viewports.
 * Hidden on `lg` breakpoint and above. Uses glass-morphism backdrop
 * and respects safe-area insets for notched devices.
 */
export function StickyActionBar({
  children,
  visible = true,
  className,
}: StickyActionBarProps) {
  return (
    <div
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 lg:hidden',
        'border-t',
        'bg-[var(--theme-popover-bg,rgba(255,255,255,0.8))] border-[var(--theme-popover-border,#e2e8f0)]',
        'backdrop-blur-xl backdrop-saturate-150',
        'transition-transform duration-300 ease-out',
        visible ? 'translate-y-0' : 'translate-y-full',
        className
      )}
      style={{
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="flex items-center gap-2 px-4 pt-3">
        {children}
      </div>
    </div>
  );
}
