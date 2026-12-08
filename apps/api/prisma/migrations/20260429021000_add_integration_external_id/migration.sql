-- Migration: add external_id to integrations
--
-- Context: auto-generated AWS external ID for connect wizard trust policy setup
-- Idempotent: yes (uses IF NOT EXISTS guards)

ALTER TABLE "integrations"
  ADD COLUMN IF NOT EXISTS "external_id" TEXT;
