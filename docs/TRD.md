# Technical Requirements Document (TRD)

## Secureline GRC + CSPM Platform

**Version:** 1.0
**Date:** May 19, 2026
**Author:** Secureline Engineering
**Status:** MVP Complete

---

## 1. System Overview

Secureline GRC+CSPM is a multi-tenant SaaS platform built as a monorepo with three application layers:

```
NEWGRC/
├── apps/
│   ├── api/          # NestJS 10 REST API (port 3001)
│   ├── web/          # Next.js 15 / React 19 frontend (port 3000)
│   └── worker/       # Temporal workflow worker (background jobs)
├── packages/         # Shared libraries (types, utils)
├── docker-compose.local.yml
└── docs/
```

---

## 2. Technology Stack

### 2.1 Backend

| Component | Technology | Version/Details |
|-----------|-----------|-----------------|
| Runtime | Node.js | LTS |
| Framework | NestJS | v10 with Fastify adapter |
| Language | TypeScript | Strict mode |
| ORM | Prisma | PostgreSQL provider |
| Auth | JWT | Access + refresh token pair, bcrypt password hashing |
| API Docs | Swagger/OpenAPI | Auto-generated via `@nestjs/swagger` decorators |
| Queue/Jobs | Temporal | Durable workflow orchestration |
| Cache | Redis | Session store, rate limiting, cache |
| File Storage | MinIO (S3-compatible) | Evidence uploads, report artifacts |
| API Versioning | URI-based | `/api/v1/*` prefix |

### 2.2 Frontend

| Component | Technology | Version/Details |
|-----------|-----------|-----------------|
| Framework | Next.js | v15 (App Router) |
| UI Library | React | v19 |
| Language | TypeScript | Strict mode |
| Styling | Tailwind CSS | v4 with custom design system |
| State (Server) | TanStack Query | v5 — API data fetching, caching, fallback |
| State (Client) | Zustand | UI state (breadcrumbs, sidebar, modals) |
| Icons | Lucide React | Consistent icon set |
| Charts | Recharts | Dashboard visualizations |

### 2.3 Infrastructure

| Component | Technology | Details |
|-----------|-----------|---------|
| Database | PostgreSQL | v16, port 5436 (local) |
| Cache | Redis | v7, port 6382 (local) |
| Object Storage | MinIO | S3-compatible, ports 9002 (API) / 9003 (console) |
| Containers | Docker Compose | Local development stack |
| Container Runtime | Docker | Multi-stage builds for API and web |

---

## 3. Architecture

### 3.1 High-Level Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Client (Browser)                      │
│              Next.js 15 / React 19 SPA                  │
│         TanStack Query → useApiWithFallback()           │
└──────────────────────┬──────────────────────────────────┘
                       │ HTTPS / REST
                       ▼
┌─────────────────────────────────────────────────────────┐
│                  NestJS API (port 3001)                  │
│  ┌──────────┐  ┌──────────┐  ┌───────────────────────┐ │
│  │ JWT Auth │  │ Tenant   │  │ Transform Interceptor │ │
│  │ Guard    │  │ Guard    │  │ { success, data, meta}│ │
│  └──────────┘  └──────────┘  └───────────────────────┘ │
│  ┌─────────────────────────────────────────────────┐    │
│  │              28 Module Controllers              │    │
│  │  controls, risks, findings, audits, evidence,   │    │
│  │  compliance, vendors, policies, exceptions,     │    │
│  │  integrations, cloud-security, cspm, ...        │    │
│  └─────────────────────────────────────────────────┘    │
│  ┌──────────────┐  ┌──────────┐  ┌───────────────┐     │
│  │ Prisma ORM   │  │  Redis   │  │    MinIO      │     │
│  │ (RLS ext.)   │  │  Cache   │  │  (S3 compat.) │     │
│  └──────┬───────┘  └──────────┘  └───────────────┘     │
└─────────┼───────────────────────────────────────────────┘
          │                         ┌─────────────────────┐
          ▼                         │  Temporal Worker     │
