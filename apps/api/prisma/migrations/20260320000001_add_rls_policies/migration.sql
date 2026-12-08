-- ============================================================
-- Secureline GRC — Row-Level Security (RLS) Migration
-- Adds tenant isolation at the database level for all
-- tenant-scoped tables via PostgreSQL RLS policies.
--
-- This migration is IDEMPOTENT — safe to run multiple times.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Create application roles (NOLOGIN - used for grants only)
-- ------------------------------------------------------------

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'grc_app') THEN
    CREATE ROLE grc_app NOLOGIN;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'grc_superadmin') THEN
    CREATE ROLE grc_superadmin NOLOGIN BYPASSRLS;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 2. Tenant context functions (session variable pattern)
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION set_current_tenant(p_tenant_id UUID) RETURNS void AS $$
BEGIN
  PERFORM set_config('app.current_tenant_id', p_tenant_id::text, true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION get_current_tenant() RETURNS UUID AS $$
BEGIN
  RETURN NULLIF(current_setting('app.current_tenant_id', true), '')::UUID;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION set_current_tenant(UUID) TO PUBLIC;
GRANT EXECUTE ON FUNCTION get_current_tenant() TO PUBLIC;

-- ------------------------------------------------------------
-- 3. Helper functions for idempotent RLS setup
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION _setup_tenant_rls(p_table_name TEXT) RETURNS void AS $$
BEGIN
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', p_table_name);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', p_table_name);

  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_select ON %I', p_table_name);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_insert ON %I', p_table_name);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_update ON %I', p_table_name);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_delete ON %I', p_table_name);

  EXECUTE format(
    'CREATE POLICY tenant_isolation_select ON %I FOR SELECT USING (tenant_id = get_current_tenant())',
    p_table_name
  );
  EXECUTE format(
    'CREATE POLICY tenant_isolation_insert ON %I FOR INSERT WITH CHECK (tenant_id = get_current_tenant())',
    p_table_name
  );
  EXECUTE format(
    'CREATE POLICY tenant_isolation_update ON %I FOR UPDATE USING (tenant_id = get_current_tenant())',
    p_table_name
  );
  EXECUTE format(
    'CREATE POLICY tenant_isolation_delete ON %I FOR DELETE USING (tenant_id = get_current_tenant())',
    p_table_name
  );
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION _setup_tenant_rls_nullable(p_table_name TEXT) RETURNS void AS $$
BEGIN
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', p_table_name);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', p_table_name);

  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_select ON %I', p_table_name);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_insert ON %I', p_table_name);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_update ON %I', p_table_name);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_delete ON %I', p_table_name);

  EXECUTE format(
    'CREATE POLICY tenant_isolation_select ON %I FOR SELECT USING (tenant_id IS NULL OR tenant_id = get_current_tenant())',
    p_table_name
  );
  EXECUTE format(
    'CREATE POLICY tenant_isolation_insert ON %I FOR INSERT WITH CHECK (tenant_id IS NULL OR tenant_id = get_current_tenant())',
    p_table_name
  );
  EXECUTE format(
    'CREATE POLICY tenant_isolation_update ON %I FOR UPDATE USING (tenant_id IS NULL OR tenant_id = get_current_tenant())',
    p_table_name
  );
  EXECUTE format(
    'CREATE POLICY tenant_isolation_delete ON %I FOR DELETE USING (tenant_id IS NULL OR tenant_id = get_current_tenant())',
    p_table_name
  );
END;
$$ LANGUAGE plpgsql;

-- ------------------------------------------------------------
-- 4. Apply RLS to all tenant-scoped tables (required tenant_id)
-- ------------------------------------------------------------

-- Core GRC
SELECT _setup_tenant_rls('controls');
SELECT _setup_tenant_rls('control_objectives');
SELECT _setup_tenant_rls('control_tests');

-- Risk management
SELECT _setup_tenant_rls('risks');
SELECT _setup_tenant_rls('risk_control_links');

