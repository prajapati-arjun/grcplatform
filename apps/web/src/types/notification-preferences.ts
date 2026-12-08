// ============================================================
// Notification Preferences — Shared Types
// ============================================================
//
// Backend contract:
//   apps/api/src/modules/notifications/user-preferences.controller.ts
//   apps/api/src/modules/notifications/dto/update-preferences.dto.ts
//
// Shape mirrors the NestJS DTOs exactly so we can round-trip
// payloads without translation. The PUT endpoint is a bulk replace
// (delete-all-then-createMany) so writes always send the full set.

export const NOTIFICATION_CHANNELS = ['in_app', 'email', 'slack'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/**
 * Catalogue entry for an event the user can subscribe to. Returned
 * by GET /v1/notifications/event-catalogue. `defaultChannels` is the
 * tenant-aware fallback applied when the user has no explicit row.
 */
export interface NotificationEventCatalogueEntry {
  eventKey: string;
  defaultChannels: NotificationChannel[];
}

/**
 * A single event row from GET /v1/notifications/preferences. The
 * backend returns one entry per event in the catalogue, with
 * `channels` reflecting the user's override (or the tenant-default
 * fallback if no override exists). `isEnabled` is a master switch
 * for the entire event — when false, only `in_app` is delivered.
 */
export interface NotificationPreference {
  eventKey: string;
  channels: NotificationChannel[];
  isEnabled: boolean;
}

/**
 * Single item in the PUT body. Matches `NotificationPreferenceItemDto`.
 */
export interface NotificationPreferenceItem {
  eventKey: string;
  channels: NotificationChannel[];
  isEnabled: boolean;
}

/**
 * Full PUT body shape — `{ preferences: [...] }`.
 */
export interface UpdatePreferencesBody {
  preferences: NotificationPreferenceItem[];
}
