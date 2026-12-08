// ============================================================
// Enterprise Role & Permission Management — API Hooks
// Backend: /api/v1/roles/*
// ============================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';

// ── Types ─────────────────────────────────────────────────────────────────────

export type RoleStatus = 'DRAFT' | 'ACTIVE' | 'PUBLISHED' | 'ARCHIVED';
export type RoleType = 'SYSTEM' | 'CUSTOM' | 'TEMPLATE';
export type SodRuleType = 'ROLE_CONFLICT' | 'PERM_CONFLICT' | 'MIXED';
export type SodSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type SodViolationStatus = 'OPEN' | 'ACKNOWLEDGED' | 'REMEDIATED' | 'WAIVED';

export interface PermissionDef {
  key: string;
  label: string;
  description: string;
  group: string;
  module: string;
  action: string;
  risk?: 'low' | 'medium' | 'high' | 'critical';
}

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  displayName: string | null;
  description: string | null;
  category: string | null;
  roleType: RoleType;
  status: RoleStatus;
  isSystem: boolean;
  tenantId: string | null;
  permissions: string[];
  effectivePermissions: string[];
  tags: string[];
  version: number;
  parentId: string | null;
  parentName: string | null;
  businessUnitId: string | null;
  departmentId: string | null;
  ownerId: string | null;
  userCount: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  archivedAt: string | null;
}

export interface RoleDashboardStats {
  total: number;
  system: number;
  custom: number;
  active: number;
  draft: number;
  archived: number;
  totalSeats: number;
  privilegedSeats: number;
  pendingApprovals: number;
  sodViolations: number;
  expiringDelegations: number;
  recentChanges: number;
}

export interface SodRule {
  id: string;
  name: string;
  description: string | null;
  roleAId: string | null;
  roleAName: string | null;
  roleBId: string | null;
  roleBName: string | null;
  permA: string | null;
  permB: string | null;
  ruleType: SodRuleType;
  severity: SodSeverity;
  isActive: boolean;
  violationCount: number;
  createdAt: string;
}

export interface SodViolation {
  id: string;
  tenantId: string;
  ruleId: string;
  userId: string;
  status: SodViolationStatus;
  notes: string | null;
  detectedAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  rule: { id: string; name: string; severity: SodSeverity } | null;
  user: { id: string; email: string; firstName: string; lastName: string } | null;
}

export interface RoleHierarchyNode {
  id: string;
  code: string;
  name: string;
  roleType: RoleType;
  status: RoleStatus;
  parentId: string | null;
  isSystem: boolean;
  userCount: number;
}

export interface RoleCompareResult {
  roleA: { id: string; name: string; permissions: string[] };
  roleB: { id: string; name: string; permissions: string[] };
  onlyInA: string[];
  onlyInB: string[];
  shared: string[];
  similarity: number;
}

export interface PermissionMatrix {
  roles: Array<{ id: string; code: string; name: string; isSystem: boolean }>;
  permissions: PermissionDef[];
  groups: string[];
  matrix: Record<string, Record<string, boolean>>;
}

export interface RoleChangeLogEntry {
  id: string;
  roleId: string;
  action: string;
  changedBy: string | null;
  before: unknown;
  after: unknown;
  notes: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface RoleUser {
  id: string;
  userId: string;
  tenantId: string;
  roleId: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    status: string;
    lastLoginAt: string | null;
    avatarUrl: string | null;
  };
  businessUnit: { id: string; name: string } | null;
}

// Query params
export interface RoleListQuery {
  search?: string;
  status?: RoleStatus;
  roleType?: RoleType;
  category?: string;
  businessUnitId?: string;
  departmentId?: string;
  ownerId?: string;
  includeSystem?: boolean;
  page?: number;
  limit?: number;
}

// Create/Update payloads
export interface CreateRolePayload {
  code: string;
  name: string;
  displayName?: string;
  description?: string;
  category?: string;
  status?: 'DRAFT' | 'ACTIVE';
  permissions: string[];
  tags?: string[];
  parentId?: string;
  businessUnitId?: string;
  departmentId?: string;
  ownerId?: string;
  cloneFromId?: string;
}

export interface UpdateRolePayload {
  name?: string;
  displayName?: string;
  description?: string;
  category?: string;
  permissions?: string[];
  tags?: string[];
  parentId?: string;
  businessUnitId?: string;
  departmentId?: string;
  ownerId?: string;
  status?: RoleStatus;
}

