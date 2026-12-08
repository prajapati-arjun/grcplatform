-- ============================================================
-- Migration: Enhance Asset Management Module
-- Date: 2026-06-21
-- Description:
--   1. Add AssetRelationshipType enum
--   2. Add UAT to AssetEnvironment enum
--   3. Add enterprise fields to assets table
--   4. Create asset_risks many-to-many table
--   5. Create asset_policies many-to-many table
--   6. Create asset_relationships directed graph table
--   7. Create asset_audit_logs immutable change history table
-- ============================================================

-- ── 1. New enum: AssetRelationshipType ─────────────────────────────────────────

DO $$ BEGIN
  CREATE TYPE asset_relationship_type AS ENUM (
    'PARENT_OF', 'CHILD_OF', 'DEPENDS_ON', 'CONNECTED_TO',
    'HOSTED_ON', 'PROTECTS', 'USES', 'MANAGED_BY'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 2. Add UAT to AssetEnvironment ──────────────────────────────────────────────

DO $$ BEGIN
  ALTER TYPE asset_environment ADD VALUE IF NOT EXISTS 'UAT';
EXCEPTION WHEN others THEN NULL; END $$;

-- ── 3. New columns on assets ────────────────────────────────────────────────────

ALTER TABLE assets
  ADD COLUMN IF NOT EXISTS technical_owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custodian_id        UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cost_center         VARCHAR(100),
  ADD COLUMN IF NOT EXISTS project_name        VARCHAR(200),
  ADD COLUMN IF NOT EXISTS business_process    TEXT,
  ADD COLUMN IF NOT EXISTS critical_service    TEXT,
  ADD COLUMN IF NOT EXISTS vendor_name         VARCHAR(200),
  ADD COLUMN IF NOT EXISTS supplier_name       VARCHAR(200),
  ADD COLUMN IF NOT EXISTS msp_name            VARCHAR(200),
  ADD COLUMN IF NOT EXISTS database_name       VARCHAR(200),
  ADD COLUMN IF NOT EXISTS cloud_provider      VARCHAR(100),
  ADD COLUMN IF NOT EXISTS location            VARCHAR(200),
  ADD COLUMN IF NOT EXISTS criticality_score   INTEGER;

-- Indexes for new ownership columns
CREATE INDEX IF NOT EXISTS idx_assets_technical_owner  ON assets (tenant_id, technical_owner_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_assets_custodian        ON assets (tenant_id, custodian_id)        WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_assets_classification   ON assets (tenant_id, classification)       WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_assets_critical_data    ON assets (tenant_id, is_critical_data)     WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_assets_next_review      ON assets (tenant_id, next_review_date)     WHERE deleted_at IS NULL;

-- ── 4. asset_risks (many-to-many) ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS asset_risks (
  id          UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  asset_id    UUID        NOT NULL REFERENCES assets(id)  ON DELETE CASCADE,
  risk_id     UUID        NOT NULL REFERENCES risks(id)   ON DELETE CASCADE,
  linked_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  linked_by   UUID        NOT NULL,
  CONSTRAINT  uq_asset_risk UNIQUE (asset_id, risk_id)
);

CREATE INDEX IF NOT EXISTS idx_asset_risks_tenant_asset ON asset_risks (tenant_id, asset_id);
CREATE INDEX IF NOT EXISTS idx_asset_risks_tenant_risk  ON asset_risks (tenant_id, risk_id);

-- ── 5. asset_policies (many-to-many) ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS asset_policies (
  id          UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  asset_id    UUID        NOT NULL REFERENCES assets(id)  ON DELETE CASCADE,
  policy_id   UUID        NOT NULL,
  linked_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  linked_by   UUID        NOT NULL,
  CONSTRAINT  uq_asset_policy UNIQUE (asset_id, policy_id)
);

CREATE INDEX IF NOT EXISTS idx_asset_policies_tenant_asset  ON asset_policies (tenant_id, asset_id);
CREATE INDEX IF NOT EXISTS idx_asset_policies_tenant_policy ON asset_policies (tenant_id, policy_id);

-- ── 6. asset_relationships (directed graph) ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS asset_relationships (
  id                UUID                   NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id         UUID                   NOT NULL,
  from_asset_id     UUID                   NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  to_asset_id       UUID                   NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  relationship_type asset_relationship_type NOT NULL,
  description       TEXT,
  created_by        UUID                   NOT NULL,
  created_at        TIMESTAMPTZ            NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_asset_rel UNIQUE (from_asset_id, to_asset_id, relationship_type)
);

CREATE INDEX IF NOT EXISTS idx_asset_rel_from ON asset_relationships (tenant_id, from_asset_id);
CREATE INDEX IF NOT EXISTS idx_asset_rel_to   ON asset_relationships (tenant_id, to_asset_id);

-- ── 7. asset_audit_logs (immutable) ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS asset_audit_logs (
  id           UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id    UUID        NOT NULL,
  asset_id     UUID        NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  action       VARCHAR(50) NOT NULL,
  field_name   VARCHAR(100),
  old_value    TEXT,
  new_value    TEXT,
  actor_id     UUID        NOT NULL,
  actor_email  VARCHAR(300) NOT NULL,
  ip_address   VARCHAR(50),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_asset_audit_asset    ON asset_audit_logs (tenant_id, asset_id);
CREATE INDEX IF NOT EXISTS idx_asset_audit_created  ON asset_audit_logs (tenant_id, created_at DESC);

-- Prevent updates and deletes on audit log (security: immutable)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'asset_audit_logs records are immutable and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_no_update_asset_audit ON asset_audit_logs;
CREATE TRIGGER trg_no_update_asset_audit
  BEFORE UPDATE ON asset_audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_no_delete_asset_audit ON asset_audit_logs;
CREATE TRIGGER trg_no_delete_asset_audit
  BEFORE DELETE ON asset_audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
