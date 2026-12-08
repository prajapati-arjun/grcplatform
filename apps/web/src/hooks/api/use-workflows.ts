// ============================================================
// Workflows API Hooks
// ============================================================
//
// Backend contract: apps/api/src/modules/workflows
//   GET    /workflows                paginated list
//   GET    /workflows/triggers       trigger catalogue (static)
//   GET    /workflows/:id            detail
//   POST   /workflows                create
//   PATCH  /workflows/:id            update
//   DELETE /workflows/:id            soft delete
//   POST   /workflows/:id/run        manual run

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';

// ── Types ────────────────────────────────────────────────────

export interface WorkflowStep {
  id: string;
  type: 'approval' | 'notification' | 'task' | 'transition' | 'wait' | 'http_call';
  label?: string;
  config: Record<string, unknown>;
}

export interface Workflow {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  trigger: string;
  steps: WorkflowStep[];
  isActive: boolean;
  runCount: number;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowTrigger {
  key: string;
  label: string;
  description: string;
  category:
    | 'manual'
    | 'controls'
    | 'findings'
    | 'evidence'
    | 'audits'
    | 'risks'
    | 'integrations';
  samplePayload: Record<string, unknown>;
}

export interface WorkflowsListResponse {
  data: Workflow[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface WorkflowQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  trigger?: string;
  isActive?: boolean;
}

export interface CreateWorkflowPayload {
  name: string;
  description?: string;
  trigger: string;
  steps: WorkflowStep[];
  isActive?: boolean;
}

export type UpdateWorkflowPayload = Partial<CreateWorkflowPayload>;

// ── Helpers ──────────────────────────────────────────────────

/**
 * The TransformInterceptor wraps every successful response in
 * `{ success: true, data: <payload> }`. axios already sees the
 * outer envelope as `response.data`, so the actual payload sits at
 * `response.data.data`. Some legacy endpoints return the payload
 * unwrapped, so we guard on shape.
 */
function unwrap<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && 'data' in (raw as object)) {
    const inner = (raw as { data: unknown }).data;
    if (inner !== undefined) return inner as T;
  }
  return raw as T;
}

// ── List ─────────────────────────────────────────────────────

export function useWorkflows(params?: WorkflowQueryParams) {
  return useQuery({
    queryKey: queryKeys.workflows.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/workflows', params as Record<string, unknown>);
      return unwrap<WorkflowsListResponse>(data);
    },
  });
}

// ── Detail ───────────────────────────────────────────────────

export function useWorkflow(id: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.workflows.detail(id ?? ''),
    queryFn: async () => {
      const { data } = await api.get<unknown>(`/workflows/${id}`);
      return unwrap<Workflow>(data);
    },
    enabled: Boolean(id),
  });
}

// ── Triggers ─────────────────────────────────────────────────

export function useWorkflowTriggers() {
  return useQuery({
    queryKey: queryKeys.workflows.triggers(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/workflows/triggers');
      return unwrap<WorkflowTrigger[]>(data);
    },
    staleTime: 5 * 60 * 1000, // catalogue is effectively static
  });
}

// ── Create ───────────────────────────────────────────────────

export function useCreateWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateWorkflowPayload) => {
      const { data } = await api.post<unknown>('/workflows', payload);
      return unwrap<Workflow>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.workflows.lists() });
    },
  });
}

// ── Update ───────────────────────────────────────────────────

export function useUpdateWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: UpdateWorkflowPayload;
    }) => {
      const { data } = await api.patch<unknown>(`/workflows/${id}`, patch);
      return unwrap<Workflow>(data);
    },
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: queryKeys.workflows.lists() });
      qc.invalidateQueries({
        queryKey: queryKeys.workflows.detail(variables.id),
      });
    },
  });
}

// ── Delete ───────────────────────────────────────────────────

export function useDeleteWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/workflows/${id}`);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.workflows.lists() });
    },
  });
}

// ── Run ──────────────────────────────────────────────────────

export interface RunWorkflowResult {
  executionId: string;
  status: 'pending';
}

export function useRunWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload?: Record<string, unknown>;
    }) => {
      const { data } = await api.post<unknown>(`/workflows/${id}/run`, {
        payload: payload ?? {},
      });
      return unwrap<RunWorkflowResult>(data);
    },
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({
        queryKey: queryKeys.workflows.detail(variables.id),
      });
      qc.invalidateQueries({ queryKey: queryKeys.workflows.lists() });
    },
  });
}