┌──────────────────┐                │  ┌────────────────┐ │
│   PostgreSQL     │                │  │ 6 Workflows:   │ │
│   58 Models      │                │  │ - Control Test │ │
│   44 Enums       │                │  │ - Evidence Req │ │
│   2009 lines     │                │  │ - Exception    │ │
│   schema         │                │  │ - Finding Rem. │ │
│                  │                │  │ - Integration  │ │
│                  │                │  │ - Scheduled    │ │
└──────────────────┘                └─────────────────────┘
```

### 3.2 Multi-Tenancy Model

The platform implements **row-level tenant isolation**:

- Every request is scoped to a tenant via the `TenantContextInterceptor`
- The `@CurrentTenant()` decorator extracts `tenantId` from the JWT payload
- The `TenantGuard` validates that the authenticated user belongs to the requested tenant
- Prisma RLS extension (`prisma-rls.extension.ts`) adds automatic `WHERE tenant_id = ?` filtering
- Cross-tenant data access is architecturally impossible without the `SUPER_ADMIN` role

### 3.3 Request Pipeline

Every API request flows through:

```
Request
  → RequestIdMiddleware (X-Request-ID header)
  → AuthRateLimitMiddleware (throttling on auth endpoints)
  → JwtAuthGuard (validates access token, extracts user)
  → TenantGuard (validates tenant membership)
  → RolesGuard (checks role-based permissions)
  → OpaAuthGuard (optional — Open Policy Agent fine-grained rules)
  → Controller handler
  → TransformInterceptor (wraps response as { success, data, meta })
  → ActivityLogInterceptor (audit trail for write operations)
