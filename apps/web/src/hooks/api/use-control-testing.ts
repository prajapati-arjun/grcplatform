// ============================================================
// Control Testing Module — API Hooks
// ============================================================

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';

const BASE = '/control-testing';

// ── Types ─────────────────────────────────────────────────────

export interface TestPlanRecord {
  id: string;
  planCode: string;
  name: string;
  description: string | null;
  controlId: string;
  planType: string;
  frequency: string;
  testerId: string | null;
  reviewerId: string | null;
  approverId: string | null;
  plannedStart: string | null;
  plannedEnd: string | null;
  nextScheduled: string | null;
  slaDays: number | null;
  objective: string | null;
  scope: string | null;
  preconditions: string | null;
  steps: TestStep[];
  expectedResult: string | null;
  passCriteria: string | null;
  failCriteria: string | null;
  acceptanceThreshold: number | null;
  samplingMethod: string | null;
  populationSize: number | null;
  sampleSize: number | null;
  samplingNotes: string | null;
  status: string;
  metadata: Record<string, unknown>;
  version: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  control: { id: string; code: string; title: string; status: string } | null;
  tester: { id: string; firstName: string; lastName: string } | null;
  reviewer: { id: string; firstName: string; lastName: string } | null;
  approver: { id: string; firstName: string; lastName: string } | null;
  _count?: { executions: number };
}

export interface TestStep {
  id?: string;
  order: number;
  description: string;
  expectedResult?: string;
}

export interface TestExecutionRecord {
  id: string;
  executionCode: string;
  planId: string | null;
  controlId: string;
  planType: string;
  testerId: string | null;
  reviewerId: string | null;
  approverId: string | null;
  status: string;
  result: string | null;
  observation: string | null;
  rootCause: string | null;
  recommendations: string | null;
  comments: string | null;
  designEffectiveness: string | null;
  operationalEffectiveness: string | null;
  overallScore: string | null;
  effectivenessPct: number | null;
  plannedStart: string | null;
  plannedEnd: string | null;
  actualStart: string | null;
  actualEnd: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  samplingMethod: string | null;
  populationSize: number | null;
  sampleSize: number | null;
  samplingNotes: string | null;
  isRetest: boolean;
  originalExecutionId: string | null;
  retestReason: string | null;
  metadata: Record<string, unknown>;
  version: number;
  createdAt: string;
  updatedAt: string;
  plan: { id: string; planCode: string; name: string } | null;
  control: { id: string; code: string; title: string; status: string } | null;
  tester: { id: string; firstName: string; lastName: string } | null;
  reviewer: { id: string; firstName: string; lastName: string } | null;
  approver: { id: string; firstName: string; lastName: string } | null;
  originalExecution: { id: string; executionCode: string; result: string | null } | null;
  evidence?: TestEvidenceRecord[];
  testFindings?: TestFindingRecord[];
  reviewLogs?: TestReviewLogRecord[];
  _count?: { evidence: number; testFindings: number; retests: number };
}

export interface TestEvidenceRecord {
  id: string;
  executionId: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  storageKey: string;
  evidenceType: string;
  description: string | null;
  notes: string | null;
  uploadedById: string;
  createdAt: string;
  uploadedBy: { id: string; firstName: string; lastName: string } | null;
}

export interface TestFindingRecord {
  id: string;
  executionId: string;
  controlId: string;
  title: string;
  description: string | null;
  severity: string;
  status: string;
  rootCause: string | null;
  recommendation: string | null;
  ownerId: string | null;
  dueDate: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  owner: { id: string; firstName: string; lastName: string } | null;
}

export interface TestReviewLogRecord {
  id: string;
  executionId: string;
  action: string;
  actorId: string;
  comments: string | null;
  previousStatus: string | null;
  newStatus: string | null;
  createdAt: string;
  actor: { id: string; firstName: string; lastName: string } | null;
}

export interface TestingMetrics {
  plans: { total: number; active: number };
  executions: {
    total: number;
    planned: number;
    assigned: number;
    inProgress: number;
    pendingReview: number;
    approved: number;
    rejected: number;
    closed: number;
    cancelled: number;
    overdue: number;
  };
  results: {
    pass: number;
    fail: number;
    partiallyEffective: number;
    notApplicable: number;
    deferred: number;
    passRate: number;
  };
  effectiveness: {
    excellent: number;
    good: number;
    fair: number;
    poor: number;
    failed: number;
  };
}

