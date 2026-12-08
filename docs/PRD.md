# Product Requirements Document — Secureline GRC + CSPM Platform

**Version:** 2.0 (supersedes v1.0, May 2026)
**Date:** May 30, 2026
**Owner:** Secureline Technologies Pvt. Ltd. — Product & Engineering
**Status:** MVP complete and operational · Client pilots in progress
**Classification:** Internal / Confidential

> **How to read this document.** It is layered for three audiences.
> **Part I (Executive Overview)** is for leadership, investors, and buyers — vision, market, value, metrics.
> **Part II (Product Requirements)** is for product and engineering — module-by-module functional and non-functional requirements with acceptance criteria and live build status.
> **Part III (Roadmap)** is the phased delivery plan.
> **Part IV (Technical Appendix)** is the engineering reference — architecture, data model, API surface, integrations, deployment.

---

# Part I — Executive Overview

## 1. Executive Summary

Secureline GRC + CSPM is a unified, multi-tenant SaaS platform that merges **Governance, Risk & Compliance (GRC)** with **Cloud Security Posture Management (CSPM)** in a single pane of glass. It is built for mid-market and enterprise security, compliance, and audit teams who today stitch together spreadsheets, a standalone GRC tool, and one or more cloud security scanners that do not talk to each other.

The platform's defining capability is **correlation**: a misconfiguration discovered in a customer's AWS, Azure, or GCP account is not just a cloud alert — it is automatically mapped to the specific compliance requirements and internal controls it affects, the risk it raises, and the evidence an auditor will ask for. This closes the loop between "what is wrong in my cloud" and "what does that mean for my SOC 2 / ISO 27001 / DPDP posture."

As of this version, the platform is **functionally complete across all core GRC modules and the CSPM engine**, runs as a containerised stack (NestJS API + Next.js 15 web + PostgreSQL + Redis + object storage), ships with **8 pre-loaded compliance frameworks**, and exposes **240+ REST endpoints across 29 backend modules** over a **57-table multi-tenant data model**.

## 2. Problem Statement & Market Context

Security and compliance teams face three compounding problems:

