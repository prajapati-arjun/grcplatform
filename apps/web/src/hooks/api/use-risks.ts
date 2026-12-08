// ============================================================
// Risks API Hooks
// ============================================================
//
// API-first with static fallback. Uses useApiWithFallback so
// the risks page works both with a live NestJS backend and in
// demo mode (static data from @/data/live-data). The heatmap
// is derived from the list data rather than a dedicated endpoint
// because the backend does not expose a /risks/heatmap route.

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { useApiWithFallback } from './use-api-with-fallback';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import { RISKS } from '@/data/live-data';
import type {
  Risk,
  RiskQueryParams,
  PaginatedResponse,
  ApiResponse,
} from '@/types/api';

// ── Heatmap cell shape ──────────────────────────────────────

export interface RiskHeatmapCell {
  likelihood: number;
  impact: number;
  count: number;
}

// ── Dashboard metrics shape ─────────────────────────────────

export interface RiskMetrics {
  total: number;
  open: number;
  closed: number;
  high: number;
  critical: number;
  accepted: number;
  mitigated: number;
  pendingApproval: number;
  underTreatment: number;
  archived: number;
  overdueReviews: number;
  withoutControls: number;
  withoutOwners: number;
  byCategory: Record<string, number>;
  byPriority: Record<string, number>;
  byStatus: Record<string, number>;
}

// ── Bulk operation result ───────────────────────────────────

export interface BulkOperationResult {
  succeeded: number;
  failed: number;
  errors: string[];
}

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

// ── List Risks ───────────────────────────────────────────────

export function useRisks(
  params?: RiskQueryParams,
  options?: Omit<UseQueryOptions<PaginatedResponse<Risk>>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.risks.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>(
        '/risks',
        { limit: 100, ...(params as unknown as Record<string, unknown>) },
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      const transformed = items.map((r: any) => transformKeys(r)) as Risk[];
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
      } as PaginatedResponse<Risk>;
    },
    fallbackData: {
      data: RISKS as unknown as Risk[],
      meta: {
        total: RISKS.length,
        page: 1,
        pageSize: RISKS.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    } as PaginatedResponse<Risk>,
    staleTime: 30_000,
    ...options,
  });
}

// ── Single Risk ──────────────────────────────────────────────

export function useRisk(
  id: string | undefined,
  options?: Omit<UseQueryOptions<Risk>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.risks.detail(id!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Risk>>(`/risks/${id}`);
      const raw = data.data ?? data;
      return transformKeys(raw) as Risk;
    },
    fallbackData: (RISKS.find((r) => r.id === id) ?? RISKS[0]) as unknown as Risk,
    enabled: !!id,
    staleTime: 30_000,
    ...options,
  });
}

// ── Risk Metrics ─────────────────────────────────────────────

const FALLBACK_METRICS: RiskMetrics = {
  total: RISKS.length,
  open: RISKS.filter((r: any) => r.status === 'active' || r.status === 'OPEN').length,
  closed: RISKS.filter((r: any) => r.status === 'closed' || r.status === 'CLOSED').length,
  high: RISKS.filter((r: any) => {
    const score = (r.residualScore ?? r.likelihood * r.impact);
    return score > 9 && score <= 16;
  }).length,
  critical: RISKS.filter((r: any) => (r.residualScore ?? r.likelihood * r.impact) > 16).length,
  accepted: RISKS.filter((r: any) => r.status === 'accepted' || r.status === 'ACCEPTED').length,
  mitigated: RISKS.filter((r: any) => r.status === 'mitigated' || r.status === 'MITIGATED').length,
  pendingApproval: 0,
  underTreatment: 0,
  archived: 0,
  overdueReviews: RISKS.filter((r: any) => r.reviewDate && new Date(r.reviewDate) < new Date()).length,
  withoutControls: RISKS.filter((r: any) => !r.linkedControls?.length).length,
  withoutOwners: 0,
  byCategory: {},
  byPriority: {},
  byStatus: {},
};

export function useRiskMetrics(
  options?: Omit<UseQueryOptions<RiskMetrics>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.risks.metrics(),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<RiskMetrics>>('/risks/metrics');
      return (data.data ?? data) as RiskMetrics;
    },
    fallbackData: FALLBACK_METRICS,
    staleTime: 60_000,
    ...options,
  });
}

// ── Create Risk ──────────────────────────────────────────────

export function useCreateRisk() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: Partial<Risk>) => {
      const { data } = await api.post<ApiResponse<Risk>>('/risks', payload);
      return (data.data ?? data) as unknown as Risk;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.heatmap() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.metrics() });
    },
  });
}

