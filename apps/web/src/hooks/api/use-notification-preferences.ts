// ============================================================
// Notification Preferences — TanStack Query hooks
// ============================================================
//
// Backend contract:
//   GET  /v1/notifications/event-catalogue
//   GET  /v1/notifications/preferences
//   PUT  /v1/notifications/preferences         (bulk replace)
//
// The backend wraps responses with `{ success, data, ... }` via the
// global TransformInterceptor, so we unwrap into the inner array.
// PUT is a delete-all-then-createMany — every save must include the
// full preference set.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import type {
  NotificationEventCatalogueEntry,
  NotificationPreference,
  NotificationPreferenceItem,
  UpdatePreferencesBody,
} from '@/types/notification-preferences';

// ── Helpers ──────────────────────────────────────────────────

function unwrap<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && 'data' in (raw as object)) {
    const inner = (raw as { data: unknown }).data;
    if (inner !== undefined) return inner as T;
  }
  return raw as T;
}

// ── Event catalogue ──────────────────────────────────────────

/**
 * Fetches the static (tenant-aware) catalogue of notifiable events.
 * Used to render the rows of the preferences table.
 */
export function useNotificationEventCatalogue() {
  return useQuery({
    queryKey: queryKeys.notifications.eventCatalogue(),
    queryFn: async () => {
      const { data } = await api.get<unknown>(
        '/notifications/event-catalogue',
      );
      return unwrap<NotificationEventCatalogueEntry[]>(data);
    },
    staleTime: 5 * 60 * 1000,
  });
}

// ── User preferences (GET) ───────────────────────────────────

/**
 * Fetches the current user's per-event channel preferences.
 * The backend always returns one row per event in the catalogue —
 * either the user's override or the tenant-default fallback.
 */
export function useNotificationPreferences() {
  return useQuery({
    queryKey: queryKeys.notifications.preferences(),
    queryFn: async () => {
      const { data } = await api.get<unknown>('/notifications/preferences');
      return unwrap<NotificationPreference[]>(data);
    },
  });
}

// ── User preferences (PUT) ───────────────────────────────────

/**
 * Bulk-replace the current user's preferences. Callers must send the
 * full preference set — the backend deletes everything and rewrites.
 *
 * On success we invalidate the preferences query so the UI re-renders
 * with the canonical server state. (Optimistic updates are explicitly
 * out of scope for the EOD slice — see the page-level TODOs.)
 */
export function useUpdateNotificationPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (preferences: NotificationPreferenceItem[]) => {
      const body: UpdatePreferencesBody = { preferences };
      const { data } = await api.put<unknown>(
        '/notifications/preferences',
        body,
      );
      return unwrap<NotificationPreference[]>(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: queryKeys.notifications.preferences(),
      });
    },
  });
}
