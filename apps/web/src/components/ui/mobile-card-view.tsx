'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

// ── Types ───────────────────────────────────────────────────

interface MobileCardViewProps<T> {
  data: T[];
  renderCard: (item: T) => React.ReactNode;
  keyExtractor: (item: T) => string;
  emptyState?: React.ReactNode;
  loading?: boolean;
  className?: string;
}

// ── Skeleton ────────────────────────────────────────────────

function CardSkeleton() {
  return (
    <div
      className={cn(
        'rounded-xl border p-4',
        'bg-[var(--theme-popover-bg,#fff)] border-[var(--theme-popover-border,#e2e8f0)]'
      )}
    >
      <div className="animate-pulse space-y-3">
        <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="flex gap-2">
          <div className="h-6 w-16 rounded-full bg-slate-200 dark:bg-slate-700" />
          <div className="h-6 w-20 rounded-full bg-slate-200 dark:bg-slate-700" />
        </div>
      </div>
    </div>
  );
}

// ── Default Empty State ─────────────────────────────────────

function DefaultEmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        No items to display.
      </p>
    </div>
  );
}

// ── Component ───────────────────────────────────────────────

export function MobileCardView<T>({
  data,
  renderCard,
  keyExtractor,
  emptyState,
  loading = false,
  className,
}: MobileCardViewProps<T>) {
  if (loading) {
    return (
      <div className={cn('flex flex-col gap-3', className)}>
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  if (data.length === 0) {
    return <>{emptyState ?? <DefaultEmptyState />}</>;
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {data.map((item) => (
        <div
          key={keyExtractor(item)}
          className={cn(
            'rounded-xl border p-4 transition-colors',
            'bg-[var(--theme-popover-bg,#fff)] border-[var(--theme-popover-border,#e2e8f0)] text-[var(--theme-text,#0f172a)]',
            'hover:bg-slate-50 dark:hover:bg-slate-800/50',
            'active:bg-slate-100 dark:active:bg-slate-800',
            'touch-manipulation'
          )}
        >
          {renderCard(item)}
        </div>
      ))}
    </div>
  );
}
