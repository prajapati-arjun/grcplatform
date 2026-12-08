-- Migration: add audit_samples table
--
-- Context
-- ───────
-- The audit module needs sample populations — auditors don't test
-- every control / record, they test a representative sample. The
-- sample's seed is persisted so the same (population, seed) tuple
-- always yields the same draw, which is required for audit-trail
-- reproducibility (an external auditor must be able to re-derive
-- exactly what was looked at months later).
--
-- Storage
-- ───────
-- samples is a JSONB array of { entityType, entityId, label } —
-- the same model serves CONTROL / EVIDENCE / USER / TRANSACTION /
-- CUSTOM populations. Application layer interprets entityType.
--
-- Idempotent: yes (uses IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS "audit_samples" (
  "id"               UUID         NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"        UUID         NOT NULL,
  "audit_id"         UUID         NOT NULL,
  "request_id"       UUID,
  "population_size"  INTEGER      NOT NULL,
  "sample_size"      INTEGER      NOT NULL,
  "sampling_method"  TEXT         NOT NULL DEFAULT 'RANDOM',
  "entity_type"      TEXT         NOT NULL,
  "seed"             TEXT,
  "samples"          JSONB        NOT NULL DEFAULT '[]'::jsonb,
  "notes"            TEXT,
  "created_by"       UUID,
  "created_at"       TIMESTAMP(6) NOT NULL DEFAULT NOW(),

  CONSTRAINT "audit_samples_pkey"           PRIMARY KEY ("id"),
  CONSTRAINT "audit_samples_tenant_id_fkey" FOREIGN KEY ("tenant_id")
    REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "audit_samples_tenant_id_audit_id_idx"
  ON "audit_samples" ("tenant_id", "audit_id");

-- Tenant isolation (FORCE RLS)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_current_tenant'
  ) THEN
    EXECUTE 'ALTER TABLE audit_samples ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE audit_samples FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_select ON audit_samples';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_insert ON audit_samples';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_update ON audit_samples';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_delete ON audit_samples';
    EXECUTE 'CREATE POLICY tenant_isolation_select ON audit_samples FOR SELECT USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_insert ON audit_samples FOR INSERT WITH CHECK (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_update ON audit_samples FOR UPDATE USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_delete ON audit_samples FOR DELETE USING (tenant_id = get_current_tenant())';
    RAISE NOTICE 'audit_samples: tenant isolation policies installed';
  END IF;
END $$;
