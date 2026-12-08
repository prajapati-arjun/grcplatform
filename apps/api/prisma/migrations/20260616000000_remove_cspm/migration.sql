-- Migration: remove CSPM (Cloud Security Posture Management) feature
--
-- Context
-- ───────
-- The platform is GRC-only going forward. This drops every table/column/enum
-- that existed solely to support cloud asset inventory and posture scanning
-- (CSPM). Two things are deliberately NOT dropped here:
--   * `connector_findings` — also used by the SonarQube/Jenkins CI webhook
--     ingestion path (IntegrationWebhooksController) to feed the GRC
--     findings register. Only its CSPM-only columns are dropped below.
--   * Cloud connector evidence-collection (AWS Config/Activity Log/Audit
--     Log snapshots feeding `evidence_items`) — that's a GRC feature.
--
-- Drop order: tables that reference the CSPM enums first, then the enums
-- themselves, then the realtime-scan columns added for the CSPM scheduler.

DROP TABLE IF EXISTS "cspm_alert_rules" CASCADE;
DROP TABLE IF EXISTS "cspm_compliance_mappings" CASCADE;
DROP TABLE IF EXISTS "cspm_finding_suppressions" CASCADE;
DROP TABLE IF EXISTS "cspm_scan_runs" CASCADE;
DROP TABLE IF EXISTS "connector_assets" CASCADE;

DROP TYPE IF EXISTS "connector_asset_type";
DROP TYPE IF EXISTS "cspm_scan_status";
DROP TYPE IF EXISTS "cspm_suppression_status";

DROP INDEX IF EXISTS "integrations_realtime_scan_enabled_last_realtime_scan_at_idx";
DROP INDEX IF EXISTS "connector_findings_tenant_id_cspm_check_id_idx";
DROP INDEX IF EXISTS "connector_findings_tenant_id_correlation_group_idx";

ALTER TABLE "integrations"
  DROP COLUMN IF EXISTS "realtime_scan_enabled",
  DROP COLUMN IF EXISTS "last_realtime_scan_at";

ALTER TABLE "connector_findings"
  DROP COLUMN IF EXISTS "cspm_check_id",
  DROP COLUMN IF EXISTS "correlation_group";
