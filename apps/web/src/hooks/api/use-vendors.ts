// ============================================================
// Vendors API Hooks
// ============================================================
//
// API-first with static fallback. Uses useApiWithFallback for
// read operations so the vendors page works both with a live
// NestJS backend and in demo mode (static data from @/data/
// live-data). Sub-entity endpoints (questionnaires, contracts,
// scorecards) are nested under /vendors/:vendorId/*.

import {
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { useApiWithFallback } from './use-api-with-fallback';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import { VENDORS } from '@/data/live-data';
import type {
  Vendor,
  BaseQueryParams,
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

// ── Vendor-Specific Query Params ─────────────────────────────

export interface VendorQueryParams extends BaseQueryParams {
  status?: Vendor['status'];
  riskTier?: Vendor['riskTier'];
  category?: string;
  ownerId?: string;
}

// ── Sub-entity Types ─────────────────────────────────────────

export interface VendorQuestionnaire {
  id: string;
  vendorId: string;
  title: string;
  status: 'draft' | 'sent' | 'in_progress' | 'completed' | 'reviewed';
  sentAt?: string;
  completedAt?: string;
  reviewedAt?: string;
  score?: number;
  totalQuestions: number;
  answeredQuestions: number;
}

export interface VendorContract {
  id: string;
  vendorId: string;
  title: string;
  type: string;
  startDate: string;
  endDate: string;
  value?: number;
  currency?: string;
  autoRenewal: boolean;
  status: 'active' | 'expired' | 'terminated' | 'pending';
}

export interface VendorScorecard {
  vendorId: string;
  overallScore: number;
  securityScore: number;
  complianceScore: number;
  performanceScore: number;
  financialScore: number;
  lastAssessedAt: string;
  riskFactors: { label: string; severity: string; detail: string }[];
}

// ── List Vendors ─────────────────────────────────────────────

export function useVendors(
  params?: VendorQueryParams,
  options?: Omit<UseQueryOptions<PaginatedResponse<Vendor>>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>(
        '/vendors',
        { limit: 100, ...(params as unknown as Record<string, unknown>) },
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      const transformed = items.map((v: any) => transformKeys(v)) as Vendor[];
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
      } as PaginatedResponse<Vendor>;
    },
    fallbackData: {
      data: VENDORS as unknown as Vendor[],
      meta: {
        total: VENDORS.length,
        page: 1,
        pageSize: VENDORS.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    } as PaginatedResponse<Vendor>,
    staleTime: 60_000,
    ...options,
  });
}

// ── Single Vendor ────────────────────────────────────────────

export function useVendor(
  id: string | undefined,
  options?: Omit<UseQueryOptions<Vendor>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.detail(id!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Vendor>>(`/vendors/${id}`);
      const raw = data.data ?? data;
      return transformKeys(raw) as Vendor;
    },
    fallbackData: (VENDORS.find((v) => v.id === id) ?? VENDORS[0]) as unknown as Vendor,
    enabled: !!id,
    staleTime: 60_000,
    ...options,
  });
}

// ── Create Vendor ────────────────────────────────────────────

export function useCreateVendor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: Partial<Vendor>) => {
      const { data } = await api.post<ApiResponse<Vendor>>(
        '/vendors',
        payload,
      );
      return (data.data ?? data) as unknown as Vendor;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.lists() });
    },
  });
}

// ── Vendor Questionnaires ────────────────────────────────────

export function useVendorQuestionnaires(
  vendorId: string | undefined,
  options?: Omit<
    UseQueryOptions<VendorQuestionnaire[]>,
    'queryKey' | 'queryFn'
  >,
) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.questionnaires(vendorId!),
    queryFn: async () => {
      const { data } = await api.get<any>(
        `/vendors/${vendorId}/questionnaires`,
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      return items.map((q: any) => transformKeys(q)) as VendorQuestionnaire[];
    },
    fallbackData: [] as VendorQuestionnaire[],
    enabled: !!vendorId,
    staleTime: 60_000,
    ...options,
  });
}

// ── Vendor Contracts ─────────────────────────────────────────

