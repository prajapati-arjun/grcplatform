# Secureline GRC — Platform Roadmap & Feature Status

**Document type:** Technical Product Overview  
**Audience:** Engineering Manager / Technical Lead / Product Owner  
**Updated:** 2026-05-07 | Branch: `feat/wave-A-eod-2026-05-02` | CI: Build #13 ✅ All 12 stages green

---

## Executive Summary

Secureline GRC is a **multi-tenant, enterprise-grade Governance, Risk & Compliance (GRC) platform** built on a modern full-stack architecture (NestJS + Next.js). The platform serves CISO, GRC Manager, Compliance Analyst, Internal/External Auditor, Risk Manager, Control Owner, Vendor Risk Analyst, and Executive personas.

**Current state at a glance:**

| Dimension | Count / Status |
|---|---|
| Backend API modules | 22 modules |
| Total REST API endpoints | ~145 endpoints |
| Frontend screens | 42 pages (auth + dashboard) |
| Screens fully wired to real API | 21 pages ✅ |
| Screens using mock/static data | 18 pages ⚠️ |
| CI/CD pipeline stages | 12 stages (4 hard gates) |
| Compliance frameworks in seed data | 8 frameworks, 438 requirements |
| Supported cloud / security integrations | 15 provider types |
| Build health | Passing (Jenkins #13) |

---

## 1. Technology Stack

### 1.1 Backend (`apps/api`)

| Category | Technology | Version | Purpose |
|---|---|---|---|
| Runtime Framework | NestJS | 10.x | Modular REST API, dependency injection |
| Language | TypeScript | 5.3 | Type-safe server-side code |
| ORM | Prisma | 5.9 | Database schema, migrations, query builder |
| Primary Database | PostgreSQL | 16 | Persistent data store (45 models) |
| Cache / Session | Redis (ioredis) | 5.x | Token blacklist, queue broker, session cache |
| Object Storage | MinIO (local) / AWS S3 | SDK v3 | Evidence files, generated reports |
| Search Engine | OpenSearch | 2.x | Full-text global search (module scaffolded) |
| Job Queue | Bull (Redis-backed) | 4.x | Async report generation, scan jobs |
| Scheduler | @nestjs/schedule | 4.x | Cron jobs — sync triggers, expiry checks |
| Realtime Push | Socket.IO | 4.x | Live notifications, scan progress |
| Authentication | Passport + JWT + TOTP (otplib) | — | JWT auth, MFA, SSO scaffold |
| PDF Generation | PDFKit | 0.18 | Compliance / executive PDF reports |
| Excel Generation | ExcelJS | 4.x | XLSX exports |
| Email Delivery | Nodemailer + AWS SES v2 | — | Invitations, notifications, alerts |
| API Documentation | Swagger (@nestjs/swagger) | 7.x | Auto-generated OpenAPI docs at `/api/docs` |
| Logging | Winston + nest-winston | 3.x | Structured JSON logs |
| **Cloud Integrations — AWS** | AWS SDK v3 | v3 | EC2, IAM, S3, GuardDuty, SecurityHub, Config, CloudTrail, Lambda, RDS, SES |
| **Cloud Integrations — Azure** | Azure SDK | Latest | Compute, Network, Storage, Security, SQL, CosmosDB, PostgreSQL, AKS, Policy, Monitor |
| **Cloud Integrations — Google** | googleapis | Latest | GCP asset discovery, identity |
| **Cloud Integrations — Oracle** | oracledb | 6.x | Oracle DB connector |

### 1.2 Frontend (`apps/web`)

| Category | Technology | Version | Purpose |
|---|---|---|---|
| Framework | Next.js App Router | 14.x | SSR/SSG, routing, API routes |
| Language | TypeScript | 5.x | Type-safe frontend code |
| Styling | Tailwind CSS | 3.x | Utility-first CSS |
| UI Components | shadcn/ui (Radix primitives) | — | Accessible component library |
| Data Fetching | TanStack Query (React Query v5) | — | Server state, caching, optimistic updates |
| Forms | React Hook Form + Zod | — | Schema-validated forms |
| Charts & Visualisation | Recharts | — | Compliance trend, risk heatmap, score charts |
| Data Tables | TanStack Table | — | Sortable, filterable, paginated tables |
| Icons | Lucide React | — | Consistent icon set |
| Animations | Framer Motion | — | Page transitions, loading states |
| HTTP Client | Axios | 1.x | API calls with JWT interceptors + refresh logic |
| Date Utilities | date-fns | — | Date formatting, relative time |

### 1.3 Infrastructure & DevOps

| Component | Tool / Version | Notes |
|---|---|---|
| Local Dev Environment | Docker Compose (`docker-compose.local.yml`) | Runs PostgreSQL, Redis, MinIO, API, Web |
| CI/CD Server | Jenkins 2.555.1 (native macOS) | Declarative pipeline, 12 stages |
| Code Quality Gate | SonarQube 10.6 Community (Docker) | Blocks merge on new violations |
| Container Vulnerability Scan | Trivy | Scans built images for HIGH/CRITICAL CVEs |
| Container Runtime | Docker (local daemon) | Build + run, no registry in dev |
| API Gateway | Express (built into NestJS) | No separate gateway in dev |
| Reverse Proxy | Nginx (planned for prod) | Not running in local dev |

---

## 2. System Architecture

```
┌──────────────────────────────────────────────┐
│              Browser / Web Client            │
│  Next.js 14 App Router  — localhost:3000     │
│  TanStack Query · shadcn/ui · Recharts       │
└─────────────────────┬────────────────────────┘
                      │  REST  /api/v1/*
                      │  WebSocket (Socket.IO)
┌─────────────────────▼────────────────────────┐
│          NestJS REST API  — localhost:3001   │
│  22 modules · Prisma ORM · Passport JWT      │
│  Bull queues · Scheduled jobs · Swagger docs │
└──────┬────────────┬────────────┬─────────────┘
       │            │            │
       ▼            ▼            ▼
  PostgreSQL      Redis       MinIO / S3
  port 5436      port 6380   port 9000/9001
  (45 models)   (cache +    (evidence +
                 queues)      reports)
                    │
                    └── OpenSearch (scaffolded, port 9200)
```

**Multi-tenancy model:** Every authenticated request carries a `tenantId` decoded from the JWT. All Prisma queries are tenant-scoped at the service layer. A `SuperAdmin` role can switch tenant context via `POST /auth/switch-tenant` — no other role has cross-tenant visibility.

---

## 3. Feature Modules — Detailed Status

### Legend
| Symbol | Meaning |
|---|---|
| ✅ Full | Backend API built + Frontend wired to real data |
| 🔶 Partial | Backend API built; frontend still on mock/static data |
| 🔲 Scaffold | UI or API skeleton exists; not functional end-to-end |
| ❌ Planned | Feature planned; no meaningful implementation yet |

---

### 3.1 Authentication & Identity Management ✅ Full

**Business value:** Secure, enterprise-grade login with MFA and SSO readiness.

| Feature | Status | Notes |
|---|---|---|
| Email + password login | ✅ | JWT access token (15 min) + refresh token (7 days) |
| TOTP (app-based) MFA | ✅ | QR setup, verify, disable, recovery code regen |
| MFA challenge on login | ✅ | `temp_token` flow, full token issued after TOTP confirm |
| Token refresh (silent) | ✅ | Axios interceptor auto-refreshes on 401 |
| Logout (token revocation) | ✅ | Refresh token blacklisted in Redis |
| SSO / Keycloak integration | 🔲 | Scaffold present (`/auth/sso/*`); full IdP config needed |
| Multi-tenant switching | ✅ | Super-admin can switch between tenants |
| Dev bypass login | ✅ | `POST /auth/dev/login` — local testing only, env-guarded |

---

### 3.2 Dashboard ✅ Full

**Business value:** Single-pane visibility for executives and daily operators.

| Dashboard | Status | Data Points |
|---|---|---|
| Executive Dashboard | ✅ | Compliance score, risk heatmap, control health %, open findings count, recent activity feed |
| Operator Dashboard | ✅ | My-work task count, overdue items, pending evidence requests, recent uploads |

---

### 3.3 Controls Management ✅ Full

**Business value:** Central registry of all security and compliance controls with test evidence.

| Feature | Status | Notes |
|---|---|---|
| List / search / filter controls | ✅ | Filter by framework, status, owner, free-text search |
| Create / update / delete control | ✅ | Full CRUD |
| Map control → compliance requirements | ✅ | One control → many requirements (crosswalk) |
| Link evidence to control | ✅ | `GET /controls/:id/evidence` |
| Control tests | ✅ | Create test, list tests per control |
| Control detail page | 🔶 | List page fully wired; detail page partially wired |

---

### 3.4 Compliance Frameworks ✅ Full

**Business value:** Real-time compliance posture across 8 frameworks, gap analysis, trend reporting.

| Feature | Status | Notes |
|---|---|---|
| Framework listing with scores | ✅ | Per-framework compliance % |
| Framework requirements drill-down | ✅ | Full requirements list per framework |
| Compliance posture (multi-framework) | ✅ | Aggregate view across all active frameworks |
| Gap analysis | ✅ | Controls missing evidence, expired, or failing |
| Trend data (12-month history) | ✅ | Score trend per framework |
| Compliance score summary | ✅ | Cross-framework score card |
| Assessment snapshots | ✅ | Create point-in-time snapshots, compare two |
| Pre-loaded frameworks | ✅ | SOC 2 Type II, ISO 27001, NIST CSF, PCI DSS, HIPAA, GDPR, CIS Controls, FedRAMP |

---

### 3.5 Audit Management ✅ Full

**Business value:** End-to-end audit lifecycle — from planning to finding closure and retest.

| Feature | Status | Notes |
|---|---|---|
| Audit CRUD | ✅ | Name, type, scope, date range, assigned auditors |
| Evidence requests within audit | ✅ | Create, list, update status/response |
| Findings within audit | ✅ | Create and list audit-specific findings |
| Walkthrough records | ✅ | Documented walkthrough entries |
| Sample testing | ✅ | Sample entries per audit |
| Finding retest workflow | ✅ | Submit retest, list retest history per finding |
| Audit detail page | 🔶 | List page wired; detail page uses mock data |

---

### 3.6 Evidence Management ✅ Full

**Business value:** Defensible, versioned evidence tied directly to controls and audits.

| Feature | Status | Notes |
|---|---|---|
| List evidence with filters | ✅ | Filter by control, status, search |
| File upload (S3 presigned flow) | ✅ | Client uploads directly to MinIO/S3; metadata stored in DB |
| File download (presigned URL) | 🔶 | API ready; presigned URL uses internal Docker endpoint — browser-facing fix pending (P0) |
| Evidence review / approval | ✅ | Approve or reject with notes |
| Link evidence to control | ✅ | Many-to-many evidence ↔ control |
| Version history | ✅ | Track every upload version |
| Evidence detail page | 🔶 | API ready; detail page uses mock data |

**Known issue:** Evidence download URLs are generated using the internal Docker hostname (`minio:9000`). Browser cannot resolve this. Fix: add `S3_PUBLIC_ENDPOINT=http://localhost:9000` env var and split the S3 client. **This is the current P0 blocker.**

---

### 3.7 Findings & CAPA ✅ Full

**Business value:** Track, own, and close security findings with full corrective action accountability.

| Feature | Status | Notes |
|---|---|---|
| List / search / filter findings | ✅ | By severity, status, owner |
| Create / update / delete finding | ✅ | Title, severity, status, owner, due date, root cause |
| Finding statistics | ✅ | `GET /findings/stats` — by severity and status |
| Retest (within audit) | ✅ | Via audit module (`POST /audits/:id/findings/:findingId/retest`) |

---

### 3.8 Risk Management ✅ Full

**Business value:** Quantified risk register with inherent/residual scoring and control linkage.

| Feature | Status | Notes |
|---|---|---|
| Risk CRUD | ✅ | Category, likelihood, impact, owner, treatment plan |
| Risk assessment scoring | ✅ | Inherent + residual score, treatment plan |
| Link controls to risk | ✅ | Many-to-many risk ↔ control |
| Score recompute | ✅ | Single risk or bulk tenant-wide recompute |
| Risk detail page | 🔶 | API ready (`GET /risks/:id`); detail page uses mock data |

---

### 3.9 Policy Exceptions ✅ Full

**Business value:** Tracked, time-boxed exceptions with enforced approval and renewal workflows.

| Feature | Status | Notes |
|---|---|---|
| Exception CRUD | ✅ | Justification, compensating controls, expiry date |
| Approval workflow | ✅ | Manager-role approval required |
| Renewal workflow | ✅ | New expiry + justification on renewal |

---

### 3.10 Vendor Risk Management ✅ Full

**Business value:** Third-party risk lifecycle — from onboarding through ongoing scoring and contract tracking.

| Feature | Status | Notes |
|---|---|---|
| Vendor CRUD | ✅ | Name, website, contact, risk tier, services |
| Vendor risk assessments | ✅ | Create and list assessments per vendor |
| Vendor questionnaires | ✅ | Create template, send via email, vendor submit, auto-score, PDF report |
| Vendor scorecards | ✅ | Create, calculate, history, risk matrix view |
| Vendor contracts | ✅ | CRUD, renew, expiring-contracts list with configurable day window |

---

### 3.11 Reports ✅ Full

**Business value:** On-demand compliance, risk, and executive reports in PDF and Excel formats.

| Feature | Status | Notes |
|---|---|---|
| Trigger report generation | ✅ | Async; stored in MinIO `grc-reports-local` bucket |
| List generated reports | ✅ | With status (generating / ready / failed) |
| Download report | ✅ | Presigned S3 URL for download |
| Delete report | ✅ | |
| PDF output | ✅ | PDFKit |
| Excel / XLSX output | ✅ | ExcelJS |
| Supported report types | ✅ | `compliance`, `risk`, `vendor`, `executive` |

---

### 3.12 Policy Management ✅ Full

**Business value:** Centralised policy registry with ownership and review dates.

| Feature | Status |
|---|---|
| Policy CRUD | ✅ |
| Owner + review date tracking | ✅ |

---

### 3.13 User & Access Management ✅ Full

**Business value:** Tenant-scoped user lifecycle with role-based access control and email invitations.

| Feature | Status | Notes |
|---|---|---|
| User CRUD | ✅ | Create, list, update, deactivate |
| Email invitation | ✅ | `POST /users/invite` — sends invite via AWS SES |
| User notification preferences | ✅ | Per-user preference update |
| Custom roles | ✅ | Create roles with granular permission sets |
| Permissions catalogue | ✅ | `GET /roles/permissions` |
| Tenant management (super-admin) | ✅ | Full CRUD on tenants |

---

### 3.14 Notifications ✅ Full

**Business value:** Real-time in-app alerts with multi-channel delivery (email, Slack, webhook).

| Feature | Status | Notes |
|---|---|---|
| In-app notification feed | ✅ | List, unread count, mark read, mark all read |
| Notification preferences | ✅ | Per-user preference get/update |
| Event catalogue | ✅ | All subscribable event types listed |
| Notification channels (admin) | ✅ | Email, Slack, webhook; CRUD + test send |
| AWS SNS bounce handling | ✅ | Internal endpoint for SES bounce/complaint callbacks |

---

### 3.15 Integrations ✅ Full

**Business value:** Connect cloud infrastructure, SIEM, ticketing, and DevSecOps tools to auto-ingest findings into the GRC platform.

| Feature | Status | Notes |
|---|---|---|
| Integration CRUD | ✅ | 15 supported providers (see list below) |
| Credential vault | ✅ | Store and retrieve masked credentials |
| Connection test | ✅ | On-demand connectivity validation |
| On-demand sync | ✅ | Trigger pull from connected provider |
| Sync history | ✅ | Log of all sync runs |
| Realtime scanning enable/disable | ✅ | Toggle continuous scan per integration |
| Asset discovery | ✅ | `GET /integrations/:id/assets` |
| Asset → control linkage | ✅ | Link a discovered cloud asset to a GRC control |
| Finding ingestion | ✅ | `GET /integrations/:id/findings` |
| Finding → GRC link | ✅ | Link an ingested finding to a GRC finding record |
| SonarQube inbound webhook | ✅ | `POST /integrations/webhooks/sonarqube/:id` — HMAC-verified |
| Jenkins inbound webhook | ✅ | `POST /integrations/webhooks/jenkins/:id` — HMAC-verified |

**Supported providers:**

| Code | Product | Category |
|---|---|---|
| `AWS` | Amazon Web Services | Cloud |
| `AZURE` | Microsoft Azure | Cloud |
| `GCP` | Google Cloud Platform | Cloud |
| `OCI` | Oracle Cloud Infrastructure | Cloud |
| `ORACLE_DB` | Oracle Database | Database |
| `CROWDSTRIKE` | CrowdStrike Falcon | EDR / Threat |
| `QUALYS` | Qualys VMDR | Vulnerability |
| `TENABLE` | Tenable.io | Vulnerability |
| `SPLUNK` | Splunk | SIEM |
| `SERVICENOW` | ServiceNow | ITSM |
| `SLACK` | Slack | Communication |
| `JIRA` | Jira | Ticketing |
| `PAGERDUTY` | PagerDuty | Incident |
| `SONARQUBE` | SonarQube | Code Quality |
| `JENKINS` | Jenkins | CI/CD |

---

### 3.16 Cloud Security Posture Management (CSPM) ✅ Full

**Business value:** Continuous cloud configuration compliance — findings mapped to GRC controls automatically.

| Feature | Status | Notes |
|---|---|---|
| CSPM findings list | ✅ | Filter by severity, provider, service |
| CSPM dashboard metrics | ✅ | Findings by severity, per-service compliance score |
| Scan configuration | ✅ | Create and manage scan configs |
| Scan run management | ✅ | Trigger and list scan run history |
| Compliance mappings | ✅ | CSPM finding ↔ GRC control mappings |
| Realtime fast-checks | ✅ | Quick posture check without full scan |
| Suppressions with approval | ✅ | Create suppression, manager approval required |

---

### 3.17 Cloud Inventory 🔶 Partial

**Business value:** Complete visibility of all cloud assets across providers, with risk context.

| Feature | Status | Notes |
|---|---|---|
| Asset listing (backend) | ✅ | API built: `GET /cloud-inventory` |
| Provider sync (backend) | ✅ | `POST /cloud-inventory/sync` |
| Posture summary (backend) | ✅ | `GET /cloud-inventory/posture` |
| Asset relationship graph (backend) | ✅ | `GET /cloud-inventory/relationships` |
| Asset detail (backend) | ✅ | `GET /cloud-inventory/:id` |
| Frontend — list page | ⚠️ | Uses static mock data; wire-up is P1 |
| Frontend — asset detail page | ⚠️ | Uses static mock data; wire-up is P1 |

---

### 3.18 Security Alerts 🔶 Partial

**Business value:** Centralised alert feed from all connected security tools with routing rules.

| Feature | Status | Notes |
|---|---|---|
| Alert listing, stats, rules (backend) | ✅ | Full API built |
| Acknowledge / resolve (backend) | ✅ | API built |
| Frontend | ⚠️ | Static mock data; wire-up is P1 |

---

### 3.19 Vulnerability Management 🔶 Partial

**Business value:** Asset-linked vulnerability tracker with severity, status lifecycle, and CVE search.

| Feature | Status | Notes |
|---|---|---|
| Listing, stats, detail, status update (backend) | ✅ | Full API built |
| Frontend | ⚠️ | Static mock data; wire-up is P1 |

---

### 3.20 Attack Path Analysis 🔶 Partial

**Business value:** Visualise exploitable attack chains across cloud and on-prem assets.

| Feature | Status | Notes |
|---|---|---|
| Attack path listing (backend) | ✅ | `GET /attack-paths` built |
| Frontend — list page | ⚠️ | Static mock data; wire-up is P1 |
| Frontend — path detail page | ⚠️ | Static; no backend detail endpoint yet |

---

### 3.21 Global Search ✅ Full (backend)

**Business value:** Find any GRC object instantly across controls, risks, findings, evidence, vendors.

| Feature | Status | Notes |
|---|---|---|
| Cross-entity full-text search | ✅ | `GET /search?q=...&types[]=...` |
| Search reindex (admin) | ✅ | `POST /search/reindex` |
| Search health check | ✅ | `GET /search/health` |
| Frontend search bar | ✅ | `use-search` hook wired |

---

### 3.22 Activity Log & Analytics ✅ Full (backend)

| Feature | Status | Notes |
|---|---|---|
| Immutable tenant activity log | ✅ | All actor/resource/action/timestamp entries |
| Analytics aggregation endpoint | ✅ | `GET /analytics?metric=...&groupBy=...` |

---

### 3.23 Planned / Scaffold — No Backend Yet 🔲

| Feature / Page | Business Value | What's Needed |
|---|---|---|
| Code to Cloud (`/code-to-cloud`) | Trace security issues from source code to cloud deployment | SAST / IaC scanner integration API |
| Control Validation (`/control-validation`) | Automated testing of control effectiveness | Evidence validation engine |
| Data Security (`/data-security`) | Data classification and DLP visibility | DLP scanner integration (Nightfall, Macie) |
| Identity Security (`/identity-security`) | IdP posture and privilege visibility | Okta / Entra ID connector |
| Investigate (`/investigate`) | Security incident investigation workflow | Investigation workflow API + evidence chain |
| Auditor Dashboard (`/auditor/dashboard`) | Auditor-specific landing with scoped view | Dedicated auditor-view dashboard endpoint |

---

## 4. Frontend Pages — Complete Integration Status

**Total pages:** 42 (auth + dashboard)  
**Fully wired:** 21 ✅ | **Awaiting wire-up (API exists):** 10 ⚠️ | **No backend yet:** 8 🔲

### 4.1 Fully Wired Pages ✅

| Page | Route | API Hook | What it Shows |
|---|---|---|---|
| Main Dashboard | `/` | `use-dashboard` | Executive + operator KPI tiles from live API |
| Controls | `/controls` | `use-controls` | Full CRUD table, filters, framework mapping |
| Control Detail | `/controls/[id]` | `use-controls` + `useQuery` | Evidence, tests — partially wired |
| Evidence | `/evidence` | `use-evidence` | List, upload, download |
| Findings | `/findings` | `use-findings` | CRUD table + severity stats |
| Risks | `/risks` | `use-risks` | CRUD table + link controls |
| Compliance | `/compliance` | `use-compliance` | Framework scores, gap analysis, posture |
| Audits | `/audits` | `use-audits` | CRUD, evidence requests |
| Exceptions | `/exceptions` | Direct TanStack Query | CRUD, approve, renew |
| Vendors | `/vendors` | `use-vendors` | CRUD, assessments |
| Reports | `/reports` | `use-reports` | Generate, list, download |
| My Work | `/my-work` | `use-live-data` | Personalised task queue |
| Cloud Security | `/cloud-security/dashboard` | `use-cloud-security` | CSPM dashboard + findings |
| Integrations | `/settings/integrations` | `use-integrations` | List + CRUD + connection test |
| Integration Detail | `/settings/integrations/[id]` | `use-integrations` | Credentials, sync history |
| Notification Settings | `/settings/notifications` | `use-notification-preferences` | Preferences + channels |
| Admin — Users | `/admin/users` | Direct TanStack Query | CRUD + invite |
| Admin — Roles | `/admin/roles` | `use-roles` | CRUD + permissions |
| Admin — Tenants | `/admin/tenants` | Direct TanStack Query | Multi-tenant management |
| Admin — Workflows | `/admin/workflows` | `use-workflows` | Workflow templates |
| Admin — Templates | `/admin/templates` | `use-templates` | Notification / report templates |

### 4.2 Backend API Exists — Frontend Wire-Up Pending ⚠️

| Page | Route | Wire-Up Effort | API Ready |
|---|---|---|---|
| Attack Paths | `/attack-paths` | Low | `GET /attack-paths` |
| Cloud Inventory | `/cloud-inventory` | Low | `GET /cloud-inventory`, `/posture`, `/relationships` |
| Cloud Asset Detail | `/cloud-inventory/[assetId]` | Low | `GET /cloud-inventory/:id` |
| Security Alerts | `/security-alerts` | Low | `GET /security-alerts`, stats, rules |
| Vulnerabilities | `/vulnerabilities` | Low | `GET /vulnerabilities`, stats, status update |
| Audit Detail | `/audits/[id]` | Medium | `GET /audits/:id`, requests, findings, retests |
| Evidence Detail | `/evidence/[id]` | Medium | `GET /evidence/:id`, versions, review, download |
| Risk Detail | `/risks/[id]` | Medium | `GET /risks/:id`, controls, assessments |
| Auditor Evidence | `/auditor/evidence` | Low | Reuse `GET /evidence` with auditor filter |
| General Settings | `/settings` | Low | `PATCH /users/me/preferences` |

### 4.3 No Backend Yet — UI Scaffold Only 🔲

| Page | Route | Status |
|---|---|---|
| Attack Path Detail | `/attack-paths/[id]` | No detail API endpoint |
| Auditor Dashboard | `/auditor/dashboard` | No dedicated endpoint |
| Code to Cloud | `/code-to-cloud` | No backend |
| Control Validation | `/control-validation` | No backend |
| Data Security | `/data-security` | No backend |
| Identity Security | `/identity-security` | No backend |
| Investigate | `/investigate` | No backend |

---

## 5. Pending Work — Prioritised Backlog

### P0 — Current Blocker (Fix Before Demoing Evidence)

| Item | Description | Files Affected |
|---|---|---|
| Evidence download URL fix | Presigned S3 URL uses internal Docker hostname `minio:9000`; browser cannot resolve it. Add `S3_PUBLIC_ENDPOINT` env and split S3 client in `evidence.service.ts` | `docker-compose.local.yml`, `apps/api/src/modules/evidence/evidence.service.ts` |

---

### P1 — High Value, API Exists (Wire Frontend)

| Item | Effort | Business Impact |
|---|---|---|
| Wire `/cloud-inventory` + asset detail | Low | Cloud asset visibility live in UI |
| Wire `/security-alerts` | Low | Real-time alert feed |
| Wire `/vulnerabilities` | Low | Live vulnerability tracker |
| Wire `/attack-paths` | Low | Threat path visualisation |
| Wire `/audits/[id]` detail page | Medium | Full audit workflow from UI |
| Wire `/evidence/[id]` detail + download | Medium | Resolve P0 simultaneously |
| Wire `/risks/[id]` detail page | Medium | Risk detail + assessment history |
| Wire `/auditor/evidence` page | Low | Auditor-scoped evidence view |
| Commit & push all pending changes | Immediate | schema.prisma, webhooks controller, migrations, .env.example |

---

### P2 — New Backend Required

| Item | What to Build | Business Value |
|---|---|---|
| Code to Cloud | SAST + IaC scanner integration (Semgrep/Checkov) | Shift-left security visibility |
| Control Validation | Automated evidence validation engine | Reduce manual review burden |
| Data Security | DLP scanner connector (AWS Macie / Nightfall) | Data classification posture |
| Identity Security | Okta / Entra ID posture connector | Privileged access visibility |
| Investigate | Investigation workflow + evidence chain API | Accelerate incident response |
| Auditor Dashboard | Dedicated auditor-view metrics endpoint | Scoped auditor experience |

---

### P3 — Production Deployment

| Item | Tool / Approach | Notes |
|---|---|---|
| Production database | Supabase PostgreSQL | Run `prisma migrate deploy` |
| API hosting | Railway or Render | NestJS Docker container |
| Frontend hosting | Vercel | Set `NEXT_PUBLIC_API_URL` to prod API |
| Production cache | Upstash Redis | Replace Docker Redis |
| Production file storage | Supabase Storage or AWS S3 | Replace local MinIO |
| CORS | Lock to production origin | Remove dev wildcard |
| Rate limiting | Tune limits per endpoint | Currently set to defaults |
| Full-text search | OpenSearch index provisioning | Currently scaffolded |
| Workflow engine | Temporal (already scaffolded) | Start and connect worker |
| Nginx reverse proxy | Terminate SSL, route to API + web | Needed for prod routing |

---

## 6. Seed Data for Local Development

Run `cd apps/api && npx prisma db seed` to populate:

### Frameworks (438 total requirements)
| Framework | Standard |
|---|---|
| SOC 2 Type II | AICPA |
| ISO 27001 | ISO/IEC |
| NIST CSF | NIST |
| PCI DSS | PCI SSC |
| HIPAA | HHS |
| GDPR | EU Regulation |
| CIS Controls | CIS |
| FedRAMP | US Federal |

### Demo Users (all password: `Demo123!`)
| Email | Role | Persona |
|---|---|---|
| `admin@secureline.io` | Super Admin | Platform admin, cross-tenant access |
| `ciso@acme.com` | CISO | Executive, sees all dashboards |
| `grc@acme.com` | GRC Manager | Manages controls, compliance, exceptions |
| `auditor@acme.com` | Internal Auditor | Scoped to assigned audits + evidence |
| `analyst@acme.com` | Compliance Analyst | Day-to-day compliance and evidence work |

### Sample Records
| Entity | Count |
|---|---|
| Controls | 20+ |
| Risks | 15 |
| Vendors | 10 |
| Findings | 8 |
| Exceptions | 5 |
| Evidence items | 3 |
| Audit records | 2 |

---

## 7. CI/CD Pipeline (Jenkins)

**Trigger:** GitHub push webhook + 5-min polling fallback  
**Timeout:** 60 minutes  
**Branches that trigger deploy:** `main`, `develop`, `feat/wave-A-eod-2026-05-02`

| # | Stage | Gate | What It Does |
|---|---|---|---|
| 1 | Checkout | — | Clone repo, log commit SHA + branch |
| 2 | Install | — | `npm ci` for `apps/api` and `apps/web` in parallel |
| 3 | Lint | Soft ⚠️ | ESLint on both apps; failure marks stage Unstable, does not block |
| 4 | Type Check | **Hard 🔴** | `tsc --noEmit` on both apps; failure stops pipeline |
| 5 | Prisma Schema Validate | **Hard 🔴** | `prisma validate`; catches schema errors before build |
| 6 | Unit Tests | **Hard 🔴** | Jest with coverage (lcov + Cobertura); publishes JUnit XML |
| 7 | SonarQube Analysis | — | Publishes code coverage + issues to SonarQube 10.6 |
| 8 | SonarQube Quality Gate | **Hard 🔴** | Fails build if any new code violations introduced |
| 9 | Docker Build | **Hard 🔴** | Builds `grc-api` and `grc-web` images in parallel |
| 10 | Trivy Security Scan | Soft ⚠️ | Scans images for HIGH/CRITICAL CVEs; publishes JSON report |
| 11 | Deploy → Local Stack | — | `docker compose up --force-recreate api web` + health-wait loop |
| 12 | Slack Notify | — | Posts build result via webhook (optional credential) |

**Hard gate count:** 4 — TypeScript, Schema, Tests, SonarQube Quality Gate  
**Last successful build:** #13 — all 12 stages green
