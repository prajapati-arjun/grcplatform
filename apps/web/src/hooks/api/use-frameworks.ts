// ============================================================
// Frameworks API Hooks
// ============================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';

// ── Types ────────────────────────────────────────────────────

export interface MyFramework {
  id: string;
  tenantFrameworkId: string;
  name: string;
  shortName: string;
  category: string;
  description?: string;
  isCustom: boolean;
  isActive: boolean;
  entities: string[];
  nextAuditDate?: string | null;
  adoptedAt: string;
  totalRequirements: number;
  compliancePct: number;
  policiesPct: number;
  evidenceTasksPct: number;
  automatedTestsPct: number;
}

export interface LibraryFramework {
  id: string;
  name: string;
  shortName: string;
  category: string;
  description?: string;
  totalRequirements: number;
  compliancePct: number;
  isPremium: boolean;
  isAdopted: boolean;
}

export interface FrameworkDetail {
  id: string;
  name: string;
  shortName: string;
  category: string;
  description?: string;
  isCustom: boolean;
  entities: string[];
  nextAuditDate?: string | null;
  totalRequirements: number;
  adoptedAt?: string | null;
}

export interface RequirementGroup {
  domain: string;
  count: number;
  requirements: FrameworkRequirementItem[];
}

export interface FrameworkRequirementItem {
  id: string;
  code: string;
  title: string;
  description?: string;
  domain?: string;
  parentId?: string | null;
  sortOrder: number;
  isInScope: boolean;
  controls: { id: string; code: string; title: string; status?: string }[];
  mappingCount: number;
  children?: FrameworkRequirementItem[];
}

export interface FrameworkAudit {
  id: string;
  name: string;
  auditType: string;
  auditDate: string;
  observationStart?: string | null;
  observationEnd?: string | null;
  entities: string[];
  createdAt: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ── My Frameworks ─────────────────────────────────────────────

export function useMyFrameworks(status?: 'active' | 'inactive' | 'all') {
  return useQuery({
    queryKey: queryKeys.frameworks.my(status),
    queryFn: async () => {
      const params: Record<string, string | number> = { limit: 50 };
      if (status) params.status = status;
      const { data } = await api.get<any>('/frameworks/my', params);
      const items: MyFramework[] = (data.data ?? data.items ?? data ?? []);
      return items;
    },
    staleTime: 60_000,
  });
}

// ── Frameworks Library ────────────────────────────────────────

export function useFrameworksLibrary(page = 1) {
  return useQuery({
    queryKey: queryKeys.frameworks.library(page),
    queryFn: async () => {
      const { data } = await api.get<any>('/frameworks/library', { page, limit: 6 });
      const raw = data.data ?? data;
      return {
        items: (raw.data ?? raw.items ?? raw) as LibraryFramework[],
        total: raw.total ?? 0,
        totalPages: raw.totalPages ?? 1,
      };
    },
    staleTime: 300_000,
  });
}

// ── Framework Detail ──────────────────────────────────────────

export function useFrameworkDetail(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.frameworks.detail(id ?? ''),
    queryFn: async () => {
      const { data } = await api.get<any>(`/frameworks/${id}`);
      const raw = data.data ?? data;
      return raw as FrameworkDetail;
    },
    enabled: !!id,
    staleTime: 60_000,
  });
}

// ── Requirements Grouped ──────────────────────────────────────

export function useRequirementsGrouped(id: string | undefined, search?: string, scope?: string) {
  return useQuery({
    queryKey: queryKeys.frameworks.requirementsGrouped(id ?? '', search, scope),
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (search) params.search = search;
      if (scope) params.scope = scope;
      const { data } = await api.get<any>(`/frameworks/${id}/requirements/grouped`, params);
      const raw = data.data ?? data;
      return (Array.isArray(raw) ? raw : []) as RequirementGroup[];
    },
    enabled: !!id,
    staleTime: 30_000,
  });
}

// ── Audit Logs ────────────────────────────────────────────────

