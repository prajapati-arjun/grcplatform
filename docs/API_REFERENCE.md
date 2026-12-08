# Secureline GRC — Complete API Reference

**Document type:** API Specification  
**Audience:** Engineering Manager / Backend Developer / Frontend Developer / Integration Engineer  
**Updated:** 2026-05-07  

---

## Quick Reference

| Detail | Value |
|---|---|
| Base URL (local dev) | `http://localhost:3001/api/v1` |
| Swagger UI | `http://localhost:3001/api/docs` |
| API version prefix | `/v1` on all routes |
| Authentication method | `Authorization: Bearer <access_token>` |
| Token lifetime | Access: 15 min · Refresh: 7 days |
| Response format | `application/json` on all endpoints |
| Total endpoints | ~145 |
| Total modules | 22 |

---

## Authentication Flow

```
Step 1 — Login
  POST /auth/login  →  { access_token, refresh_token, user, mfa_required }

Step 2 — MFA (if mfa_required === true)
  POST /auth/mfa/login  { token: "123456", temp_token }  →  { access_token, refresh_token, user }

Step 3 — All API calls
  Authorization: Bearer <access_token>

Step 4 — Token refresh (Axios interceptor handles silently)
  POST /auth/refresh  { refresh_token }  →  { access_token, refresh_token }

Step 5 — Logout
  POST /auth/logout  →  invalidates refresh_token in Redis blacklist
```

---

## Standard Response Formats

### Paginated List
```json
{
  "data": [ ... ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 142,
    "totalPages": 8
  }
}
```

### Validation Error (400)
```json
{
  "statusCode": 400,
  "message": "Validation failed",
  "errors": [{ "field": "email", "message": "must be a valid email" }],
  "timestamp": "2026-05-07T10:30:00.000Z"
}
```

### Unauthorized (401)
```json
{ "statusCode": 401, "message": "Unauthorized" }
```

### Forbidden (403)
```json
{ "statusCode": 403, "message": "Insufficient permissions" }
```

---

## Role Abbreviations Used in This Document

| Label | Meaning |
|---|---|
| Public | No authentication required |
| Auth | Any authenticated user |
| Admin | Tenant admin or higher |
| Manager | Manager role or higher |
| Super Admin | Platform-level super-admin only |

---

## Module Index

