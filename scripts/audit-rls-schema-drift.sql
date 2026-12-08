-- =============================================================================
-- RLS / Schema Drift Audit
-- =============================================================================
--
-- Run against the prod RDS `grc-prod` database as a user with read access to
-- information_schema (the `grc_app` role is sufficient).
--
-- Purpose:
--   The RLS migration (20260320000001_add_rls_policies) applies
--   `_setup_tenant_rls` to ~47 tables. Those policies reference
--   `tenant_id = get_current_tenant()`. If a table is RLS-protected but
--   has no `tenant_id` column, the policy references a non-existent column
--   and is either a no-op or a silent error at migration time. Either way,
--   tenant isolation cannot be trusted on that table.
--
--   Conversely, if a Prisma model carries `tenant_id` but the DB doesn't
--   (schema drift from a manual migration), Prisma writes will silently
--   omit the column and RLS will deny every INSERT.
--
-- How to run:
--   1. Get the DB URL from Secrets Manager:
--        aws secretsmanager get-secret-value \
--          --secret-id grc/prod/app-VrL0Gh --region ap-south-1 \
--          --query SecretString --output text | jq -r '.DATABASE_URL'
--
--   2. Connect with psql (or any Postgres client) and run this file:
--        psql "<url>" -f scripts/audit-rls-schema-drift.sql
--
-- Expected outputs:
--   A. RLS_WITH_TENANT_ID       — correctly configured tables
--   B. RLS_WITHOUT_TENANT_ID    — CRITICAL: RLS applied, column missing.
--                                 Need schema migration before trusting
--                                 tenant isolation on these tables.
--   C. TENANT_ID_WITHOUT_RLS    — tables that carry tenant_id but don't
--                                 have RLS. Either add RLS, or verify
--                                 the explicit `where tenant_id = ?`
--                                 is enforced in every call site.
-- =============================================================================

\echo ''
\echo '============================================================'
\echo '  RLS / Schema Drift Audit'
\echo '============================================================'
\echo ''

-- A. Tables with both tenant_id column AND forced RLS (correctly configured)
\echo '--- A. Correctly configured (tenant_id + RLS FORCED) ---'
SELECT
  c.relname  AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN information_schema.columns col
  ON col.table_schema = n.nspname
 AND col.table_name  = c.relname
 AND col.column_name = 'tenant_id'
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relforcerowsecurity = true
ORDER BY c.relname;

\echo ''
\echo '--- B. CRITICAL: RLS enabled but NO tenant_id column ---'
-- Tables with RLS policies referencing get_current_tenant() but no tenant_id
-- column. These cannot enforce tenant isolation via RLS. Fix: add tenant_id
-- column + backfill from parent relation, or remove the RLS policy.
SELECT
  c.relname AS table_name,
  c.relforcerowsecurity AS rls_forced,
  (
    SELECT COUNT(*)
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = c.relname
  ) AS policy_count
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relforcerowsecurity = true
  AND NOT EXISTS (
    SELECT 1
    FROM information_schema.columns col
    WHERE col.table_schema = n.nspname
      AND col.table_name  = c.relname
      AND col.column_name = 'tenant_id'
  )
ORDER BY c.relname;

\echo ''
\echo '--- C. tenant_id column present but NO forced RLS ---'
-- Tables that carry tenant_id but don't have RLS forced. Not necessarily
-- wrong (application-level filtering may suffice), but the safety margin
-- is thinner. Verify every call site filters by tenant_id.
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN information_schema.columns col
  ON col.table_schema = n.nspname
 AND col.table_name  = c.relname
 AND col.column_name = 'tenant_id'
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relforcerowsecurity = false
ORDER BY c.relname;

\echo ''
\echo '--- D. Active RLS policies (reference) ---'
SELECT
  schemaname,
  tablename,
  policyname,
  cmd,
  qual
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

\echo ''
\echo '============================================================'
\echo '  Audit complete.'
\echo '============================================================'
