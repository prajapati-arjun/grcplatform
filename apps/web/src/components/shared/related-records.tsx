'use client';

import Link from 'next/link';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

// ── Shared "Related Records" card ─────────────────────────────
//
// One canonical way to render clickable cross-module links on a
// detail page (Risk → Controls, Exception → Policy, Asset → Risks…).
// Every item routes via Next <Link> so navigation stays client-side,
// and the empty state is built in so callers don't re-implement it.

export interface RelatedRecordItem {
  /** Stable key + used to dedupe. */
  id: string;
  /** Destination route, e.g. `/controls/abc`. */
  href: string;
  title: string;
  /** Monospace code shown before the title (e.g. CTL-001). */
  code?: string;
  /** Small uppercase tag (entity type or status). */
  tag?: string;
  tagClassName?: string;
  /** Right-aligned secondary text (e.g. a score or date). */
  meta?: string;
}

interface RelatedRecordsProps {
  title: string;
  icon?: LucideIcon;
  items: RelatedRecordItem[];
  emptyText?: string;
  /** Optional header action (e.g. a "Link" button). */
  action?: React.ReactNode;
  className?: string;
}

export function RelatedRecords({
  title,
  icon: Icon,
  items,
  emptyText = 'Nothing linked yet.',
  action,
  className,
}: RelatedRecordsProps) {
  return (
    <div className={cn('card overflow-hidden', className)}>
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {Icon && <Icon className="w-4 h-4 text-slate-400" />}
          <h3 className="heading-3">{title}</h3>
          <span className="text-xs text-slate-400 font-medium">{items.length}</span>
        </div>
        {action}
      </div>
      {items.length === 0 ? (
        <div className="px-5 py-8 text-center text-sm text-slate-400">{emptyText}</div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 transition-colors group"
              >
                {item.code && (
                  <span className="font-mono text-xs font-semibold text-blue-600 flex-shrink-0">
                    {item.code}
                  </span>
                )}
                <span className="text-sm font-medium text-slate-700 group-hover:text-blue-600 truncate flex-1">
                  {item.title}
                </span>
                {item.tag && (
                  <span
                    className={cn(
                      'text-[10px] uppercase tracking-wider rounded px-1.5 py-0.5 flex-shrink-0 font-semibold',
                      item.tagClassName ?? 'bg-slate-100 text-slate-500',
                    )}
                  >
                    {item.tag}
                  </span>
                )}
                {item.meta && (
                  <span className="text-xs text-slate-400 flex-shrink-0">{item.meta}</span>
                )}
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-500 flex-shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
