'use client';

// ============================================================
// Notification Preferences Page — /settings/notifications
// ============================================================
//
// Per-user × per-event × per-channel toggle grid backed by
//   GET  /v1/notifications/event-catalogue
//   GET  /v1/notifications/preferences
//   PUT  /v1/notifications/preferences        (bulk replace)
//
// Each cell is a single (event, channel) checkbox. Toggling a cell
// recomputes the full preferences array and PUTs it — the backend
// performs a delete-all-then-createMany, so partial updates aren't
// possible. We rely on TanStack Query's invalidation to reconcile
// the cache with the server response (no optimistic UI yet).
//
// Out of scope (deferred for EOD):
//   - Optimistic updates with revert on failure
//   - "Inheriting tenant default" badge on the toggle
//   - Per-event master enable/disable column
//   - Animations / styled switch component

import React, { useEffect, useMemo } from 'react';
import { AlertCircle, Bell, Loader2 } from 'lucide-react';
import { useUIStore } from '@/stores/ui-store';
import {
  useNotificationEventCatalogue,
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from '@/hooks/api/use-notification-preferences';
import {
  NOTIFICATION_CHANNELS,
  type NotificationChannel,
  type NotificationPreference,
  type NotificationPreferenceItem,
} from '@/types/notification-preferences';

// ── Channel labels ───────────────────────────────────────────

const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  in_app: 'In-app',
  email: 'Email',
  slack: 'Slack',
};

// ── Event display helpers ────────────────────────────────────
//
// The catalogue keys are dot-namespaced (e.g. `finding.created.high`).
// The backend doesn't ship a label, so we humanize them locally.

function humanizeEventKey(eventKey: string): string {
  return eventKey
    .split('.')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' · ');
}

function categoryFromKey(eventKey: string): string {
  return eventKey.split('.')[0] ?? 'other';
}

// ── Build a preference map keyed by eventKey ─────────────────

function indexPreferences(
  prefs: NotificationPreference[] | undefined,
): Map<string, NotificationPreference> {
  const map = new Map<string, NotificationPreference>();
  if (!prefs) return map;
  for (const p of prefs) map.set(p.eventKey, p);
  return map;
}

// ── Page ─────────────────────────────────────────────────────

export default function NotificationPreferencesPage() {
  const { setBreadcrumbs } = useUIStore();

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Settings', href: '/settings' },
      { label: 'Notifications', href: '/settings/notifications' },
    ]);
  }, [setBreadcrumbs]);

  const catalogueQ = useNotificationEventCatalogue();
  const prefsQ = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();

  const isLoading = catalogueQ.isLoading || prefsQ.isLoading;
  const error = catalogueQ.error ?? prefsQ.error;

  // Index preferences by eventKey for O(1) cell lookup.
  const prefsByEvent = useMemo(
    () => indexPreferences(prefsQ.data),
    [prefsQ.data],
  );

  // ── Toggle handler ─────────────────────────────────────────
  //
  // Computes the *full* preference list (one row per catalogue
  // event, falling back to the catalogue default for events the
  // user has never touched), flips one (event, channel) bit on
  // the target row, and PUTs the result. The backend wipes and
  // recreates, so we must always send the complete set.

  const handleToggle = (
    eventKey: string,
    channel: NotificationChannel,
    nextChecked: boolean,
  ) => {
    const catalogue = catalogueQ.data ?? [];
    const items: NotificationPreferenceItem[] = catalogue.map((entry) => {
      const existing = prefsByEvent.get(entry.eventKey);
      const baseChannels = existing
        ? existing.channels
        : entry.defaultChannels;
      const isEnabled = existing?.isEnabled ?? true;

      if (entry.eventKey !== eventKey) {
        return {
          eventKey: entry.eventKey,
          channels: [...baseChannels],
          isEnabled,
        };
      }

      // Target row — flip the channel.
      const set = new Set<NotificationChannel>(baseChannels);
      if (nextChecked) {
        set.add(channel);
      } else {
        set.delete(channel);
      }
      // Preserve a stable ordering matching NOTIFICATION_CHANNELS so
      // the round-tripped payload is deterministic.
      const channels = NOTIFICATION_CHANNELS.filter((c) => set.has(c));
      return {
        eventKey: entry.eventKey,
        channels,
        isEnabled,
      };
    });

    update.mutate(items);
  };

  return (
    <div className="page-section space-y-5 max-w-[900px]">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="heading-1">Notification Preferences</h1>
          <p className="text-sm text-slate-500 mt-1 flex items-center gap-2">
            <Bell className="w-3.5 h-3.5" />
            Choose which channels deliver each event for your account.
            {update.isPending && (
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Saving…
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Error banners — match the existing settings page pattern. */}
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium">Couldn&apos;t load notification preferences.</p>
            <p className="text-xs text-red-600 mt-0.5">
              {(error as Error)?.message ?? 'Unknown error'}. Refresh the page to retry.
            </p>
          </div>
        </div>
      )}
      {update.error && !update.isPending && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium">Save failed.</p>
            <p className="text-xs text-red-600 mt-0.5">
              {(update.error as Error)?.message ?? 'Unknown error'}. Try toggling again.
            </p>
          </div>
        </div>
      )}

      <div className="card p-5">
        {isLoading ? (
          <div className="flex items-center gap-2 py-12 justify-center text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading preferences…
          </div>
        ) : (
          <NotificationPreferencesTable
            catalogue={catalogueQ.data ?? []}
            prefsByEvent={prefsByEvent}
            disabled={update.isPending}
            onToggle={handleToggle}
          />
        )}
      </div>
    </div>
  );
}

