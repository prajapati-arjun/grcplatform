// ============================================================
// Exception Management API Hooks
// ============================================================

import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useApiWithFallback } from './use-api-with-fallback';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import { EXCEPTIONS } from '@/data/live-data';

// ── Types ─────────────────────────────────────────────────────

export interface ExceptionRecord {
  id: string;
  tenantId: string;
  title: string;
  description: string | null;
  exceptionType: string;
  category: string | null;
  justification: string;
  compensatingControls: string | null;
  riskImpact: string | null;
  rejectionReason: string | null;
  closureReason: string | null;
  revocationReason: string | null;
  status: string;
  requestedById: string;
  approvedById: string | null;
  approvedAt: string | null;
  validFrom: string | null;
  validUntil: string | null;
  expiryDate: string | null;
  renewalDate: string | null;
  archivedAt: string | null;
  deletedAt: string | null;
  controlId: string | null;
  requirementId: string | null;
  riskId: string | null;
  policyId: string | null;
  vendorId: string | null;
  assetId: string | null;
  reviewerId: string | null;
  businessOwnerId: string | null;
  department: string | null;
  businessUnit: string | null;
  riskLevel: string | null;
  priority: string | null;
  tags: string[];
  likelihood: number | null;
  impact: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  requestedBy: { id: string; firstName: string; lastName: string; fullName: string; email: string } | null;
  approvedBy: { id: string; firstName: string; lastName: string; fullName: string } | null;
  control: { id: string; code: string; title: string } | null;
  requirement: { id: string; code: string; title: string } | null;
}

export interface ExceptionListResponse {
  data: ExceptionRecord[];
  total: number;
  page: number;
  limit: number;
}

export interface ExceptionMetrics {
  total: number;
  draft: number;
  submitted: number;
  underReview: number;
  pendingApproval: number;
  approved: number;
  active: number;
  rejected: number;
  expired: number;
  renewalRequested: number;
  renewed: number;
  closed: number;
  revoked: number;
  archived: number;
  expiringSoon: number;
  highRisk: number;
  byStatus: Record<string, number>;
  byType: Record<string, number>;
}

export interface CreateExceptionInput {
  title: string;
  description?: string;
  justification: string;
  exceptionType: string;
  category?: string;
  compensatingControls?: string;
  riskImpact?: string;
  riskLevel?: string;
  priority?: string;
  expiresAt: string;
  validFrom?: string;
  renewalDate?: string;
  controlId?: string;
  requirementId?: string;
  riskId?: string;
  policyId?: string;
  vendorId?: string;
  assetId?: string;
  reviewerId?: string;
  businessOwnerId?: string;
  department?: string;
  businessUnit?: string;
  tags?: string[];
  likelihood?: number;
  impact?: number;
}

export interface ExceptionQueryParams {
  limit?: number;
  page?: number;
  search?: string;
  status?: string;
  exceptionType?: string;
  riskLevel?: string;
  priority?: string;
  requestedById?: string;
  controlId?: string;
  department?: string;
  includeDeleted?: boolean;
}

// ── snake_case → camelCase ─────────────────────────────────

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

function normalizeException(raw: any): ExceptionRecord {
  const base = transformKeys(raw) as any;
  return {
    ...base,
    // FIX: previous ternary was a no-op (both branches returned base.status)
    status:           base.status ?? '',
    expiryDate:       base.validUntil ?? base.expiryDate ?? null,
    tags:             Array.isArray(base.tags) ? base.tags : [],
    assetId:          base.assetId          ?? null,
    revocationReason: base.revocationReason ?? null,
  } as ExceptionRecord;
}

// Build the fallback list response from static mock data
function buildFallbackListResponse(items: ExceptionRecord[]): ExceptionListResponse {
  return { data: items, total: items.length, page: 1, limit: items.length || 20 };
}

// ── Queries ───────────────────────────────────────────────────