| # | Module | Endpoints | Section |
|---|---|---|---|
| 1 | Auth — Core | 6 | [→](#1-auth--core) |
| 2 | Auth — MFA | 5 | [→](#2-auth--mfa) |
| 3 | Auth — SSO | 4 | [→](#3-auth--sso) |
| 4 | Auth — Dev (local only) | 1 | [→](#4-auth--dev-local-only) |
| 5 | Health | 1 | [→](#5-health) |
| 6 | Dashboard | 2 | [→](#6-dashboard) |
| 7 | Controls | 9 | [→](#7-controls) |
| 8 | Compliance | 11 | [→](#8-compliance) |
| 9 | Frameworks | 3 | [→](#9-frameworks) |
| 10 | Audits | 15 | [→](#10-audits) |
| 11 | Evidence | 8 | [→](#11-evidence) |
| 12 | Findings | 6 | [→](#12-findings) |
| 13 | Risks | 9 | [→](#13-risks) |
| 14 | Exceptions | 7 | [→](#14-exceptions) |
| 15 | Vendors | 20 | [→](#15-vendors) |
| 16 | Reports | 5 | [→](#16-reports) |
| 17 | Policies | 5 | [→](#17-policies) |
| 18 | Users | 8 | [→](#18-users) |
| 19 | Roles | 6 | [→](#19-roles) |
| 20 | Tenants | 6 | [→](#20-tenants) |
| 21 | Notifications | 12 | [→](#21-notifications) |
| 22 | Integrations | 19 | [→](#22-integrations) |
| 23 | CSPM | 12 | [→](#23-cspm-cloud-security-posture-management) |
| 24 | Cloud Inventory | 5 | [→](#24-cloud-inventory) |
| 25 | Security Alerts | 8 | [→](#25-security-alerts) |
| 26 | Vulnerabilities | 4 | [→](#26-vulnerabilities) |
| 27 | Attack Paths | 1 | [→](#27-attack-paths) |
| 28 | My Work | 1 | [→](#28-my-work) |
| 29 | Search | 3 | [→](#29-search) |
| 30 | Activity Log | 1 | [→](#30-activity-log) |
| 31 | Analytics | 1 | [→](#31-analytics) |

---

## 1. Auth — Core

> 6 endpoints · No auth required except `GET /auth/me`, `POST /auth/logout`, `POST /auth/switch-tenant`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/auth/login` | Public | Login with email + password. Returns `access_token`, `refresh_token`, `user`, `mfa_required` flag |
| POST | `/auth/mfa/login` | Public | Complete MFA step. Body: `{ token, temp_token }`. Returns full token pair |
| GET | `/auth/me` | Auth | Get current user profile, tenant context, and permission list |
| POST | `/auth/refresh` | Public | Exchange refresh token for new access token. Body: `{ refresh_token }` |
| POST | `/auth/logout` | Auth | Revoke refresh token. Blacklisted in Redis |
| POST | `/auth/switch-tenant` | Super Admin | Switch active tenant context. Body: `{ tenantId }` |

---

## 2. Auth — MFA

> 5 endpoints · All require Auth

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/auth/mfa/status` | Auth | Get current MFA status: enabled flag, active methods |
| POST | `/auth/mfa/setup` | Auth | Begin TOTP setup. Returns QR code URI and TOTP secret |
| POST | `/auth/mfa/verify` | Auth | Verify 6-digit TOTP code and activate MFA. Body: `{ token }` |
| POST | `/auth/mfa/disable` | Auth | Disable MFA. Body: `{ token }` (requires valid TOTP to confirm) |
| POST | `/auth/mfa/recovery-codes/regen` | Auth | Regenerate backup recovery codes |

---

## 3. Auth — SSO

> 4 endpoints · Keycloak/IdP integration scaffold

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/auth/sso/login` | Public | Redirect to configured IdP (Keycloak) login page |
| GET | `/auth/sso/callback` | Public | OAuth2 callback — exchanges authorization code for GRC JWT tokens |
| POST | `/auth/sso/logout` | Auth | Initiate SSO logout and redirect to IdP logout |
| GET | `/auth/sso/status` | Public | Check whether SSO is configured for the requesting tenant |

---

## 4. Auth — Dev (local only)

> 1 endpoint · Environment-guarded (disabled in production)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/auth/dev/login` | Public | Bypass MFA for local development. Body: `{ email }`. Returns full token pair |

---

## 5. Health

> 1 endpoint · No auth

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/health` | Public | Liveness probe. Returns `{ status: "ok", db: "ok", redis: "ok", timestamp }` |

---

## 6. Dashboard

> 2 endpoints · Auth required

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/dashboard/executive` | Auth | Executive view: overall compliance score, risk heatmap, control health %, open finding count, recent activity feed |
| GET | `/dashboard/operator` | Auth | Operator view: my-work task count, overdue items, pending evidence requests, recent uploads |

---

## 7. Controls

> 9 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/controls` | Auth | List controls. Query params: `page`, `limit`, `framework`, `status`, `owner`, `search` |
| POST | `/controls` | Auth | Create control. Body: `{ name, description, framework, ownerId, frequency, automationLevel, ... }` |
| GET | `/controls/:id` | Auth | Get full control detail |
| PATCH | `/controls/:id` | Auth | Partial update of control fields |
| DELETE | `/controls/:id` | Auth | Delete control |
| POST | `/controls/:id/map-requirements` | Auth | Map this control to compliance framework requirements. Body: `{ requirementIds: string[] }` |
| GET | `/controls/:id/evidence` | Auth | List all evidence items linked to this control |
| POST | `/controls/:id/tests` | Auth | Create a control test entry. Body: `{ name, testType, procedure, expectedResult, ... }` |
| GET | `/controls/:id/tests` | Auth | List all tests for this control |

---

## 8. Compliance

> 11 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/compliance/frameworks` | Auth | List all frameworks with current compliance scores |
| GET | `/compliance/frameworks/:frameworkId` | Auth | Framework detail including full requirements list |
| GET | `/compliance/frameworks/:frameworkId/trend` | Auth | Compliance score trend over time for a specific framework |
| GET | `/compliance/frameworks/:id/score` | Auth | Current score breakdown (met / partial / unmet) for a framework |
| GET | `/compliance/posture` | Auth | Multi-framework posture summary across all active frameworks |
| GET | `/compliance/gap-analysis` | Auth | Gap analysis: controls missing evidence, expired, or flagged as failing |
| POST | `/compliance/assessments` | Auth | Create a point-in-time compliance assessment snapshot |
| GET | `/compliance/assessments` | Auth | List assessments. Query: `frameworkId`, `page`, `limit` |
| GET | `/compliance/assessments/:id1/compare/:id2` | Auth | Side-by-side comparison of two assessment snapshots |
| GET | `/compliance/trend` | Auth | Overall compliance trend across all frameworks (last 12 months) |
| GET | `/compliance/score-summary` | Auth | Score summary card across all active frameworks |

---

## 9. Frameworks

> 3 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/frameworks` | Auth | List all compliance frameworks loaded in the platform |
| GET | `/frameworks/:id` | Auth | Get framework detail (name, version, description) |
| GET | `/frameworks/:id/requirements` | Auth | List all requirements for this framework |

---

## 10. Audits

> 15 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/audits` | Auth | List audits. Query: `status`, `type`, `page`, `limit` |
| POST | `/audits` | Auth | Create audit. Body: `{ name, type, scope, startDate, endDate, auditorIds[] }` |
| GET | `/audits/:id` | Auth | Get audit detail |
| PATCH | `/audits/:id` | Auth | Update audit fields |
| DELETE | `/audits/:id` | Auth | Delete audit |
| POST | `/audits/:id/requests` | Auth | Create an evidence request within this audit |
| GET | `/audits/:id/requests` | Auth | List all evidence requests for this audit |
| PATCH | `/audits/:id/requests/:requestId` | Auth | Update evidence request — status, response notes |
| POST | `/audits/:id/findings` | Auth | Create a finding scoped to this audit |
| GET | `/audits/:id/findings` | Auth | List all findings scoped to this audit |
| POST | `/audits/:id/walkthroughs` | Auth | Create a walkthrough record for this audit |
| POST | `/audits/:id/samples` | Auth | Create a sample testing entry |
| GET | `/audits/:id/samples` | Auth | List all sample entries for this audit |
| POST | `/audits/:id/findings/:findingId/retest` | Auth | Submit a retest for a specific finding |
| GET | `/audits/:id/findings/:findingId/retests` | Auth | List all retest entries for a specific finding |

---

## 11. Evidence

> 8 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/evidence` | Auth | List evidence items. Query: `controlId`, `status`, `page`, `limit`, `search` |
| POST | `/evidence/upload-url` | Auth | Request presigned S3 PUT URL for direct-to-storage upload. Body: `{ filename, contentType, controlId }`. Returns `{ uploadUrl, evidenceId }` |
| POST | `/evidence/complete-upload` | Auth | Confirm upload is complete and update evidence status. Body: `{ evidenceId }` |
| GET | `/evidence/:id` | Auth | Get evidence detail |
| POST | `/evidence/:id/review` | Auth | Submit review decision. Body: `{ decision: "approved" \| "rejected", notes }` |
| POST | `/evidence/:id/link` | Auth | Link this evidence to an additional control. Body: `{ controlId }` |
| GET | `/evidence/:id/versions` | Auth | List version history of this evidence item |
| GET | `/evidence/:id/download-url` | Auth | Get presigned S3 GET URL for downloading the evidence file |

> **Note:** Download URL currently uses internal Docker hostname. Fix pending (P0 blocker — see PLATFORM_ROADMAP.md §5).

---

## 12. Findings

> 6 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/findings` | Auth | List findings. Query: `severity`, `status`, `owner`, `page`, `limit`, `search` |
| GET | `/findings/stats` | Auth | Aggregated stats: finding counts by severity and by status |
| GET | `/findings/:id` | Auth | Get finding detail |
| POST | `/findings` | Auth | Create finding. Body: `{ title, severity, status, ownerId, dueDate, rootCause, description }` |
| PUT | `/findings/:id` | Auth | Full replacement update of finding |
| DELETE | `/findings/:id` | Auth | Delete finding |

---

## 13. Risks

> 9 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/risks` | Auth | List risks. Query: `severity`, `status`, `owner`, `page`, `limit`, `search` |
| POST | `/risks` | Auth | Create risk. Body: `{ title, description, category, likelihood, impact, ownerId, treatmentPlan }` |
| GET | `/risks/:id` | Auth | Get risk detail |
| PATCH | `/risks/:id` | Auth | Partial update of risk fields |
| DELETE | `/risks/:id` | Auth | Delete risk |
| POST | `/risks/:id/link-controls` | Auth | Link one or more controls to this risk. Body: `{ controlIds: string[] }` |
| POST | `/risks/:id/assess` | Auth | Submit risk assessment scores. Body: `{ inherentLikelihood, inherentImpact, residualLikelihood, residualImpact, treatmentPlan }` |
| POST | `/risks/:id/recompute` | Auth | Recompute risk score from latest assessment data |
| POST | `/risks/recompute-all` | Admin | Bulk recompute all risk scores for the tenant |

---

## 14. Exceptions

> 7 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/exceptions` | Auth | List exceptions. Query: `status`, `page`, `limit` |
| POST | `/exceptions` | Auth | Create exception. Body: `{ controlId, justification, compensatingControls, expiresAt, riskAcceptanceId? }` |
| GET | `/exceptions/:id` | Auth | Get exception detail |
| PATCH | `/exceptions/:id` | Auth | Update exception fields |
| DELETE | `/exceptions/:id` | Auth | Delete exception |
| POST | `/exceptions/:id/approve` | Manager | Approve exception. Body: `{ notes }` |
| POST | `/exceptions/:id/renew` | Auth | Renew exception. Body: `{ newExpiresAt, justification }` |

---

## 15. Vendors

> 20 endpoints across 4 sub-resources

### 15a. Vendor Core (7 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/vendors` | Auth | List vendors. Query: `riskTier`, `status`, `page`, `limit`, `search` |
| POST | `/vendors` | Auth | Create vendor. Body: `{ name, website, contactEmail, riskTier, services[] }` |
| GET | `/vendors/:id` | Auth | Get vendor detail |
| PATCH | `/vendors/:id` | Auth | Update vendor fields |
| DELETE | `/vendors/:id` | Auth | Delete vendor |
| POST | `/vendors/:id/assessments` | Auth | Create a risk assessment for this vendor |
| GET | `/vendors/:id/assessments` | Auth | List all assessments for this vendor |

### 15b. Vendor Questionnaires (7 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/vendor-questionnaires` | Auth | Create questionnaire template |
| GET | `/vendor-questionnaires` | Auth | List all questionnaires |
| GET | `/vendor-questionnaires/:id` | Auth | Get questionnaire detail including all responses |
| POST | `/vendor-questionnaires/:id/send` | Auth | Email questionnaire to vendor contact |
| POST | `/vendor-questionnaires/:id/submit` | Auth | Submit vendor responses (vendor portal action) |
| GET | `/vendor-questionnaires/:id/score` | Auth | Get computed risk score from questionnaire responses |
| GET | `/vendor-questionnaires/:id/report` | Auth | Generate PDF report for this questionnaire |

### 15c. Vendor Scorecards (6 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/vendor-scorecards` | Auth | Create a vendor scorecard |
| POST | `/vendor-scorecards/calculate` | Auth | Calculate or recalculate scorecard totals |
| GET | `/vendor-scorecards` | Auth | List all scorecards |
| GET | `/vendor-scorecards/history` | Auth | Scorecard score history over time |
| GET | `/vendor-scorecards/:id` | Auth | Get scorecard detail |
| GET | `/vendor-scorecards/risk-matrix` | Auth | Risk matrix view — all vendors plotted by likelihood + impact |

### 15d. Vendor Contracts (7 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/vendor-contracts` | Auth | Create contract. Body: `{ vendorId, name, startDate, endDate, value, terms }` |
| GET | `/vendor-contracts` | Auth | List all contracts |
| GET | `/vendor-contracts/expiring` | Auth | Contracts expiring soon. Query: `days` (default 30) |
| GET | `/vendor-contracts/:id` | Auth | Get contract detail |
| PATCH | `/vendor-contracts/:id` | Auth | Update contract fields |
| DELETE | `/vendor-contracts/:id` | Auth | Delete contract |
| POST | `/vendor-contracts/:id/renew` | Auth | Renew contract. Body: `{ newEndDate, notes }` |

---

## 16. Reports

> 5 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/reports` | Auth | Trigger async report generation. Body: `{ type: "compliance"\|"risk"\|"vendor"\|"executive", format: "pdf"\|"xlsx", frameworkId?, dateRange? }` |
| GET | `/reports` | Auth | List generated reports with status (`generating` / `ready` / `failed`) |
| GET | `/reports/:id` | Auth | Get report metadata and current generation status |
| GET | `/reports/:id/download` | Auth | Presigned S3 GET URL for downloading the report file |
| DELETE | `/reports/:id` | Auth | Delete report record and remove from storage |

---

## 17. Policies

> 5 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/policies` | Auth | List policies. Query: `status`, `page`, `limit` |
| POST | `/policies` | Auth | Create policy. Body: `{ title, description, content, ownerId, reviewDate }` |
| GET | `/policies/:id` | Auth | Get policy detail |
| PATCH | `/policies/:id` | Auth | Update policy fields |
| DELETE | `/policies/:id` | Auth | Delete policy |

---

## 18. Users

> 8 endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/users` | Admin | List all users in the tenant. Query: `role`, `page`, `limit`, `search` |
| POST | `/users` | Admin | Create user directly with assigned role |
| POST | `/users/invite` | Admin | Invite user via email. Body: `{ email, roleId, name }`. Sends invite via AWS SES |
| GET | `/users/me/notifications` | Auth | Get authenticated user's notification list |
| PATCH | `/users/me/preferences` | Auth | Update authenticated user's preferences (theme, timezone, etc.) |
| GET | `/users/:id` | Admin | Get user detail |
| PATCH | `/users/:id` | Admin | Update user — role, status, display name |
| DELETE | `/users/:id` | Admin | Deactivate user (soft delete) |

---

## 19. Roles

> 6 endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/roles/permissions` | Admin | List all available permission codes in the platform |
| GET | `/roles` | Auth | List all roles in the tenant |
| GET | `/roles/:id` | Auth | Get role detail with assigned permissions |
| POST | `/roles` | Admin | Create custom role. Body: `{ name, description, permissions: string[] }` |
| PATCH | `/roles/:id` | Admin | Update role name or permission set |
| DELETE | `/roles/:id` | Admin | Delete role (fails if users are assigned to it) |

---

## 20. Tenants

> 6 endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/tenants` | Super Admin | List all tenants on the platform |
| GET | `/tenants/current` | Auth | Get the authenticated user's current tenant info |
| POST | `/tenants` | Super Admin | Create a new tenant. Body: `{ name, slug, plan }` |
| GET | `/tenants/:id` | Super Admin | Get tenant detail |
| PATCH | `/tenants/:id` | Super Admin | Update tenant name, plan, or config |
| DELETE | `/tenants/:id` | Super Admin | Delete tenant and all associated data |

---

## 21. Notifications

> 12 endpoints across 3 sub-resources

### 21a. In-App Notifications (4 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/notifications` | Auth | List notifications for the authenticated user. Query: `read`, `page`, `limit` |
| GET | `/notifications/unread-count` | Auth | Count of unread notifications for the authenticated user |
| PATCH | `/notifications/:id/read` | Auth | Mark a single notification as read |
| POST | `/notifications/mark-all-read` | Auth | Mark all notifications as read for the authenticated user |

### 21b. Notification Preferences (3 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/notifications/preferences` | Auth | Get per-user notification preferences |
| PUT | `/notifications/preferences` | Auth | Update notification preferences. Body: `{ events: { [eventType]: boolean } }` |
| GET | `/notifications/event-catalogue` | Auth | List all subscribable event types with descriptions |

### 21c. Notification Channels — Admin (5 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/notification-channels` | Admin | Create delivery channel. Body: `{ type: "email"\|"slack"\|"webhook", config: {} }` |
| GET | `/notification-channels` | Admin | List all configured delivery channels |
| PUT | `/notification-channels/:id` | Admin | Update channel configuration |
| DELETE | `/notification-channels/:id` | Admin | Remove channel |
| POST | `/notification-channels/:id/test` | Admin | Send a test notification through this channel |

---

## 22. Integrations

> 19 endpoints across 4 sub-groups

### 22a. Integration CRUD + Lifecycle (11 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/integrations/providers` | Auth | List all supported integration provider types |
| GET | `/integrations` | Auth | List integrations for the tenant |
| POST | `/integrations` | Auth | Create integration. Body: `{ provider, name, config }` |
| GET | `/integrations/:id` | Auth | Get integration detail |
| PATCH | `/integrations/:id` | Auth | Update integration configuration |
| DELETE | `/integrations/:id` | Auth | Delete integration |
| GET | `/integrations/:id/credentials` | Admin | Get stored credentials (values masked) |
| POST | `/integrations/:id/credentials` | Admin | Store or update credentials. Body: `{ credentials: {} }` |
| POST | `/integrations/:id/test-connection` | Auth | Validate connectivity with current credentials |
| POST | `/integrations/:id/sync` | Auth | Trigger an on-demand data sync |
| GET | `/integrations/:id/sync-history` | Auth | List history of all sync runs |

### 22b. Realtime Scanning (2 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/integrations/:id/realtime-scan/enable` | Admin | Enable continuous background scanning |
| POST | `/integrations/:id/realtime-scan/disable` | Admin | Disable continuous background scanning |

### 22c. Asset & Finding Ingestion (4 endpoints)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/integrations/:id/assets` | Auth | List cloud assets discovered by this integration |
| POST | `/integrations/:id/assets/:assetId/link-control` | Auth | Link a discovered asset to a GRC control. Body: `{ controlId }` |
| GET | `/integrations/:id/findings` | Auth | List security findings ingested from this integration |
| POST | `/integrations/:id/findings/:findingId/link` | Auth | Link an ingested finding to a GRC finding record. Body: `{ grcFindingId }` |

### 22d. Inbound Webhooks (2 endpoints)

> These receive push events from external tools. Auth: HMAC signature verification.

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/integrations/webhooks/sonarqube/:integrationId` | HMAC | Receive SonarQube analysis webhook. Automatically creates or updates GRC findings |
| POST | `/integrations/webhooks/jenkins/:integrationId` | HMAC | Receive Jenkins build webhook. Ingests build status and scan results |

### Integration Provider Reference

| `provider` value | Product | Category |
|---|---|---|
| `AWS` | Amazon Web Services | Cloud Infrastructure |
| `AZURE` | Microsoft Azure | Cloud Infrastructure |
| `GCP` | Google Cloud Platform | Cloud Infrastructure |
| `OCI` | Oracle Cloud Infrastructure | Cloud Infrastructure |
| `ORACLE_DB` | Oracle Database | Database |
| `CROWDSTRIKE` | CrowdStrike Falcon | EDR / Endpoint |
| `QUALYS` | Qualys VMDR | Vulnerability Management |
| `TENABLE` | Tenable.io | Vulnerability Management |
| `SPLUNK` | Splunk | SIEM |
| `SERVICENOW` | ServiceNow | ITSM / Ticketing |
| `SLACK` | Slack | Communication |
| `JIRA` | Jira | Issue Tracking |
| `PAGERDUTY` | PagerDuty | Incident Management |
| `SONARQUBE` | SonarQube | Code Quality |
| `JENKINS` | Jenkins | CI/CD |

---

## 23. CSPM (Cloud Security Posture Management)

> 12 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/cspm` | Auth | List CSPM findings. Query: `severity`, `provider`, `service`, `page`, `limit` |
| GET | `/cspm/dashboard` | Auth | Dashboard metrics: findings by severity, compliance score per service |
| POST | `/cspm/scans` | Auth | Create a scan configuration (rules, scope, frequency) |
| GET | `/cspm/scan-runs` | Auth | List all scan run history |
| POST | `/cspm/scan-runs` | Auth | Trigger a new scan run immediately |
| GET | `/cspm/scans/:id` | Auth | Get scan configuration detail |
| GET | `/cspm/compliance-mappings` | Auth | View CSPM finding ↔ GRC control mappings |
| GET | `/cspm/scan-frequencies` | Auth | List available scan frequency options |
| GET | `/cspm/realtime/fast-checks` | Auth | Run a quick posture check without a full scan |
| POST | `/cspm/suppressions` | Auth | Suppress a specific CSPM finding. Body: `{ findingId, reason, expiresAt }` |
| GET | `/cspm/suppressions` | Auth | List all active and historical suppressions |
| POST | `/cspm/suppressions/:id/approve` | Manager | Approve a suppression request |

---

## 24. Cloud Inventory

> 5 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/cloud-inventory` | Auth | List all cloud assets. Query: `provider`, `service`, `region`, `page`, `limit`, `search` |
| POST | `/cloud-inventory/sync` | Auth | Trigger asset sync from a connected cloud provider. Body: `{ integrationId }` |
| GET | `/cloud-inventory/posture` | Auth | Asset posture summary broken down by service and risk level |
| GET | `/cloud-inventory/relationships` | Auth | Asset relationship graph — returns nodes and edges for graph rendering |
| GET | `/cloud-inventory/:id` | Auth | Get full asset detail including relationships and linked findings |

---

## 25. Security Alerts

> 8 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/security-alerts` | Auth | List security alerts. Query: `severity`, `status`, `source`, `page`, `limit` |
| GET | `/security-alerts/stats` | Auth | Alert statistics: counts by severity and by source |
| GET | `/security-alerts/rules` | Auth | List all alert routing rules |
| POST | `/security-alerts/rules` | Admin | Create alert routing rule. Body: `{ name, conditions: {}, actions: {} }` |
| PATCH | `/security-alerts/rules/:ruleId/toggle` | Admin | Enable or disable a specific routing rule |
| GET | `/security-alerts/:id` | Auth | Get alert detail |
| POST | `/security-alerts/:id/acknowledge` | Auth | Acknowledge alert. Body: `{ notes }` |
| POST | `/security-alerts/:id/resolve` | Auth | Resolve alert. Body: `{ resolution, notes }` |

---

## 26. Vulnerabilities

> 4 endpoints · Auth required on all

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/vulnerabilities` | Auth | List vulnerabilities. Query: `severity`, `status`, `asset`, `page`, `limit`, `cve` |
| GET | `/vulnerabilities/stats` | Auth | Vulnerability stats: counts by severity and by age bucket |
| GET | `/vulnerabilities/:id` | Auth | Get vulnerability detail including all affected assets |
| PATCH | `/vulnerabilities/:id/status` | Auth | Update status. Body: `{ status: "open"\|"in-progress"\|"resolved"\|"accepted", notes }` |

---

## 27. Attack Paths

> 1 endpoint · Auth required

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/attack-paths` | Auth | List discovered attack paths. Query: `severity`, `page`, `limit` |

---

## 28. My Work

> 1 endpoint · Auth required

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/my-work` | Auth | Personalised task queue for the authenticated user: pending evidence requests, overdue controls, assigned open findings, upcoming audit deadlines |

---

## 29. Search

> 3 endpoints · Auth required

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/search` | Auth | Global full-text search. Query: `q` (search term), `types[]` (filter by entity type), `page`, `limit`. Searches across controls, risks, findings, evidence, vendors |
| POST | `/search/reindex` | Admin | Trigger full reindex of all tenant data into OpenSearch |
| GET | `/search/health` | Admin | Check OpenSearch connectivity and index status |

---

## 30. Activity Log

> 1 endpoint · Auth required

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/activity-log` | Auth | Immutable audit trail of all tenant actions. Query: `actor`, `resource`, `action`, `from` (ISO date), `to` (ISO date), `page`, `limit` |

---

## 31. Analytics

> 1 endpoint · Auth required

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/analytics` | Auth | Aggregate analytics query. Query: `metric`, `groupBy`, `from` (ISO date), `to` (ISO date) |

---

## Appendix A — Endpoint Count by Module

| Module | Endpoint Count |
|---|---|
| Auth (Core + MFA + SSO + Dev) | 16 |
| Dashboard | 2 |
| Controls | 9 |
| Compliance | 11 |
| Frameworks | 3 |
| Audits | 15 |
| Evidence | 8 |
| Findings | 6 |
| Risks | 9 |
| Exceptions | 7 |
| Vendors (Core + Questionnaires + Scorecards + Contracts) | 27 |
| Reports | 5 |
| Policies | 5 |
| Users | 8 |
| Roles | 6 |
| Tenants | 6 |
| Notifications (In-app + Prefs + Channels) | 12 |
| Integrations (CRUD + Realtime + Assets + Webhooks) | 19 |
| CSPM | 12 |
| Cloud Inventory | 5 |
| Security Alerts | 8 |
| Vulnerabilities | 4 |
| Attack Paths | 1 |
| My Work | 1 |
| Search | 3 |
| Activity Log | 1 |
| Analytics | 1 |
| Health | 1 |
| **Total** | **~145** |

---

## Appendix B — Common Query Parameters

Most list endpoints accept the following standard parameters:

| Parameter | Type | Description |
|---|---|---|
| `page` | integer | Page number (default: 1) |
| `limit` | integer | Records per page (default: 20, max: 100) |
| `search` | string | Free-text search on name/title fields |
| `from` | ISO 8601 date | Start of date range filter |
| `to` | ISO 8601 date | End of date range filter |
