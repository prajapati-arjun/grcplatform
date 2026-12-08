-- Extend IntegrationProvider enum to match the DTO definition
-- Fixes "Invalid value for argument `in`. Expected IntegrationProvider"
-- which is breaking CspmScheduleService every 30 min.
--
-- Postgres requires ALTER TYPE ... ADD VALUE outside a transaction in <12;
-- Postgres 16 (our target) handles this fine.

ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'OCI';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'ORACLE_DB';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'CROWDSTRIKE';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'QUALYS';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'TENABLE';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'SPLUNK';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'SERVICENOW';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'SLACK';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'JIRA';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'PAGERDUTY';