// ── Table component ──────────────────────────────────────────
//
// Kept inline because it's only used here and is small. If a second
// surface needs it later, factor into `components/settings/`.

interface TableProps {
  catalogue: { eventKey: string; defaultChannels: NotificationChannel[] }[];
  prefsByEvent: Map<string, NotificationPreference>;
  disabled: boolean;
  onToggle: (
    eventKey: string,
    channel: NotificationChannel,
    nextChecked: boolean,
  ) => void;
}

function NotificationPreferencesTable({
  catalogue,
  prefsByEvent,
  disabled,
  onToggle,
}: TableProps) {
  if (catalogue.length === 0) {
    return (
      <div className="text-sm text-slate-500 text-center py-8">
        No notifiable events are configured for this tenant.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th className="text-left font-medium text-slate-600 py-2 pr-4">
              Event
            </th>
            <th className="text-left font-medium text-slate-600 py-2 pr-4 hidden sm:table-cell">
              Category
            </th>
            {NOTIFICATION_CHANNELS.map((channel) => (
              <th
                key={channel}
                className="text-center font-medium text-slate-600 py-2 px-3 w-24"
              >
                {CHANNEL_LABELS[channel]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {catalogue.map((entry) => {
            const existing = prefsByEvent.get(entry.eventKey);
            // When the user has no override, render against the
            // tenant default. The cell still toggles correctly —
            // the handler builds a full payload that captures this
            // implicit fallback.
            const channels = existing?.channels ?? entry.defaultChannels;
            const channelSet = new Set<NotificationChannel>(channels);

            return (
              <tr
                key={entry.eventKey}
                className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60"
              >
                <td className="py-2.5 pr-4">
                  <div className="font-medium text-slate-800">
                    {humanizeEventKey(entry.eventKey)}
                  </div>
                  <div className="text-xs text-slate-400 font-mono">
                    {entry.eventKey}
                  </div>
                </td>
                <td className="py-2.5 pr-4 hidden sm:table-cell">
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 capitalize">
                    {categoryFromKey(entry.eventKey)}
                  </span>
                </td>
                {NOTIFICATION_CHANNELS.map((channel) => {
                  const checked = channelSet.has(channel);
                  return (
                    <td
                      key={channel}
                      className="py-2.5 px-3 text-center"
                    >
                      <input
                        type="checkbox"
                        aria-label={`${CHANNEL_LABELS[channel]} notifications for ${entry.eventKey}`}
                        checked={checked}
                        disabled={disabled}
                        onChange={(e) =>
                          onToggle(entry.eventKey, channel, e.target.checked)
                        }
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