export interface TestPlanListResponse {
  data: TestPlanRecord[];
  total: number;
  page: number;
  limit: number;
}

export interface TestExecutionListResponse {
  data: TestExecutionRecord[];
  total: number;
  page: number;
  limit: number;
}

// ── Case transform ─────────────────────────────────────────────

function snakeToCamel(str: string): string {
  return str.replace(/([a-z0-9])_([a-z])/g, (_, prev: string, next: string) => prev + next.toUpperCase());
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

// ── API helpers ───────────────────────────────────────────────

function getBody(res: unknown): Record<string, unknown> {
  if (res && typeof res === 'object' && 'data' in (res as object)) {
    return (res as { data: Record<string, unknown> }).data;
  }
  return res as Record<string, unknown>;
}

function unwrapOne<T>(res: unknown): T {
  const body = getBody(res);
  const data = (body && typeof body === 'object' && 'data' in body) ? body.data : body;
  return transformKeys(data) as T;
}

function unwrapPage<T>(res: unknown): { data: T[]; total: number; page: number; limit: number } {
  const body = getBody(res);
  const items = Array.isArray(body.data) ? body.data : [];
  const meta = (body.meta && typeof body.meta === 'object') ? body.meta as Record<string, number> : {};
  return {
    data: items.map((item) => transformKeys(item)) as T[],
    total: meta.total ?? 0,
    page: meta.page ?? 1,
    limit: meta.limit ?? 20,
  };
}

// ── Metrics ───────────────────────────────────────────────────

export function useControlTestingMetrics() {
  return useQuery({
    queryKey: queryKeys.controlTesting.metrics(),
    queryFn: async () => {
      const res = await api.get(`${BASE}/metrics`);
      return unwrapOne<TestingMetrics>(res);
    },
    staleTime: 30_000,
  });
}

// ── Plan hooks ────────────────────────────────────────────────

export function useTestPlans(params: object = {}) {
  return useQuery({
    queryKey: queryKeys.controlTesting.planList(params),
    queryFn: async () => {
      const qs = new URLSearchParams(params as Record<string, string>).toString();
      const res = await api.get(`${BASE}/plans${qs ? `?${qs}` : ''}`);
      return unwrapPage<TestPlanRecord>(res);
    },
    staleTime: 30_000,
  });
}

export function useTestPlan(id: string) {
  return useQuery({
    queryKey: queryKeys.controlTesting.planDetail(id),
    queryFn: async () => {
      const res = await api.get(`${BASE}/plans/${id}`);
      return unwrapOne<TestPlanRecord>(res);
    },
    enabled: Boolean(id),
  });
}

export function useCreateTestPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dto: Record<string, unknown>) => {
      const res = await api.post(`${BASE}/plans`, dto);
      return unwrapOne<TestPlanRecord>(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.plans() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

export function useUpdateTestPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => {
      const res = await api.patch(`${BASE}/plans/${id}`, data);
      return unwrapOne<TestPlanRecord>(res);
    },
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.planDetail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.plans() });
    },
  });
}