export function useVendorContracts(
  vendorId: string | undefined,
  options?: Omit<UseQueryOptions<VendorContract[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.contracts(vendorId!),
    queryFn: async () => {
      const { data } = await api.get<any>(
        `/vendors/${vendorId}/contracts`,
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      return items.map((c: any) => transformKeys(c)) as VendorContract[];
    },
    fallbackData: [] as VendorContract[],
    enabled: !!vendorId,
    staleTime: 60_000,
    ...options,
  });
}

// ── Update Vendor ────────────────────────────────────────────

export function useUpdateVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...payload }: { id: string } & Record<string, unknown>) => {
      const { data } = await api.patch<any>(`/vendors/${id}`, payload);
      return (data.data ?? data) as Vendor;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.detail(vars.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.lists() });
    },
  });
}

// ── Vendor Lifecycle Transition ──────────────────────────────

export function useVendorTransition() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vendorId, toStatus, notes }: { vendorId: string; toStatus: string; notes?: string }) => {
      const { data } = await api.post<any>(`/vendors/${vendorId}/transition`, { toStatus, notes });
      return data.data ?? data;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.detail(vars.vendorId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.timeline(vars.vendorId) });
    },
  });
}

// ── Vendor Timeline ──────────────────────────────────────────

export function useVendorTimeline(vendorId: string | undefined) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.timeline(vendorId!),
    queryFn: async () => {
      const { data } = await api.get<any>(`/vendors/${vendorId}/timeline`);
      const raw = data.data ?? data;
      return (Array.isArray(raw) ? raw : []).map((e: any) => transformKeys(e));
    },
    fallbackData: [],
    enabled: !!vendorId,
    staleTime: 30_000,
  });
}

// ── Vendor Dashboard Summary ─────────────────────────────────

export function useVendorDashboard() {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.dashboard(),
    queryFn: async () => {
      const { data } = await api.get<any>('/vendors/dashboard/summary');
      return transformKeys(data.data ?? data) as Record<string, unknown>;
    },
    fallbackData: {
      total: 0, active: 0, critical: 0, high: 0,
      pendingApproval: 0, offboarding: 0,
      expiringContracts: 0, expiringCerts: 0,
      riskDistribution: [],
    },
    staleTime: 120_000,
  });
}

// ── Vendor Contacts ───────────────────────────────────────────

export interface VendorContact {
  id: string;
  vendorId: string;
  name: string;
  title?: string;
  email: string;
  phone?: string;
  isPrimary: boolean;
}

export function useVendorContacts(vendorId: string | undefined) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.contacts(vendorId!),
    queryFn: async () => {
      const { data } = await api.get<any>(`/vendors/${vendorId}/contacts`);
      const raw = data.data ?? data;
      return (Array.isArray(raw) ? raw : []).map((c: any) => transformKeys(c)) as VendorContact[];
    },
    fallbackData: [] as VendorContact[],
    enabled: !!vendorId,
    staleTime: 60_000,
  });
}

export function useCreateVendorContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vendorId, ...payload }: { vendorId: string } & Record<string, unknown>) => {
      const { data } = await api.post<any>(`/vendors/${vendorId}/contacts`, payload);
      return data.data ?? data;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.contacts(vars.vendorId) });
    },
  });
}

export function useDeleteVendorContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vendorId, contactId }: { vendorId: string; contactId: string }) => {
      await api.delete(`/vendors/${vendorId}/contacts/${contactId}`);
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.contacts(vars.vendorId) });
    },
  });
}

// ── Vendor Certificates ───────────────────────────────────────

export interface VendorCertificate {
  id: string;
  vendorId: string;
  certificateType: string;
  status: 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'REVOKED';
  issuer?: string;
  certificateNumber?: string;
  issuedDate: string;
  expiryDate: string;
  fileUrl?: string;
  notes?: string;
}

export function useVendorCertificates(vendorId: string | undefined) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.certificates(vendorId!),
    queryFn: async () => {
      const { data } = await api.get<any>(`/vendors/${vendorId}/certificates`);
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : (raw.data ?? []);
      return items.map((c: any) => transformKeys(c)) as VendorCertificate[];
    },
    fallbackData: [] as VendorCertificate[],
    enabled: !!vendorId,
    staleTime: 60_000,
  });
}