1. **Compliance sprawl.** A typical enterprise must satisfy several overlapping frameworks at once (ISO 27001, SOC 2, NIST CSF, HIPAA, PCI DSS, GDPR, India's DPDP Act, CIS Controls). Each carries 40–100+ requirements. Tracked in spreadsheets, the same control is re-evidenced separately for every framework, multiplying effort and error.

2. **Disconnected security signals.** Cloud-native findings (AWS Security Hub, Config, GuardDuty; Azure Defender; GCP SCC) and third-party scanners live in their own consoles. There is no automatic line from "public S3 bucket" to "ISO 27001 A.8.12 failed" to "Risk R-014 increased" to "Evidence due for Control C-031."

3. **Audit burden.** Internal and external audits trigger frantic, cross-team evidence collection. Control owners, risk managers, and auditors work in different tools with no shared workflow, deadlines, or chain of custody — producing audit fatigue and last-minute scrambles.

**Market context.** The GRC and CSPM markets are large but historically separate (GRC: ServiceNow GRC, Archer, OneTrust, Vanta, Drata; CSPM: Wiz, Prisma Cloud, Orca, Lacework). Secureline's wedge is the **convergence** of the two for organisations that cannot justify both a six-figure GRC suite and a six-figure CSPM suite, and that gain disproportionate value when the two are natively integrated. The India-first posture (native DPDP Act support) is an additional differentiator in a market most global incumbents under-serve.

## 3. Product Vision & Strategy

**Vision.** Become the single system of record for an organisation's security and compliance truth — where cloud reality, control state, risk posture, and audit evidence are one connected graph rather than four disconnected databases.

**Strategy.**
- **Land** with GRC + CSPM convergence and out-of-the-box framework content (fast time-to-value).
- **Expand** across the cloud-security surface (DSPM, CIEM/ITDR, Code-to-Cloud) so the platform owns more of the customer's security posture, not just its paperwork.
- **Differentiate** on the correlation graph and on regional compliance depth (DPDP first, then other regional regimes).
- **Defend** with multi-tenant isolation suited to MSP/MSSP resale, making Secureline a platform partners can deploy for many downstream clients.

## 4. Target Market & Personas

**Segments.** Mid-market (200–2,000 employees) regulated or cloud-heavy businesses; enterprise security teams seeking consolidation; and MSSPs/consultancies managing compliance for multiple clients on one tenant-isolated platform.

| Persona | Role in platform | Primary jobs-to-be-done |
|---|---|---|
| **GRC Administrator** | `GRC_ADMIN` | Stand up frameworks, map controls, own the risk register, run the program, watch the executive dashboard |
| **Control Owner** | `CONTROL_OWNER` | Work the personal "My Work" queue, upload evidence, attest to assigned controls |
| **Auditor** (internal/external) | `AUDITOR` | Plan audits, review evidence, raise findings, track CAPA and retests |
| **Risk Manager** | `RISK_MANAGER` | Maintain the risk register, run heat-map analysis, plan treatments, link risks to controls |
| **Executive Viewer** | `EXECUTIVE_VIEWER` | Board-level posture, compliance scores, trend reporting (read-only) |
| **Platform / MSSP Admin** | `SUPER_ADMIN` | Cross-tenant administration, tenant lifecycle, platform configuration |

(Vendor oversight is performed by GRC Admins and Risk Managers through the Vendor module rather than a dedicated seat.)

## 5. Key Differentiators

1. **Unified GRC + CSPM** — cloud findings auto-map to controls, requirements, and risks; one platform replaces two tool categories.
2. **8 frameworks pre-loaded with cross-mapping** — evidence a control once, satisfy it across every framework that shares the requirement.
3. **Correlation graph** — assets ↔ findings ↔ controls ↔ requirements ↔ risks ↔ evidence are linked, not siloed.
4. **True multi-tenant isolation** — JWT-scoped tenant context on every request, suitable for MSP/MSSP resale.
5. **Evidence-first audit support** — versioned evidence vault with classification, review chains, and direct audit linkage.
6. **Attack-path analysis** — exploitable chains across cloud resources, not just point-in-time misconfiguration lists.
7. **Regional compliance depth** — native DPDP Act 2023 support alongside global frameworks.

## 6. Business Model (high level)

Subscription SaaS, priced by tenant tier and module entitlement (GRC core; CSPM add-on; future DSPM/CIEM/Code-to-Cloud add-ons). MSP/MSSP resale via multi-tenant management. Detailed pricing tiers are maintained in `docs/launch/pricing-tiers.md` and are out of scope for this PRD.

## 7. Success Metrics

| Metric | Target | How measured |
|---|---|---|
| Compliance readiness time | 60% reduction vs. spreadsheet baseline | Framework adoption → first audit-ready state |
| Evidence collection cycle | < 5 business days/cycle | Evidence request → approved upload |
| Finding closure within SLA | ≥ 90% | Findings closed before remediation deadline |
| Control coverage | 100% of requirements mapped | Requirements with ≥1 linked control |
| Cloud asset visibility | 100% of connected accounts | Assets discovered vs. cloud-API expected |
| Weekly active adoption | ≥ 80% of assigned users | Login + meaningful action (upload, risk update, review) |
| Cross-framework reuse | ≥ 2.0 frameworks/control average | Distinct frameworks satisfied per evidenced control |

---

# Part II — Product Requirements

## 8. Product Scope & Module Map

The product is organised into seven functional areas. Status legend used throughout:

| Symbol | Meaning |
|---|---|
| ✅ **Live** | Backend API built **and** frontend wired to real data |
| 🔶 **API-ready** | Backend built; frontend on static/fallback data, wire-up pending |
| 🔲 **Planned** | Roadmap item; placeholder UI ("Coming Soon") with target quarter |

| Area | Modules |
|---|---|
| **Dashboard & My Work** | Executive Dashboard ✅, My Work ✅ |
| **Cloud Security (CSPM)** | CSPM Dashboard ✅, Cloud Inventory 🔶, Security Alerts 🔶, Vulnerabilities 🔶, Attack Paths 🔶, Investigate 🔲, Code-to-Cloud 🔲, Identity Security 🔲, Data Security 🔲 |
| **Governance** | Controls ✅, Risks ✅, Compliance ✅, Policies ✅, Exceptions ✅ |
| **Assurance** | Audits ✅, Evidence ✅, Findings ✅, Control Validation 🔲 |
| **Third-Party Risk** | Vendors ✅ |
| **Insights** | Reports ✅, Analytics 🔶 |
| **Administration** | Settings ✅, Users ✅, Roles & Permissions ✅, Integrations ✅, Workflows ✅, Templates ✅, Tenants ✅ |

## 9. Detailed Functional Requirements

Each module below states its purpose, representative user stories, acceptance criteria, and current build status. "FR-x.y" identifiers are stable references for engineering and QA.

### 9.1 Executive Dashboard & My Work — ✅ Live

**Purpose.** Give every role an at-a-glance, role-appropriate landing surface.

**User stories.**
- As an Executive Viewer, I see compliance score, risk posture, control health, open findings, and upcoming audit deadlines on one screen.
- As a Control Owner, I see only my assigned, pending, and overdue items.

**Acceptance criteria.**
- FR-1.1 Executive dashboard renders KPI tiles from `GET /dashboard/executive` with live tenant data.
- FR-1.2 My Work aggregates the signed-in user's controls, evidence requests, audit actions, and exception approvals, filtered by identity and role.
- FR-1.3 Empty states render without error when a user has no assigned work.
- FR-1.4 All figures are tenant-scoped; no cross-tenant leakage.

### 9.2 Controls — ✅ Live

**Purpose.** Central register of every security/compliance control with test history and evidence linkage.

**User stories.** As a GRC Admin I create a control, map it to one or more framework requirements, assign an owner, and track its test results over time.

**Acceptance criteria.**
- FR-2.1 Full CRUD with list, free-text search, and filters (framework, status, owner).
- FR-2.2 A control maps to many requirements (crosswalk); one requirement may be satisfied by many controls.
- FR-2.3 Control tests can be created and listed per control; latest result drives the control's effective status.
- FR-2.4 Evidence can be linked to a control and surfaced on its detail page.
- FR-2.5 UI-facing status is derived (passing / failing / not_tested / disabled) from the DB lifecycle state plus finding/health signals.
- Status: list ✅ live; detail page partially wired (roadmap P1).

### 9.3 Risks — ✅ Live

**Purpose.** Quantified enterprise risk register with inherent vs. residual scoring and control linkage.

**Acceptance criteria.**
- FR-3.1 Risk CRUD with category, likelihood, impact, owner, and treatment plan (mitigate/accept/transfer/avoid).
- FR-3.2 5×5 likelihood/impact scoring computes inherent and residual scores; heat-map visualises distribution.
- FR-3.3 Risks link many-to-many to controls.
- FR-3.4 Score recompute supported per-risk and tenant-wide (bulk).
- Status: list/heatmap ✅ live; detail page wire-up roadmap P1.

### 9.4 Compliance — ✅ Live

**Purpose.** Real-time, multi-framework posture with gap analysis and trend reporting.

**Acceptance criteria.**
- FR-4.1 Framework listing shows per-framework readiness score.
- FR-4.2 Drill-down lists all requirements for a framework with mapping status.
- FR-4.3 Aggregate posture view spans all active frameworks.
- FR-4.4 Gap analysis surfaces requirements with missing, expired, or failing evidence.
- FR-4.5 12-month score trend available per framework.
- FR-4.6 Point-in-time assessment snapshots can be created and compared.
- FR-4.7 **8 frameworks pre-loaded** (see §11) with cross-framework requirement mapping to eliminate duplicate testing.

### 9.5 Policies — ✅ Live *(added this release)*

**Purpose.** Central policy registry with versioning, tagging, and control linkage.

**Acceptance criteria.**
- FR-5.1 Policy CRUD backed by `/policies` (stored as categorised templates with markdown content).
- FR-5.2 List supports search and tag filtering; active/inactive status shown.
- FR-5.3 Empty state guides first-policy creation.
- FR-5.4 Tenant-scoped; soft-delete preserves history.

### 9.6 Exceptions — ✅ Live

**Purpose.** Formal, time-boxed waivers for controls that cannot meet a requirement.

**Acceptance criteria.**
- FR-6.1 Exception CRUD with justification, compensating controls, owner, and expiry date.
- FR-6.2 Approval workflow requires a manager-role approver; status reflects pending/approved/rejected/expired.
- FR-6.3 Renewal workflow captures a new expiry and justification.
- FR-6.4 Expiring exceptions are surfaced for action.

### 9.7 Audits — ✅ Live

**Purpose.** End-to-end audit lifecycle: planning → fieldwork → review → final → closed.

**Acceptance criteria.**
- FR-7.1 Audit CRUD with type (internal/external/regulatory/self-assessment), scope, date range, and lead auditor.
- FR-7.2 Evidence requests can be raised, listed, and status-tracked within an audit.
- FR-7.3 Audit-specific findings, walkthroughs, and samples are supported.
- FR-7.4 Finding retest workflow records retest submissions and history.
- FR-7.5 Status pipeline visualises counts per stage.
- Status: list ✅ live; detail page wire-up roadmap P1.

### 9.8 Evidence — ✅ Live

**Purpose.** Defensible, versioned evidence vault tied to controls and audits.

**Acceptance criteria.**
- FR-8.1 Evidence list with filters (control, status, search).
- FR-8.2 File upload via presigned S3/MinIO flow; metadata persisted in DB.
- FR-8.3 Download via presigned URL using a browser-resolvable public endpoint (not the internal Docker hostname).
- FR-8.4 Review workflow (approve/reject with notes); classification (confidential/internal/public).
- FR-8.5 Many-to-many evidence ↔ control linkage; full version history retained.
- FR-8.6 Every download requires explicit user action (no silent fetch).
- Status: list/upload ✅ live; detail page + browser-facing download URL roadmap P1.

### 9.9 Findings & CAPA — ✅ Live

**Purpose.** Track, own, and close security/compliance findings with corrective-action accountability.

**Acceptance criteria.**
- FR-9.1 Finding CRUD with severity (critical/high/medium/low/informational), status, owner, due date, root cause.
- FR-9.2 Findings link to affected controls, assets, and frameworks.
- FR-9.3 Statistics endpoint aggregates by severity and status; KPI tiles and table stay in sync.
- FR-9.4 Retest handled via the Audit module.

### 9.10 Vendors (Third-Party Risk) — ✅ Live

**Purpose.** Vendor risk lifecycle from onboarding through ongoing scoring and contract tracking.

**Acceptance criteria.**
- FR-10.1 Vendor CRUD with tiered classification (Tier 1–Critical … Tier 4–Minimal) and services.
- FR-10.2 Risk assessments per vendor.
- FR-10.3 Due-diligence questionnaires: template → email send → vendor submit → auto-score → PDF report.
- FR-10.4 Scorecards with calculation, history, and risk-matrix view.
- FR-10.5 Contracts CRUD, renewal, and expiring-contracts list with configurable day window.

### 9.11 Cloud Security / CSPM — ✅ Live (engine) · 🔶 (sub-views)

**Purpose.** Continuous cloud configuration compliance, with findings mapped to GRC controls.

**Acceptance criteria.**
- FR-11.1 Trigger a CSPM scan for a connected cloud integration (`POST /cspm/scans`); job is queued (Bull/Redis), executed by a worker, and its run status persisted (running/completed/failed) with error capture.
- FR-11.2 CSPM dashboard aggregates summary (integrations, active findings, critical findings, suppressions), recent runs, and recent findings.
- FR-11.3 Findings list filterable by severity/provider/service; CSV export supported.
- FR-11.4 Compliance mappings link CSPM checks to framework controls (CIS/SOC2/ISO).
- FR-11.5 Realtime fast-checks run on a short cadence without a full scan.
- FR-11.6 Suppressions require manager approval and support expiry.
- **Verification (this release):** scan dispatch → queue → worker execution → status recording confirmed end-to-end against a seeded AWS integration; graceful failure recorded when upstream cloud credentials are expired.
- Status: CSPM dashboard + scan engine ✅ live. Cloud Inventory, Security Alerts, Vulnerabilities, Attack Paths have full backends 🔶 with frontend wire-up at roadmap P1.

### 9.12 Reports & Insights — ✅ Live

**Acceptance criteria.**
- FR-12.1 Async report generation stored in object storage; status reflects generating/ready/failed.
- FR-12.2 Report types: compliance, risk, vendor, executive.
- FR-12.3 Output in PDF (PDFKit) and XLSX (ExcelJS); download via presigned URL; delete supported.
- FR-12.4 Analytics aggregation endpoint available 🔶 (frontend dashboards roadmap).

### 9.13 Administration — ✅ Live

**Acceptance criteria.**
- FR-13.1 Settings: tenant configuration and per-user preferences.
- FR-13.2 Users: CRUD, email invitation flow, status management (active/suspended/deactivated), notification preferences.
- FR-13.3 Roles & Permissions: system roles plus custom roles with a granular permissions catalogue.
- FR-13.4 Integrations: connect/sync/test 15 provider types; credential vault; sync history; realtime-scan toggle; inbound HMAC-verified webhooks (SonarQube, Jenkins).
- FR-13.5 Workflows & Templates: reusable approval/automation workflows and audit/questionnaire/report templates.
- FR-13.6 Tenants (super-admin): full tenant lifecycle and cross-tenant switching.

### 9.14 Cross-Cutting Capabilities

- **Global Search ✅** — cross-entity full-text search (`GET /search`) with admin reindex and health check; search bar wired in UI.
- **Notifications ✅** — in-app feed (list, unread count, mark read), per-user preferences, event catalogue, multi-channel delivery (email/Slack/webhook), SES bounce/complaint handling.
- **Activity Log ✅** — immutable, tenant-scoped actor/action/entity/timestamp trail on all mutating operations.
- **Multi-tenancy ✅** — `tenantId` decoded from JWT on every request; all queries tenant-scoped at the service layer; only `SUPER_ADMIN` may switch tenant context.

## 10. Non-Functional Requirements

| # | Category | Requirement |
|---|---|---|
| NFR-1 | **Security — AuthN** | JWT access (short-lived) + refresh (7-day) tokens; silent refresh on 401; refresh-token revocation via Redis blacklist; TOTP MFA with recovery codes; SSO/OIDC (Keycloak) scaffold. |
| NFR-2 | **Security — AuthZ** | Role-based access (6 system roles) plus custom roles; OPA (Rego) policy engine for RBAC/ABAC; least-privilege defaults. |
| NFR-3 | **Tenant isolation** | No request may read or write data outside its JWT tenant scope; enforced at service layer; super-admin switch is explicit and audited. |
| NFR-4 | **Input validation** | `class-validator` DTOs server-side; Zod schemas client-side; UUID pipe on path params; parameterised queries via Prisma (no string-built SQL). |
| NFR-5 | **Data protection** | AES-256 at rest; TLS 1.3 in transit; credentials stored in an encrypted credential vault; encryption-key rotation procedure documented. |
| NFR-6 | **Auditability** | Immutable activity log for all mutations; email send/bounce logging. |
| NFR-7 | **Performance** | List endpoints paginated and indexed; dashboard aggregates cached (Redis) with sensible stale windows; client caching via TanStack Query. |
| NFR-8 | **Availability & resilience** | Health endpoints; graceful degradation (frontend falls back to safe state if API unreachable); async jobs retried via Bull. |
| NFR-9 | **Scalability** | Stateless API horizontally scalable; Redis-backed queues/cache; object storage for large artifacts; OpenSearch for search at scale. |
| NFR-10 | **Observability** | Structured JSON logging (Winston); request IDs; CI quality gates (type-check, schema validate, tests, SonarQube). |
| NFR-11 | **Accessibility** | Radix/shadcn primitives; keyboard navigation and ARIA on interactive components. |
| NFR-12 | **Privacy/compliance posture** | The platform itself is built to the standards it measures (least privilege, audit trail, data minimisation); supports DPDP/GDPR data-handling expectations. |
| NFR-13 | **Security headers & transport** | CSP, HSTS, X-Frame-Options, X-Content-Type-Options; CORS locked to known origins in production. |
| NFR-14 | **Rate limiting** | Public endpoints rate-limited; tunable per-endpoint for production. |

## 11. Compliance Frameworks (pre-loaded)

Eight frameworks ship in seed data with cross-framework requirement mapping:

| Framework | Standard body | Notes |
|---|---|---|
| ISO 27001:2022 | ISO/IEC | Annex A controls |
| SOC 2 Type II | AICPA | Trust Services Criteria |
| NIST CSF 2.0 | NIST | Functions → categories → subcategories |
| HIPAA | US HHS | Security & privacy safeguards |
| PCI DSS 4.0 | PCI SSC | Cardholder-data requirements |
| DPDP Act 2023 | Govt. of India | India data-protection (regional differentiator) |
| CIS Controls v8 | CIS | Safeguards; aligns with CSPM checks |
| GDPR | EU | Articles / data-subject rights |

> **Content note.** Earlier internal docs cited a fixed requirement total and, in one place, listed FedRAMP instead of DPDP. The canonical set is the eight above (DPDP included, matching the platform's India-first posture). The precise per-framework requirement counts are sourced from seed data and may evolve as framework content is refined; do not quote a hard total externally without checking the current seed.

## 12. Roles & Permissions Matrix (summary)

| Capability | SUPER_ADMIN | GRC_ADMIN | AUDITOR | CONTROL_OWNER | RISK_MANAGER | EXECUTIVE_VIEWER |
|---|---|---|---|---|---|---|
| Cross-tenant administration | ✓ | — | — | — | — | — |
| Framework / control setup | ✓ | ✓ | — | — | — | — |
| Risk register management | ✓ | ✓ | — | — | ✓ | — |
| Audit planning & findings | ✓ | ✓ | ✓ | — | — | — |
| Evidence upload | ✓ | ✓ | ✓ | ✓ | — | — |
| Evidence review/approve | ✓ | ✓ | ✓ | — | — | — |
| Exception approval | ✓ | ✓ | — | — | — | — |
| Dashboards & reports (read) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Settings / user management | ✓ | ✓ | — | — | — | — |

Custom roles refine this matrix via the permissions catalogue. Prohibited by policy regardless of role: changing security/sharing permissions, handling raw financial/ID data, and other actions reserved for explicit human action.

---

# Part III — Roadmap

## 13. Current Release Status (Q2 2026)

- **Live (✅):** Dashboard, My Work, Controls, Risks, Compliance, Policies, Exceptions, Audits, Evidence, Findings, Vendors, Reports, CSPM dashboard + scan engine, all Administration modules, global search, notifications, activity log, multi-tenancy.
- **API-ready, wire-up pending (🔶):** Cloud Inventory, Security Alerts, Vulnerabilities, Attack Paths, Analytics dashboards, and several entity detail pages (control/risk/audit/evidence detail).
- **Planned placeholders (🔲):** Investigate, Code-to-Cloud, Identity Security, Data Security, Control Validation.

**Known P0/P1 engineering items:**
- P1 — Wire 🔶 cloud-security sub-views and entity detail pages to their existing backends.
- P1 — Ensure evidence/report download URLs always use the browser-resolvable public endpoint.
- Hygiene — resolve the outstanding `secureline-io/grc-platform` PR #15 merge conflicts; reconcile schema header artifacts surfaced during this review (no duplicate models/enums detected; functional schema validates in CI).

## 14. Phased Roadmap

| Quarter | Theme | Milestones |
|---|---|---|
| **Q2 2026 (current)** | Consolidate MVP | All GRC modules live; CSPM dashboard + scan engine; 8 frameworks; Policies shipped; finish 🔶 wire-ups |
| **Q3 2026** | Shift-left + workflow | Code-to-Cloud (SAST/IaC ingestion: Semgrep/Checkov); automated control-testing pilot; Jira bi-directional sync |
| **Q4 2026** | Cloud-security breadth | Identity Security (CIEM + ITDR); Data Security (DSPM); Azure & GCP realtime scanning |
| **Q1 2027** | Investigate + analytics | Cross-domain query/investigation engine; advanced analytics, benchmarking, predictive risk scoring |
| **Q2 2027** | Continuous assurance | Control Validation (BAS mapped to MITRE ATT&CK); AI-assisted remediation; SOC 2 auto-evidence |

## 15. Dependencies, Constraints & Risks

- **Cloud credentials.** CSPM/inventory value depends on the customer configuring cloud connectors (assume-role/keys). Without valid credentials, scans run but return no new findings (verified behaviour).
- **Compliance content.** Framework requirement text/counts derive from publicly available guidance; legal review recommended before customer-facing assertions. The platform does not constitute legal advice.
- **No active vuln scanning.** The platform ingests findings from cloud-native services and third-party scanners rather than performing its own intrusive scans.
- **Single-org-per-tenant** in v1; multi-org-within-tenant is not supported.
- **Planned modules** (DSPM/CIEM/Code-to-Cloud/Investigate/Control Validation) require new backends and, in some cases, new third-party connectors before their placeholder UIs become functional.

---

# Part IV — Technical Appendix

## A. System Architecture

```
┌────────────────────────────────────────────────────────┐
│                 Browser / Web Client                    │
│  Next.js 15 App Router  (port 3000)                     │
│  TanStack Query · Zustand · Tailwind · shadcn/Radix     │
└───────────────────────────┬────────────────────────────┘
                REST /api/v1/* + WebSocket (Socket.IO)
┌───────────────────────────▼────────────────────────────┐
│              NestJS REST API  (port 3001)               │
│  29 modules · Prisma ORM · Passport JWT · Bull queues   │
│  Scheduled jobs · Swagger (/api/docs) · Winston logs    │
│  Guards: JWT · Roles · Tenant   Interceptors: Transform │
│  (envelope), Activity-log, Tenant-context               │
└───┬───────────┬───────────┬───────────┬────────────┬────┘
    ▼           ▼           ▼           ▼            ▼
 PostgreSQL   Redis      MinIO/S3   OpenSearch    Temporal
 (57 models) (cache +   (evidence,  (full-text   (workflow
             queues)     reports)    search)       engine)
                                       
 AuthZ sidecar: OPA (Rego)   ·   IdP: Keycloak (OIDC)
```

**Response envelope.** All API responses are wrapped by a Transform interceptor as `{ success, data, meta?, timestamp, requestId }`. Clients unwrap `data.data ?? data`. The frontend normalises snake_case → camelCase and guards nullable / enum-cased fields per module.

**Multi-tenancy.** `tenantId` is decoded from the JWT and applied to every Prisma query at the service layer. Only `SUPER_ADMIN` can switch tenant context.

## B. Technology Stack

**Backend (`apps/api`).** NestJS 10.3 · TypeScript 5.x · Prisma 5.9 · PostgreSQL 16 · Redis (ioredis) · MinIO/AWS S3 (SDK v3) · OpenSearch 2.x · Bull (Redis) job queue · `@nestjs/schedule` cron · Socket.IO · Passport + JWT + TOTP (otplib) · PDFKit · ExcelJS · Nodemailer + AWS SES v2 · Swagger · Winston. Cloud SDKs: AWS SDK v3, Azure SDK, googleapis, oracledb.

**Frontend (`apps/web`).** Next.js 15 (App Router, Server Components) · TypeScript 5.x · Tailwind CSS 3.x · shadcn/ui (Radix) · TanStack Query v5 · Zustand (persisted) · React Hook Form + Zod · charts (ECharts/Recharts) · TanStack Table · Lucide icons · Axios (JWT interceptors + refresh) · date-fns.

**Infra / DevOps.** Docker Compose (local + prod) · Turborepo monorepo · Jenkins (12-stage pipeline, 4 hard gates) and GitHub Actions · SonarQube quality gate · Trivy image scanning · Keycloak (OIDC) · OPA (Rego) · Temporal · Nginx (prod reverse proxy) · Terraform (AWS modules) · Kubernetes (EKS) manifests.

## C. Data Model (57 models, grouped)

- **Core / Identity & Tenancy (9):** Tenant, User, UserTenant, Role, Tag, BusinessUnit, VerificationToken, UserNotificationPreference, CustomFieldDefinition
- **Controls & Compliance (10):** Control, ControlObjective, ControlTest, Framework, TenantFramework, Requirement, RequirementMapping, ComplianceAssessment, CustomFieldValue, CAPAAction
- **Risk (2):** Risk, RiskControlLink
- **Audit (5):** Audit, AuditRequest, AuditRetest, AuditSample, AuditWalkthrough
- **Evidence (4):** EvidenceItem, EvidenceLink, EvidenceRequest, EvidenceVersion
- **Findings & Exceptions (2):** Finding, Exception
- **Vendor / TPRM (7):** Vendor, VendorAssessment, VendorContract, VendorQuestionnaire, VendorQuestion, VendorResponse, VendorScorecard
- **Cloud Security / CSPM (6):** ConnectorAsset, ConnectorFinding, CspmAlertRule, CspmScanRun, CspmFindingSuppression, CspmComplianceMapping
- **Integrations (3):** Integration, IntegrationCredential, IntegrationSyncJob
- **Notifications & Email (4):** Notification, NotificationChannel, EmailSuppression, (per-user prefs via UserNotificationPreference)
- **Reports, Workflow & Templates (4):** Report, Workflow, WorkflowExecution, Template
- **Platform / Misc (2):** ActivityLog, Comment

**Enums (44):** AssessmentStatus, AuditStatus, AuditType, AutomationLevel, CAPAStatus, ChannelType, Classification, ConnectorAssetType, ContractStatus, ControlStatus, ControlTestStatus, CspmScanStatus, CspmSuppressionStatus, Effectiveness, EvidenceRequestStatus, ExceptionStatus, ExceptionType, FieldType, FindingSeverity, FindingStatus, IntegrationProvider, IntegrationStatus, MappingStrength, NotificationType, Priority, QuestionType, QuestionnaireStatus, ReportFormat, ReportStatus, ReportType, ReviewStatus, RiskLevel, RiskStatus, SourceType, SyncStatus, SyncType, TenantStatus, TestType, TreatmentStatus, UserStatus, VendorAssessmentStatus, VendorStatus, VendorTier, VerificationTokenKind.

> **Role model note.** Roles are represented by the `Role` model plus a role identifier on users (e.g. `GRC_ADMIN`, `AUDITOR`, `CONTROL_OWNER`, `RISK_MANAGER`, `EXECUTIVE_VIEWER`, `SUPER_ADMIN`); there is no separate `UserRole` Prisma enum. Vendor tiers use `TIER_1..TIER_4` (mapped in the UI to Critical/High/Medium/Minimal). Finding severity is CRITICAL/HIGH/MEDIUM/LOW/INFORMATIONAL.

All primary keys are UUIDs; tenant-owned tables carry `tenant_id`; soft-delete via `deleted_at` where applicable; `created_at`/`updated_at` timestamps throughout.

## D. API Surface

**~242 REST endpoints across 29 modules**, versioned under `/api/v1/`. Method distribution: 121 GET · 83 POST · 18 PATCH · 4 PUT · 16 DELETE. OpenAPI/Swagger served at `/api/docs`.

Backend modules: `activity-log, analytics, audits, auth, cloud-security, compliance, controls, cspm, dashboard, evidence, exceptions, findings, frameworks, health, integrations, my-work, notifications, policies, redis, reports, risks, roles, search, settings, templates, tenants, users, vendors, workflows`.

Representative endpoints:
```
POST   /api/v1/auth/login            POST  /api/v1/auth/refresh
GET    /api/v1/dashboard/executive   GET   /api/v1/my-work
GET    /api/v1/controls              POST  /api/v1/controls
GET    /api/v1/compliance/posture    GET   /api/v1/frameworks
GET    /api/v1/risks                 GET   /api/v1/findings/stats
GET    /api/v1/audits                GET   /api/v1/evidence
GET    /api/v1/policies              GET   /api/v1/exceptions
GET    /api/v1/vendors               GET   /api/v1/reports
GET    /api/v1/cspm                  POST  /api/v1/cspm/scans
GET    /api/v1/cspm/dashboard        GET   /api/v1/cspm/findings/export
GET    /api/v1/integrations          POST  /api/v1/integrations/:id/sync
GET    /api/v1/search?q=...          GET   /api/v1/notifications
```

## E. Integrations Catalogue (15 providers)

| Code | Product | Category |
|---|---|---|
| AWS | Amazon Web Services | Cloud |
| AZURE | Microsoft Azure | Cloud |
| GCP | Google Cloud Platform | Cloud |
| OCI | Oracle Cloud Infrastructure | Cloud |
| ORACLE_DB | Oracle Database | Database |
| CROWDSTRIKE | CrowdStrike Falcon | EDR / Threat |
| QUALYS | Qualys VMDR | Vulnerability |
| TENABLE | Tenable.io | Vulnerability |
| SPLUNK | Splunk | SIEM |
| SERVICENOW | ServiceNow | ITSM |
| SLACK | Slack | Communication |
| JIRA | Jira | Ticketing |
| PAGERDUTY | PagerDuty | Incident |
| SONARQUBE | SonarQube | Code Quality (inbound HMAC webhook) |
| JENKINS | Jenkins | CI/CD (inbound HMAC webhook) |

## F. Environments & Deployment

- **Local dev:** `docker-compose.local.yml` — PostgreSQL (5436), Redis, MinIO (9002/9003), API (3001), Web (3000).
- **Production:** `docker-compose.prod.yml` — 11 services incl. api, web, postgres, redis, opensearch, minio, temporal (+UI), keycloak, opa, nginx. Targets: API on Railway/Render/Utho, Web on Vercel, managed Postgres/Redis/object-storage, Nginx SSL termination. Kubernetes (EKS) manifests and Terraform modules provided for cloud deployment.
- **CI/CD:** Jenkins 12-stage pipeline with 4 hard gates (TypeScript, Prisma schema validate, unit tests, SonarQube quality gate) + Trivy scan; GitHub Actions workflows for CI, DB migrate, staging, prod.

## G. Seed Data & Demo Personas

Run `cd apps/api && npx prisma db seed`. Tenant: **Acme Corporation** (`acme-corp`). Default password: **`Demo123!`** (override via `DEFAULT_SEED_PASSWORD`).

| Email | Role |
|---|---|
| `admin@acme-corp.com` | GRC_ADMIN |
| `auditor@acme-corp.com` | AUDITOR |
| `controlowner@acme-corp.com` | CONTROL_OWNER |
| `riskmanager@acme-corp.com` | RISK_MANAGER |
| `executive@acme-corp.com` | EXECUTIVE_VIEWER |

Seed also loads the 8 frameworks and sample controls, risks, vendors, findings, exceptions, evidence, audits, and (where configured) cloud integrations with CSPM findings.

> Note: external-facing marketing docs reference `*.secureline.in` demo accounts; the canonical local/dev seed is the `acme-corp.com` set above.

## H. Glossary

- **GRC** — Governance, Risk & Compliance.
- **CSPM** — Cloud Security Posture Management.
- **DSPM / CIEM / ITDR** — Data Security Posture Mgmt / Cloud Infrastructure Entitlement Mgmt / Identity Threat Detection & Response.
- **CAPA** — Corrective and Preventive Action.
- **BAS** — Breach & Attack Simulation.
- **Crosswalk / mapping** — relating one control to many framework requirements so a single test satisfies multiple frameworks.
- **Inherent vs. residual risk** — risk before vs. after controls/treatment.
- **Suppression** — an approved, time-boxed decision to mute a specific CSPM finding.

---

## Change Log

| Version | Date | Summary |
|---|---|---|
| 2.0 | 2026-05-30 | Full rewrite into layered (exec/product/technical) format; reconciled module status against live build; corrected data-model scale (57 models, 44 enums, ~242 endpoints, 29 modules) verified directly from `schema.prisma` and controller decorators; added Policies module (now live), NFR catalogue, roles matrix, verified CSPM scan pipeline; reconciled framework set (DPDP canonical) and demo personas (`acme-corp`). |
| 1.0 | 2026-05-19 | Initial PRD — modules, personas, differentiators, roadmap. |

*End of PRD v2.0*