export function useDeleteTestPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`${BASE}/plans/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.plans() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

export function useArchiveTestPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post(`${BASE}/plans/${id}/archive`, {});
      return unwrapOne<TestPlanRecord>(res);
    },
    onSuccess: (_data, id) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.planDetail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.plans() });
    },
  });
}

export function useRestoreTestPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post(`${BASE}/plans/${id}/restore`, {});
      return unwrapOne<TestPlanRecord>(res);
    },
    onSuccess: (_data, id) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.planDetail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.plans() });
    },
  });
}

export function useExecuteTestPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ planId, data }: { planId: string; data?: Record<string, unknown> }) => {
      const res = await api.post(`${BASE}/plans/${planId}/execute`, data ?? {});
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executions() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

// ── Execution hooks ───────────────────────────────────────────

export function useTestExecutions(params: object = {}) {
  return useQuery({
    queryKey: queryKeys.controlTesting.executionList(params),
    queryFn: async () => {
      const qs = new URLSearchParams(params as Record<string, string>).toString();
      const res = await api.get(`${BASE}/executions${qs ? `?${qs}` : ''}`);
      return unwrapPage<TestExecutionRecord>(res);
    },
    staleTime: 30_000,
  });
}

export function useTestExecution(id: string) {
  return useQuery({
    queryKey: queryKeys.controlTesting.executionDetail(id),
    queryFn: async () => {
      const res = await api.get(`${BASE}/executions/${id}`);
      return unwrapOne<TestExecutionRecord>(res);
    },
    enabled: Boolean(id),
  });
}

export function useCreateTestExecution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dto: Record<string, unknown>) => {
      const res = await api.post(`${BASE}/executions`, dto);
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executions() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

export function useUpdateTestExecution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => {
      const res = await api.patch(`${BASE}/executions/${id}`, data);
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionDetail(id) });
    },
  });
}

export function useStartExecution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post(`${BASE}/executions/${id}/start`, {});
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: (_data, id) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionDetail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executions() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

export function useSubmitExecution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => {
      const res = await api.post(`${BASE}/executions/${id}/submit`, data);
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionDetail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executions() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

export function useApproveExecution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, comments }: { id: string; comments?: string }) => {
      const res = await api.post(`${BASE}/executions/${id}/approve`, { comments });
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionDetail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executions() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

export function useRejectExecution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason, comments }: { id: string; reason: string; comments?: string }) => {
      const res = await api.post(`${BASE}/executions/${id}/reject`, { reason, comments });
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionDetail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executions() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

export function useCloseExecution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, closureNotes }: { id: string; closureNotes?: string }) => {
      const res = await api.post(`${BASE}/executions/${id}/close`, { closureNotes });
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionDetail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executions() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

export function useCancelExecution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const res = await api.post(`${BASE}/executions/${id}/cancel`, { reason });
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionDetail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executions() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

export function useCreateRetest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason, testerId, reviewerId }: { id: string; reason: string; testerId?: string; reviewerId?: string }) => {
      const res = await api.post(`${BASE}/executions/${id}/retest`, { reason, testerId, reviewerId });
      return unwrapOne<TestExecutionRecord>(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executions() });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.metrics() });
    },
  });
}

// ── Evidence hooks ────────────────────────────────────────────

export function useTestExecutionEvidence(executionId: string) {
  return useQuery({
    queryKey: queryKeys.controlTesting.executionEvidence(executionId),
    queryFn: async () => {
      const res = await api.get(`${BASE}/executions/${executionId}/evidence`);
      return unwrapPage<TestEvidenceRecord>(res);
    },
    enabled: Boolean(executionId),
  });
}

export function useAddTestEvidence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ executionId, data }: { executionId: string; data: Record<string, unknown> }) => {
      const res = await api.post(`${BASE}/executions/${executionId}/evidence`, data);
      return unwrapOne<TestEvidenceRecord>(res);
    },
    onSuccess: (_data, { executionId }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionEvidence(executionId) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionDetail(executionId) });
    },
  });
}

export function useDeleteTestEvidence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ executionId, evidenceId }: { executionId: string; evidenceId: string }) => {
      await api.delete(`${BASE}/executions/${executionId}/evidence/${evidenceId}`);
    },
    onSuccess: (_data, { executionId }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionEvidence(executionId) });
    },
  });
}

// ── Finding hooks ─────────────────────────────────────────────

export function useTestFindings(executionId: string) {
  return useQuery({
    queryKey: queryKeys.controlTesting.executionFindings(executionId),
    queryFn: async () => {
      const res = await api.get(`${BASE}/executions/${executionId}/findings`);
      return unwrapPage<TestFindingRecord>(res);
    },
    enabled: Boolean(executionId),
  });
}

export function useCreateTestFinding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ executionId, data }: { executionId: string; data: Record<string, unknown> }) => {
      const res = await api.post(`${BASE}/executions/${executionId}/findings`, data);
      return unwrapOne<TestFindingRecord>(res);
    },
    onSuccess: (_data, { executionId }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionFindings(executionId) });
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionDetail(executionId) });
    },
  });
}

export function useUpdateTestFinding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ executionId, findingId, data }: { executionId: string; findingId: string; data: Record<string, unknown> }) => {
      const res = await api.patch(`${BASE}/executions/${executionId}/findings/${findingId}`, data);
      return unwrapOne<TestFindingRecord>(res);
    },
    onSuccess: (_data, { executionId }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.controlTesting.executionFindings(executionId) });
    },
  });
}

// ── Review Log hook ───────────────────────────────────────────

export function useTestReviewLog(executionId: string) {
  return useQuery({
    queryKey: queryKeys.controlTesting.executionReviewLog(executionId),
    queryFn: async () => {
      const res = await api.get(`${BASE}/executions/${executionId}/review-log`);
      return unwrapOne<TestReviewLogRecord[]>(res);
    },
    enabled: Boolean(executionId),
  });
}
