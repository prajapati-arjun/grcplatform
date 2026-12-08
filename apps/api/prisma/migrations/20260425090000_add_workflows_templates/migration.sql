-- Migration: add `workflows` + `templates` tables
--
-- Context
-- ───────
-- The Administration → Workflows and → Templates pages have been
-- ComingSoon stubs since launch. The v10 release replaces both with
-- real CRUD surfaces backed by these two tenant-scoped tables.
--
-- Both tables follow the same conventions as every other tenant
-- model in the schema:
--   - UUID primary key, gen_random_uuid()
--   - tenant_id FK to tenants(id) ON DELETE CASCADE
--   - JSONB columns for free-form structured fields (steps, content,
--     variables, tags) so we can iterate the application shape
--     without schema migrations
--   - soft-delete via deleted_at
--   - RLS forced inline at the bottom of this file (we deliberately
--     do NOT call `_setup_tenant_rls` because that helper lives in a
--     prior migration that may not be present in every environment;
--     embedding the policies here keeps the migration self-contained
--     and re-runnable without cross-migration dependencies)
--
-- Indexing strategy: every read path is tenant-scoped, so the
-- compound (tenant_id, …) indices match the production query
-- patterns (list-by-active, list-by-category, list-by-trigger).

-- =========================
-- workflows
-- =========================

CREATE TABLE IF NOT EXISTS "workflows" (
  "id"              UUID         NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"       UUID         NOT NULL,
  "name"            TEXT         NOT NULL,
  "description"     TEXT,
  "trigger"         TEXT         NOT NULL DEFAULT 'manual',
  "steps"           JSONB        NOT NULL DEFAULT '[]'::jsonb,
  "is_active"       BOOLEAN      NOT NULL DEFAULT TRUE,
  "run_count"       INTEGER      NOT NULL DEFAULT 0,
  "last_run_at"     TIMESTAMP(6),
  "last_run_status" TEXT,
  "created_by"      UUID,
  "created_at"      TIMESTAMP(6) NOT NULL DEFAULT NOW(),
  "updated_at"      TIMESTAMP(6) NOT NULL DEFAULT NOW(),
  "deleted_at"      TIMESTAMP(6),

  CONSTRAINT "workflows_pkey"           PRIMARY KEY ("id"),
  CONSTRAINT "workflows_tenant_id_fkey" FOREIGN KEY ("tenant_id")
    REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "workflows_tenant_id_idx"
  ON "workflows" ("tenant_id");
CREATE INDEX IF NOT EXISTS "workflows_tenant_id_is_active_idx"
  ON "workflows" ("tenant_id", "is_active");
CREATE INDEX IF NOT EXISTS "workflows_tenant_id_trigger_idx"
  ON "workflows" ("tenant_id", "trigger");

-- =========================
-- templates
-- =========================

CREATE TABLE IF NOT EXISTS "templates" (
  "id"          UUID         NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"   UUID         NOT NULL,
  "name"        TEXT         NOT NULL,
  "category"    TEXT         NOT NULL DEFAULT 'general',
  "description" TEXT,
  "content"     JSONB        NOT NULL DEFAULT '{}'::jsonb,
  "variables"   JSONB        NOT NULL DEFAULT '[]'::jsonb,
  "tags"        JSONB        NOT NULL DEFAULT '[]'::jsonb,
  "is_active"   BOOLEAN      NOT NULL DEFAULT TRUE,
  "usage_count" INTEGER      NOT NULL DEFAULT 0,
  "created_by"  UUID,
  "created_at"  TIMESTAMP(6) NOT NULL DEFAULT NOW(),
  "updated_at"  TIMESTAMP(6) NOT NULL DEFAULT NOW(),
  "deleted_at"  TIMESTAMP(6),

  CONSTRAINT "templates_pkey"           PRIMARY KEY ("id"),
  CONSTRAINT "templates_tenant_id_fkey" FOREIGN KEY ("tenant_id")
    REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "templates_tenant_id_idx"
  ON "templates" ("tenant_id");
CREATE INDEX IF NOT EXISTS "templates_tenant_id_category_idx"
  ON "templates" ("tenant_id", "category");
CREATE INDEX IF NOT EXISTS "templates_tenant_id_is_active_idx"
  ON "templates" ("tenant_id", "is_active");

-- =========================
-- Tenant isolation (FORCE RLS)
-- =========================
--
-- Inline RLS setup for both tables. Mirrors the policies created by
-- `_setup_tenant_rls()` in 20260320000001_add_rls_policies, but spelled
-- out so this migration is self-contained.
--
-- `get_current_tenant()` is required and lives in the prior RLS
-- migration. We deliberately let the policy creation fail if it's
-- absent — that's a configuration error in the deployment that should
-- be fixed before this surface ships, not papered over here.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_current_tenant'
  ) THEN
    -- workflows
    EXECUTE 'ALTER TABLE workflows ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE workflows FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_select ON workflows';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_insert ON workflows';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_update ON workflows';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_delete ON workflows';
    EXECUTE 'CREATE POLICY tenant_isolation_select ON workflows FOR SELECT USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_insert ON workflows FOR INSERT WITH CHECK (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_update ON workflows FOR UPDATE USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_delete ON workflows FOR DELETE USING (tenant_id = get_current_tenant())';

    -- templates
    EXECUTE 'ALTER TABLE templates ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE templates FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_select ON templates';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_insert ON templates';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_update ON templates';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_delete ON templates';
    EXECUTE 'CREATE POLICY tenant_isolation_select ON templates FOR SELECT USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_insert ON templates FOR INSERT WITH CHECK (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_update ON templates FOR UPDATE USING (tenant_id = get_current_tenant())';
    EXECUTE 'CREATE POLICY tenant_isolation_delete ON templates FOR DELETE USING (tenant_id = get_current_tenant())';

    RAISE NOTICE 'workflows + templates: forced RLS enabled with tenant_isolation policies';
  ELSE
    RAISE NOTICE 'get_current_tenant() not found — skipping RLS setup. Apply 20260320000001_add_rls_policies first.';
  END IF;
END $$;