export function useCreateVendorCertificate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vendorId, ...payload }: { vendorId: string } & Record<string, unknown>) => {
      const { data } = await api.post<any>(`/vendors/${vendorId}/certificates`, payload);
      return data.data ?? data;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.certificates(vars.vendorId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.detail(vars.vendorId) });
    },
  });
}

export function useDeleteVendorCertificate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vendorId, certId }: { vendorId: string; certId: string }) => {
      await api.delete(`/vendors/${vendorId}/certificates/${certId}`);
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.certificates(vars.vendorId) });
    },
  });
}

// ── Vendor Risk Assessment ────────────────────────────────────

export interface VendorRiskAssessment {
  id: string;
  vendorId: string;
  version: number;
  inherentLikelihood: number;
  inherentImpact: number;
  inherentScore: number;
  inherentRating: string;
  residualLikelihood: number;
  residualImpact: number;
  residualScore: number;
  residualRating: string;
  controlsApplied: string[];
  notes?: string;
  reviewedAt: string;
  nextReviewDate?: string;
  assessedBy?: { id: string; firstName: string; lastName: string };
}

export function useVendorRisk(vendorId: string | undefined) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.risk(vendorId!),
    queryFn: async () => {
      const { data } = await api.get<any>(`/vendors/${vendorId}/risk`);
      const raw = data.data ?? data;
      return raw ? (transformKeys(raw) as VendorRiskAssessment) : null;
    },
    fallbackData: null as VendorRiskAssessment | null,
    enabled: !!vendorId,
    staleTime: 60_000,
  });
}

export function useCreateVendorRisk() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vendorId, ...payload }: { vendorId: string } & Record<string, unknown>) => {
      const { data } = await api.post<any>(`/vendors/${vendorId}/risk`, payload);
      return data.data ?? data;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.risk(vars.vendorId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.detail(vars.vendorId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.dashboard() });
    },
  });
}

// ── Vendor Compliance ─────────────────────────────────────────

export interface VendorComplianceMapping {
  id: string;
  vendorId: string;
  framework: string;
  coverageStatus: 'FULL' | 'PARTIAL' | 'NONE' | 'NOT_APPLICABLE';
  notes?: string;
  evidenceUrl?: string;
  reviewedAt?: string;
  nextReviewDate?: string;
}

export function useVendorCompliance(vendorId: string | undefined) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.compliance(vendorId!),
    queryFn: async () => {
      const { data } = await api.get<any>(`/vendors/${vendorId}/compliance`);
      const raw = data.data ?? data;
      return (Array.isArray(raw) ? raw : []).map((m: any) => transformKeys(m)) as VendorComplianceMapping[];
    },
    fallbackData: [] as VendorComplianceMapping[],
    enabled: !!vendorId,
    staleTime: 60_000,
  });
}

export function useUpsertVendorCompliance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vendorId, framework, ...payload }: { vendorId: string; framework: string } & Record<string, unknown>) => {
      const { data } = await api.put<any>(`/vendors/${vendorId}/compliance/${framework}`, payload);
      return data.data ?? data;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.vendors.compliance(vars.vendorId) });
    },
  });
}

// ── Vendor Scorecard ─────────────────────────────────────────

export function useVendorScorecard(
  vendorId: string | undefined,
  options?: Omit<UseQueryOptions<VendorScorecard>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.scorecard(vendorId!),
    queryFn: async () => {
      const { data } = await api.get<any>(
        `/vendors/${vendorId}/scorecards`,
      );
      const raw = data.data ?? data;
      // The API returns an array of scorecards; take the most recent one.
      const items = Array.isArray(raw) ? raw : [raw];
      const latest = items[0] ?? {};
      return transformKeys(latest) as VendorScorecard;
    },
    fallbackData: {
      vendorId: vendorId ?? '',
      overallScore: 0,
      securityScore: 0,
      complianceScore: 0,
      performanceScore: 0,
      financialScore: 0,
      lastAssessedAt: new Date().toISOString(),
      riskFactors: [],
    } as VendorScorecard,
    enabled: !!vendorId,
    staleTime: 60_000,
    ...options,
  });
}
