// ============================================================
// Secureline GRC Platform — Role-Based Permission System
// ============================================================

import { useCallback, useMemo } from 'react';
import { useAuthStore } from '@/stores/auth-store';
import type { UserRole } from '@/types/api';

// ── Permission Types ────────────────────────────────────────

export interface RolePermission {
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
  canAdmin: boolean;
  modules: string[] | '*';
}

export type PermissionAction = 'edit' | 'delete' | 'approve' | 'admin';

// ── Role Permission Matrix ──────────────────────────────────

export const ROLE_PERMISSIONS: Record<string, RolePermission> = {
  super_admin: {
    canEdit: true,
    canDelete: true,
    canApprove: true,
    canAdmin: true,
    modules: '*',
  },
  tenant_admin: {
    canEdit: true,
    canDelete: true,
    canApprove: true,
    canAdmin: true,
    modules: '*',
  },
  compliance_manager: {
    canEdit: true,
    canDelete: true,
    canApprove: true,
    canAdmin: false,
    modules: '*',
  },
  auditor: {
    canEdit: false,
    canDelete: false,
    canApprove: false,
    canAdmin: false,
    modules: [
      'dashboard',
      'audits',
      'controls',
      'evidence',
      'compliance',
      'risks',
      'findings',
      'reports',
    ],
  },
  control_owner: {
    canEdit: true,
    canDelete: false,
    canApprove: false,
    canAdmin: false,
    modules: [
      'dashboard',
      'controls',
      'evidence',
      'risks',
      'findings',
      'my-work',
    ],
  },
  viewer: {
    canEdit: false,
    canDelete: false,
    canApprove: false,
    canAdmin: false,
    modules: ['dashboard', 'reports', 'compliance'],
  },
} as const;

// ── Role Display Metadata ───────────────────────────────────

export const ROLE_DISPLAY: Record<string, { label: string; color: string; bgColor: string }> = {
  super_admin: { label: 'Super Admin', color: 'text-red-700', bgColor: 'bg-red-50 border-red-200' },
  tenant_admin: { label: 'Admin', color: 'text-purple-700', bgColor: 'bg-purple-50 border-purple-200' },
  compliance_manager: { label: 'Compliance Mgr', color: 'text-blue-700', bgColor: 'bg-blue-50 border-blue-200' },
  auditor: { label: 'Auditor', color: 'text-orange-700', bgColor: 'bg-orange-50 border-orange-200' },
  control_owner: { label: 'Control Owner', color: 'text-teal-700', bgColor: 'bg-teal-50 border-teal-200' },
  viewer: { label: 'Viewer', color: 'text-slate-600', bgColor: 'bg-slate-50 border-slate-200' },
};

// ── Role Normalization ──────────────────────────────────────
//
// The NestJS API stamps canonical UPPERCASE role codes onto the JWT
// and the `/auth/me` user payload (SUPER_ADMIN, GRC_ADMIN, AUDITOR,
// CONTROL_OWNER, EXECUTIVE_VIEWER, COMPLIANCE_MANAGER) — see
// `apps/api/src/common/guards/roles.guard.ts`. The frontend's
// permission matrix and nav configs above were built against an
// older lowercase scheme (some of which don't even share the same
// word, e.g. GRC_ADMIN → tenant_admin). Without normalizing, every
// real (non-demo-fixture) login fails every lookup here and in
// `ROLE_DISPLAY`/the sidebar, silently collapsing to the most
// restrictive fallback for every role including admins.
const ROLE_ALIASES: Record<string, UserRole> = {
  SUPER_ADMIN: 'super_admin',
  GRC_ADMIN: 'tenant_admin',
  COMPLIANCE_MANAGER: 'compliance_manager',
  AUDITOR: 'auditor',
  CONTROL_OWNER: 'control_owner',
  EXECUTIVE_VIEWER: 'viewer',
};

/**
 * Maps any role string — legacy lowercase alias or canonical
 * UPPERCASE backend code — to the lowercase `UserRole` this module's
 * lookups are keyed on. Defaults to `'viewer'` (most restrictive)
 * for unrecognized input.
 */
export function normalizeRole(role: string | undefined | null): UserRole {
  if (!role) return 'viewer';
  if (role in ROLE_PERMISSIONS) return role as UserRole;
  return ROLE_ALIASES[role.toUpperCase()] ?? 'viewer';
}

// ── Pure Permission Check Functions ─────────────────────────

/**
 * Check if a given role has permission for a specific module and action.
 */
export function hasPermission(
  role: UserRole | string,
  module: string,
  action: PermissionAction
): boolean {
  const perms = ROLE_PERMISSIONS[normalizeRole(role)];
  if (!perms) return false;

  // Check module access
  if (perms.modules !== '*' && !perms.modules.includes(module)) {
    return false;
  }

  // Check action permission
  switch (action) {
    case 'edit':
      return perms.canEdit;
    case 'delete':
      return perms.canDelete;
    case 'approve':
      return perms.canApprove;
    case 'admin':
      return perms.canAdmin;
    default:
      return false;
  }
}

/**
 * Check if a role has access to a specific module (regardless of action).
 */
export function hasModuleAccess(role: UserRole | string, module: string): boolean {
  const perms = ROLE_PERMISSIONS[normalizeRole(role)];
  if (!perms) return false;
  return perms.modules === '*' || perms.modules.includes(module);
}

/**
 * Check if a role is considered read-only (no edit, delete, or approve).
 */
export function isReadOnlyRole(role: UserRole | string): boolean {
  const perms = ROLE_PERMISSIONS[normalizeRole(role)];
  if (!perms) return true;
  return !perms.canEdit && !perms.canDelete && !perms.canApprove;
}

// ── React Hook ──────────────────────────────────────────────

/**
 * Hook providing permission checks based on the current authenticated user's role.
 */
export function usePermission() {
  const user = useAuthStore((state) => state.user);
  const role = normalizeRole(user?.role);

  const permissions = useMemo(() => ROLE_PERMISSIONS[role] ?? ROLE_PERMISSIONS.viewer, [role]);

  const canEdit = permissions.canEdit;
  const canDelete = permissions.canDelete;
  const canApprove = permissions.canApprove;
  const canAdmin = permissions.canAdmin;
  const isReadOnly = !canEdit && !canDelete && !canApprove;

  const hasModule = useCallback(
    (module: string): boolean => {
      return permissions.modules === '*' || permissions.modules.includes(module);
    },
    [permissions]
  );

  const checkPermission = useCallback(
    (module: string, action: PermissionAction): boolean => {
      return hasPermission(role, module, action);
    },
    [role]
  );

  return {
    role,
    canEdit,
    canDelete,
    canApprove,
    canAdmin,
    isReadOnly,
    hasModule,
    checkPermission,
  };
}
