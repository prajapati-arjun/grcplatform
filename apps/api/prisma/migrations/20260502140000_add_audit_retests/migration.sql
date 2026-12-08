-- Migration: add audit_retests table
--
-- Context
-- ───────
-- Auditors need a first-class record of "this finding was retested
-- on date X by user Y, here is the result." Previously we only had a
-- pair of nullable columns on the finding (`retest_date`, `retest_result`),
-- which collapsed to a single retest cycle and lost intermediate state.
--
-- Lifecycle
-- ─────────
-- Status: pending → in_progress → (passed | failed | cancelled).
-- The retest result is stored as JSONB so handlers can attach test
-- output, evidence ids, and control-health snapshots without a
-- schema migration each time.
--
-- Cross-tenant safety
-- ───────────────────
-- FORCE ROW LEVEL SECURITY + tenant_isolation policy. The DO block
-- guards against environments that haven't installed the
-- `get_current_tenant()` helper yet (older test sandboxes).
--
-- Idempotent: yes (CREATE TABLE IF NOT EXISTS, DROP POLICY IF EXISTS).

CREATE TABLE IF NOT EXISTS "audit_retests" (
  "id"               UUID         NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"        UUID         NOT NULL,
  "audit_id"         UUID         NOT NULL,
  "finding_id"       UUID         NOT NULL,
  "requested_by"     UUID,
  "assignee_user_id" UUID,
  "reason"           TEXT,
  "status"           TEXT         NOT NULL DEFAULT 'pending',
  "result"           JSONB,
  "requested_at"     TIMESTAMP(6) NOT NULL DEFAULT NOW(),
  "completed_at"     TIMESTAMP(6),

  CONSTRAINT "audit_retests_pkey"            PRIMARY KEY ("id"),
  CONSTRAINT "audit_retests_tenant_id_fkey"  FOREIGN KEY ("tenant_id")
    REFERENCES "tenants"("id")  ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "audit_retests_audit_id_fkey"   FOREIGN KEY ("audit_id")
    REFERENCES "audits"("id")   ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "audit_retests_finding_id_fkey" FOREIGN KEY ("finding_id")
    REFERENCES "findings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "audit_retests_tenant_id_audit_id_idx"
  ON "audit_retests" ("tenant_id", "audit_id");
CREATE INDEX IF NOT EXISTS "audit_retests_tenant_id_finding_id_idx"
  ON "audit_retests" ("tenant_id", "finding_id");
CREATE INDEX IF NOT EXISTS "audit_retests_tenant_id_status_idx"
  ON "audit_retests" ("tenant_id", "status");

-- Tenant isolation (FORCE RLS)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_current_tenant'
  ) THEN
    EXECUTE 'ALTER TABLE audit_retests ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE audit_retests FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_select ON audit_retests';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_insert ON audit_retests';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_update ON audit_retests';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_delete ON audit_retests';
    EXECUTE 'CREATE POLICY tenant_isolation_select ON audit_retests FOR SELECT USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_insert ON audit_retests FOR INSERT WITH CHECK (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_update ON audit_retests FOR UPDATE USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_delete ON audit_retests FOR DELETE USING (tenant_id = get_current_tenant())';
    RAISE NOTICE 'audit_retests: tenant isolation policies installed';
  END IF;
END $$;