export function useExceptions(params?: ExceptionQueryParams) {
  return useApiWithFallback<ExceptionListResponse, QueryKey>({
    queryKey: queryKeys.exceptions.list(params ?? {}),
    queryFn: async () => {
      const { data: responseBody } = await api.get<any>('/exceptions', params as Record<string, unknown>);
      // TransformInterceptor: { success: true, data: [...], meta: { page, limit, total, totalPages }, timestamp }
      const items: ExceptionRecord[] = (Array.isArray(responseBody?.data) ? responseBody.data : []).map(normalizeException);
      const meta = responseBody?.meta ?? {};
      return {
        data:  items,
        total: meta.total  ?? items.length,
        page:  meta.page   ?? params?.page ?? 1,
        limit: meta.limit  ?? params?.limit ?? 20,
      };
    },
    fallbackData: buildFallbackListResponse((EXCEPTIONS as any[]).map(normalizeException)),
    staleTime: 30_000,
  });
}

export function useException(id: string | null) {
  return useQuery({
    queryKey: queryKeys.exceptions.detail(id ?? ''),
    queryFn: async () => {
      const { data } = await api.get<any>(`/exceptions/${id}`);
      return normalizeException(data?.data ?? data);
    },
    enabled: !!id,
    staleTime: 30_000,
  });
}

export function useExceptionMetrics() {
  return useQuery<ExceptionMetrics>({
    queryKey: queryKeys.exceptions.metrics(),
    queryFn: async () => {
      const { data } = await api.get<any>('/exceptions/metrics');
      return (data?.data ?? data) as ExceptionMetrics;
    },
    staleTime: 60_000,
  });
}

// ── Mutations ─────────────────────────────────────────────────

function invalidateAll(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: queryKeys.exceptions.all });
}

export function useCreateException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateExceptionInput) => {
      const { data } = await api.post<any>('/exceptions', input);
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useUpdateException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: Partial<CreateExceptionInput> & { id: string }) => {
      const { data } = await api.patch<any>(`/exceptions/${id}`, input);
      return normalizeException(data?.data ?? data);
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: queryKeys.exceptions.detail(vars.id) });
      invalidateAll(qc);
    },
  });
}

export function useDeleteException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/exceptions/${id}`);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useSubmitException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<any>(`/exceptions/${id}/submit`, {});
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useWithdrawException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<any>(`/exceptions/${id}/withdraw`, {});
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useApproveException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, notes }: { id: string; notes?: string }) => {
      const { data } = await api.post<any>(`/exceptions/${id}/approve`, { notes });
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useRejectException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason, notes }: { id: string; reason: string; notes?: string }) => {
      const { data } = await api.post<any>(`/exceptions/${id}/reject`, { reason, notes });
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useCloseException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) => {
      const { data } = await api.post<any>(`/exceptions/${id}/close`, { reason });
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useRevokeException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason, notes }: { id: string; reason: string; notes?: string }) => {
      const { data } = await api.post<any>(`/exceptions/${id}/revoke`, { reason, notes });
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useArchiveException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) => {
      const { data } = await api.post<any>(`/exceptions/${id}/archive`, { reason });
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useRestoreException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<any>(`/exceptions/${id}/restore`, {});
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDuplicateException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<any>(`/exceptions/${id}/duplicate`, {});
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useRenewException() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, expiresAt, justification }: { id: string; expiresAt: string; justification?: string }) => {
      const { data } = await api.post<any>(`/exceptions/${id}/renew`, { expiresAt, justification });
      return normalizeException(data?.data ?? data);
    },
    onSuccess: () => invalidateAll(qc),
  });
}

export function useBulkUpdateExceptions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, data: patch }: { ids: string[]; data: Record<string, unknown> }) => {
      const { data } = await api.patch<any>('/exceptions/bulk', { ids, data: patch });
      return data?.data ?? data;
    },
    onSuccess: () => invalidateAll(qc),
  });
}