-- Audit management
SELECT _setup_tenant_rls('audits');
SELECT _setup_tenant_rls('audit_requests');
SELECT _setup_tenant_rls('audit_walkthroughs');
SELECT _setup_tenant_rls('findings');
SELECT _setup_tenant_rls('capa_actions');

-- Evidence management
SELECT _setup_tenant_rls('evidence_items');
SELECT _setup_tenant_rls('evidence_links');
SELECT _setup_tenant_rls('evidence_requests');

-- Exceptions
SELECT _setup_tenant_rls('exceptions');

-- Vendor management
SELECT _setup_tenant_rls('vendors');
SELECT _setup_tenant_rls('vendor_assessments');
SELECT _setup_tenant_rls('vendor_questionnaires');
SELECT _setup_tenant_rls('vendor_questions');
SELECT _setup_tenant_rls('vendor_contracts');
SELECT _setup_tenant_rls('vendor_scorecards');

-- Compliance
SELECT _setup_tenant_rls('compliance_assessments');
SELECT _setup_tenant_rls('requirement_mappings');
SELECT _setup_tenant_rls('tenant_frameworks');

-- Activity & collaboration
SELECT _setup_tenant_rls('activity_logs');
SELECT _setup_tenant_rls('comments');
SELECT _setup_tenant_rls('notifications');
SELECT _setup_tenant_rls('tags');

-- Custom fields
SELECT _setup_tenant_rls('custom_field_definitions');
SELECT _setup_tenant_rls('custom_field_values');

-- Integrations
SELECT _setup_tenant_rls('integrations');
SELECT _setup_tenant_rls('integration_credentials');
SELECT _setup_tenant_rls('integration_sync_jobs');
SELECT _setup_tenant_rls('connector_assets');
SELECT _setup_tenant_rls('connector_findings');

-- CSPM
SELECT _setup_tenant_rls('cspm_scan_runs');
SELECT _setup_tenant_rls('cspm_finding_suppressions');
SELECT _setup_tenant_rls('cspm_alert_rules');

-- Organization
SELECT _setup_tenant_rls('business_units');
SELECT _setup_tenant_rls('user_tenants');

-- Reports & notification channels
SELECT _setup_tenant_rls('reports');
SELECT _setup_tenant_rls('notification_channels');

-- ------------------------------------------------------------
-- 5. Apply RLS to tables with OPTIONAL tenant_id
-- ------------------------------------------------------------

SELECT _setup_tenant_rls_nullable('roles');
SELECT _setup_tenant_rls_nullable('frameworks');

-- ------------------------------------------------------------
-- 6. Grant table permissions to grc_app role
-- ------------------------------------------------------------

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'controls', 'control_objectives', 'control_tests',
    'risks', 'risk_control_links',
    'audits', 'audit_requests', 'audit_walkthroughs', 'findings', 'capa_actions',
    'evidence_items', 'evidence_links', 'evidence_requests',
    'exceptions',
    'vendors', 'vendor_assessments', 'vendor_questionnaires', 'vendor_questions',
    'vendor_contracts', 'vendor_scorecards',
    'compliance_assessments', 'requirement_mappings', 'tenant_frameworks',
    'activity_logs', 'comments', 'notifications', 'tags',
    'custom_field_definitions', 'custom_field_values',
    'integrations', 'integration_credentials', 'integration_sync_jobs',
    'connector_assets', 'connector_findings',
    'cspm_scan_runs', 'cspm_finding_suppressions', 'cspm_alert_rules', 'cspm_compliance_mappings',
    'business_units', 'user_tenants',
    'reports', 'notification_channels',
    'roles', 'frameworks',
    -- Global tables (no RLS but still need access)
    'tenants', 'users', 'requirements', 'evidence_versions', 'vendor_responses'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO grc_app', tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO grc_superadmin', tbl);
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- 7. Cleanup helper functions
-- ------------------------------------------------------------

DROP FUNCTION IF EXISTS _setup_tenant_rls(TEXT);
DROP FUNCTION IF EXISTS _setup_tenant_rls_nullable(TEXT);