export interface CreateSodRulePayload {
  name: string;
  description?: string;
  roleAId?: string;
  roleBId?: string;
  permA?: string;
  permB?: string;
  ruleType?: SodRuleType;
  severity?: SodSeverity;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function unwrap<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && 'data' in (raw as object)) {
    const inner = (raw as { data: unknown }).data;
    if (inner !== undefined) return inner as T;
  }
  return raw as T;
}

// ══════════════════════════════════════════════════════════════════════════════
// READ HOOKS
// ══════════════════════════════════════════════════════════════════════════════

// ── Permissions Catalogue ─────────────────────────────────────────────────────

export function usePermissionsCatalogue() {
  return useQuery({
    queryKey: queryKeys.roles.permissions(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/roles/permissions');
      return unwrap<PermissionDef[]>(data);
    },
    staleTime: 10 * 60 * 1000, // catalogue rarely changes
  });
}

// ── Dashboard KPIs ────────────────────────────────────────────────────────────

export function useRolesDashboard() {
  return useQuery({
    queryKey: queryKeys.roles.dashboard(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/roles/dashboard');
      return unwrap<RoleDashboardStats>(data);
    },
    staleTime: 60_000,
  });
}

// ── Role List ─────────────────────────────────────────────────────────────────

export function useRolesList(query: RoleListQuery = {}) {
  return useQuery({
    queryKey: queryKeys.roles.list(query),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/roles', { params: query });
      return unwrap<RoleSummary[]>(data);
    },
    staleTime: 30_000,
  });
}

// ── Role Detail ───────────────────────────────────────────────────────────────

export function useRole(id: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.roles.detail(id ?? ''),
    queryFn: async () => {
      const { data } = await api.get<unknown>(`/roles/${id}`);
      return unwrap<RoleSummary>(data);
    },
    enabled: Boolean(id),
    staleTime: 30_000,
  });
}

// ── Permission Matrix ─────────────────────────────────────────────────────────

export function usePermissionMatrix() {
  return useQuery({
    queryKey: queryKeys.roles.matrix(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/roles/matrix');
      return unwrap<PermissionMatrix>(data);
    },
    staleTime: 60_000,
  });
}

// ── Role Hierarchy ────────────────────────────────────────────────────────────

export function useRoleHierarchy() {
  return useQuery({
    queryKey: queryKeys.roles.hierarchy(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/roles/hierarchy');
      return unwrap<RoleHierarchyNode[]>(data);
    },
    staleTime: 60_000,
  });
}

// ── Role Comparison ───────────────────────────────────────────────────────────

export function useRoleComparison(roleAId: string | null, roleBId: string | null) {
  return useQuery({
    queryKey: queryKeys.roles.compare(roleAId ?? '', roleBId ?? ''),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/roles/compare', {
        params: { roleA: roleAId, roleB: roleBId },
      });
      return unwrap<RoleCompareResult>(data);
    },
    enabled: Boolean(roleAId && roleBId),
    staleTime: 30_000,
  });
}

// ── Role Users ────────────────────────────────────────────────────────────────

export function useRoleUsers(roleId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.roles.users(roleId ?? ''),
    queryFn: async () => {
      const { data } = await api.get<unknown>(`/roles/${roleId}/users`);
      return unwrap<RoleUser[]>(data);
    },
    enabled: Boolean(roleId),
    staleTime: 30_000,
  });
}

// ── Role Change History ───────────────────────────────────────────────────────

export function useRoleHistory(roleId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.roles.history(roleId ?? ''),
    queryFn: async () => {
      const { data } = await api.get<unknown>(`/roles/${roleId}/history`);
      return unwrap<RoleChangeLogEntry[]>(data);
    },
    enabled: Boolean(roleId),
    staleTime: 30_000,
  });
}

// ── SoD Rules ─────────────────────────────────────────────────────────────────

export function useSodRules() {
  return useQuery({
    queryKey: queryKeys.roles.sod(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/roles/sod');
      return unwrap<SodRule[]>(data);
    },
    staleTime: 30_000,
  });
}

// ── SoD Violations ───────────────────────────────────────────────────────────

export function useSodViolations() {
  return useQuery({
    queryKey: queryKeys.roles.sodViolations(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/roles/sod/violations');
      return unwrap<SodViolation[]>(data);
    },
    staleTime: 30_000,
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// MUTATION HOOKS
// ══════════════════════════════════════════════════════════════════════════════

// ── Create Role ───────────────────────────────────────────────────────────────

export function useCreateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateRolePayload) => {
      const { data } = await api.post<unknown>('/roles', payload);
      return unwrap<RoleSummary>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.all });
      qc.invalidateQueries({ queryKey: ['admin', 'roles', 'list'] }); // legacy key
    },
  });
}

// ── Update Role ───────────────────────────────────────────────────────────────

