// ============================================================
// Findings API Hooks
// ============================================================
//
// API-first with static fallback. Uses useApiWithFallback for
// read operations so the findings page works both with a live
// NestJS backend and in demo mode. Create finding posts to
// /audits/:auditId/findings (audit-scoped) per the backend
// controller; update uses PATCH (not PUT) and posts to
// /findings/:id.

import {
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { useApiWithFallback } from './use-api-with-fallback';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import { FINDINGS } from '@/data/live-data';
import type {
  Finding,
  FindingQueryParams,
  PaginatedResponse,
  ApiResponse,
} from '@/types/api';

// ── Generic snake_case -> camelCase converter ─────────────────

function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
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

// ── List Findings ────────────────────────────────────────────

export function useFindingsAPI(
  params?: FindingQueryParams,
  options?: Omit<UseQueryOptions<PaginatedResponse<Finding>>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.findings.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>(
        '/findings',
        { limit: 100, ...(params as unknown as Record<string, unknown>) },
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      const transformed = items.map((f: any) => transformKeys(f)) as Finding[];
      return {
        data: transformed,
        meta: data.meta ?? {
          total: transformed.length,
          page: 1,
          pageSize: transformed.length,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      } as PaginatedResponse<Finding>;
    },
    fallbackData: {
      data: FINDINGS as unknown as Finding[],
      meta: {
        total: FINDINGS.length,
        page: 1,
        pageSize: FINDINGS.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    } as PaginatedResponse<Finding>,
    staleTime: 30_000,
    ...options,
  });
}

// ── Single Finding ───────────────────────────────────────────

export function useFinding(
  id: string | undefined,
  options?: Omit<UseQueryOptions<Finding>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.findings.detail(id!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Finding>>(`/findings/${id}`);
      const raw = data.data ?? data;
      return transformKeys(raw) as Finding;
    },
    fallbackData: (FINDINGS.find((f) => f.id === id) ?? FINDINGS[0]) as unknown as Finding,
    enabled: !!id,
    staleTime: 30_000,
    ...options,
  });
}

// ── Create Finding ───────────────────────────────────────────
//
// Backend: POST /audits/:auditId/findings (audit-scoped).
// Also accepts POST /findings for standalone findings. We
// prefer the audit-scoped endpoint when auditId is present,
// and fall back to /findings when it is not.

export function useCreateFinding() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: Partial<Finding> & { auditId?: string }) => {
      const { auditId, ...body } = payload;
      const url = auditId
        ? `/audits/${auditId}/findings`
        : '/findings';
      const { data } = await api.post<ApiResponse<Finding>>(url, body);
      return (data.data ?? data) as unknown as Finding;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.findings.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.audits.lists() });
    },
  });
}

// ── Update Finding ───────────────────────────────────────────

export function useUpdateFinding() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: Partial<Finding> & { id: string }) => {
      const { data } = await api.patch<ApiResponse<Finding>>(
        `/findings/${id}`,
        payload,
      );
      return (data.data ?? data) as unknown as Finding;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.findings.lists() });
      queryClient.invalidateQueries({
        queryKey: queryKeys.findings.detail(variables.id),
      });
    },
  });
}
