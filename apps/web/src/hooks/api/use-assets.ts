// ============================================================
// Asset Management API Hooks
// ============================================================
//
// API-first with static fallback (empty list when no backend).
// All mutations invalidate the list + metrics cache so the UI
// stays consistent after creates, updates, and deletes.

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { useApiWithFallback } from './use-api-with-fallback';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import type {
  Asset,
  AssetMetrics,
  AssetQueryParams,
  AssetLinkedControl,
  AssetLinkedRisk,
  AssetLinkedPolicy,
  AssetRelationship,
  AssetRelationshipType,
  AssetAuditLogEntry,
  PaginatedResponse,
  ApiResponse,
} from '@/types/api';

// ── Fallback data ────────────────────────────────────────────

const EMPTY_PAGE: PaginatedResponse<Asset> = {
  data: [],
  meta: { total: 0, page: 1, pageSize: 20, totalPages: 0, hasNextPage: false, hasPrevPage: false },
};

const FALLBACK_METRICS: AssetMetrics = {
  total: 0,
  active: 0,
  retired: 0,
  archived: 0,
  criticalData: 0,
  withoutOwners: 0,
  withoutRisks: 0,
  withoutControls: 0,
  withoutPolicies: 0,
  pendingReview: 0,
  ignored: 0,
  byType: {},
  byStatus: {},
  bySource: {},
  byEnvironment: {},
  byClassification: {},
};

// ── List Assets ──────────────────────────────────────────────

export function useAssets(
  params?: AssetQueryParams,
  options?: Omit<UseQueryOptions<PaginatedResponse<Asset>>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.assets.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>('/assets', params as unknown as Record<string, unknown>);
      return (data.data !== undefined ? { data: data.data, meta: data.meta } : data) as PaginatedResponse<Asset>;
    },
    fallbackData: EMPTY_PAGE,
    staleTime: 30_000,
    ...options,
  });
}

// ── Single Asset ─────────────────────────────────────────────

export function useAsset(
  id: string | undefined,
  options?: Omit<UseQueryOptions<Asset>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.assets.detail(id!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Asset>>(`/assets/${id}`);
      return (data.data ?? data) as Asset;
    },
    fallbackData: null as unknown as Asset,
    enabled: !!id,
    staleTime: 30_000,
    ...options,
  });
}

// ── Asset Metrics ────────────────────────────────────────────

export function useAssetMetrics(
  options?: Omit<UseQueryOptions<AssetMetrics>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.assets.metrics(),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AssetMetrics>>('/assets/metrics');
      return (data.data ?? data) as AssetMetrics;
    },
    fallbackData: FALLBACK_METRICS,
    staleTime: 60_000,
    ...options,
  });
}

// ── Asset Sources ────────────────────────────────────────────

export function useAssetSources(
  options?: Omit<UseQueryOptions<string[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.assets.sources(),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<string[]>>('/assets/sources');
      return (data.data ?? data) as string[];
    },
    fallbackData: ['AWS', 'Azure', 'GCP', 'GitHub', 'GitLab', 'WatchDog'],
    staleTime: 120_000,
    ...options,
  });
}

// ── Create Asset ─────────────────────────────────────────────

export function useCreateAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: Partial<Asset> & { assetType: string; resourceId: string; resourceName: string }) => {
      const { data } = await api.post<ApiResponse<Asset>>('/assets', payload);
      return (data.data ?? data) as Asset;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Update Asset ─────────────────────────────────────────────

export function useUpdateAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...payload }: Partial<Asset> & { id: string }) => {
      const { data } = await api.patch<ApiResponse<Asset>>(`/assets/${id}`, payload);
      return (data.data ?? data) as Asset;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.detail(variables.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Delete Asset ─────────────────────────────────────────────

export function useDeleteAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete<ApiResponse<void>>(`/assets/${id}`);
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Archive Asset ────────────────────────────────────────────

export function useArchiveAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) => {
      const { data } = await api.post<ApiResponse<Asset>>(`/assets/${id}/archive`, { reason });
      return (data.data ?? data) as Asset;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.detail(variables.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Restore Asset ────────────────────────────────────────────

export function useRestoreAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<ApiResponse<Asset>>(`/assets/${id}/restore`);
      return (data.data ?? data) as Asset;
    },
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.detail(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Bulk Update Assets ───────────────────────────────────────

export function useBulkUpdateAssets() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      ids: string[];
      patch: {
        assetStatus?: string;
        ownerId?: string;
        environment?: string;
        isCriticalData?: boolean;
        isIgnored?: boolean;
      };
    }) => {
      const { data } = await api.patch<ApiResponse<{ succeeded: number; failed: number }>>('/assets/bulk', payload);
      return (data.data ?? data) as { succeeded: number; failed: number };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Bulk Archive Assets ──────────────────────────────────────

export function useBulkArchiveAssets() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ ids, reason }: { ids: string[]; reason?: string }) => {
      const { data } = await api.post<ApiResponse<{ succeeded: number; failed: number }>>(
        '/assets/bulk-archive',
        { ids, reason },
      );
      return (data.data ?? data) as { succeeded: number; failed: number };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Asset Controls ───────────────────────────────────────────

export function useAssetControls(
  assetId: string | undefined,
  options?: Omit<UseQueryOptions<AssetLinkedControl[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.assets.controls(assetId!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AssetLinkedControl[]>>(`/assets/${assetId}/controls`);
      return (data.data ?? data) as AssetLinkedControl[];
    },
    fallbackData: [],
    enabled: !!assetId,
    staleTime: 30_000,
    ...options,
  });
}

export function useAddAssetControl() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ assetId, controlId }: { assetId: string; controlId: string }) => {
      const { data } = await api.post<ApiResponse<AssetLinkedControl>>(
        `/assets/${assetId}/controls/${controlId}`,
      );
      return (data.data ?? data) as AssetLinkedControl;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.controls(variables.assetId) });
    },
  });
}

