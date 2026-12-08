// ============================================================
// IAM — Identity & Access Management API Hooks
// Backend: /api/v1/iam/*
// ============================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';

// ── Types ────────────────────────────────────────────────────

export type IamUserStatus =
  | 'PENDING_APPROVAL'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'LOCKED'
  | 'DISABLED'
  | 'OFFBOARDED'
  | 'ARCHIVED';

export type AccountType = 'STANDARD' | 'PRIVILEGED' | 'SERVICE' | 'EXTERNAL' | 'CONTRACTOR';
export type AuthMethod = 'LOCAL' | 'SSO' | 'LDAP' | 'SAML' | 'OIDC' | 'OAUTH2';
export type AccessReviewCycle = 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL' | 'AD_HOC';
export type AccessReviewDecision = 'PENDING' | 'CERTIFIED' | 'REVOKED' | 'ESCALATED' | 'MODIFIED';
export type ApprovalRequestType =
  | 'USER_CREATION'
  | 'ROLE_CHANGE'
  | 'PERMISSION_REQUEST'
  | 'TEMPORARY_ACCESS'
  | 'PRIVILEGED_ACCESS'
  | 'USER_DEACTIVATION'
  | 'USER_REACTIVATION'
  | 'ACCESS_EXTENSION';

export interface IamDashboardStats {
  users: {
    total: number;
    active: number;
    suspended: number;
    locked: number;
    pendingApproval: number;
    offboarded: number;
    mfaEnabled: number;
    mfaPercent: number;
  };
  approvals: { pending: number };
  accessReviews: { open: number };
  security: {
    recentLogins: number;
    failedLogins24h: number;
    passwordExpiring: number;
  };
}

export interface IamUser {
  id: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatar: string | null;
  displayName: string | null;
  phone: string | null;
  mobile: string | null;
  employeeNumber: string | null;
  designation: string | null;
  division: string | null;
  costCenter: string | null;
  officeLocation: string | null;
  country: string | null;
  region: string | null;
  accountType: AccountType;
  iamStatus: IamUserStatus;
  authMethod: AuthMethod;
  identityProvider: string | null;
  sessionTimeout: number;
  loginAttempts: number;
  passwordExpiryAt: string | null;
  lastPasswordChange: string | null;
  mfaEnabled: boolean;
  role: string | null;
  roleName: string | null;
  roleId: string | null;
  department: { id: string; name: string; code: string | null } | null;
  manager: { id: string; name: string; email: string } | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Department {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  parentId: string | null;
  costCenter: string | null;
  isActive: boolean;
  head: { id: string; name: string; email: string } | null;
  memberCount: number;
  childCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PasswordPolicy {
  tenant_id: string;
  min_length: number;
  require_uppercase: boolean;
  require_lowercase: boolean;
  require_numbers: boolean;
  require_symbols: boolean;
  max_age_days: number;
  history_count: number;
  lockout_threshold: number;
  lockout_duration_min: number;
  mfa_required: boolean;
  session_timeout_min: number;
  max_concurrent_sessions: number;
}

export interface ApprovalRequest {
  id: string;
  type: ApprovalRequestType;
  status: string;
  priority: string;
  reason: string | null;
  decisionNote: string | null;
  payload: Record<string, unknown>;
  requester: { id: string; name: string; email: string } | null;
  decider: { id: string; name: string; email: string } | null;
  targetUser: { id: string; name: string; email: string } | null;
  expiresAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccessReview {
  id: string;
  name: string;
  description: string | null;
  cycle: AccessReviewCycle;
  status: string;
  reviewer: { id: string; name: string; email: string };
  creator: { id: string; name: string; email: string };
  dueDate: string;
  completedAt: string | null;
  totalItems: number;
  pendingItems: number;
  createdAt: string;
}

export interface AccessReviewItem {
  id: string;
  user: { id: string; name: string; email: string };
  role: { id: string; code: string; name: string };
  decision: AccessReviewDecision;
  notes: string | null;
  decidedAt: string | null;
}

export interface Delegation {
  id: string;
  delegator: { id: string; name: string; email: string };
  delegate: { id: string; name: string; email: string };
  role: { id: string; code: string; name: string } | null;
  scope: string | null;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  createdAt: string;
}

export interface UserSession {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  deviceName: string | null;
  deviceType: string | null;
  isTrusted: boolean;
  lastActiveAt: string;
  createdAt: string;
  expiresAt: string;
}

// ── Helpers ──────────────────────────────────────────────────

function unwrap<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && 'data' in (raw as object)) {
    const d = (raw as { data: unknown }).data;
    if (d !== undefined) return d as T;
  }
  return raw as T;
}

// ── Dashboard ────────────────────────────────────────────────

export function useIamDashboard() {
  return useQuery({
    queryKey: queryKeys.iam.dashboard(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/iam/dashboard');
      return unwrap<IamDashboardStats>(data);
    },
    staleTime: 30_000,
  });
}

// ── Users ────────────────────────────────────────────────────

export interface IamUsersParams {
  skip?: number;
  limit?: number;
  search?: string;
  status?: IamUserStatus;
  departmentId?: string;
  role?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export function useIamUsers(params: IamUsersParams = {}) {
  return useQuery({
    queryKey: queryKeys.iam.users(params),
    queryFn: async () => {
      const searchParams = new URLSearchParams();
      if (params.skip != null) searchParams.set('skip', String(params.skip));
      if (params.limit != null) searchParams.set('limit', String(params.limit));
      if (params.search) searchParams.set('search', params.search);
      if (params.status) searchParams.set('status', params.status);
      if (params.departmentId) searchParams.set('departmentId', params.departmentId);
      if (params.role) searchParams.set('role', params.role);
      if (params.sortBy) searchParams.set('sortBy', params.sortBy);
      if (params.sortOrder) searchParams.set('sortOrder', params.sortOrder);
      const { data } = await api.get<unknown>(`/iam/users?${searchParams}`);
      return unwrap<{ data: IamUser[]; total: number; skip: number; limit: number }>(data);
    },
    staleTime: 30_000,
  });
}

export function useIamUserProfile(userId: string) {
  return useQuery({
    queryKey: queryKeys.iam.userProfile(userId),
    queryFn: async () => {
      const { data } = await api.get<unknown>(`/iam/users/${userId}/profile`);
      return unwrap<IamUser>(data);
    },
    enabled: !!userId,
  });
}

export function useUpdateIamUserProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, ...patch }: { userId: string } & Partial<IamUser>) => {
      const { data } = await api.patch<unknown>(`/iam/users/${userId}/profile`, patch);
      return unwrap<IamUser>(data);
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: queryKeys.iam.userProfile(vars.userId) });
      qc.invalidateQueries({ queryKey: queryKeys.iam.users() });
    },
  });
}

