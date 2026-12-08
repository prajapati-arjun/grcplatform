-- Migration: add_assets — Enterprise Asset Register
--
-- Context
-- ───────
-- Introduces the `assets` table as the central asset register for the GRC
-- platform. Every technology/information asset (compute, storage, network,
-- serverless, identity, code repos, mobile devices) is tracked here with
-- full lifecycle, CIA ratings, ownership, and risk linkage.
--
-- Design decisions
-- ────────────────
-- • Unique constraint on (tenant_id, asset_type, resource_id) — prevents
--   duplicate cloud resource imports from integrations.
-- • risk_id is a nullable FK so risk association is optional.
-- • deleted_at = soft delete; queries must filter WHERE deleted_at IS NULL.
-- • extra_data JSONB for source-specific raw fields without schema churn.
-- • Partial index on (tenant_id, asset_type) WHERE deleted_at IS NULL for
--   fast per-type list queries.
--
-- Idempotent: yes (all CREATE statements use IF NOT EXISTS).

-- ── Enums ─────────────────────────────────────────────────────────────────

DO $$ BEGIN
  CREATE TYPE "asset_type" AS ENUM (
    'COMPUTE_INSTANCE', 'CONTAINER_PLATFORM', 'STORAGE_DATABASE',
    'VIRTUAL_NETWORK', 'SERVERLESS_FUNCTION', 'MONITORING_LOGGING',
    'KEY_MANAGEMENT', 'MOBILE_DEVICE', 'IDENTITY_USER', 'IDENTITY_ROLE',
    'IDENTITY_GROUP', 'CODE_REPO'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "asset_status" AS ENUM (
    'DRAFT', 'ACTIVE', 'IN_SERVICE', 'MAINTENANCE', 'SUSPENDED',
    'DECOMMISSION_PLANNED', 'RETIRED', 'ARCHIVED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "asset_classification" AS ENUM (
    'PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED', 'HIGHLY_RESTRICTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "cia_rating" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "account_identity_type" AS ENUM (
    'ASSIGN_EMPLOYEE', 'NON_PERSONNEL', 'EXTERNAL_CONTRACTOR'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "asset_environment" AS ENUM ('DEVELOPMENT', 'TEST', 'PRODUCTION');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Table ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS "assets" (
  "id"                    UUID                   NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"             UUID                   NOT NULL,
  "resource_id"           TEXT                   NOT NULL,
  "resource_name"         TEXT                   NOT NULL,
  "asset_type"            "asset_type"           NOT NULL,
  "asset_status"          "asset_status"         NOT NULL DEFAULT 'ACTIVE',
  "source"                TEXT,
  "region"                TEXT,
  "description"           TEXT,
  "link"                  TEXT,
  "resource_type"         TEXT,
  "serial_number"         TEXT,

  -- Ownership
  "owner_user_id"         UUID,
  "assigned_employee_id"  UUID,
  "account_identity_type" "account_identity_type" DEFAULT 'EXTERNAL_CONTRACTOR',
  "department"            TEXT,
  "business_unit_id"      UUID,

  -- Classification & CIA
  "classification"        "asset_classification" DEFAULT 'INTERNAL',
  "environment"           "asset_environment",
  "is_critical_data"      BOOLEAN                NOT NULL DEFAULT FALSE,
  "is_monitoring_enabled" BOOLEAN                NOT NULL DEFAULT TRUE,
  "is_ignored"            BOOLEAN                NOT NULL DEFAULT FALSE,
  "confidentiality_level" "cia_rating",
  "integrity_level"       "cia_rating",
  "availability_level"    "cia_rating",

  -- Technical
  "hostname"              TEXT,
  "ip_address"            TEXT,
  "mac_address"           TEXT,
  "operating_system"      TEXT,
  "os_version"            TEXT,

  -- Risk linkage
  "risk_id"               UUID,

  -- Financial / Lifecycle
  "purchase_cost"         DECIMAL(18, 2),
  "annual_cost"           DECIMAL(18, 2),
  "license_cost"          DECIMAL(18, 2),
  "renewal_date"          TIMESTAMP(6),
  "acquisition_date"      TIMESTAMP(6),
  "go_live_date"          TIMESTAMP(6),
  "last_review_date"      TIMESTAMP(6),
  "next_review_date"      TIMESTAMP(6),
  "retirement_date"       TIMESTAMP(6),

  -- Extensibility
  "tags"                  JSONB                  NOT NULL DEFAULT '[]',
  "extra_data"            JSONB,

  -- Audit trail
  "version"               INTEGER                NOT NULL DEFAULT 1,
  "created_by"            UUID,
  "updated_by"            UUID,
  "created_at"            TIMESTAMP(6)           NOT NULL DEFAULT NOW(),
  "updated_at"            TIMESTAMP(6)           NOT NULL DEFAULT NOW(),
  "deleted_at"            TIMESTAMP(6),

  CONSTRAINT "assets_pkey"
    PRIMARY KEY ("id"),
  CONSTRAINT "assets_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "assets_owner_user_id_fkey"
    FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "assets_assigned_employee_id_fkey"
    FOREIGN KEY ("assigned_employee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "assets_risk_id_fkey"
    FOREIGN KEY ("risk_id") REFERENCES "risks"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "assets_business_unit_id_fkey"
    FOREIGN KEY ("business_unit_id") REFERENCES "business_units"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "assets_tenant_type_resource_unique"
    UNIQUE ("tenant_id", "asset_type", "resource_id")
);

-- ── Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS "assets_tenant_id_asset_type_idx"
  ON "assets" ("tenant_id", "asset_type");
CREATE INDEX IF NOT EXISTS "assets_tenant_id_asset_status_idx"
  ON "assets" ("tenant_id", "asset_status");
CREATE INDEX IF NOT EXISTS "assets_tenant_id_source_idx"
  ON "assets" ("tenant_id", "source");
CREATE INDEX IF NOT EXISTS "assets_tenant_id_owner_user_id_idx"
  ON "assets" ("tenant_id", "owner_user_id");
CREATE INDEX IF NOT EXISTS "assets_tenant_id_deleted_at_idx"
  ON "assets" ("tenant_id", "deleted_at");

-- Partial index for fast active-asset list queries
CREATE INDEX IF NOT EXISTS "assets_active_type_idx"
  ON "assets" ("tenant_id", "asset_type")
  WHERE "deleted_at" IS NULL;

-- ── Row Level Security ────────────────────────────────────────────────────

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_current_tenant'
  ) THEN
    EXECUTE 'ALTER TABLE assets ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE assets FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_select ON assets';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_insert ON assets';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_update ON assets';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_delete ON assets';
    EXECUTE 'CREATE POLICY tenant_isolation_select ON assets FOR SELECT USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_insert ON assets FOR INSERT WITH CHECK (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_update ON assets FOR UPDATE USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_delete ON assets FOR DELETE USING (tenant_id = get_current_tenant())';
    RAISE NOTICE 'assets: tenant isolation policies installed';
  END IF;
END $$;
