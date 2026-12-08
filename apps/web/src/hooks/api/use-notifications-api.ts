// ============================================================
// Notifications API Hooks
// ============================================================
//
// Backend contract (apps/api/src/modules/notifications):
//   GET    /notifications             → paginated list for current user
//   GET    /notifications/unread-count → { count: number }
//   PATCH  /notifications/:id/read    → mark single notification as read
//   POST   /notifications/mark-all-read → mark all as read, returns { count }
//
// The NestJS TransformInterceptor wraps responses as
//   { success: true, data: <payload>, meta?: {...}, timestamp, requestId }

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import type {
  ApiResponse,
  PaginatedResponse,
  BaseQueryParams,
} from '@/types/api';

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

// ── Types ────────────────────────────────────────────────────

export interface Notification {
  id: string;
  type:
    | 'finding'
    | 'evidence'
    | 'audit'
    | 'risk'
    | 'control'
    | 'system'
    | 'compliance';
  title: string;
  message: string;
  isRead: boolean;
  actionUrl?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationQueryParams extends BaseQueryParams {
  isRead?: boolean;
  type?: Notification['type'];
}

// ── List Notifications ───────────────────────────────────────
//
// GET /notifications → TransformInterceptor produces:
//   { success, data: Notification[], meta: { total, page, ... } }

export function useNotifications(
  params?: NotificationQueryParams,
  options?: Omit<
    UseQueryOptions<PaginatedResponse<Notification>>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery({
    queryKey: queryKeys.notifications.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>(
        '/notifications',
        params as unknown as Record<string, unknown>,
      );
      // The TransformInterceptor flattens paginated responses so
      // data.data is the array and data.meta holds pagination metadata.
      const items = (data.data ?? data) as unknown[];
      const meta = (data as any).meta ?? {
        total: items.length,
        page: 1,
        pageSize: items.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      };
      return {
        data: items.map((n) => transformKeys(n) as Notification),
        meta,
      } as PaginatedResponse<Notification>;
    },
    staleTime: 15_000,
    ...options,
  });
}

// ── Unread Count ─────────────────────────────────────────────
//
// GET /notifications/unread-count → { success, data: { count } }

export function useUnreadCount(
  options?: Omit<UseQueryOptions<number>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.notifications.unreadCount(),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<{ count: number }>>(
        '/notifications/unread-count',
      );
      // Unwrap: interceptor wraps as { success, data: { count } }
      const payload = (data.data ?? data) as { count: number };
      return payload.count;
    },
    // Poll every 30 seconds for near-real-time badge updates
    refetchInterval: 30_000,
    ...options,
  });
}

// ── Mark as Read ─────────────────────────────────────────────
//
// Backend supports two endpoints:
//   PATCH /notifications/:id/read     → mark single notification
//   POST  /notifications/mark-all-read → mark all as read
//
// The frontend calling convention passes an array of IDs. When a
// single ID is passed we use the per-item endpoint; when the caller
// passes an empty array (or a special "all" sentinel) we use the
// bulk endpoint. For >1 IDs we sequentially PATCH each — the
// backend does not expose a batch endpoint.

export function useMarkAsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (notificationIds: string[]) => {
      if (notificationIds.length === 0) {
        // Mark all as read
        const { data } = await api.post<ApiResponse<{ count: number }>>(
          '/notifications/mark-all-read',
        );
        return data;
      }

      // Mark individual notifications as read
      const results = await Promise.all(
        notificationIds.map((id) =>
          api.patch<ApiResponse<void>>(`/notifications/${id}/read`),
        ),
      );
      return results[results.length - 1]?.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.lists(),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount(),
      });
    },
  });
}
