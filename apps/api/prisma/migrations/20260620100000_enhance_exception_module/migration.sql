-- Migration: 20260620100000_enhance_exception_module
-- Adds enterprise-grade Exception Management fields:
--   soft delete, archive, metadata JSON, extended lifecycle
--   states and types, rejection/closure reasons, renewal date.
-- Does NOT add new FK references to other entity tables to avoid
-- cross-module coupling; cross-module IDs are stored in metadata.

-- ─────────────────────────────────────────────────────────────
-- 1. Expand exception_type enum
-- ─────────────────────────────────────────────────────────────

ALTER TYPE "exception_type" ADD VALUE IF NOT EXISTS 'COMPLIANCE';
ALTER TYPE "exception_type" ADD VALUE IF NOT EXISTS 'RISK_ACCEPTANCE';
ALTER TYPE "exception_type" ADD VALUE IF NOT EXISTS 'AUDIT_FINDING';
ALTER TYPE "exception_type" ADD VALUE IF NOT EXISTS 'VENDOR';
ALTER TYPE "exception_type" ADD VALUE IF NOT EXISTS 'TEMPORARY_WAIVER';
ALTER TYPE "exception_type" ADD VALUE IF NOT EXISTS 'SECURITY';
ALTER TYPE "exception_type" ADD VALUE IF NOT EXISTS 'OPERATIONAL';
ALTER TYPE "exception_type" ADD VALUE IF NOT EXISTS 'CUSTOM';

-- ─────────────────────────────────────────────────────────────
-- 2. Expand exception_status enum
-- ─────────────────────────────────────────────────────────────

ALTER TYPE "exception_status" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TYPE "exception_status" ADD VALUE IF NOT EXISTS 'SUBMITTED';
ALTER TYPE "exception_status" ADD VALUE IF NOT EXISTS 'PENDING_APPROVAL';
ALTER TYPE "exception_status" ADD VALUE IF NOT EXISTS 'ACTIVE';
ALTER TYPE "exception_status" ADD VALUE IF NOT EXISTS 'RENEWAL_REQUESTED';
ALTER TYPE "exception_status" ADD VALUE IF NOT EXISTS 'RENEWED';
ALTER TYPE "exception_status" ADD VALUE IF NOT EXISTS 'CLOSED';
ALTER TYPE "exception_status" ADD VALUE IF NOT EXISTS 'ARCHIVED';

-- ─────────────────────────────────────────────────────────────
-- 3. New columns on exceptions table
-- ─────────────────────────────────────────────────────────────

ALTER TABLE "exceptions"
  ADD COLUMN IF NOT EXISTS "deleted_at"       TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "archived_at"      TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "rejection_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "closure_reason"   TEXT,
  ADD COLUMN IF NOT EXISTS "renewal_date"     TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "metadata"         JSONB NOT NULL DEFAULT '{}';

-- ─────────────────────────────────────────────────────────────
-- 4. Performance indexes
-- ─────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS "exceptions_tenant_status_idx"
  ON "exceptions" ("tenant_id", "status")
  WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "exceptions_tenant_valid_until_idx"
  ON "exceptions" ("tenant_id", "valid_until")
  WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "exceptions_tenant_type_idx"
  ON "exceptions" ("tenant_id", "exception_type")
  WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "exceptions_metadata_gin_idx"
  ON "exceptions" USING GIN ("metadata");
