'use client';

import { useEffect, useState, useCallback } from 'react';
import { RefreshCw, CheckCircle2, XCircle, Clock, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatRelativeTime } from '@/lib/utils';
import type { IntegrationStatus, SyncJobStatus } from '@/types/integrations';

// ── Status Config ─────────────────────────────────────────────

interface StatusConfig {
  icon: React.ElementType;
  label: string;
  dotClass: string;
  textClass: string;
  pulse: boolean;
}

const STATUS_CONFIG: Record<IntegrationStatus, StatusConfig> = {
  connected: {
    icon: CheckCircle2,
    label: 'Connected',
    dotClass: 'bg-green-500',
    textClass: 'text-green-700',
    pulse: false,
  },
  syncing: {
    icon: RefreshCw,
    label: 'Syncing',
    dotClass: 'bg-blue-500',
    textClass: 'text-blue-700',
    pulse: true,
  },
  error: {
    icon: XCircle,
    label: 'Error',
    dotClass: 'bg-red-500',
    textClass: 'text-red-700',
    pulse: false,
  },
  pending_setup: {
    icon: Clock,
    label: 'Pending Setup',
    dotClass: 'bg-yellow-500',
    textClass: 'text-yellow-700',
    pulse: false,
  },
  disconnected: {
    icon: AlertCircle,
    label: 'Disconnected',
    dotClass: 'bg-slate-400',
    textClass: 'text-slate-600',
    pulse: false,
  },
};

// ── Sync Status Indicator ─────────────────────────────────────

interface SyncStatusIndicatorProps {
  status: IntegrationStatus;
  lastSyncAt?: string;
  syncProgress?: string;
  /** Auto-refresh interval when syncing, in ms. Defaults to 10000 */
  refreshInterval?: number;
  onRefresh?: () => void;
  className?: string;
  compact?: boolean;
}

export function SyncStatusIndicator({
  status,
  lastSyncAt,
  syncProgress,
  refreshInterval = 10_000,
  onRefresh,
  className,
  compact = false,
}: SyncStatusIndicatorProps) {
  const [, forceUpdate] = useState(0);
  const config = STATUS_CONFIG[status];
  const Icon = config.icon;

  // Auto-refresh relative time display every 30s
  useEffect(() => {
    const id = setInterval(() => forceUpdate((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  // Trigger onRefresh callback when syncing
  useEffect(() => {
    if (status !== 'syncing' || !onRefresh) return;
    const id = setInterval(onRefresh, refreshInterval);
    return () => clearInterval(id);
  }, [status, onRefresh, refreshInterval]);

  if (compact) {
    return (
      <span className={cn('inline-flex items-center gap-1.5', className)}>
        <span className="relative flex h-2 w-2">
          {config.pulse && (
            <span
              className={cn(
                'animate-ping absolute inline-flex h-full w-full rounded-full opacity-75',
                config.dotClass
              )}
            />
          )}
          <span className={cn('relative inline-flex rounded-full h-2 w-2', config.dotClass)} />
        </span>
        <span className={cn('text-xs font-medium', config.textClass)}>{config.label}</span>
      </span>
    );
  }

  return (
    <div className={cn('flex items-center gap-3', className)}>
      {/* Animated dot */}
      <span className="relative flex h-3 w-3 flex-shrink-0">
        {config.pulse && (
          <span
            className={cn(
              'animate-ping absolute inline-flex h-full w-full rounded-full opacity-75',
              config.dotClass
            )}
          />
        )}
        <span className={cn('relative inline-flex rounded-full h-3 w-3', config.dotClass)} />
      </span>

      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <Icon
            className={cn(
              'w-3.5 h-3.5 flex-shrink-0',
              config.textClass,
              status === 'syncing' && 'animate-spin'
            )}
          />
          <span className={cn('text-sm font-semibold', config.textClass)}>{config.label}</span>
        </div>

        {status === 'syncing' && syncProgress && (
          <p className="text-xs text-blue-600 mt-0.5 truncate">{syncProgress}</p>
        )}

        {lastSyncAt && status !== 'syncing' && (
          <p className="text-xs text-slate-500 mt-0.5">
            Last sync: {formatRelativeTime(lastSyncAt)}
          </p>
        )}
      </div>
    </div>
  );
}

// ── Sync Job Badge ────────────────────────────────────────────

const JOB_STATUS_CONFIG: Record<SyncJobStatus, { label: string; className: string }> = {
  completed: { label: 'Completed', className: 'bg-green-100 text-green-800 border-green-200' },
  running: { label: 'Running', className: 'bg-blue-100 text-blue-800 border-blue-200' },
  failed: { label: 'Failed', className: 'bg-red-100 text-red-800 border-red-200' },
  cancelled: { label: 'Cancelled', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

interface SyncJobBadgeProps {
  status: SyncJobStatus;
}

export function SyncJobBadge({ status }: SyncJobBadgeProps) {
  const config = JOB_STATUS_CONFIG[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium',
        config.className
      )}
    >
      {status === 'running' && (
        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
      )}
      {config.label}
    </span>
  );
}
