-- Migration: 20260620000000_enhance_risk_module
-- Adds enterprise-grade Risk Management fields:
--   priority, tags, review_date, target scores, reviewer/approver,
--   risk_statement, business_impact, subcategory, department,
--   treatment_strategy, approved_at, archived_at
-- Expands risk_status enum with full lifecycle states.
-- Adds indexes for common query patterns.

-- ─────────────────────────────────────────────────────────────
-- 1. New enum types
-- ─────────────────────────────────────────────────────────────

CREATE TYPE "risk_priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- ─────────────────────────────────────────────────────────────
-- 2. Expand risk_status enum
-- PostgreSQL requires renaming + re-creating to add values
-- ─────────────────────────────────────────────────────────────

ALTER TYPE "risk_status" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TYPE "risk_status" ADD VALUE IF NOT EXISTS 'IDENTIFIED';
ALTER TYPE "risk_status" ADD VALUE IF NOT EXISTS 'UNDER_ASSESSMENT';
ALTER TYPE "risk_status" ADD VALUE IF NOT EXISTS 'PENDING_APPROVAL';
ALTER TYPE "risk_status" ADD VALUE IF NOT EXISTS 'APPROVED';
ALTER TYPE "risk_status" ADD VALUE IF NOT EXISTS 'UNDER_TREATMENT';
ALTER TYPE "risk_status" ADD VALUE IF NOT EXISTS 'ARCHIVED';

-- ─────────────────────────────────────────────────────────────
-- 3. New columns on risks table
-- ─────────────────────────────────────────────────────────────

ALTER TABLE "risks"
  ADD COLUMN IF NOT EXISTS "risk_statement"    TEXT,
  ADD COLUMN IF NOT EXISTS "business_impact"   TEXT,
  ADD COLUMN IF NOT EXISTS "subcategory"       TEXT,
  ADD COLUMN IF NOT EXISTS "department"        TEXT,
  ADD COLUMN IF NOT EXISTS "priority"          "risk_priority" NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN IF NOT EXISTS "tags"              TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "target_impact"     INTEGER,
  ADD COLUMN IF NOT EXISTS "target_likelihood" INTEGER,
  ADD COLUMN IF NOT EXISTS "target_score"      DECIMAL(5,2),
  ADD COLUMN IF NOT EXISTS "treatment_strategy" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewer_id"       UUID REFERENCES "users"("id"),
  ADD COLUMN IF NOT EXISTS "approver_id"       UUID REFERENCES "users"("id"),
  ADD COLUMN IF NOT EXISTS "review_date"       TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "approved_at"       TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "archived_at"       TIMESTAMP(6);

-- ─────────────────────────────────────────────────────────────
-- 4. Performance indexes
-- ─────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS "risks_tenant_id_status_idx"
  ON "risks" ("tenant_id", "status");

CREATE INDEX IF NOT EXISTS "risks_tenant_id_priority_idx"
  ON "risks" ("tenant_id", "priority");

CREATE INDEX IF NOT EXISTS "risks_tenant_id_review_date_idx"
  ON "risks" ("tenant_id", "review_date");

CREATE INDEX IF NOT EXISTS "risks_tenant_id_owner_user_id_idx"
  ON "risks" ("tenant_id", "owner_user_id");

-- GIN index for tag array containment queries (@>)
CREATE INDEX IF NOT EXISTS "risks_tags_gin_idx"
  ON "risks" USING GIN ("tags");

-- ─────────────────────────────────────────────────────────────
-- 5. Check constraints for target score values
-- ─────────────────────────────────────────────────────────────

ALTER TABLE "risks"
  ADD CONSTRAINT "risks_target_impact_range"
    CHECK ("target_impact" IS NULL OR ("target_impact" >= 1 AND "target_impact" <= 5)),
  ADD CONSTRAINT "risks_target_likelihood_range"
    CHECK ("target_likelihood" IS NULL OR ("target_likelihood" >= 1 AND "target_likelihood" <= 5));