export function useChangeIamUserStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      userId,
      status,
      reason,
    }: {
      userId: string;
      status: IamUserStatus;
      reason?: string;
    }) => {
      const { data } = await api.patch<unknown>(`/iam/users/${userId}/status`, {
        status,
        reason,
      });
      return unwrap(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.iam.all });
    },
  });
}

export function useAssignIamRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      userId,
      roleId,
      reason,
    }: {
      userId: string;
      roleId: string;
      reason?: string;
    }) => {
      const { data } = await api.patch<unknown>(`/iam/users/${userId}/role`, {
        roleId,
        reason,
      });
      return unwrap(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.iam.all });
    },
  });
}

export function useBulkIamAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      userIds,
      action,
      reason,
    }: {
      userIds: string[];
      action: IamUserStatus;
      reason?: string;
    }) => {
      const { data } = await api.post<unknown>('/iam/users/bulk-action', {
        userIds,
        action,
        reason,
      });
      return unwrap(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.iam.all });
    },
  });
}

// ── Sessions ─────────────────────────────────────────────────

export function useUserSessions(userId: string) {
  return useQuery({
    queryKey: queryKeys.iam.sessions(userId),
    queryFn: async () => {
      const { data } = await api.get<unknown>(`/iam/users/${userId}/sessions`);
      return unwrap<UserSession[]>(data);
    },
    enabled: !!userId,
  });
}

export function useRevokeSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, sessionId }: { userId: string; sessionId: string }) => {
      await api.delete(`/iam/users/${userId}/sessions/${sessionId}`);
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: queryKeys.iam.sessions(vars.userId) });
    },
  });
}

export function useRevokeAllSessions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      const { data } = await api.delete<unknown>(`/iam/users/${userId}/sessions`);
      return unwrap(data);
    },
    onSuccess: (_data, userId) => {
      qc.invalidateQueries({ queryKey: queryKeys.iam.sessions(userId) });
    },
  });
}

export function useLoginHistory(userId: string, limit = 20) {
  return useQuery({
    queryKey: queryKeys.iam.loginHistory(userId),
    queryFn: async () => {
      const { data } = await api.get<unknown>(
        `/iam/users/${userId}/login-history?limit=${limit}`,
      );
      return unwrap<Array<{
        id: string;
        ipAddress: string | null;
        userAgent: string | null;
        success: boolean;
        failureReason: string | null;
        country: string | null;
        city: string | null;
        mfaUsed: boolean;
        createdAt: string;
      }>>(data);
    },
    enabled: !!userId,
  });
}

// ── Departments ──────────────────────────────────────────────

export function useDepartments() {
  return useQuery({
    queryKey: queryKeys.iam.departments(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/iam/departments');
      return unwrap<Department[]>(data);
    },
    staleTime: 60_000,
  });
}

export function useCreateDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      name: string;
      code?: string;
      description?: string;
      parentId?: string;
      headUserId?: string;
      costCenter?: string;
    }) => {
      const { data } = await api.post<unknown>('/iam/departments', payload);
      return unwrap<Department>(data);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iam.departments() }),
  });
}

export function useUpdateDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...patch
    }: { id: string } & Partial<{
      name: string;
      description: string;
      parentId: string;
      headUserId: string;
      costCenter: string;
      isActive: boolean;
    }>) => {
      const { data } = await api.patch<unknown>(`/iam/departments/${id}`, patch);
      return unwrap<Department>(data);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iam.departments() }),
  });
}