export function useRemoveAssetControl() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ assetId, controlId }: { assetId: string; controlId: string }) => {
      await api.delete<ApiResponse<void>>(`/assets/${assetId}/controls/${controlId}`);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.controls(variables.assetId) });
    },
  });
}

// ── Bulk Import Assets ───────────────────────────────────────

export function useBulkImportAssets() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (rows: Partial<Asset>[]) => {
      const { data } = await api.post<ApiResponse<{ created: number; skipped: number; errors: string[] }>>(
        '/assets/bulk-import',
        { rows },
      );
      return (data.data ?? data) as { created: number; skipped: number; errors: string[] };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Clone Asset ──────────────────────────────────────────────

export function useCloneAsset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<ApiResponse<Asset>>(`/assets/${id}/clone`);
      return (data.data ?? data) as Asset;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Bulk Delete Assets ───────────────────────────────────────

export function useBulkDeleteAssets() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { data } = await api.post<ApiResponse<{ succeeded: number; failed: number }>>(
        '/assets/bulk-delete',
        { ids },
      );
      return (data.data ?? data) as { succeeded: number; failed: number };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

// ── Asset Risks (many-to-many) ───────────────────────────────

export function useAssetRisks(
  assetId: string | undefined,
  options?: Omit<UseQueryOptions<AssetLinkedRisk[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.assets.risks(assetId!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AssetLinkedRisk[]>>(`/assets/${assetId}/risks`);
      return (data.data ?? data) as AssetLinkedRisk[];
    },
    fallbackData: [],
    enabled: !!assetId,
    staleTime: 30_000,
    ...options,
  });
}

export function useAddAssetRisk() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ assetId, riskId }: { assetId: string; riskId: string }) => {
      const { data } = await api.post<ApiResponse<AssetLinkedRisk>>(`/assets/${assetId}/risks/${riskId}`);
      return (data.data ?? data) as AssetLinkedRisk;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.risks(variables.assetId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.metrics() });
    },
  });
}

export function useRemoveAssetRisk() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ assetId, riskId }: { assetId: string; riskId: string }) => {
      await api.delete<ApiResponse<void>>(`/assets/${assetId}/risks/${riskId}`);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.risks(variables.assetId) });
    },
  });
}

// ── Asset Policies (many-to-many) ────────────────────────────

export function useAssetPolicies(
  assetId: string | undefined,
  options?: Omit<UseQueryOptions<AssetLinkedPolicy[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.assets.policies(assetId!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AssetLinkedPolicy[]>>(`/assets/${assetId}/policies`);
      return (data.data ?? data) as AssetLinkedPolicy[];
    },
    fallbackData: [],
    enabled: !!assetId,
    staleTime: 30_000,
    ...options,
  });
}

export function useAddAssetPolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ assetId, policyId }: { assetId: string; policyId: string }) => {
      const { data } = await api.post<ApiResponse<AssetLinkedPolicy>>(`/assets/${assetId}/policies/${policyId}`);
      return (data.data ?? data) as AssetLinkedPolicy;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.policies(variables.assetId) });
    },
  });
}

export function useRemoveAssetPolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ assetId, policyId }: { assetId: string; policyId: string }) => {
      await api.delete<ApiResponse<void>>(`/assets/${assetId}/policies/${policyId}`);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.policies(variables.assetId) });
    },
  });
}

// ── Asset Relationships ──────────────────────────────────────

export function useAssetRelationships(
  assetId: string | undefined,
  options?: Omit<UseQueryOptions<AssetRelationship[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.assets.relationships(assetId!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AssetRelationship[]>>(`/assets/${assetId}/relationships`);
      return (data.data ?? data) as AssetRelationship[];
    },
    fallbackData: [],
    enabled: !!assetId,
    staleTime: 30_000,
    ...options,
  });
}

export function useAddAssetRelationship() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      assetId,
      toAssetId,
      relationshipType,
      description,
    }: {
      assetId: string;
      toAssetId: string;
      relationshipType: AssetRelationshipType;
      description?: string;
    }) => {
      const { data } = await api.post<ApiResponse<AssetRelationship>>(
        `/assets/${assetId}/relationships`,
        { toAssetId, relationshipType, description },
      );
      return (data.data ?? data) as AssetRelationship;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.relationships(variables.assetId) });
    },
  });
}

export function useRemoveAssetRelationship() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ assetId, relationshipId }: { assetId: string; relationshipId: string }) => {
      await api.delete<ApiResponse<void>>(`/assets/${assetId}/relationships/${relationshipId}`);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.relationships(variables.assetId) });
    },
  });
}

// ── Asset Audit Log ──────────────────────────────────────────

export function useAssetAuditLog(
  assetId: string | undefined,
  params?: { page?: number; limit?: number },
  options?: Omit<UseQueryOptions<PaginatedResponse<AssetAuditLogEntry>>, 'queryKey' | 'queryFn'>,
) {
  const EMPTY: PaginatedResponse<AssetAuditLogEntry> = {
    data: [],
    meta: { total: 0, page: 1, pageSize: 50, totalPages: 0, hasNextPage: false, hasPrevPage: false },
  };
  return useApiWithFallback({
    queryKey: queryKeys.assets.auditLog(assetId!, params),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<PaginatedResponse<AssetAuditLogEntry>>>(
        `/assets/${assetId}/audit-log`,
        params as unknown as Record<string, unknown>,
      );
      return (data.data ?? data) as PaginatedResponse<AssetAuditLogEntry>;
    },
    fallbackData: EMPTY,
    enabled: !!assetId,
    staleTime: 15_000,
    ...options,
  });
}
