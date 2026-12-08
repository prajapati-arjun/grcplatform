-- Migration: add realtime CSPM scan opt-in to integrations
--
-- Context
-- ───────
-- Wave-A T8 — Near-real-time CSPM. Customer admins enable a fast-check
-- subset (HIGH/CRITICAL severity, single-API-call cost) on a per-
-- integration basis. A 1-minute cron picks up flagged integrations and
-- enqueues a fast scan. The 30-min full-scan cron is unchanged.
--
-- Cross-tenant safety
-- ───────────────────
-- The `integrations` table already enforces tenant_id RLS — adding two
-- new columns inherits that policy automatically. No new policy needed.
--
-- Idempotent: yes (ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS).

ALTER TABLE "integrations"
  ADD COLUMN IF NOT EXISTS "realtime_scan_enabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "integrations"
  ADD COLUMN IF NOT EXISTS "last_realtime_scan_at" TIMESTAMP(6);

-- Partial index: the cron only ever cares about flagged integrations,
-- so a partial index keeps it tiny even at high integration counts.
CREATE INDEX IF NOT EXISTS "integrations_realtime_scan_enabled_last_realtime_scan_at_idx"
  ON "integrations" ("realtime_scan_enabled", "last_realtime_scan_at")
  WHERE "realtime_scan_enabled" = true;

-- No new RLS policy needed; integrations table already has tenant_id RLS.
