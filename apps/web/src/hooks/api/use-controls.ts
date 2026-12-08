// ============================================================
// Controls API Hooks
// ============================================================
//
// API-first with static fallback. Uses useApiWithFallback so
// the controls page works both with a live NestJS backend and
// in demo mode (static data from @/data/live-data). Mutations
// call the real API only — there is no demo-mode write path.

import {
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { useApiWithFallback } from './use-api-with-fallback';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import { CONTROLS } from '@/data/live-data';
import type {
  Control,
  ControlTest,
  ControlQueryParams,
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

// ── List Controls ────────────────────────────────────────────

export function useControls(
  params?: ControlQueryParams,
  options?: Omit<UseQueryOptions<PaginatedResponse<Control>>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.controls.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>(
        '/controls',
        { limit: 100, ...(params as unknown as Record<string, unknown>) },
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      const transformed = items.map((c: any) => transformKeys(c)) as Control[];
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
      } as PaginatedResponse<Control>;
    },
    fallbackData: {
      data: CONTROLS as unknown as Control[],
      meta: {
        total: CONTROLS.length,
        page: 1,
        pageSize: CONTROLS.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    } as PaginatedResponse<Control>,
    staleTime: 30_000,
    ...options,
  });
}

// ── Single Control ───────────────────────────────────────────

export function useControl(
  id: string | undefined,
  options?: Omit<UseQueryOptions<Control>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.controls.detail(id!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Control>>(`/controls/${id}`);
      const raw = data.data ?? data;
      return transformKeys(raw) as Control;
    },
    fallbackData: (CONTROLS.find((c) => c.id === id) ?? CONTROLS[0]) as unknown as Control,
    enabled: !!id,
    staleTime: 30_000,
    ...options,
  });
}

// ── Create Control ───────────────────────────────────────────

export function useCreateControl() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: Partial<Control>) => {
      const { data } = await api.post<ApiResponse<Control>>('/controls', payload);
      return (data.data ?? data) as unknown as Control;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.lists() });
    },
  });
}

// ── Update Control ───────────────────────────────────────────

export function useUpdateControl() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: Partial<Control> & { id: string }) => {
      const { data } = await api.patch<ApiResponse<Control>>(
        `/controls/${id}`,
        payload,
      );
      return (data.data ?? data) as unknown as Control;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.lists() });
      queryClient.invalidateQueries({
        queryKey: queryKeys.controls.detail(variables.id),
      });
    },
  });
}

// ── Delete Control ───────────────────────────────────────────

export function useDeleteControl() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete<ApiResponse<void>>(`/controls/${id}`);
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.lists() });
    },
  });
}

// ── Control Tests ────────────────────────────────────────────

export function useControlTests(
  controlId: string | undefined,
  options?: Omit<UseQueryOptions<ControlTest[]>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.controls.tests(controlId!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<ControlTest[]>>(
        `/controls/${controlId}/tests`,
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      return items.map((t: any) => transformKeys(t)) as ControlTest[];
    },
    fallbackData: [] as ControlTest[],
    enabled: !!controlId,
    staleTime: 30_000,
    ...options,
  });
}

// ── Create Control Test ──────────────────────────────────────

export interface CreateControlTestPayload {
  title: string;
  procedure?: string;
  testType?: 'DESIGN' | 'OPERATING_EFFECTIVENESS' | 'WALKTHROUGH' | 'SUBSTANTIVE';
  status?: 'PLANNED' | 'IN_PROGRESS' | 'PASSED' | 'FAILED' | 'INCONCLUSIVE' | 'CANCELLED';
  result: 'PASS' | 'FAIL' | 'NOT_APPLICABLE' | 'INCONCLUSIVE';
  notes?: string;
  testedAt?: string;
  nextTestDate?: string;
  frequency?: string;
}

export function useCreateControlTest(controlId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateControlTestPayload) => {
      const { data } = await api.post<ApiResponse<ControlTest>>(
        `/controls/${controlId}/tests`,
        payload,
      );
      return (data.data ?? data) as unknown as ControlTest;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.tests(controlId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.detail(controlId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.lists() });
    },
  });
}

// ── Archive Control ──────────────────────────────────────────

export function useArchiveControl() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<ApiResponse<Control>>(`/controls/${id}/archive`, {});
      return (data.data ?? data) as unknown as Control;
    },
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.detail(id) });
    },
  });
}

// ── Restore Control ──────────────────────────────────────────

export function useRestoreControl() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<ApiResponse<Control>>(`/controls/${id}/restore`, {});
      return (data.data ?? data) as unknown as Control;
    },
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.detail(id) });
    },
  });
}

// ── Control Risks ────────────────────────────────────────────

export function useControlRisks(controlId: string | undefined) {
  return useApiWithFallback({
    queryKey: [...queryKeys.controls.detail(controlId!), 'risks'],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<unknown[]>>(`/controls/${controlId}/risks`);
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      return items.map((r: any) => transformKeys(r));
    },
    fallbackData: [] as unknown[],
    enabled: !!controlId,
    staleTime: 30_000,
  });
}

export function useMapControlRisks(controlId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (riskIds: string[]) => {
      const { data } = await api.post<ApiResponse<unknown[]>>(
        `/controls/${controlId}/risks`,
        { riskIds },
      );
      return (data.data ?? data) as unknown[];
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...queryKeys.controls.detail(controlId), 'risks'] });
    },
  });
}

export function useUnmapControlRisk(controlId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (riskId: string) => {
      await api.delete<ApiResponse<void>>(`/controls/${controlId}/risks/${riskId}`);
      return riskId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...queryKeys.controls.detail(controlId), 'risks'] });
    },
  });
}

// ── Bulk Update Controls ─────────────────────────────────────

export interface BulkUpdatePayload {
  ids: string[];
  data: Partial<Control>;
}

export function useBulkUpdateControls() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: BulkUpdatePayload) => {
      const { data } = await api.patch<ApiResponse<{ updated: number }>>('/controls/bulk', payload);
      return (data.data ?? data) as { updated: number };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.controls.lists() });
    },
  });
}