export function useDeleteDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/iam/departments/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iam.departments() }),
  });
}

// ── Password Policy ──────────────────────────────────────────

export function usePasswordPolicy() {
  return useQuery({
    queryKey: queryKeys.iam.passwordPolicy(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/iam/password-policy');
      return unwrap<PasswordPolicy>(data);
    },
  });
}

export function useUpdatePasswordPolicy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<PasswordPolicy>) => {
      const { data } = await api.patch<unknown>('/iam/password-policy', patch);
      return unwrap<PasswordPolicy>(data);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iam.passwordPolicy() }),
  });
}

// ── Approval Requests ────────────────────────────────────────

export interface ApprovalsParams {
  status?: string;
  type?: string;
  skip?: number;
  limit?: number;
}

export function useApprovalRequests(params: ApprovalsParams = {}) {
  return useQuery({
    queryKey: queryKeys.iam.approvals(params),
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (params.status) sp.set('status', params.status);
      if (params.type) sp.set('type', params.type);
      if (params.skip != null) sp.set('skip', String(params.skip));
      if (params.limit != null) sp.set('limit', String(params.limit));
      const { data } = await api.get<unknown>(`/iam/approvals?${sp}`);
      return unwrap<{ data: ApprovalRequest[]; total: number }>(data);
    },
    staleTime: 15_000,
  });
}

export function useCreateApprovalRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      type: ApprovalRequestType;
      targetUserId?: string;
      reason?: string;
      payload?: Record<string, unknown>;
      priority?: string;
      expiresAt?: string;
    }) => {
      const { data } = await api.post<unknown>('/iam/approvals', payload);
      return unwrap<ApprovalRequest>(data);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iam.approvals() }),
  });
}

export function useDecideApprovalRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      decision,
      decisionNote,
    }: {
      id: string;
      decision: 'APPROVED' | 'REJECTED' | 'ESCALATED';
      decisionNote?: string;
    }) => {
      const { data } = await api.patch<unknown>(`/iam/approvals/${id}/decide`, {
        decision,
        decisionNote,
      });
      return unwrap<ApprovalRequest>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.iam.approvals() });
      qc.invalidateQueries({ queryKey: queryKeys.iam.dashboard() });
    },
  });
}

// ── Access Reviews ───────────────────────────────────────────

export function useAccessReviews(params: { status?: string; skip?: number; limit?: number } = {}) {
  return useQuery({
    queryKey: queryKeys.iam.accessReviews(params),
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (params.status) sp.set('status', params.status);
      if (params.skip != null) sp.set('skip', String(params.skip));
      if (params.limit != null) sp.set('limit', String(params.limit));
      const { data } = await api.get<unknown>(`/iam/access-reviews?${sp}`);
      return unwrap<{ data: AccessReview[]; total: number }>(data);
    },
    staleTime: 30_000,
  });
}

export function useCreateAccessReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      name: string;
      description?: string;
      cycle: AccessReviewCycle;
      reviewerId: string;
      dueDate: string;
      userIds?: string[];
    }) => {
      const { data } = await api.post<unknown>('/iam/access-reviews', payload);
      return unwrap(data);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iam.accessReviews() }),
  });
}

export function useAccessReviewItems(reviewId: string) {
  return useQuery({
    queryKey: queryKeys.iam.accessReviewItems(reviewId),
    queryFn: async () => {
      const { data } = await api.get<unknown>(`/iam/access-reviews/${reviewId}/items`);
      return unwrap<AccessReviewItem[]>(data);
    },
    enabled: !!reviewId,
  });
}

export function useDecideAccessReviewItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      reviewId,
      itemId,
      decision,
      notes,
    }: {
      reviewId: string;
      itemId: string;
      decision: AccessReviewDecision;
      notes?: string;
    }) => {
      const { data } = await api.patch<unknown>(
        `/iam/access-reviews/${reviewId}/items/${itemId}`,
        { decision, notes },
      );
      return unwrap(data);
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: queryKeys.iam.accessReviewItems(vars.reviewId) });
      qc.invalidateQueries({ queryKey: queryKeys.iam.accessReviews() });
    },
  });
}

export function useCloseAccessReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (reviewId: string) => {
      const { data } = await api.post<unknown>(`/iam/access-reviews/${reviewId}/close`);
      return unwrap(data);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iam.accessReviews() }),
  });
}

// ── Delegations ──────────────────────────────────────────────

export function useDelegations(userId?: string) {
  return useQuery({
    queryKey: queryKeys.iam.delegations(userId ? { userId } : {}),
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (userId) sp.set('userId', userId);
      const { data } = await api.get<unknown>(`/iam/delegations?${sp}`);
      return unwrap<Delegation[]>(data);
    },
  });
}

export function useCreateDelegation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      delegateId: string;
      roleId?: string;
      scope?: string;
      startsAt: string;
      endsAt: string;
    }) => {
      const { data } = await api.post<unknown>('/iam/delegations', payload);
      return unwrap<Delegation>(data);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iam.delegations() }),
  });
}

export function useRevokeDelegation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/iam/delegations/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iam.delegations() }),
  });
}
