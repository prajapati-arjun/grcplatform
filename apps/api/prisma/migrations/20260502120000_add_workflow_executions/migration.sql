-- Migration: add `workflow_executions` table
--
-- Context
-- -------
-- The Workflows surface (apps/api/src/modules/workflows) ships a
-- "stub" runner today: POST /:id/run walks the step DAG synchronously
-- and just logs each step. Wave-A T1 promotes the runner to a real
-- BullMQ-backed processor that fires side effects (notifications,
-- tasks, http calls, waits, approvals).
--
-- This table is the durable record of every run. One row per run
-- (manual or event-triggered). The runner updates `status` +
-- `steps_log` as it walks the DAG, so the UI can show real-time
-- progress and a post-mortem trail.
--
-- Idempotent: every CREATE uses IF NOT EXISTS so the migration is
-- safe to re-run on a partially-applied database.
--
-- RLS: forced when `get_current_tenant()` exists (i.e. the RLS
-- bootstrap migration 20260320000001 has been applied). Skipped on
-- CI databases that haven't loaded the bootstrap yet — a clear
-- NOTICE is emitted in that case.

CREATE TABLE IF NOT EXISTS "workflow_executions" (
  "id"              UUID         NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"       UUID         NOT NULL,
  "workflow_id"     UUID         NOT NULL,
  "trigger_type"    TEXT         NOT NULL,
  "trigger_payload" JSONB        NOT NULL,
  "status"          TEXT         NOT NULL DEFAULT 'pending',
  "steps_log"       JSONB        NOT NULL DEFAULT '[]'::jsonb,
  "started_at"      TIMESTAMP(6),
  "completed_at"    TIMESTAMP(6),
  "error_message"   TEXT,
  "created_by"      UUID,
  "created_at"      TIMESTAMP(6) NOT NULL DEFAULT NOW(),

  CONSTRAINT "workflow_executions_pkey"
    PRIMARY KEY ("id"),
  CONSTRAINT "workflow_executions_workflow_id_fkey"
    FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "workflow_executions_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "workflow_executions_tenant_id_workflow_id_idx"
  ON "workflow_executions" ("tenant_id", "workflow_id");
CREATE INDEX IF NOT EXISTS "workflow_executions_tenant_id_status_idx"
  ON "workflow_executions" ("tenant_id", "status");
CREATE INDEX IF NOT EXISTS "workflow_executions_tenant_id_created_at_idx"
  ON "workflow_executions" ("tenant_id", "created_at");

-- =========================
-- Tenant isolation (FORCE RLS)
-- =========================
--
-- Inline RLS setup. Mirrors the policies created by
-- `_setup_tenant_rls()` in 20260320000001_add_rls_policies, but spelled
-- out so this migration is self-contained. Guarded so it's a no-op in
-- environments where the bootstrap function isn't loaded (fresh CI
-- databases) — the table still exists and works, just without RLS.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_current_tenant'
  ) THEN
    EXECUTE 'ALTER TABLE workflow_executions ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE workflow_executions FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation        ON workflow_executions';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_select ON workflow_executions';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_insert ON workflow_executions';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_update ON workflow_executions';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_delete ON workflow_executions';
    EXECUTE 'CREATE POLICY tenant_isolation_select ON workflow_executions FOR SELECT USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_insert ON workflow_executions FOR INSERT WITH CHECK (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_update ON workflow_executions FOR UPDATE USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_delete ON workflow_executions FOR DELETE USING (tenant_id = get_current_tenant())';
    RAISE NOTICE 'workflow_executions: forced RLS enabled with tenant_isolation policies';
  ELSE
    RAISE NOTICE 'get_current_tenant() not found — skipping RLS setup. Apply 20260320000001_add_rls_policies first.';
  END IF;
END $$;
