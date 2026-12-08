'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { User, Tenant, AuthTokens, LoginRequest, LoginResponse } from '@/types/api';
import { api, tokenStorage } from '@/lib/api-client';

// ── Types ────────────────────────────────────────────────────

interface AuthState {
  user: User | null;
  tenant: Tenant | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  availableTenants: Tenant[];
  /**
   * Set when the password step of login succeeded but the user has
   * MFA enabled. The /login page redirects to the MFA-challenge page
   * which calls completeMfaLogin(code) to exchange this token + the
   * 6-digit TOTP code for a real access/refresh pair.
   *
   * Cleared on completeMfaLogin success, on cancelMfaLogin(), and
   * on any new login() call.
   */
  pendingMfa: {
    mfaToken: string;
    expiresAt: number; // ms epoch — UI shows "expires in N min"
    email: string;     // for display: "Enter the code for foo@bar.com"
  } | null;
}

/**
 * The /auth/login response when the user has MFA active. The store's
 * login() method detects this branch and stashes pendingMfa instead
 * of completing the session.
 */
type LoginEnvelope =
  | { mfaRequired: true; mfaToken: string; expiresIn: number }
  | LoginResponse;

interface AuthActions {
  /**
   * Returns 'session' on a normal login or 'mfa-required' when the
   * user must complete the second factor. The UI uses the return value
   * to decide whether to redirect to the dashboard or to /mfa-challenge.
   */
  login: (credentials: LoginRequest) => Promise<'session' | 'mfa-required'>;
  /** Step 2 of MFA login. Throws on bad code (caller shows the error). */
  completeMfaLogin: (code: string) => Promise<void>;
  cancelMfaLogin: () => void;
  /**
   * Consume a signup email-verification token and hydrate the session.
   * Backend returns the same envelope shape as /auth/login on success;
   * we set tokens + user state so the user lands in the dashboard
   * already authenticated. Throws on invalid / expired tokens — the
   * /verify-email page renders the error and lets the user retry.
   */
  completeSignupVerification: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  switchTenant: (tenantId: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  clearError: () => void;
  setUser: (user: User) => void;
  setTenant: (tenant: Tenant) => void;
  setAvailableTenants: (tenants: Tenant[]) => void;
}

type AuthStore = AuthState & AuthActions;

// ── Store ────────────────────────────────────────────────────

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      // State
      user: null,
      tenant: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
      availableTenants: [],
      pendingMfa: null,

      // Actions
      login: async (credentials: LoginRequest) => {
        // New attempt clears any stale MFA challenge from a prior partial login.
        set({ isLoading: true, error: null, pendingMfa: null });
        try {
          // Production login. Posts to /auth/login which verifies the bcrypt
          // hash and either (a) mints JWT + refresh pair OR (b) returns an
          // MFA-challenge envelope when user.mfa_enabled_at is set.
          const normalizedEmail = credentials.email.trim().toLowerCase();
          const response = await api.post<{ data: LoginEnvelope }>(
            '/auth/login',
            { email: normalizedEmail, password: credentials.password },
          );
          const data = response.data.data;

          // Branch A — user has MFA enabled. Stash mfaToken + email and
          // signal the caller to redirect to the challenge page.
          if ('mfaRequired' in data && data.mfaRequired) {
            set({
              isLoading: false,
              error: null,
              pendingMfa: {
                mfaToken: data.mfaToken,
                expiresAt: Date.now() + data.expiresIn * 1000,
                email: normalizedEmail,
              },
            });
            return 'mfa-required';
          }

          // Branch B — normal login (no MFA). Store tokens + user as before.
          const session = data as LoginResponse;
          tokenStorage.setTokens(session.tokens);
          set({
            user: session.user,
            tenant: session.user.tenant,
            isAuthenticated: true,
            isLoading: false,
            error: null,
            pendingMfa: null,
          });
          return 'session';
        } catch (error: unknown) {
          // The axios interceptor in api-client.ts normalizes every
          // failure into an ApiError — { message, code, statusCode,
          // details } — before rejecting, so we work off that shape
          // instead of the raw AxiosError.
          const apiErr = error as {
            message?: string;
            code?: string;
            statusCode?: number;
          };
          let message = apiErr.message ?? 'Login failed. Please check your credentials.';
          if (apiErr.code === 'NETWORK_ERROR' || apiErr.statusCode === 0) {
            message = 'Unable to connect. Please try again.';
          } else if (apiErr.statusCode === 404) {
            message =
              'No account found for that email. Please check your email address.';
          } else if (apiErr.statusCode === 423 || apiErr.code === 'account_locked') {
            message =
              'Account temporarily locked. Please try again later or contact support.';
          } else if (apiErr.statusCode === 401 || apiErr.code === 'invalid_credentials') {
            message = 'Invalid email or password.';
          }
          set({ isLoading: false, error: message, isAuthenticated: false });
          throw error;
        }
      },