// ── Update Risk ──────────────────────────────────────────────

export function useUpdateRisk() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...payload }: Partial<Risk> & { id: string }) => {
      const { data } = await api.patch<ApiResponse<Risk>>(`/risks/${id}`, payload);
      return (data.data ?? data) as unknown as Risk;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.detail(variables.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.heatmap() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.metrics() });
    },
  });
}

// ── Delete Risk ──────────────────────────────────────────────

export function useDeleteRisk() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete<ApiResponse<void>>(`/risks/${id}`);
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.heatmap() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.metrics() });
    },
  });
}

// ── Archive Risk ─────────────────────────────────────────────

export function useArchiveRisk() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) => {
      const { data } = await api.post<ApiResponse<Risk>>(`/risks/${id}/archive`, { reason });
      return (data.data ?? data) as unknown as Risk;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.detail(variables.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.metrics() });
    },
  });
}

// ── Restore Risk ─────────────────────────────────────────────

export function useRestoreRisk() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<ApiResponse<Risk>>(`/risks/${id}/restore`);
      return (data.data ?? data) as unknown as Risk;
    },
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.detail(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.metrics() });
    },
  });
}

// ── Duplicate Risk ───────────────────────────────────────────

export function useDuplicateRisk() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, newCode, title }: { id: string; newCode: string; title?: string }) => {
      const { data } = await api.post<ApiResponse<Risk>>(`/risks/${id}/duplicate`, { newCode, title });
      return (data.data ?? data) as unknown as Risk;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.metrics() });
    },
  });
}

// ── Link Controls ────────────────────────────────────────────

export function useLinkControls() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ riskId, controlIds }: { riskId: string; controlIds: string[] }) => {
      const { data } = await api.post<ApiResponse<Risk>>(
        `/risks/${riskId}/link-controls`,
        { controlIds },
      );
      return (data.data ?? data) as unknown as Risk;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.detail(variables.riskId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
    },
  });
}

// ── Unlink Controls ──────────────────────────────────────────

export function useUnlinkControls() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ riskId, controlIds }: { riskId: string; controlIds: string[] }) => {
      const { data } = await api.delete<ApiResponse<Risk>>(
        `/risks/${riskId}/link-controls`,
        { controlIds },
      );
      return (data.data ?? data) as unknown as Risk;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.detail(variables.riskId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
    },
  });
}

// ── Bulk Update Risks ────────────────────────────────────────

export function useBulkUpdateRisks() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      ids: string[];
      patch: { status?: string; priority?: string; ownerId?: string; reviewerId?: string };
    }) => {
      const { data } = await api.patch<ApiResponse<BulkOperationResult>>('/risks/bulk', payload);
      return (data.data ?? data) as BulkOperationResult;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.metrics() });
    },
  });
}

// ── Bulk Archive Risks ───────────────────────────────────────

export function useBulkArchiveRisks() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ ids, reason }: { ids: string[]; reason?: string }) => {
      const { data } = await api.post<ApiResponse<BulkOperationResult>>('/risks/bulk-archive', { ids, reason });
      return (data.data ?? data) as BulkOperationResult;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.risks.metrics() });
    },
  });
}

// ── Risk Heatmap ─────────────────────────────────────────────

function deriveHeatmap(risks: any[]): RiskHeatmapCell[] {
  const grid = new Map<string, number>();
  for (const r of risks) {
    const l = Number(r.likelihood ?? r.residualLikelihood ?? r.residual_likelihood ?? r.inherent_likelihood ?? 1);
    const i = Number(r.impact ?? r.residualImpact ?? r.residual_impact ?? r.inherent_impact ?? 1);
    const key = `${l}-${i}`;
    grid.set(key, (grid.get(key) ?? 0) + 1);
  }
  const cells: RiskHeatmapCell[] = [];
  for (const [key, count] of grid.entries()) {
    const [likelihood, impact] = key.split('-').map(Number);
    cells.push({ likelihood, impact, count });
  }
  return cells;
}

const fallbackHeatmap = deriveHeatmap(RISKS);

export function useRiskHeatmap(
  options?: Omit<UseQueryOptions<RiskHeatmapCell[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.risks.heatmap(),
    queryFn: async () => {
      const { data } = await api.get<any>('/risks', { limit: 100 });
      const items = data.data ?? data;
      const risks = Array.isArray(items) ? items : [];
      return deriveHeatmap(risks);
    },
    fallbackData: fallbackHeatmap,
    staleTime: 60_000,
    ...options,
  });
}
