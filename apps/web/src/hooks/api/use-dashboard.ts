// ============================================================
// Dashboard API Hooks
// ============================================================
//
// Backend contracts:
//   GET /dashboard/executive  → Executive dashboard (compliance readiness,
//                                findings by severity, risk summary, overdue items)
//   GET /activity-log         → Paginated audit trail (append-only activity log)
//   GET /analytics            → Aggregate analytics snapshot (fallback for stats)
//
// The NestJS TransformInterceptor wraps every response as
//   { success: true, data: <payload>, timestamp, requestId }
// so we unwrap via `response.data.data`.

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import type { DashboardMetrics, ActivityItem, ApiResponse, PaginatedResponse } from '@/types/api';

// ── snake_case → camelCase helper ───────────────────────────

function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

function transformKeys(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(transformKeys);
  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      result[snakeToCamel(key)] = transformKeys(value);
    }
    return result;
  }
  return obj;
}

// ── Dashboard Stats ──────────────────────────────────────────
//
// Primary: GET /dashboard/executive  (full executive dashboard payload)
// The response contains compliance readiness by framework, open findings
// by severity, risk summary, overdue items, and exception counts.

export function useDashboardStats(
  options?: Omit<UseQueryOptions<DashboardMetrics>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.dashboard.stats(),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<DashboardMetrics>>(
        '/dashboard/executive',
      );
      return transformKeys(data.data ?? data) as DashboardMetrics;
    },
    staleTime: 30_000,
    ...options,
  });
}

// ── Recent Activity ──────────────────────────────────────────
//
// Primary: GET /activity-log  (paginated audit trail)
// The activity-log controller returns a paginated response:
//   { data: ActivityLogEntry[], meta: PaginationMeta }
// which the TransformInterceptor rewrites to:
//   { success: true, data: [...], meta: {...} }
// We extract the `data` array and transform keys.

export function useRecentActivity(
  options?: Omit<UseQueryOptions<ActivityItem[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.dashboard.activity(),
    queryFn: async () => {
      // Fetch the most recent 20 activity log entries
      const { data } = await api.get<PaginatedResponse<ActivityItem> | ApiResponse<ActivityItem[]>>(
        '/activity-log',
        { limit: 20, page: 1 },
      );
      // The TransformInterceptor flattens paginated responses so that
      // `data.data` is the array and `data.meta` holds pagination info.
      const items = (data as any).data ?? data;
      return (Array.isArray(items) ? items : []).map(
        (item: unknown) => transformKeys(item) as ActivityItem,
      );
    },
    staleTime: 30_000,
    ...options,
  });
}