export function useUpdateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: UpdateRolePayload }) => {
      const { data } = await api.patch<unknown>(`/roles/${id}`, patch);
      return unwrap<RoleSummary>(data);
    },
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.all });
      qc.invalidateQueries({ queryKey: queryKeys.roles.detail(id) });
      qc.invalidateQueries({ queryKey: ['admin', 'roles', 'list'] });
    },
  });
}

// ── Delete Role ───────────────────────────────────────────────────────────────

export function useDeleteRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/roles/${id}`);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.all });
      qc.invalidateQueries({ queryKey: ['admin', 'roles', 'list'] });
    },
  });
}

// ── Clone Role ────────────────────────────────────────────────────────────────

export function useCloneRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, overrides }: { id: string; overrides: Partial<CreateRolePayload> }) => {
      const { data } = await api.post<unknown>(`/roles/${id}/clone`, overrides);
      return unwrap<RoleSummary>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.all });
    },
  });
}

// ── Publish Role ──────────────────────────────────────────────────────────────

export function usePublishRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<unknown>(`/roles/${id}/publish`);
      return unwrap<RoleSummary>(data);
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.all });
      qc.invalidateQueries({ queryKey: queryKeys.roles.detail(id) });
    },
  });
}

// ── Archive Role ──────────────────────────────────────────────────────────────

export function useArchiveRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<unknown>(`/roles/${id}/archive`);
      return unwrap<RoleSummary>(data);
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.all });
      qc.invalidateQueries({ queryKey: queryKeys.roles.detail(id) });
    },
  });
}

// ── Restore Role ──────────────────────────────────────────────────────────────

export function useRestoreRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post<unknown>(`/roles/${id}/restore`);
      return unwrap<RoleSummary>(data);
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.all });
      qc.invalidateQueries({ queryKey: queryKeys.roles.detail(id) });
    },
  });
}

// ── Assign Role to User ───────────────────────────────────────────────────────

export function useAssignRoleToUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      roleId,
      userId,
      businessUnitId,
    }: {
      roleId: string;
      userId: string;
      businessUnitId?: string;
    }) => {
      const { data } = await api.post<unknown>(`/roles/${roleId}/assign`, {
        userId,
        businessUnitId,
      });
      return unwrap<unknown>(data);
    },
    onSuccess: (_, { roleId }) => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.users(roleId) });
      qc.invalidateQueries({ queryKey: queryKeys.roles.dashboard() });
      qc.invalidateQueries({ queryKey: queryKeys.roles.sodViolations() });
    },
  });
}

// ── Bulk Assign Role ──────────────────────────────────────────────────────────

export function useBulkAssignRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ roleId, userIds }: { roleId: string; userIds: string[] }) => {
      const { data } = await api.post<unknown>(`/roles/${roleId}/bulk-assign`, { userIds });
      return unwrap<Array<{ userId: string; success: boolean; error?: string }>>(data);
    },
    onSuccess: (_, { roleId }) => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.users(roleId) });
      qc.invalidateQueries({ queryKey: queryKeys.roles.dashboard() });
    },
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// SOD MUTATION HOOKS
// ══════════════════════════════════════════════════════════════════════════════

export function useCreateSodRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateSodRulePayload) => {
      const { data } = await api.post<unknown>('/roles/sod', payload);
      return unwrap<SodRule>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.sod() });
      qc.invalidateQueries({ queryKey: queryKeys.roles.sodViolations() });
      qc.invalidateQueries({ queryKey: queryKeys.roles.dashboard() });
    },
  });
}

export function useUpdateSodRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: { name?: string; description?: string; severity?: SodSeverity; isActive?: boolean };
    }) => {
      const { data } = await api.patch<unknown>(`/roles/sod/${id}`, patch);
      return unwrap<SodRule>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.sod() });
    },
  });
}

export function useDeleteSodRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/roles/sod/${id}`);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.sod() });
    },
  });
}

export function useResolveSodViolation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      status,
      notes,
    }: {
      id: string;
      status: 'ACKNOWLEDGED' | 'REMEDIATED' | 'WAIVED';
      notes?: string;
    }) => {
      const { data } = await api.patch<unknown>(`/roles/sod/violations/${id}`, { status, notes });
      return unwrap<SodViolation>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.sodViolations() });
      qc.invalidateQueries({ queryKey: queryKeys.roles.dashboard() });
    },
  });
}

export function useRunSodScan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<unknown>('/roles/sod/scan');
      return unwrap<{ scanned: number; violations: number }>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.roles.sodViolations() });
      qc.invalidateQueries({ queryKey: queryKeys.roles.dashboard() });
    },
  });
}