```

**Error handling:**
- `HttpExceptionFilter` — standardized HTTP error responses
- `PrismaExceptionFilter` — maps Prisma errors (unique constraint, not found) to HTTP status codes

---

## 4. Database Schema

### 4.1 Model Count and Statistics

- **58 Prisma models** across all domains
- **44 enum types** for status/type fields
- **2,009 lines** of schema definition
- **438 compliance requirements** seeded across 8 frameworks

### 4.2 Core Domain Models

#### Identity and Access
| Model | Purpose |
|-------|---------|
| `Tenant` | Organization/workspace — top-level isolation boundary |
| `User` | Platform user with credentials (bcrypt hashed) |
| `UserTenant` | Many-to-many user-to-tenant membership with role assignment |
| `Role` | Named role with JSON permissions array |

#### Governance
| Model | Purpose |
|-------|---------|
| `Control` | Security/compliance control with lifecycle status |
| `ControlObjective` | Grouping of related controls |
| `ControlTest` | Test execution record (pass/fail/exception) |
| `Risk` | Risk register entry with likelihood/impact scoring |
| `RiskControlLink` | Many-to-many risk-to-control mapping |
| `Framework` | Compliance framework definition (ISO, SOC 2, etc.) |
| `TenantFramework` | Tenant adoption of a framework |
| `Requirement` | Individual framework requirement/control objective |
| `RequirementMapping` | Control-to-Requirement mapping with strength rating |
| `ComplianceAssessment` | Point-in-time assessment of a requirement |

#### Assurance
| Model | Purpose |
|-------|---------|
| `Audit` | Audit engagement with lifecycle (planning to closed) |
| `AuditRequest` | Document/evidence request within an audit |
| `AuditWalkthrough` | Walkthrough record with observations |
| `AuditSample` | Statistical sampling configuration |
| `AuditRetest` | Follow-up testing of remediated findings |
| `Finding` | Audit or security finding with severity |
| `CAPAAction` | Corrective/preventive action for a finding |
| `EvidenceItem` | Uploaded evidence file with metadata |
| `EvidenceVersion` | Version history for evidence files |
| `EvidenceLink` | Many-to-many evidence-to-control mapping |
| `EvidenceRequest` | Request for evidence from a control owner |
| `Exception` | Approved deviation from a control requirement |

#### Third-Party Risk
| Model | Purpose |
|-------|---------|
| `Vendor` | Third-party vendor with tier classification |
| `VendorAssessment` | Periodic vendor risk assessment |
| `VendorQuestionnaire` | Due diligence questionnaire instance |
| `VendorQuestion` | Individual question in a questionnaire |
| `VendorResponse` | Vendor response to a question |
| `VendorContract` | Contract metadata and renewal tracking |
| `VendorScorecard` | Calculated vendor risk scorecard |

#### Cloud Security (CSPM)
| Model | Purpose |
|-------|---------|
| `Integration` | Cloud provider connection (AWS/Azure/GCP/Slack/Jira) |
| `IntegrationCredential` | Encrypted credentials for integrations |
| `IntegrationSyncJob` | Sync job execution history |
| `ConnectorAsset` | Discovered cloud asset (EC2, S3, IAM Role, etc.) |
| `ConnectorFinding` | Security finding from cloud scanning |
| `CspmScanRun` | CSPM scan execution record |
| `CspmFindingSuppression` | Suppressed/acknowledged findings |
| `CspmComplianceMapping` | CSPM finding-to-framework requirement mapping |
| `CspmAlertRule` | Custom alert rule configuration |

#### Platform
| Model | Purpose |
|-------|---------|
| `ActivityLog` | Audit trail for all write operations |
| `Comment` | Threaded comments on any entity |
| `Notification` | In-app notification with read/unread state |
| `NotificationChannel` | Notification delivery channel (email/slack/webhook) |
| `UserNotificationPreference` | Per-user notification settings |
| `Tag` | Tagging system for categorization |
| `CustomFieldDefinition` | Tenant-defined custom fields |
| `CustomFieldValue` | Values for custom fields on entities |
| `Report` | Generated report with parameters and output |
| `Workflow` | Configurable approval/automation workflow |
| `WorkflowExecution` | Workflow instance execution record |
| `Template` | Reusable template (also used for Policies) |
| `BusinessUnit` | Organizational unit for grouping |
| `EmailSuppression` | Email bounce/complaint suppression list |

### 4.3 Key Enums

| Enum | Values |
|------|--------|
| `ControlStatus` | DRAFT, ACTIVE, UNDER_REVIEW, NEEDS_IMPROVEMENT, DEPRECATED |
| `RiskStatus` | IDENTIFIED, ASSESSING, OPEN, MITIGATING, CLOSED, ACCEPTED |
| `AuditStatus` | PLANNING, IN_PROGRESS, PLANNED, FIELDWORK, REVIEW, FINAL, CLOSED |
| `AuditType` | INTERNAL, EXTERNAL, REGULATORY, SELF_ASSESSMENT |
| `FindingSeverity` | CRITICAL, HIGH, MEDIUM, LOW, INFORMATIONAL |
| `FindingStatus` | DRAFT, OPEN, IN_REMEDIATION, RESOLVED, CLOSED, ACCEPTED |
| `ExceptionStatus` | DRAFT, PENDING_APPROVAL, APPROVED, REJECTED, EXPIRED, REVOKED |
| `VendorTier` | TIER_1, TIER_2, TIER_3, TIER_4 |
| `VendorStatus` | PROSPECTIVE, ACTIVE, ON_HOLD, OFFBOARDING, TERMINATED |
| `Classification` | PUBLIC, INTERNAL, CONFIDENTIAL, RESTRICTED |
| `ReviewStatus` | PENDING, APPROVED, REJECTED, EXPIRED |

---

## 5. API Architecture

### 5.1 Endpoint Summary

**41 controllers** exposing REST endpoints under `/api/v1/`:

| Domain | Endpoints | Key Routes |
|--------|-----------|------------|
| **Auth** | 4 controllers | `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/mfa/*`, `/auth/sso/*` |
| **Dashboard** | 1 | `/dashboard/executive` |
| **Controls** | 1 | `/controls`, `/controls/:id` |
| **Risks** | 1 | `/risks`, `/risks/:id` |
| **Findings** | 1 | `/findings`, `/findings/:id` |
| **Evidence** | 1 | `/evidence`, `/evidence/:id` |
| **Audits** | 1 | `/audits`, `/audits/:id` |
| **Compliance** | 1 | `/compliance/posture`, `/compliance/gap` |
| **Frameworks** | 1 | `/frameworks`, `/frameworks/:id` |
| **Exceptions** | 1 | `/exceptions`, `/exceptions/:id` |
| **Vendors** | 4 | `/vendors`, `/vendors/:id/questionnaires`, `/vendors/:id/contracts`, `/vendors/:id/scorecards` |
| **Policies** | 1 | `/policies`, `/policies/:id` |
| **Reports** | 1 | `/reports`, `/reports/:id` |
| **Cloud Security** | 5 | `/cloud-inventory`, `/security-alerts`, `/vulnerabilities`, `/attack-paths`, `/cspm` |
| **Integrations** | 2 | `/integrations`, `/integrations/webhooks` |
| **Users** | 1 | `/users`, `/users/:id` |
| **Roles** | 1 | `/roles`, `/roles/:id` |
| **Tenants** | 1 | `/tenants`, `/tenants/current` |
| **Admin** | 3 | `/templates`, `/workflows`, `/workflow-executions` |
| **Platform** | 5 | `/search`, `/notifications`, `/activity-log`, `/analytics`, `/my-work`, `/settings`, `/health` |

### 5.2 Response Envelope

All successful responses are wrapped by `TransformInterceptor`:

```json
{
  "success": true,
  "data": { "...payload..." },
  "meta": {
    "total": 42,
    "page": 1,
    "limit": 20
  }
}
```

Error responses follow:

```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Control not found",
    "statusCode": 404
  }
}
```

### 5.3 Authentication Flow

```
1. POST /auth/login { email, password }
   Returns { tokens: { accessToken, refreshToken }, user: { ... } }

2. All subsequent requests include:
   Authorization: Bearer <accessToken>

3. Token refresh:
   POST /auth/refresh { refreshToken }
   Returns new { accessToken, refreshToken }

4. MFA (optional):
   POST /auth/mfa/setup — returns QR code for TOTP
   POST /auth/mfa/verify { code } — validates TOTP

5. SSO (optional):
   GET /auth/sso/:provider — OAuth2 redirect
   GET /auth/sso/:provider/callback — token exchange
```

### 5.4 Rate Limiting

- Auth endpoints: Configurable via `AuthRateLimitMiddleware`
- Per-IP and per-user throttling
- Redis-backed token bucket

---

## 6. Frontend Architecture

### 6.1 Routing (Next.js App Router)

```
app/
├── (auth)/
│   ├── login/page.tsx
│   └── register/page.tsx
├── (dashboard)/
│   ├── page.tsx                    # Executive Dashboard
│   ├── my-work/page.tsx
│   ├── cloud-security/dashboard/
│   ├── cloud-inventory/
│   ├── security-alerts/
│   ├── vulnerabilities/
│   ├── attack-paths/
│   ├── investigate/
│   ├── code-to-cloud/
│   ├── identity-security/
│   ├── data-security/
│   ├── controls/
│   ├── risks/
│   ├── compliance/
│   ├── policies/
│   ├── exceptions/
│   ├── audits/
│   ├── control-validation/
│   ├── evidence/
│   ├── findings/
│   ├── vendors/
│   ├── reports/
│   ├── settings/
│   └── admin/ (users, roles, tenants, workflows, templates)
```

**45 page routes** total (including detail views like `/controls/:id`, `/risks/:id`, etc.)

### 6.2 Data Fetching Pattern

All pages use the `useApiWithFallback` hook pattern:

```typescript
// 1. TanStack Query wrapper with fallback
const { data } = useLiveControls();

// 2. Hook tries real API first
const { data } = await api.get('/controls');
const items = transformKeys(data.data ?? data); // snake to camelCase

// 3. Falls back to static data on network error (dev mode)
fallbackData: CONTROLS // from @/data/live-data.ts

// 4. Page applies normalizer for field mapping
const CONTROLS = rawControls.map(normalizeControl);
```

### 6.3 State Management

- **Server state:** TanStack Query v5 — handles caching, refetching, optimistic updates
- **UI state:** Zustand store for sidebar collapse, breadcrumbs, theme, modals
- **No Redux** — deliberate choice to keep state management lightweight

### 6.4 Component Architecture

- **Layouts:** `sidebar.tsx` with role-based navigation, collapsible groups, badge counts
- **Design system:** Custom CSS classes (`card`, `btn`, `btn-primary`, `form-input`, `data-table`, `heading-1`, `page-section`) via Tailwind
- **Status badges:** Centralized `getStatusBadgeClass()` / `getStatusLabel()` utilities for consistent status rendering
- **Coming Soon:** Reusable `ComingSoon` component for planned features with ETA and capability list

---

## 7. Background Processing (Temporal)

### 7.1 Workflows

| Workflow | Purpose |
|----------|---------|
| `control-test-schedule` | Schedules periodic control testing, records results |
| `evidence-request` | Sends evidence requests to control owners, tracks deadlines, sends reminders |
| `exception-approval` | Multi-step approval chain for exception requests |
| `finding-remediation` | Tracks finding remediation lifecycle, escalates overdue items |
| `integration-sync` | Syncs cloud assets and findings from connected providers |
| `scheduled-sync` | Recurring scheduled sync for all active integrations |

### 7.2 Activities

| Activity Module | Operations |
|----------------|------------|
| `audit.activities` | Audit lifecycle state transitions |
| `control.activities` | Control test execution and result recording |
| `evidence.activities` | Evidence request delivery and status updates |
| `integration-sync.activities` | Cloud API calls, asset/finding upsert |
| `notification.activities` | Email/Slack/webhook notification delivery |

---

## 8. Security Architecture

### 8.1 Authentication and Authorization

| Layer | Implementation |
|-------|---------------|
| Password storage | bcrypt with configurable rounds |
| Token format | JWT (access + refresh pair) |
| Token storage | Access token in memory, refresh in httpOnly cookie |
| MFA | TOTP-based (Google Authenticator compatible) |
| SSO | OAuth2/OIDC with configurable providers |
| RBAC | 5 system roles with JSON permission arrays |
| ABAC | OPA (Open Policy Agent) integration for fine-grained rules |
| SoD | `@RequiresSoD()` decorator for separation-of-duties enforcement |
| Admin bypass prevention | `@DenyAdminBypass()` decorator for sensitive operations |

### 8.2 Data Security

| Concern | Implementation |
|---------|---------------|
| Tenant isolation | Row-level security via Prisma RLS extension |
| Credential storage | `CredentialVaultService` with encryption at rest |
| Input validation | class-validator DTOs on all endpoints |
| SQL injection | Prisma parameterized queries (no raw SQL) |
| XSS prevention | React auto-escaping, no unsafe HTML rendering |
| CORS | Configurable origin allowlist |
| Rate limiting | Redis-backed per-IP/per-user throttling |
| Audit trail | `ActivityLogInterceptor` on all write operations |
| File uploads | MinIO with per-tenant bucket isolation |
| Soft deletes | `deletedAt` column on all major models |

### 8.3 Request Tracing

- `RequestIdMiddleware` assigns a UUID to every request via `X-Request-ID` header
- Request ID propagates through logs and activity records
- Enables end-to-end request tracing across API and worker

---

## 9. Integration Architecture

### 9.1 Cloud Providers

| Provider | Capabilities | Real-time CSPM |
|----------|-------------|----------------|
| AWS | Asset inventory, Security Hub findings, GuardDuty alerts, Config rules | Supported |
| Azure | Resource inventory, Defender findings, policy compliance | Supported |
| GCP | Asset inventory, Security Command Center findings | Supported |
| OCI | Asset inventory | Not supported for real-time |

### 9.2 Collaboration Tools

| Tool | Integration Type |
|------|-----------------|
| Slack | Notification delivery, alert forwarding |
| Jira | Finding-to-ticket sync (planned bi-directional) |

### 9.3 Webhook Support

- Inbound webhooks: `/integrations/webhooks` for receiving events from external systems
- Outbound webhooks: Configurable per notification channel
- SNS bounce handling: `/internal/sns-bounce` for email delivery management

---

## 10. Deployment

### 10.1 Local Development (Docker Compose)

```yaml
services:
  postgres:    # PostgreSQL 16, port 5436
  redis:       # Redis 7, port 6382
  minio:       # MinIO S3, ports 9002/9003
  api:         # NestJS API, port 3001
  web:         # Next.js 15, port 3000
```

### 10.2 Seed Data

The seed script (`prisma/seed.ts`) creates a complete demo environment:

| Data | Count |
|------|-------|
| Tenant | 1 (Acme Corporation) |
| Users | 5 (admin, auditor, control owner, risk manager, executive) |
| Roles | 5 (Super Admin, GRC Admin, Auditor, Control Owner, Executive Viewer) |
| Frameworks | 8 (ISO 27001, SOC 2, NIST CSF, HIPAA, PCI DSS, DPDP, CIS v8, GDPR) |
| Requirements | 438 (across all frameworks) |
| Controls | Seeded with requirement mappings |
| Risks | Seeded with risk-control links |
| Audits | 1 (with requests, walkthroughs, findings) |
| Evidence | Seeded with control links |
| Exceptions | Seeded with approval chains |
| Vendors | 3+ (with contracts, questionnaires) |
| Activity Log | Seeded with sample entries |
| Business Units | Seeded for organizational grouping |

### 10.3 Environment Variables

Key configuration (from `.env` / Docker):

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_SECRET` | JWT signing key |
| `JWT_EXPIRY` | Access token TTL |
| `MINIO_ENDPOINT` / `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` | Object storage config |
| `DEFAULT_SEED_PASSWORD` | Demo user password (bcrypt hashed) |
| `OPA_URL` | Open Policy Agent endpoint (optional) |
| `TEMPORAL_ADDRESS` | Temporal server address |

---

## 11. Testing

### 11.1 Existing Test Coverage

| Type | Location | Example |
|------|----------|---------|
| Unit tests | `*.spec.ts` alongside source | `auth-rate-limit.spec.ts`, `tenant-context.interceptor.spec.ts` |
| Integration tests | `*.spec.ts` in service files | `integrations.service-realtime.spec.ts` |
| E2E tests | `apps/api/test/` | API endpoint testing |

### 11.2 Test Strategy

- **Unit tests:** Service logic, guards, interceptors, utility functions
- **Integration tests:** Database queries, multi-service interactions
- **E2E tests:** Full HTTP request lifecycle through the API
- **Frontend:** Manual verification via browser (automated E2E with Playwright planned)

---

## 12. Code Metrics

| Metric | Value |
|--------|-------|
| Backend modules | 28 |
| API controllers | 41 |
| API services | 64 |
| Prisma models | 58 |
| Prisma enums | 44 |
| Schema lines | 2,009 |
| Frontend pages | 45 |
| Custom hooks | 15+ |
| Temporal workflows | 6 |
| Temporal activities | 5 modules |
| Compliance requirements | 438 |
| Compliance frameworks | 8 |

---

*End of TRD*
