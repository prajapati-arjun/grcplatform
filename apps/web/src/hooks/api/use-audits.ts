// ============================================================
// Audits API Hooks
// ============================================================
//
// API-first with static fallback. Uses useApiWithFallback for
// read operations so the audits page works both with a live
// NestJS backend and in demo mode (static data from @/data/
// live-data). Audit findings use GET /audits/:id/findings.

import {
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { useApiWithFallback } from './use-api-with-fallback';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import { AUDITS } from '@/data/live-data';
import type {
  Audit,
  Finding,
  AuditQueryParams,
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

// ── List Audits ──────────────────────────────────────────────

export function useAudits(
  params?: AuditQueryParams,
  options?: Omit<UseQueryOptions<PaginatedResponse<Audit>>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.audits.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>(
        '/audits',
        { limit: 100, ...(params as unknown as Record<string, unknown>) },
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      const transformed = items.map((a: any) => transformKeys(a)) as Audit[];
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
      } as PaginatedResponse<Audit>;
    },
    fallbackData: {
      data: AUDITS as unknown as Audit[],
      meta: {
        total: AUDITS.length,
        page: 1,
        pageSize: AUDITS.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    } as PaginatedResponse<Audit>,
    staleTime: 30_000,
    ...options,
  });
}

// ── Single Audit ─────────────────────────────────────────────

export function useAudit(
  id: string | undefined,
  options?: Omit<UseQueryOptions<Audit>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.audits.detail(id!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Audit>>(`/audits/${id}`);
      const raw = data.data ?? data;
      return transformKeys(raw) as Audit;
    },
    fallbackData: (AUDITS.find((a) => a.id === id) ?? AUDITS[0]) as unknown as Audit,
    enabled: !!id,
    staleTime: 30_000,
    ...options,
  });
}

// ── Create Audit ─────────────────────────────────────────────

export function useCreateAudit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: Partial<Audit>) => {
      const { data } = await api.post<ApiResponse<Audit>>('/audits', payload);
      return (data.data ?? data) as unknown as Audit;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.audits.lists() });
    },
  });
}

// ── Audit Samples ────────────────────────────────────────────
//
// Mirrors POST/GET /v1/audits/:id/samples. The backend's
// AuditSamplingService draws a deterministic-random / judgmental /
// stratified sample from a tenant-scoped population (controls /
// evidence / users / findings) and persists the draw so it can be
// re-rendered in the UI later.

export type SamplingMethod = 'random' | 'judgmental' | 'stratified';
export type SamplingPopulationType = 'controls' | 'evidence' | 'users' | 'findings';

export interface CreateSamplePayload {
  method: SamplingMethod;
  populationType: SamplingPopulationType;
  sampleSize: number;
  seed?: string;
  strata?: { field: string; sizes: Record<string, number> };
  notes?: string;
}

/**
 * Shape returned by GET/POST /v1/audits/:id/samples — keep aligned with
 * the AuditSamplingService response in
 * apps/api/src/modules/audits/audit-sampling.service.ts. Backend fields
 * are already camelCase after the API's snake-to-camel transform.
 */
export interface AuditSample {
  id: string;
  auditId: string;
  tenantId?: string;
  /** Backend field name. Drawn from `audit_samples.sampling_method`. */
  samplingMethod: SamplingMethod;
  populationType: SamplingPopulationType;
  sampleSize: number;
  populationSize: number;
  seed?: string;
  /** Drawn items live under `samples`, NOT `items`. Each carries the
   *  population row's label + metadata (e.g. control code/status/category). */
  samples: Array<{
    id: string;
    type: string;
    label?: string;
    metadata?: Record<string, unknown>;
  }>;
  notes?: string;
  createdAt: string;
  createdBy?: string;
}

export function useAuditSamples(
  auditId: string | undefined,
  options?: Omit<UseQueryOptions<AuditSample[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.audits.samples(auditId!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AuditSample[]>>(
        `/audits/${auditId}/samples`,
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      return items.map((s: any) => transformKeys(s)) as AuditSample[];
    },
    fallbackData: [] as AuditSample[],
    enabled: !!auditId,
    staleTime: 30_000,
    ...options,
  });
}

export function useCreateAuditSample(auditId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateSamplePayload) => {
      const { data } = await api.post<ApiResponse<AuditSample>>(
        `/audits/${auditId}/samples`,
        payload,
      );
      return transformKeys(data.data ?? data) as AuditSample;
    },
    onSuccess: () => {
      if (auditId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.audits.samples(auditId),
        });
      }
    },
  });
}

// ── Audit Evidence Requests ──────────────────────────────────
//
// GET /v1/audits/:id/requests — paginated list of evidence requests
// attached to an audit. Used by the audit detail page's "Evidence
// Requests" tab to replace the formerly-static MOCK_AUDIT.evidenceRequests
// array.

export interface AuditEvidenceRequest {
  id: string;
  title: string;
  description?: string;
  status: 'open' | 'submitted' | 'approved' | 'rejected' | 'not_applicable';
  assignee?: { id: string; firstName: string; lastName: string; email?: string };
  assigneeId?: string;
  dueDate?: string;
  submittedAt?: string;
  notes?: string;
}

export function useAuditRequests(
  auditId: string | undefined,
  options?: Omit<UseQueryOptions<AuditEvidenceRequest[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: [...queryKeys.audits.detail(auditId!), 'requests'] as const,
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AuditEvidenceRequest[]>>(
        `/audits/${auditId}/requests`,
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      return items.map((r: any) => transformKeys(r)) as AuditEvidenceRequest[];
    },
    fallbackData: [] as AuditEvidenceRequest[],
    enabled: !!auditId,
    staleTime: 30_000,
    ...options,
  });
}

// ── Create Audit Evidence Request ───────────────────────────

export interface CreateAuditRequestPayload {
  title: string;
  description?: string;
  dueDate?: string;
  assigneeId?: string;
  controlId?: string;
}

export function useCreateAuditRequest(auditId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateAuditRequestPayload) => {
      const { data } = await api.post<ApiResponse<AuditEvidenceRequest>>(
        `/audits/${auditId}/requests`,
        payload,
      );
      return transformKeys(data.data ?? data) as AuditEvidenceRequest;
    },
    onSuccess: () => {
      if (auditId) {
        queryClient.invalidateQueries({
          queryKey: [...queryKeys.audits.detail(auditId), 'requests'],
        });
      }
    },
  });
}

// ── Audit Findings ───────────────────────────────────────────

export function useAuditFindings(
  auditId: string | undefined,
  options?: Omit<UseQueryOptions<Finding[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.audits.findings(auditId!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Finding[]>>(
        `/audits/${auditId}/findings`,
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      return items.map((f: any) => transformKeys(f)) as Finding[];
    },
    fallbackData: [] as Finding[],
    enabled: !!auditId,
    staleTime: 30_000,
    ...options,
  });
}
