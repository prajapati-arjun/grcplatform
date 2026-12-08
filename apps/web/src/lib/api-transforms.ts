// ============================================================
// API Response Transformers
// Maps backend snake_case responses to frontend camelCase types
// ============================================================

import type { User, Tenant, AuthTokens, UserWithTenant } from '@/types/api';

// ── Backend Response Types (snake_case) ─────────────────────

interface BackendUser {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  tenant_id: string;
  activeTenantId?: string;
  tenant_ids?: string[];
  avatar_url?: string;
  last_login_at?: string;
  status?: string;
  preferences?: Record<string, unknown>;
}

interface BackendLoginResponse {
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    tokenType: string;
  };
  user: BackendUser;
}

interface BackendProfileResponse {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  avatar_url?: string;
  status: string;
  last_login_at?: string;
  tenants: Array<{
    tenant_id: string;
    tenantName: string;
    tenantSlug: string;
    role: string;
    roleName: string;
    isDefault: boolean;
  }>;
}

// ── Transform Functions ─────────────────────────────────────

/**
 * Transform backend user object to frontend User type.
 * Fills in defaults for fields not returned by the backend.
 */
export function transformUser(backendUser: BackendUser): User {
  return {
    id: backendUser.id,
    tenantId: backendUser.tenant_id ?? backendUser.activeTenantId ?? '',
    email: backendUser.email,
    firstName: backendUser.first_name,
    lastName: backendUser.last_name,
    fullName: `${backendUser.first_name} ${backendUser.last_name}`.trim(),
    avatar: backendUser.avatar_url ?? undefined,
    role: mapRole(backendUser.role),
    isActive: backendUser.status ? backendUser.status === 'ACTIVE' : true,
    lastLoginAt: backendUser.last_login_at ?? undefined,
    mfaEnabled: false,
    departments: [],
    permissions: getPermissionsForRole(backendUser.role),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Transform backend login response to frontend LoginResponse format.
 */
export function transformLoginResponse(
  backendResponse: BackendLoginResponse,
): { user: UserWithTenant; tokens: AuthTokens } {
  const user = transformUser(backendResponse.user);
  const tenant = createDefaultTenant(
    backendResponse.user.tenant_id ?? backendResponse.user.activeTenantId ?? '',
  );

  return {
    user: { ...user, tenant } as UserWithTenant,
    tokens: {
      accessToken: backendResponse.tokens.accessToken,
      refreshToken: backendResponse.tokens.refreshToken,
      expiresIn: backendResponse.tokens.expiresIn,
    },
  };
}

/**
 * Transform backend profile response to frontend User type.
 */
export function transformProfile(profile: BackendProfileResponse): User {
  const defaultTenant = profile.tenants?.find((t) => t.isDefault) ?? profile.tenants?.[0];

  return {
    id: profile.id,
    tenantId: defaultTenant?.tenant_id ?? '',
    email: profile.email,
    firstName: profile.first_name,
    lastName: profile.last_name,
    fullName: `${profile.first_name} ${profile.last_name}`.trim(),
    avatar: profile.avatar_url ?? undefined,
    role: mapRole(defaultTenant?.role ?? 'VIEWER'),
    isActive: profile.status === 'ACTIVE',
    lastLoginAt: profile.last_login_at ?? undefined,
    mfaEnabled: false,
    departments: [],
    permissions: getPermissionsForRole(defaultTenant?.role ?? 'VIEWER'),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Transform backend profile tenants to frontend Tenant array.
 */
export function transformProfileTenants(
  profile: BackendProfileResponse,
): Tenant[] {
  return (profile.tenants ?? []).map((t) => ({
    id: t.tenant_id,
    name: t.tenantName,
    slug: t.tenantSlug,
    plan: 'professional' as const,
    isActive: true,
    settings: {
      mfaRequired: false,
      ssoEnabled: false,
      allowedDomains: [],
      sessionTimeoutMinutes: 30,
      dataRetentionDays: 365,
      timezone: 'UTC',
      dateFormat: 'YYYY-MM-DD',
      notifications: { email: true, slack: false, webhook: false },
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));
}

// ── Helpers ─────────────────────────────────────────────────

/**
 * Map backend role codes to frontend UserRole type.
 */
function mapRole(role: string): User['role'] {
  const roleMap: Record<string, User['role']> = {
    SUPER_ADMIN: 'super_admin',
    TENANT_ADMIN: 'tenant_admin',
    GRC_ADMIN: 'tenant_admin',
    COMPLIANCE_MANAGER: 'compliance_manager',
    AUDITOR: 'auditor',
    CONTROL_OWNER: 'control_owner',
    EXECUTIVE_VIEWER: 'viewer',
    VIEWER: 'viewer',
    // Lowercase passthrough
    super_admin: 'super_admin',
    tenant_admin: 'tenant_admin',
    grc_admin: 'tenant_admin',
    compliance_manager: 'compliance_manager',
    auditor: 'auditor',
    control_owner: 'control_owner',
    executive_viewer: 'viewer',
    viewer: 'viewer',
  };
  return roleMap[role] ?? 'viewer';
}

/**
 * Generate default permissions based on role.
 */
function getPermissionsForRole(role: string): string[] {
  const upperRole = role.toUpperCase();

  const base = ['dashboard:read', 'profile:read', 'profile:write'];

  switch (upperRole) {
    case 'SUPER_ADMIN':
    case 'TENANT_ADMIN':
      return [
        ...base,
        'controls:read', 'controls:write', 'controls:delete',
        'risks:read', 'risks:write', 'risks:delete',
        'evidence:read', 'evidence:write', 'evidence:review',
        'audits:read', 'audits:write', 'audits:delete',
        'frameworks:read', 'frameworks:write',
        'vendors:read', 'vendors:write',
        'users:read', 'users:write', 'users:invite',
        'settings:read', 'settings:write',
        'reports:read', 'reports:generate',
        'exceptions:read', 'exceptions:write', 'exceptions:approve',
      ];
    case 'COMPLIANCE_MANAGER':
      return [
        ...base,
        'controls:read', 'controls:write',
        'risks:read', 'risks:write',
        'evidence:read', 'evidence:write', 'evidence:review',
        'audits:read', 'audits:write',
        'frameworks:read',
        'vendors:read', 'vendors:write',
        'reports:read', 'reports:generate',
        'exceptions:read', 'exceptions:write',
      ];
    case 'AUDITOR':
      return [
        ...base,
        'controls:read',
        'risks:read',
        'evidence:read', 'evidence:write', 'evidence:review',
        'audits:read', 'audits:write',
        'frameworks:read',
        'reports:read',
      ];
    case 'CONTROL_OWNER':
      return [
        ...base,
        'controls:read', 'controls:write',
        'risks:read',
        'evidence:read', 'evidence:write',
        'frameworks:read',
      ];
    default:
      return [...base, 'controls:read', 'risks:read', 'evidence:read', 'frameworks:read'];
  }
}

/**
 * Create a minimal Tenant object when full tenant data isn't available.
 */
function createDefaultTenant(tenantId: string): Tenant {
  return {
    id: tenantId,
    name: 'Organization',
    slug: 'org',
    plan: 'professional',
    isActive: true,
    settings: {
      mfaRequired: false,
      ssoEnabled: false,
      allowedDomains: [],
      sessionTimeoutMinutes: 30,
      dataRetentionDays: 365,
      timezone: 'UTC',
      dateFormat: 'YYYY-MM-DD',
      notifications: { email: true, slack: false, webhook: false },
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