      completeMfaLogin: async (code: string) => {
        const pending = get().pendingMfa;
        if (!pending) {
          throw new Error('No MFA challenge in progress. Sign in again.');
        }
        if (Date.now() > pending.expiresAt) {
          // Don't try to use an expired token; force a fresh login.
          set({
            pendingMfa: null,
            error: 'Your verification window expired. Please sign in again.',
          });
          throw new Error('MFA challenge expired');
        }

        set({ isLoading: true, error: null });
        try {
          const response = await api.post<{ data: LoginResponse }>(
            '/auth/mfa/login',
            { mfaToken: pending.mfaToken, code: code.replace(/\s+/g, '') },
          );
          const { user, tokens } = response.data.data;
          tokenStorage.setTokens(tokens);
          set({
            user,
            tenant: user.tenant,
            isAuthenticated: true,
            isLoading: false,
            error: null,
            pendingMfa: null,
          });
        } catch (error: unknown) {
          const apiErr = error as {
            message?: string;
            code?: string;
            statusCode?: number;
          };
          let message = apiErr.message ?? 'Verification failed.';
          if (apiErr.code === 'mfa_challenge_invalid' || apiErr.statusCode === 401) {
            message = 'Invalid or expired code. Try again or use a recovery code.';
          }
          set({ isLoading: false, error: message });
          throw error;
        }
      },

      cancelMfaLogin: () => {
        set({ pendingMfa: null, error: null });
      },

      completeSignupVerification: async (token: string) => {
        set({ isLoading: true, error: null });
        try {
          const response = await api.post<{ data: LoginResponse }>(
            '/auth/verify-email',
            { token },
          );
          const { user, tokens } = response.data.data;
          tokenStorage.setTokens(tokens);
          set({
            user,
            tenant: user.tenant,
            isAuthenticated: true,
            isLoading: false,
            error: null,
            pendingMfa: null,
          });
        } catch (error: unknown) {
          const apiErr = error as {
            message?: string;
            code?: string;
            statusCode?: number;
          };
          let message = apiErr.message ?? 'Verification failed.';
          if (apiErr.code === 'token_expired') {
            message = 'This verification link has expired. Please request a new one.';
          } else if (apiErr.code === 'token_consumed') {
            message = 'This link has already been used. Sign in to continue.';
          } else if (apiErr.code === 'token_invalid') {
            message = 'This verification link is not valid.';
          }
          set({ isLoading: false, error: message, isAuthenticated: false });
          throw error;
        }
      },

      logout: async () => {
        set({ isLoading: true });
        try {
          // The backend invalidates the refresh token server-side so it
          // cannot be replayed. We must send it in the body — the
          // AuthController.logout() expects `{ refreshToken }`.
          const refreshToken = tokenStorage.getRefreshToken();
          await api.post('/auth/logout', { refreshToken });
        } catch {
          // Ignore logout errors — clear state anyway
        } finally {
          tokenStorage.clearTokens();
          set({
            user: null,
            tenant: null,
            isAuthenticated: false,
            isLoading: false,
            error: null,
            availableTenants: [],
            pendingMfa: null,
          });
        }
      },

      switchTenant: async (tenantId: string) => {
        set({ isLoading: true, error: null });
        try {
          const response = await api.post<{ data: { tokens: AuthTokens; tenant: Tenant } }>(
            '/auth/switch-tenant',
            { tenantId }
          );
          const { tokens, tenant } = response.data.data;

          tokenStorage.setTokens(tokens);
          set({ tenant, isLoading: false });

          // Refresh user data for new tenant context
          await get().refreshUser();
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : 'Failed to switch tenant.';
          set({ isLoading: false, error: message });
          throw error;
        }
      },

      refreshUser: async () => {
        try {
          const response = await api.get<{ data: User }>('/auth/me');
          set({ user: response.data.data });
        } catch {
          // If refresh fails, user stays as-is
        }
      },

      clearError: () => set({ error: null }),

      setUser: (user: User) => set({ user }),
      setTenant: (tenant: Tenant) => set({ tenant }),
      setAvailableTenants: (tenants: Tenant[]) => set({ availableTenants: tenants }),
    }),
    {
      name: 'grc-auth',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        tenant: state.tenant,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
