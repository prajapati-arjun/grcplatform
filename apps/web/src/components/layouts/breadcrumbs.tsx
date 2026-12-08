'use client';

import Link from 'next/link';
import { ChevronRight, Home } from 'lucide-react';
import { useUIStore } from '@/stores/ui-store';
import { cn } from '@/lib/utils';

// ── Component ─────────────────────────────────────────────────

export function Breadcrumbs() {
  const { breadcrumbs } = useUIStore();

  if (breadcrumbs.length === 0) return null;

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-1 text-sm"
      style={{ color: 'var(--theme-text-muted)' }}
    >
      <Link
        href="/"
        className="flex items-center hover:text-[var(--theme-text)] transition-colors"
        aria-label="Home"
      >
        <Home className="w-3.5 h-3.5" />
      </Link>

      {breadcrumbs.map((crumb, index) => {
        const isLast = index === breadcrumbs.length - 1;
        return (
          <div key={index} className="flex items-center gap-1">
            <ChevronRight className="w-3.5 h-3.5 opacity-40" />
            {crumb.href && !isLast ? (
              <Link
                href={crumb.href}
                className="hover:text-[var(--theme-text)] transition-colors truncate max-w-[150px]"
              >
                {crumb.label}
              </Link>
            ) : (
              <span
                className={cn(
                  'truncate max-w-[200px]',
                  isLast ? 'font-medium' : ''
                )}
                style={{ color: isLast ? 'var(--theme-text-heading)' : undefined }}
              >
                {crumb.label}
              </span>
            )}
          </div>
        );
      })}
    </nav>
  );
}
