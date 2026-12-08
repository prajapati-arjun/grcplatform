'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/auth-store';
import { normalizeRole } from '@/lib/permissions';
import type { LoginRequest, Tenant } from '@/types/api';

// ── useAuth Hook ─────────────────────────────────────────────

export function useAuth() {
  const router = useRouter();

  const {
    user,
    tenant,
    isAuthenticated,
    isLoading,
    error,
    availableTenants,
    pendingMfa,
    login: storeLogin,
    completeMfaLogin: storeCompleteMfaLogin,
    cancelMfaLogin: storeCancelMfaLogin,
    logout: storeLogout,
    switchTenant: storeSwitchTenant,
    refreshUser,
    clearError,
  } = useAuthStore();

  const login = useCallback(
    async (credentials: LoginRequest) => {
      // Returns 'mfa-required' when the user has MFA active. The login
      // page reads pendingMfa from the store after this resolves to
      // decide where to navigate. We deliberately DO NOT push '/' from
      // here in the MFA branch — the page does it explicitly so the
      // navigation order is testable.
      const outcome = await storeLogin(credentials);
      if (outcome === 'mfa-required') return outcome;
      router.push('/');
      return outcome;
    },
    [storeLogin, router]
  );

  const completeMfaLogin = useCallback(
    async (code: string) => {
      await storeCompleteMfaLogin(code);
      router.push('/');
    },
    [storeCompleteMfaLogin, router]
  );

  const cancelMfaLogin = useCallback(() => {
    storeCancelMfaLogin();
    router.push('/login');
  }, [storeCancelMfaLogin, router]);

  const logout = useCallback(async () => {
    await storeLogout();
    router.push('/login');
  }, [storeLogout, router]);

  const switchTenant = useCallback(
    async (tenantId: string) => {
      await storeSwitchTenant(tenantId);
      router.refresh();
    },
    [storeSwitchTenant, router]
  );

  const hasPermission = useCallback(
    (permission: string): boolean => {
      if (!user) return false;
      if (normalizeRole(user.role) === 'super_admin') return true;
      return user.permissions.includes(permission);
    },
    [user]
  );

  const hasRole = useCallback(
    (...roles: string[]): boolean => {
      if (!user) return false;
      return roles.includes(normalizeRole(user.role));
    },
    [user]
  );

  const isAdmin = useCallback((): boolean => {
    if (!user) return false;
    return ['super_admin', 'tenant_admin'].includes(normalizeRole(user.role));
  }, [user]);

  return {
    user,
    tenant,
    isAuthenticated,
    isLoading,
    error,
    availableTenants,
    pendingMfa,
    login,
    completeMfaLogin,
    cancelMfaLogin,
    logout,
    switchTenant,
    refreshUser,
    clearError,
    hasPermission,
    hasRole,
    isAdmin,
  };
}

// ── useRequireAuth Hook ──────────────────────────────────────

export function useRequireAuth(redirectTo = '/login') {
  const { isAuthenticated, isLoading } = useAuthStore();
  const router = useRouter();

  if (!isLoading && !isAuthenticated && typeof window !== 'undefined') {
    router.push(redirectTo);
  }

  return { isAuthenticated, isLoading };
}

// ── useTenant Hook ───────────────────────────────────────────

export function useTenant(): Tenant | null {
  return useAuthStore((state) => state.tenant);
}
