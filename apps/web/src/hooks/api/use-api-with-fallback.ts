// ============================================================
// Environment-Aware Data Fetching with Static Fallback
// ============================================================
//
// Wraps TanStack Query's useQuery so the frontend works both
// with a live backend and in "demo mode" (static data from
// live-data.ts). The fallback is STRICTLY gated — it only
// activates when:
//
//   1. NEXT_PUBLIC_ENABLE_DEMO_FALLBACK === 'true', OR
//   2. the hostname is a known demo/dev host (localhost, *.demo.*,
//      vercel preview URLs)
//
// In production (real tenants, real customer data), API network
// errors MUST surface as real errors so error boundaries can show
// a retry UI. Silently substituting static `@/data/live-data`
// content for a real customer would be a catastrophic trust
// failure — they'd see fake "Acme Corp" evidence rendered as if
// it were their own.

import { useQuery, type UseQueryOptions, type QueryKey } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';

// ── Demo-mode eligibility ────────────────────────────────────
//
// Evaluated once per module load. SSR returns false (no window),
// which is the safe default for server-rendered pages.
function evaluateDemoEligibility(): boolean {
  // Explicit opt-in always wins. Set in Vercel env for demo deploys.
  if (process.env.NEXT_PUBLIC_ENABLE_DEMO_FALLBACK === 'true') {
    return true;
  }
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  // Local dev + known demo hosts. Keep this list conservative — any
  // hostname that could be a real customer must NOT appear here.
  if (host === 'localhost' || host === '127.0.0.1') return true;
  if (host.endsWith('.demo.secureline.in')) return true;
  if (host.endsWith('.vercel.app')) return true; // preview deploys
  return false;
}

const DEMO_FALLBACK_ELIGIBLE = evaluateDemoEligibility();

// ── Demo mode singleton state ────────────────────────────────
let _isDemoMode = false;
const _listeners = new Set<() => void>();

export function getIsDemoMode(): boolean {
  return _isDemoMode;
}

/**
 * Returns `true` when this build is allowed to fall back to static
 * demo data on API failure. False on production customer hosts —
 * there, network errors propagate normally so the UI can show a
 * retry state instead of silently showing fake data.
 */
export function isDemoFallbackEligible(): boolean {
  return DEMO_FALLBACK_ELIGIBLE;
}

function setDemoMode(value: boolean): void {
  if (_isDemoMode !== value) {
    _isDemoMode = value;
    _listeners.forEach((fn) => fn());
  }
}

/**
 * Subscribe to demo-mode changes (for banner components).
 * Returns an unsubscribe function.
 */
export function subscribeDemoMode(listener: () => void): () => void {
  _listeners.add(listener);
  return () => {
    _listeners.delete(listener);
  };
}

// ── Network error detection ──────────────────────────────────

function isNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  // Our apiClient normalizes errors with `code` and `statusCode`
  const err = error as Record<string, unknown>;

  if (err.code === 'NETWORK_ERROR' || err.code === 'ERR_NETWORK') return true;
  if (err.statusCode === 0) return true;

  // Axios raw errors
  if (err.code === 'ECONNREFUSED' || err.code === 'ECONNABORTED') return true;

  // Native fetch / TypeError: Failed to fetch
  if (err instanceof TypeError && /fetch|network/i.test(err.message)) return true;

  return false;
}

// ── Hook ─────────────────────────────────────────────────────

interface UseApiWithFallbackOptions<TData, TQueryKey extends QueryKey>
  extends Omit<UseQueryOptions<TData, Error, TData, TQueryKey>, 'queryKey' | 'queryFn'> {
  queryKey: TQueryKey;
  queryFn: () => Promise<TData>;
  fallbackData: TData;
}

/**
 * Drop-in replacement for `useQuery` that falls back to static
 * data when the backend is unreachable.
 *
 * ```ts
 * const { data, isDemoMode } = useApiWithFallback({
 *   queryKey: queryKeys.dashboard.stats(),
 *   queryFn: () => api.get<DashboardMetrics>('/dashboard').then(r => r.data),
 *   fallbackData: DASHBOARD_METRICS,
 * });
 * ```
 */
export function useApiWithFallback<TData, TQueryKey extends QueryKey>({
  queryKey,
  queryFn,
  fallbackData,
  ...options
}: UseApiWithFallbackOptions<TData, TQueryKey>) {
  const usedFallback = useRef(false);

  const wrappedQueryFn = useCallback(async (): Promise<TData> => {
    try {
      const result = await queryFn();
      // API succeeded — we are NOT in demo mode
      setDemoMode(false);
      usedFallback.current = false;
      return result;
    } catch (error) {
      // CRITICAL: only fall back on network errors AND only on eligible
      // hosts (localhost, demo subdomains, vercel previews, or when
      // NEXT_PUBLIC_ENABLE_DEMO_FALLBACK=true). Real customers on
      // production must see real errors so their dashboard doesn't
      // silently render synthetic demo content.
      if (DEMO_FALLBACK_ELIGIBLE && isNetworkError(error)) {
        setDemoMode(true);
        usedFallback.current = true;
        return fallbackData;
      }
      // All other errors (including network errors in production)
      // propagate normally so React Query / error boundaries can
      // surface a retry state.
      throw error;
    }
  }, [queryFn, fallbackData]);

  const query = useQuery<TData, Error, TData, TQueryKey>({
    queryKey,
    queryFn: wrappedQueryFn,
    ...options,
  } as UseQueryOptions<TData, Error, TData, TQueryKey>);

  return {
    ...query,
    isDemoMode: usedFallback.current,
  };
}

// ── React hook for reading demo mode reactively ──────────────

import { useSyncExternalStore } from 'react';

/**
 * Returns `true` when the frontend is operating on static
 * fallback data because the backend API is unreachable.
 *
 * Use this in a banner or toast component:
 * ```tsx
 * const isDemoMode = useDemoMode();
 * if (isDemoMode) return <Banner>Running in demo mode</Banner>;
 * ```
 */
export function useDemoMode(): boolean {
  return useSyncExternalStore(subscribeDemoMode, getIsDemoMode, () => false);
}
