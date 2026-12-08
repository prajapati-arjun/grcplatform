// ============================================================
// Templates API Hooks
// ============================================================
//
// Backend contract: apps/api/src/modules/templates
//   GET    /templates                paginated list
//   GET    /templates/categories     category catalogue (static)
//   GET    /templates/:id            detail
//   POST   /templates                create
//   PATCH  /templates/:id            update
//   DELETE /templates/:id            soft delete

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';

// ── Types ────────────────────────────────────────────────────

export interface Template {
  id: string;
  tenantId: string;
  name: string;
  category: string;
  description: string | null;
  content: Record<string, unknown>;
  variables: string[];
  tags: string[];
  isActive: boolean;
  usageCount: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateCategory {
  key: string;
  label: string;
  description: string;
  contentShape: 'markdown' | 'json' | 'plain' | 'questionnaire';
}

export interface TemplatesListResponse {
  data: Template[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface TemplateQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  isActive?: boolean;
}

export interface CreateTemplatePayload {
  name: string;
  category: string;
  description?: string;
  content: Record<string, unknown>;
  variables?: string[];
  tags?: string[];
  isActive?: boolean;
}

export type UpdateTemplatePayload = Partial<CreateTemplatePayload>;

// ── Helpers ──────────────────────────────────────────────────

function unwrap<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && 'data' in (raw as object)) {
    const inner = (raw as { data: unknown }).data;
    if (inner !== undefined) return inner as T;
  }
  return raw as T;
}

// ── List ─────────────────────────────────────────────────────

export function useTemplates(params?: TemplateQueryParams) {
  return useQuery({
    queryKey: queryKeys.templates.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/templates', params as Record<string, unknown>);
      return unwrap<TemplatesListResponse>(data);
    },
  });
}

// ── Detail ───────────────────────────────────────────────────

export function useTemplate(id: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.templates.detail(id ?? ''),
    queryFn: async () => {
      const { data } = await api.get<unknown>(`/templates/${id}`);
      return unwrap<Template>(data);
    },
    enabled: Boolean(id),
  });
}

// ── Categories ───────────────────────────────────────────────

export function useTemplateCategories() {
  return useQuery({
    queryKey: queryKeys.templates.categories(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/templates/categories');
      return unwrap<TemplateCategory[]>(data);
    },
    staleTime: 5 * 60 * 1000,
  });
}

// ── Create ───────────────────────────────────────────────────

export function useCreateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateTemplatePayload) => {
      const { data } = await api.post<unknown>('/templates', payload);
      return unwrap<Template>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.templates.lists() });
    },
  });
}

// ── Update ───────────────────────────────────────────────────

export function useUpdateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: UpdateTemplatePayload;
    }) => {
      const { data } = await api.patch<unknown>(`/templates/${id}`, patch);
      return unwrap<Template>(data);
    },
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: queryKeys.templates.lists() });
      qc.invalidateQueries({
        queryKey: queryKeys.templates.detail(variables.id),
      });
    },
  });
}

// ── Delete ───────────────────────────────────────────────────

export function useDeleteTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/templates/${id}`);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.templates.lists() });
    },
  });
}
