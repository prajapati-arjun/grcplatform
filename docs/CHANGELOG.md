# Changelog

All notable changes to Secureline GRC. Format follows [Keep a Changelog].

## [Unreleased] — CSPM removal
### Removed
- **CSPM (Cloud Security Posture Management)**: cloud asset inventory, security alerts, vulnerability management, attack-path analysis, identity/data security, code-to-cloud, and the investigate console are removed. Platform is GRC-only going forward.
- Backend `cspm` and `cloud-security` modules, the `ConnectorAsset`/`CspmScanRun`/`CspmFindingSuppression`/`CspmComplianceMapping`/`CspmAlertRule` tables, and realtime-scan scheduling.
- Cloud connector asset-discovery and findings-sync code (AWS SecurityHub/GuardDuty, Azure Defender, GCP SCC, OCI Cloud Guard, Oracle DB security checks).
### Changed
- AWS/Azure/GCP/OCI/Oracle DB connectors now only support `testConnection` and automated evidence collection (writes to `EvidenceItem`) — a GRC feature, kept.
- `ConnectorFinding` (and the SonarQube/Jenkins CI webhook ingestion that depends on it) is kept — it feeds the GRC findings register and is unrelated to CSPM scanning.

## [Unreleased] — Wave 2 (in dev)
### Coming
- **Workflow runner v1**: real execution of approval / notification / task / http_call / wait steps (replaces the v15 logging stub).
- **Templates clone-into-X**: clone a template directly into a Policy, EvidenceRequest, AuditRequest, or VendorQuestionnaire.
- **Audits sampling + retest**: deterministic-random / judgmental / stratified sample generators; per-finding retest workflow.
- **MFA enrollment UI** (Settings → Security panel + 2-step `/mfa-challenge` page).
- **Cross-entity search** backed by a Postgres materialised view + GIN index.
- **Real email transport (AWS SES)** for tenant notifications + password resets.

---

## [v15] — 2026-04-29 — Wave 1
### Added
- **Multi-cloud connectors**: full **Azure** (Defender for Cloud + Policy + asset discovery) and **GCP** (Security Command Center + Asset Inventory + IAM) support alongside AWS / OCI / Oracle DB.
- **Connect-AWS wizard polish**: External ID is now auto-generated per integration and pre-filled in the wizard. The IAM role trust template comes back in the create response so customers can paste it straight into CloudFormation.
- **Per-user notification preferences**: `GET/PUT /v1/notifications/preferences` lets users opt into / out of channels (in_app / email / slack) per event key. Tenant-level fallback applied when a user has no row.
- **Reports content depth**: AUDIT_SUMMARY, EVIDENCE_STATUS, VENDOR_RISK, EXECUTIVE_DASHBOARD now render real cover page + executive KPIs + detail sections + appendix. Previously thin placeholder content.

### Security
- **TOTP MFA backend**: AES-256-GCM-encrypted secret, 10 single-use bcrypt-hashed recovery codes, 2-step login flow with a 5-minute aud-pinned challenge token.
- New endpoints: `/v1/auth/mfa/{status,setup,verify,disable,recovery-codes/regen}` + `/v1/auth/mfa/login`.

### Fixed
- Edge route ACL now uses canonical UPPERCASE role codes; `GRC_ADMIN` users are no longer 403'd from `/admin/users`, `/admin/roles`, etc. (Same fix on the sidebar role gating.)

### Infra
- RDS deletion-protection enabled.
- Performance Insights enabled (7-day retention).
- Seven CloudWatch alarms wired to SNS topic `grc-prod-alerts` (API 5xx, p99 latency, ECS no-running-tasks, RDS CPU / storage / connections, ALB unhealthy hosts).
- Cross-tenant-isolation E2E test gate added to CI.

---

## [v14] — 2026-04-26 — TOTP MFA backend
- TOTP MFA model + endpoints (frontend in v15 Wave 1).
- Migration `20260427180000_add_mfa_columns`.

---

## [v12-v13] — 2026-04-25 — Auto-scan + scheduler + scan-frequency UI
- **Auto-scan on connect**: cloud integrations enqueue a baseline scan immediately after Test Connection succeeds (no manual "Run Scan" click).
- **Periodic CSPM scheduler**: `@Cron(EVERY_30_MINUTES)` reads `integrations.sync_schedule_cron` and re-runs scans on the configured cadence (off / hourly / every_6h / daily / weekly).
- Scan-frequency dropdown live on every integration row.

---

## [v10-v11] — 2026-04-24 — Administration full stack
- **Workflows**: full Prisma model + REST CRUD + frontend authoring page (replaces "coming soon" stub).
- **Templates**: full Prisma model + REST CRUD + 8 categories.
- **Roles & Permissions**: extended with create / update / delete on tenant-scoped custom roles; permissions catalogue at `GET /v1/roles/permissions` (33 keys across 11 groups).
- Cross-tenant isolation E2E spec covers all three.

---

## [v9] — 2026-04-23 — Evidence pipeline hardening
- Evidence upload uses 3-step S3 presigned flow (presigned URL → direct S3 PUT → `/complete-upload`).
- Evidence file SHA-256 required + verified on the server side (rejects mismatches).
- RLS audit script (`scripts/audit-rls-schema-drift.sql`) confirms 43 tenant tables FORCE ROW LEVEL SECURITY.
- Demo / sandbox auth fallbacks gated behind `ALLOW_DEV_AUTH_IN_PROD` env var, default off.

---

## [v8] — 2026-04-21 — Real auth path
- Email + password + bcrypt (cost 12) login at `/v1/auth/login`.
- 15-min access token + 7-day refresh token; refresh blacklisted in Redis on rotation.
- `/auth/refresh` and `/auth/logout` rate-limited (sliding window) at the Express middleware layer.

---

## [v7] — 2026-04-19 — Multi-tenant base
- 51 Prisma models across 25 NestJS modules.
- Postgres FORCE ROW LEVEL SECURITY on every tenant-scoped table.
- TenantContextInterceptor sets `set_current_tenant(uuid)` on the Postgres session before the controller runs.
- Activity log written by global ActivityLogInterceptor on every mutation.

---

[Keep a Changelog]: https://keepachangelog.com/en/1.1.0/