export function useFrameworkAudits(frameworkId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.frameworks.audits(frameworkId ?? ''),
    queryFn: async () => {
      const { data } = await api.get<any>(`/frameworks/${frameworkId}/audits`);
      const raw = data.data ?? data;
      const items: any[] = Array.isArray(raw) ? raw : raw.items ?? [];
      return items.map((a: any) => ({
        id: a.id,
        name: a.name,
        auditType: a.audit_type ?? a.auditType,
        auditDate: a.audit_date ?? a.auditDate,
        observationStart: a.observation_start ?? a.observationStart,
        observationEnd: a.observation_end ?? a.observationEnd,
        entities: a.entities ?? [],
        createdAt: a.created_at ?? a.createdAt,
      })) as FrameworkAudit[];
    },
    enabled: !!frameworkId,
    staleTime: 30_000,
  });
}

// ── Mutations ─────────────────────────────────────────────────

export function useAdoptFramework() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ frameworkId, entities }: { frameworkId: string; entities?: string[] }) => {
      const { data } = await api.post<any>(`/frameworks/library/${frameworkId}/adopt`, { entities });
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.my() });
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.all });
    },
  });
}

export function useCreateCustomFramework() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { name: string; shortName?: string; description?: string; entities?: string[] }) => {
      const { data } = await api.post<any>('/frameworks/custom', payload);
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.my() });
    },
  });
}

export function useAddRequirement(frameworkId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { title: string; category: string; code: string; description?: string; parentCode?: string }) => {
      const { data } = await api.post<any>(`/frameworks/${frameworkId}/requirements`, payload);
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.requirementsGrouped(frameworkId) });
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.detail(frameworkId) });
    },
  });
}

export function useUpdateRequirement(frameworkId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ reqId, ...payload }: { reqId: string; title?: string; category?: string; code?: string; description?: string; parentCode?: string }) => {
      const { data } = await api.put<any>(`/frameworks/${frameworkId}/requirements/${reqId}`, payload);
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.requirementsGrouped(frameworkId) });
    },
  });
}

export function useDeleteRequirement(frameworkId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (reqId: string) => {
      await api.delete<any>(`/frameworks/${frameworkId}/requirements/${reqId}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.requirementsGrouped(frameworkId) });
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.detail(frameworkId) });
    },
  });
}

export function useSetRequirementScope(frameworkId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ reqId, isInScope }: { reqId: string; isInScope: boolean }) => {
      const { data } = await api.patch<any>(`/frameworks/${frameworkId}/requirements/${reqId}/scope`, { isInScope });
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.requirementsGrouped(frameworkId) });
    },
  });
}

export function useAddAudit(frameworkId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      name: string;
      auditType: 'internal' | 'external';
      auditDate: string;
      observationStart?: string;
      observationEnd?: string;
      entities?: string[];
    }) => {
      const { data } = await api.post<any>(`/frameworks/${frameworkId}/audits`, payload);
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.audits(frameworkId) });
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.detail(frameworkId) });
    },
  });
}

export function useManageEntities(frameworkId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (entities: string[]) => {
      const { data } = await api.patch<any>(`/frameworks/${frameworkId}/entities`, { entities });
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.detail(frameworkId) });
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.my() });
    },
  });
}

export function useArchiveFramework(frameworkId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<any>(`/frameworks/${frameworkId}/archive`, {});
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.detail(frameworkId) });
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.my() });
    },
  });
}

export function useRestoreFramework(frameworkId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<any>(`/frameworks/${frameworkId}/restore`, {});
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.detail(frameworkId) });
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.my() });
    },
  });
}

export function useDuplicateFramework() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ frameworkId, name }: { frameworkId: string; name?: string }) => {
      const { data } = await api.post<any>(`/frameworks/${frameworkId}/duplicate`, { name });
      return data.data ?? data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.my() });
    },
  });
}

export function useSetFrameworkStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ frameworkId, isActive }: { frameworkId: string; isActive: boolean }) => {
      const { data } = await api.patch<any>(`/frameworks/${frameworkId}/status`, { isActive });
      return data.data ?? data;
    },
    onSuccess: (_data, { frameworkId }) => {
      // `my()` is a prefix of every `my(status)` key, so this clears all variants.
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.my() });
      qc.invalidateQueries({ queryKey: queryKeys.frameworks.detail(frameworkId) });
      qc.invalidateQueries({ queryKey: queryKeys.compliance.all });
    },
  });
}
