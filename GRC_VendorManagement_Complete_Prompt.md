# GRC Platform — Vendor Management (TPRM) Module
## Complete Engineering & Product Prompt

> **Version:** 1.0  
> **Status:** Production-Ready  
> **Comparable to:** ServiceNow VRM, RSA Archer TPRM, OneTrust, MetricStream, AuditBoard  
> **Monorepo:** Turborepo · `apps/api` · `apps/web` · `apps/worker` · `packages/shared`

---

## Table of Contents

1. [Tech Stack & Constraints](#1-tech-stack--constraints)
2. [Monorepo Structure](#2-monorepo-structure)
3. [Personas & User Stories](#3-personas--user-stories)
4. [Seed Data](#4-seed-data)
5. [Phased Delivery Plan](#5-phased-delivery-plan)
6. [Domain Model & Database Schema](#6-domain-model--database-schema)
7. [Vendor Lifecycle & Workflow Engine](#7-vendor-lifecycle--workflow-engine)
8. [API Design](#8-api-design)
9. [Frontend Architecture](#9-frontend-architecture)
10. [Background Worker Jobs](#10-background-worker-jobs)
11. [Security Requirements](#11-security-requirements)
12. [Notifications & Event Bus](#12-notifications--event-bus)
13. [Role-Based Access Control](#13-role-based-access-control)
14. [Audit Trail](#14-audit-trail)
15. [File & Document Storage](#15-file--document-storage)
16. [Compliance Framework Mapping](#16-compliance-framework-mapping)
17. [Risk Assessment Engine](#17-risk-assessment-engine)
18. [Dashboard & Analytics](#18-dashboard--analytics)
19. [Integration Contracts (Cross-Module)](#19-integration-contracts-cross-module)
20. [Automated Testing Requirements](#20-automated-testing-requirements)
21. [Deployment & Infrastructure](#21-deployment--infrastructure)
22. [Performance & Scalability Targets](#22-performance--scalability-targets)
23. [UI/UX Requirements](#23-uiux-requirements)
24. [Logging & Observability](#24-logging--observability)
25. [Final Deliverables Checklist](#25-final-deliverables-checklist)

---

## 1. Tech Stack & Constraints

### Backend — `apps/api`

| Concern | Choice | Notes |
|---|---|---|
| Framework | NestJS v10 | Modular architecture; one NestJS module per domain (vendors, assessments, contracts, etc.) |
| ORM | Prisma v5 | All DB access via Prisma Client; no raw SQL except for RLS policies |
| Database | PostgreSQL 15 | Row-Level Security (RLS) enabled on all tenant-scoped tables |
| Auth | JWT (access + refresh tokens) | Guards on every controller; role claims in JWT payload |
| Validation | `class-validator` + `class-transformer` | Applied via NestJS `ValidationPipe` globally |
| File uploads | `@nestjs/platform-express` + Multer | Validated mime-type + max size before S3 upload |
| Queue | BullMQ + Redis | All async jobs dispatched via `apps/worker` |
| Caching | Redis (ioredis) | Response caching for dashboards, heavy list queries |
| API versioning | `/api/v1/` prefix | URI versioning via NestJS `VersioningType.URI` |
| Docs | Swagger / OpenAPI 3.0 | Auto-generated via `@nestjs/swagger`; exposed at `/api/docs` |
| Rate limiting | `@nestjs/throttler` | Per-IP and per-user limits |

### Frontend — `apps/web`

| Concern | Choice | Notes |
|---|---|---|
| Framework | Next.js 14 (App Router) | Server Components for data-heavy pages; Client Components for interactive UI |
| State — server | TanStack React Query v5 | All API calls via custom `useVendor*` hooks; optimistic updates |
| State — client | Zustand | UI state: filters, drawer open/close, wizard step |
| Styling | Tailwind CSS v3 | `tailwind.config` extended with GRC design tokens |
| Components | shadcn/ui | All primitives from shadcn; custom GRC components built on top |
| Forms | React Hook Form + Zod | Schema-validated forms; Zod schemas shared from `packages/shared` |
| Tables | TanStack Table v8 | Virtualised rows for large datasets |
| Charts | Recharts | Dashboard KPI charts and trend lines |
| Notifications | Sonner (toast) | All success/error/warning toasts |
| Accessibility | WCAG 2.1 AA | `axe-core` in CI; focus management in all modals and drawers |

### Background Worker — `apps/worker`

| Concern | Choice |
|---|---|
| Runtime | Node.js 20 (standalone, no NestJS) |
| Queue consumer | BullMQ workers |
| Scheduler | BullMQ `repeat` jobs (cron) |
| Jobs | Certificate expiry checks, contract renewal reminders, risk re-scoring, bulk import processing, notification dispatch |

### Shared — `packages/shared`

- TypeScript types for all domain entities
- Zod validation schemas (used by both `api` and `web`)
- Enums: `VendorStatus`, `RiskRating`, `LifecycleStage`, `ComplianceFramework`, `NotificationType`, etc.
- Constants: pagination defaults, file size limits, supported mime types

### Infrastructure

| Concern | Choice |
|---|---|
| Containerisation | Docker + `docker-compose.prod.yml` |
| Orchestration | Turborepo (`turbo.json` pipelines) |
| Object storage | AWS S3 (or S3-compatible: MinIO for local dev) |
| Secrets | Environment variables via `.env`; never committed |
| CI | GitHub Actions (lint → test → build → push image) |
| Deployment target | Docker Compose on a single VM (Phase 1); Kubernetes-ready (Phase 2) |

---

## 2. Monorepo Structure

```
.
├── apps/
│   ├── api/                          # NestJS REST API
│   │   ├── src/
│   │   │   ├── modules/
│   │   │   │   ├── vendors/          # Core vendor CRUD + lifecycle
│   │   │   │   ├── assessments/      # Due diligence + security assessments
│   │   │   │   ├── risk/             # Risk scoring engine
│   │   │   │   ├── contracts/        # Contract management
│   │   │   │   ├── certificates/     # Certificate tracking
│   │   │   │   ├── compliance/       # Framework mapping
│   │   │   │   ├── incidents/        # Incident + exception linkage
│   │   │   │   ├── performance/      # KPI + SLA tracking
│   │   │   │   ├── notifications/    # In-app + email notification dispatch
│   │   │   │   ├── audit/            # Immutable audit log writer
│   │   │   │   ├── auth/             # JWT, guards, RBAC decorators
│   │   │   │   └── storage/          # S3 upload/download service
│   │   │   ├── common/
│   │   │   │   ├── decorators/       # @CurrentUser, @Roles, @AuditLog
│   │   │   │   ├── filters/          # Global exception filter
│   │   │   │   ├── guards/           # JwtAuthGuard, RolesGuard
│   │   │   │   ├── interceptors/     # LoggingInterceptor, TransformInterceptor
│   │   │   │   └── pipes/            # ParseUUIDPipe, ZodValidationPipe
│   │   │   ├── prisma/               # PrismaService + schema
│   │   │   └── main.ts
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts               # Seed script (personas + sample vendors)
│   │   └── test/
│   │       ├── unit/
│   │       ├── integration/
│   │       └── e2e/
│   │
│   ├── web/                          # Next.js 14 App Router
│   │   ├── app/
│   │   │   ├── (auth)/               # Login, forgot-password
│   │   │   └── (dashboard)/
│   │   │       ├── vendors/
│   │   │       │   ├── page.tsx              # Vendor list with filters
│   │   │       │   ├── new/page.tsx          # Onboarding wizard
│   │   │       │   ├── [id]/
│   │   │       │   │   ├── page.tsx          # Vendor profile dashboard
│   │   │       │   │   ├── assessments/
│   │   │       │   │   ├── contracts/
│   │   │       │   │   ├── certificates/
│   │   │       │   │   ├── risk/
│   │   │       │   │   ├── compliance/
│   │   │       │   │   ├── incidents/
│   │   │       │   │   ├── performance/
│   │   │       │   │   └── audit-trail/
│   │   │       │   └── kanban/page.tsx       # Onboarding Kanban view
│   │   │       ├── dashboard/page.tsx        # Executive dashboard
│   │   │       └── calendar/page.tsx         # Renewal calendar
│   │   ├── components/
│   │   │   ├── vendors/
│   │   │   ├── risk/
│   │   │   ├── dashboard/
│   │   │   └── shared/
│   │   ├── hooks/                    # useVendors, useAssessments, useRisk…
│   │   ├── lib/
│   │   │   ├── api-client.ts         # Axios instance with interceptors
│   │   │   └── query-client.ts
│   │   └── stores/                   # Zustand stores
│   │
│   └── worker/                       # BullMQ consumers
│       ├── src/
│       │   ├── jobs/
│       │   │   ├── certificate-expiry.job.ts
│       │   │   ├── contract-renewal.job.ts
│       │   │   ├── risk-rescore.job.ts
│       │   │   ├── bulk-import.job.ts
│       │   │   └── notification-dispatch.job.ts
│       │   └── index.ts
│       └── Dockerfile
│
└── packages/
    └── shared/
        ├── src/
        │   ├── types/                # All domain entity types
        │   ├── schemas/              # Zod schemas
        │   ├── enums/
        │   └── constants/
        └── tsconfig.json
```

---

## 3. Personas & User Stories

### Persona Definitions

#### P1 — Priya Sharma · Vendor Manager
- **Role:** GRC Vendor Manager
- **Goal:** Onboard new vendors quickly, track all third-party relationships, get ahead of renewals
- **Pain points:** Manual spreadsheet tracking, no single view of a vendor's risk posture
- **Access level:** Can create and edit vendors, initiate assessments, upload contracts and certs
- **Notification preference:** Email digest + in-app

#### P2 — Arjun Mehta · GRC Admin / Risk Manager
- **Role:** GRC Platform Admin
- **Goal:** Maintain risk scoring integrity, approve high-risk vendor onboardings, generate board-level reports
- **Pain points:** Inconsistent risk data from different BUs, no audit trail for approvals
- **Access level:** Full access to all vendors, risk engine configuration, and audit logs
- **Notification preference:** In-app only; gets escalation alerts

#### P3 — Sneha Kapoor · Compliance Officer
- **Role:** Information Security & Compliance
- **Goal:** Map vendors to compliance frameworks (ISO 27001, SOC 2, GDPR), track certificate expiry, flag gaps
- **Pain points:** Certificates expire without notice, no link between vendor and internal control obligations
- **Access level:** Read + comment on all vendors; write access to compliance mappings and assessments
- **Notification preference:** Email alerts for expiry events

#### P4 — Raj Iyer · Auditor (Read-Only)
- **Role:** Internal Auditor
- **Goal:** Review vendor due diligence history, export audit trails for regulatory submissions
- **Pain points:** Evidence scattered across email threads and shared drives
- **Access level:** Read-only across all vendor records, assessments, and audit logs
- **Notification preference:** None (pulls reports on demand)

---

### User Stories

#### US-01 — Fast cloud provider onboarding (P1 · Priya)

> **As a Vendor Manager,** I need to onboard a new cloud provider in under 10 minutes with all due diligence tasks auto-assigned, so that no step is missed and the vendor can go active without manual coordination.

**Acceptance criteria:**

- [ ] Step 1: Basic info form (name, category = "Cloud Provider", country, primary contact) — completes in <2 min
- [ ] Step 2: System auto-detects category = Cloud Provider and pre-populates a due diligence checklist: Information Security questionnaire, Privacy questionnaire, SOC 2 report request, Business Continuity questionnaire
- [ ] Step 3: System auto-assigns tasks to the correct roles: Security questionnaire → Sneha Kapoor (Compliance Officer); Financial questionnaire → Arjun Mehta (GRC Admin)
- [ ] Step 4: Vendor status moves to `DUE_DILIGENCE` automatically; Kanban card appears in the correct column
- [ ] Step 5: All assignees receive an in-app notification and email within 60 seconds of submission
- [ ] Step 6: Priya sees a confirmation screen with vendor ID, a summary of assigned tasks, and expected SLA dates
- [ ] Total elapsed time from wizard start to confirmation: ≤ 10 minutes
- [ ] If any required field is missing, inline validation prevents progression to the next step

**Definition of done:** E2E test `vendor-onboarding-cloud.spec.ts` passes covering all 6 steps with <10 min assertion.

---

#### US-02 — Certificate expiry alert before it becomes a risk (P3 · Sneha)

> **As a Compliance Officer,** I need to be alerted 90, 60, and 30 days before any vendor certificate expires, so that I can chase renewals before we have a compliance gap.

**Acceptance criteria:**

- [ ] Worker job runs daily at 02:00 UTC, scanning all `VendorCertificate` records where `expiryDate` is within 90 days
- [ ] At 90 days: in-app notification created; email sent to certificate owner and vendor manager
- [ ] At 60 days: repeat above + risk score for vendor is flagged as `PENDING_REVIEW`
- [ ] At 30 days: repeat above + Arjun Mehta (GRC Admin) receives an escalation alert
- [ ] Each alert links directly to the certificate record page
- [ ] If a renewed certificate is uploaded before expiry, all pending alerts for that certificate are dismissed automatically
- [ ] Dashboard card "Expiring Certificates (30 days)" count updates in real time via React Query invalidation

**Definition of done:** Worker unit tests for all three thresholds pass; integration test confirms notification records created in DB.

---

#### US-03 — Auditor produces regulatory evidence package (P4 · Raj)

> **As an Auditor,** I need to export a complete audit trail for a specific vendor — including all risk score changes, assessment completions, contract uploads, and approval events — in a format I can attach to a regulatory submission.

**Acceptance criteria:**

- [ ] Audit trail page for any vendor shows all events in chronological order, oldest to newest
- [ ] Each event shows: timestamp, actor name + role, event type, previous value, new value, IP address
- [ ] Filters available: date range, event type, actor
- [ ] Export button generates a PDF report (or CSV) containing the filtered audit trail
- [ ] Export is logged as its own audit event (`AUDIT_EXPORTED`)
- [ ] Audit records are immutable — no API endpoint allows update or delete on `AuditLog` table
- [ ] RLS policy ensures Raj can only read audit records for vendors within his assigned scope

**Definition of done:** E2E test `audit-export.spec.ts` confirms export contains all expected events; API test confirms no DELETE or UPDATE route exists for audit logs.

---

## 4. Seed Data

Implement a `prisma/seed.ts` script that creates the following on every fresh `prisma db seed` run:

### Users (seeded with bcrypt-hashed passwords)

```typescript
const users = [
  { email: 'priya.sharma@grc.internal',  name: 'Priya Sharma',  role: 'VENDOR_MANAGER',    password: 'Seed@1234' },
  { email: 'arjun.mehta@grc.internal',   name: 'Arjun Mehta',   role: 'GRC_ADMIN',         password: 'Seed@1234' },
  { email: 'sneha.kapoor@grc.internal',  name: 'Sneha Kapoor',  role: 'COMPLIANCE_OFFICER', password: 'Seed@1234' },
  { email: 'raj.iyer@grc.internal',      name: 'Raj Iyer',      role: 'AUDITOR',            password: 'Seed@1234' },
];
```

### Vendors (10 representative vendors across categories)

```typescript
const vendors = [
  {
    name:        'AWS India Pvt. Ltd.',
    legalName:   'Amazon Web Services India Private Limited',
    category:    'CLOUD_PROVIDER',
    status:      'ACTIVE',
    riskRating:  'HIGH',
    country:     'IN',
    industry:    'Technology',
    services:    ['Cloud Infrastructure', 'S3 Storage', 'EC2 Compute'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
  {
    name:        'Salesforce Inc.',
    legalName:   'Salesforce.com Inc.',
    category:    'SAAS_PROVIDER',
    status:      'ACTIVE',
    riskRating:  'MEDIUM',
    country:     'US',
    industry:    'CRM Software',
    services:    ['CRM', 'Marketing Cloud'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
  {
    name:        'Infosys BPM Ltd.',
    legalName:   'Infosys BPM Limited',
    category:    'OUTSOURCING_PARTNER',
    status:      'ACTIVE',
    riskRating:  'HIGH',
    country:     'IN',
    industry:    'IT Services',
    services:    ['Finance & Accounting BPO', 'HR Services'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
  {
    name:        'Razorpay Software Pvt. Ltd.',
    legalName:   'Razorpay Software Private Limited',
    category:    'PAYMENT_PROCESSOR',
    status:      'ACTIVE',
    riskRating:  'CRITICAL',
    country:     'IN',
    industry:    'Fintech',
    services:    ['Payment Gateway', 'Payroll'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
  {
    name:        'CrowdStrike Holdings',
    legalName:   'CrowdStrike Holdings Inc.',
    category:    'SECURITY_VENDOR',
    status:      'ACTIVE',
    riskRating:  'MEDIUM',
    country:     'US',
    industry:    'Cybersecurity',
    services:    ['EDR', 'Threat Intelligence'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
  {
    name:        'Tata Communications',
    legalName:   'Tata Communications Limited',
    category:    'TELECOM_PROVIDER',
    status:      'ACTIVE',
    riskRating:  'MEDIUM',
    country:     'IN',
    industry:    'Telecommunications',
    services:    ['MPLS', 'Internet Leased Line'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
  {
    name:        'Deloitte India',
    legalName:   'Deloitte Haskins & Sells LLP',
    category:    'CONSULTING_FIRM',
    status:      'DUE_DILIGENCE',
    riskRating:  'LOW',
    country:     'IN',
    industry:    'Professional Services',
    services:    ['GRC Consulting', 'Statutory Audit'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
  {
    name:        'Microsoft Azure',
    legalName:   'Microsoft Corporation India Pvt. Ltd.',
    category:    'CLOUD_PROVIDER',
    status:      'ACTIVE',
    riskRating:  'HIGH',
    country:     'IN',
    industry:    'Technology',
    services:    ['Azure Cloud', 'Office 365', 'Azure AD'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
  {
    name:        'SecureWorks India',
    legalName:   'SecureWorks India Pvt. Ltd.',
    category:    'MANAGED_SERVICE_PROVIDER',
    status:      'PENDING_APPROVAL',
    riskRating:  'HIGH',
    country:     'IN',
    industry:    'Cybersecurity',
    services:    ['SOC-as-a-Service', 'SIEM Management'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
  {
    name:        'Keka HR',
    legalName:   'Keka Technologies Pvt. Ltd.',
    category:    'HR_PARTNER',
    status:      'ACTIVE',
    riskRating:  'LOW',
    country:     'IN',
    industry:    'HR Tech',
    services:    ['Payroll', 'HRMS', 'Attendance'],
    vendorMgr:   'priya.sharma@grc.internal',
  },
];
```

### Contracts (2 per active vendor, with varied expiry windows)

Each contract should include:
- `contractNumber`: auto-generated pattern `CTR-YYYY-NNNN`
- `contractType`: one of `MSA`, `SOW`, `NDA`, `SLA`
- `startDate`, `endDate`, `renewalDate`
- `autoRenewal`: boolean
- `contractValue` + `currency`
- `status`: `ACTIVE` | `EXPIRING_SOON` | `EXPIRED` | `DRAFT`

Ensure at least 3 contracts across the seed set have `renewalDate` within 60 days to trigger dashboard alerts.

### Certificates (1–2 per vendor)

Each certificate:
- `certificateType`: one of `ISO_27001`, `SOC2_TYPE2`, `PCI_DSS_AOC`, `CYBER_INSURANCE`, `ISO_22301`
- `issuedDate`, `expiryDate`
- `issuer`
- `status`: `VALID` | `EXPIRING_SOON` | `EXPIRED`

Ensure at least 2 certificates have `expiryDate` within 30 days.

### Risk Assessments (1 per vendor)

Pre-populate with inherent + residual scores using the matrix defined in Section 17.

### Compliance Mappings

Map each vendor to at least 2 frameworks with a `coverageStatus` of `FULL`, `PARTIAL`, or `NONE`.

### Notifications (10 sample in-app notifications for Priya)

Mix of: onboarding confirmation, assessment assigned, contract expiring, certificate expiring.

---

## 5. Phased Delivery Plan

### Phase 1 — MVP (Weeks 1–8)

**Goal:** A working vendor registry with onboarding, basic risk scoring, contract tracking, and the executive dashboard. The team can demo this to stakeholders.

| Feature | Included |
|---|---|
| Vendor master (full data model) | ✅ |
| Wizard-based onboarding (US-01) | ✅ |
| Lifecycle state machine | ✅ |
| Due diligence questionnaires (4 types) | ✅ |
| Basic risk scoring (inherent + residual) | ✅ |
| Contract management (CRUD + expiry tracking) | ✅ |
| Certificate management (CRUD + expiry alerts) | ✅ |
| RBAC (all 4 seed personas) | ✅ |
| Immutable audit trail | ✅ |
| Executive dashboard (8 KPI cards) | ✅ |
| In-app + email notifications (BullMQ) | ✅ |
| File upload (S3) for contracts + certs | ✅ |
| Vendor list with search + filters | ✅ |
| Unit + integration tests | ✅ |
| Seed data script | ✅ |
| Docker Compose deployment | ✅ |

### Phase 2 — Extended (Weeks 9–16)

| Feature | Included |
|---|---|
| Security assessment module | ✅ |
| Compliance framework mapping (ISO, SOC 2, GDPR, PCI DSS, RBI) | ✅ |
| Performance KPI tracking (SLA, uptime, incident count) | ✅ |
| Incident + exception linkage | ✅ |
| Asset mapping (apps, servers, APIs linked to vendors) | ✅ |
| Continuous monitoring (scheduled risk re-scoring) | ✅ |
| Vendor Kanban view | ✅ |
| Renewal calendar | ✅ |
| Bulk import (CSV) via worker | ✅ |
| Advanced filters + saved views | ✅ |
| PDF audit trail export (US-03) | ✅ |
| Cross-module event publishing | ✅ |
| E2E test suite | ✅ |

### Phase 3 — Enterprise (Weeks 17–24)

| Feature | Included |
|---|---|
| Configurable risk scoring methodology | ✅ |
| ESG questionnaire | ✅ |
| External risk score ingestion (BitSight / SecurityScorecard) | ✅ |
| Vendor portal (self-service questionnaire submission) | ✅ |
| Multi-tenancy (schema-per-tenant or RLS) | ✅ |
| Kubernetes manifests | ✅ |
| API rate-limit tiers per plan | ✅ |
| SSO / SAML integration | ✅ |

---

## 6. Domain Model & Database Schema

### Prisma Schema

```prisma
// schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─────────────────────────────────────────────
// ENUMS
// ─────────────────────────────────────────────

enum UserRole {
  SUPER_ADMIN
  GRC_ADMIN
  PROCUREMENT_MANAGER
  VENDOR_MANAGER
  COMPLIANCE_OFFICER
  RISK_MANAGER
  SECURITY_TEAM
  AUDITOR
  BUSINESS_OWNER
  READ_ONLY
}

enum VendorStatus {
  PROSPECTIVE
  REGISTRATION
  DUE_DILIGENCE
  RISK_ASSESSMENT
  SECURITY_REVIEW
  COMPLIANCE_REVIEW
  PENDING_APPROVAL
  ACTIVE
  PERIODIC_REVIEW
  OFFBOARDING
  TERMINATED
  ARCHIVED
}

enum VendorCategory {
  CLOUD_PROVIDER
  SAAS_PROVIDER
  INFRASTRUCTURE_PROVIDER
  MANAGED_SERVICE_PROVIDER
  OUTSOURCING_PARTNER
  SOFTWARE_VENDOR
  HARDWARE_VENDOR
  SECURITY_VENDOR
  TELECOM_PROVIDER
  PAYMENT_PROCESSOR
  DATA_PROCESSOR
  LOGISTICS_PARTNER
  LEGAL_PARTNER
  HR_PARTNER
  CONSULTING_FIRM
  FINANCIAL_INSTITUTION
  CUSTOM
}

enum RiskRating {
  LOW
  MEDIUM
  HIGH
  CRITICAL
}

enum RiskLikelihood {
  RARE
  UNLIKELY
  POSSIBLE
  LIKELY
  ALMOST_CERTAIN
}

enum RiskImpact {
  NEGLIGIBLE
  MINOR
  MODERATE
  MAJOR
  CATASTROPHIC
}

enum ContractType {
  MSA
  SOW
  NDA
  SLA
  DPA
  OTHER
}

enum ContractStatus {
  DRAFT
  ACTIVE
  EXPIRING_SOON
  EXPIRED
  TERMINATED
  RENEWED
}

enum CertificateType {
  ISO_27001
  ISO_27701
  ISO_22301
  SOC2_TYPE1
  SOC2_TYPE2
  PCI_DSS_AOC
  CYBER_INSURANCE
  BUSINESS_LICENSE
  GDPR_DPA
  OTHER
}

enum CertificateStatus {
  VALID
  EXPIRING_SOON
  EXPIRED
  REVOKED
}

enum AssessmentType {
  INFORMATION_SECURITY
  PRIVACY
  COMPLIANCE
  FINANCIAL_STABILITY
  OPERATIONAL_RESILIENCE
  BUSINESS_CONTINUITY
  DISASTER_RECOVERY
  ESG
}

enum AssessmentStatus {
  NOT_STARTED
  IN_PROGRESS
  SUBMITTED
  UNDER_REVIEW
  COMPLETED
  FAILED
  WAIVED
}

enum ComplianceFramework {
  ISO_27001
  ISO_27701
  ISO_22301
  ISO_31000
  SOC2
  PCI_DSS
  GDPR
  HIPAA
  COBIT
  CIS_CONTROLS
  RBI_GUIDELINES
  CERT_IN
  INTERNAL_POLICY
}

enum CoverageStatus {
  FULL
  PARTIAL
  NONE
  NOT_APPLICABLE
}

enum NotificationType {
  VENDOR_REGISTERED
  ASSESSMENT_ASSIGNED
  ASSESSMENT_COMPLETED
  APPROVAL_REQUIRED
  CONTRACT_EXPIRING
  CERTIFICATE_EXPIRING
  RISK_RATING_CHANGED
  INCIDENT_LINKED
  PERIODIC_REVIEW_DUE
  OFFBOARDING_INITIATED
  AUDIT_EXPORTED
}

enum AuditAction {
  VENDOR_CREATED
  VENDOR_UPDATED
  VENDOR_STATUS_CHANGED
  VENDOR_APPROVED
  VENDOR_ARCHIVED
  VENDOR_OFFBOARDED
  ASSESSMENT_CREATED
  ASSESSMENT_COMPLETED
  RISK_SCORE_CHANGED
  CONTRACT_UPLOADED
  CONTRACT_DELETED
  CERTIFICATE_UPLOADED
  CERTIFICATE_DELETED
  INCIDENT_LINKED
  EXCEPTION_LINKED
  COMPLIANCE_MAPPED
  AUDIT_EXPORTED
}

// ─────────────────────────────────────────────
// CORE TABLES
// ─────────────────────────────────────────────

model User {
  id                String             @id @default(uuid())
  email             String             @unique
  name              String
  role              UserRole
  passwordHash      String
  isActive          Boolean            @default(true)
  lastLoginAt       DateTime?
  createdAt         DateTime           @default(now())
  updatedAt         DateTime           @updatedAt

  managedVendors    Vendor[]           @relation("VendorManager")
  ownedVendors      Vendor[]           @relation("RelationshipOwner")
  assignedAssessments Assessment[]     @relation("Assessor")
  auditLogs         AuditLog[]
  notifications     Notification[]

  @@index([email])
  @@index([role])
}

model Vendor {
  id                   String          @id @default(uuid())
  vendorId             String          @unique  // Auto-generated: VND-2024-0001
  name                 String
  legalName            String
  tradeName            String?
  category             VendorCategory
  customCategory       String?
  status               VendorStatus    @default(PROSPECTIVE)
  businessDescription  String?

  // Registration
  companyRegNumber     String?
  gstVatNumber         String?
  panTin               String?
  dunsNumber           String?
  website              String?

  // Location
  country              String
  state                String?
  city                 String?
  postalCode           String?
  addressLine1         String?
  addressLine2         String?

  // Business
  industry             String?
  servicesProvided     String[]
  products             String[]
  businessUnitSupported String?
  criticalBusinessFunction Boolean     @default(false)

  // Ownership
  vendorManagerId      String?
  vendorManager        User?           @relation("VendorManager", fields: [vendorManagerId], references: [id])
  relationshipOwnerId  String?
  relationshipOwner    User?           @relation("RelationshipOwner", fields: [relationshipOwnerId], references: [id])

  // Risk
  overallRiskRating    RiskRating      @default(LOW)
  riskLastReviewedAt   DateTime?

  // Soft delete
  isDeleted            Boolean         @default(false)
  deletedAt            DateTime?

  // Timestamps
  createdAt            DateTime        @default(now())
  updatedAt            DateTime        @updatedAt

  // Relations
  contacts             VendorContact[]
  assessments          Assessment[]
  contracts            Contract[]
  certificates         VendorCertificate[]
  riskAssessments      RiskAssessment[]
  complianceMappings   ComplianceMapping[]
  assetMappings        AssetMapping[]
  incidents            VendorIncident[]
  performanceRecords   PerformanceRecord[]
  auditLogs            AuditLog[]
  notifications        Notification[]
  lifecycleHistory     LifecycleEvent[]

  @@index([status])
  @@index([category])
  @@index([country])
  @@index([overallRiskRating])
  @@index([vendorManagerId])
  @@index([isDeleted])
  @@index([createdAt])
}

model VendorContact {
  id          String    @id @default(uuid())
  vendorId    String
  vendor      Vendor    @relation(fields: [vendorId], references: [id], onDelete: Cascade)
  isPrimary   Boolean   @default(false)
  name        String
  title       String?
  email       String
  phone       String?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@index([vendorId])
}

model Contract {
  id              String          @id @default(uuid())
  contractNumber  String          @unique   // CTR-2024-0001
  vendorId        String
  vendor          Vendor          @relation(fields: [vendorId], references: [id])
  contractType    ContractType
  status          ContractStatus  @default(DRAFT)
  title           String
  startDate       DateTime
  endDate         DateTime
  renewalDate     DateTime?
  autoRenewal     Boolean         @default(false)
  contractValue   Decimal?        @db.Decimal(18, 2)
  currency        String          @default("INR")
  fileKey         String?         // S3 object key
  fileName        String?
  notes           String?
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt

  @@index([vendorId])
  @@index([status])
  @@index([endDate])
  @@index([renewalDate])
}

model VendorCertificate {
  id              String            @id @default(uuid())
  vendorId        String
  vendor          Vendor            @relation(fields: [vendorId], references: [id])
  certificateType CertificateType
  status          CertificateStatus @default(VALID)
  issuer          String?
  certificateNumber String?
  issuedDate      DateTime
  expiryDate      DateTime
  fileKey         String?
  fileName        String?
  notes           String?
  createdAt       DateTime          @default(now())
  updatedAt       DateTime          @updatedAt

  @@index([vendorId])
  @@index([status])
  @@index([expiryDate])
}

model RiskAssessment {
  id                  String          @id @default(uuid())
  vendorId            String
  vendor              Vendor          @relation(fields: [vendorId], references: [id])
  assessedById        String?
  version             Int             @default(1)

  // Inherent risk
  inherentLikelihood  RiskLikelihood
  inherentImpact      RiskImpact
  inherentScore       Int             // Computed: likelihood × impact (1–25 scale)
  inherentRating      RiskRating

  // Residual risk
  residualLikelihood  RiskLikelihood
  residualImpact      RiskImpact
  residualScore       Int
  residualRating      RiskRating

  // Controls applied
  controlsApplied     String[]

  notes               String?
  reviewedAt          DateTime        @default(now())
  nextReviewDate      DateTime?
  createdAt           DateTime        @default(now())
  updatedAt           DateTime        @updatedAt

  @@index([vendorId])
  @@index([residualRating])
}

model Assessment {
  id              String            @id @default(uuid())
  vendorId        String
  vendor          Vendor            @relation(fields: [vendorId], references: [id])
  assessorId      String?
  assessor        User?             @relation("Assessor", fields: [assessorId], references: [id])
  assessmentType  AssessmentType
  status          AssessmentStatus  @default(NOT_STARTED)
  dueDate         DateTime?
  completedAt     DateTime?
  findings        String?
  recommendations String?
  score           Int?              // 0–100
  responses       Json?             // Questionnaire Q&A stored as JSON
  createdAt       DateTime          @default(now())
  updatedAt       DateTime          @updatedAt

  @@index([vendorId])
  @@index([assessorId])
  @@index([status])
  @@index([assessmentType])
}

model ComplianceMapping {
  id            String              @id @default(uuid())
  vendorId      String
  vendor        Vendor              @relation(fields: [vendorId], references: [id])
  framework     ComplianceFramework
  coverageStatus CoverageStatus     @default(NONE)
  notes         String?
  evidenceFileKey String?
  reviewedAt    DateTime?
  nextReviewDate DateTime?
  createdAt     DateTime            @default(now())
  updatedAt     DateTime            @updatedAt

  @@unique([vendorId, framework])
  @@index([vendorId])
  @@index([framework])
}

model AssetMapping {
  id          String    @id @default(uuid())
  vendorId    String
  vendor      Vendor    @relation(fields: [vendorId], references: [id])
  assetType   String    // APPLICATION | SERVER | DATABASE | API | CLOUD_RESOURCE | DATA_ASSET | BUSINESS_PROCESS
  assetName   String
  assetId     String?   // Reference to ID in another GRC module
  description String?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@index([vendorId])
}

model VendorIncident {
  id          String    @id @default(uuid())
  vendorId    String
  vendor      Vendor    @relation(fields: [vendorId], references: [id])
  incidentId  String?   // Reference to Incident module
  incidentType String   // SECURITY | OUTAGE | BREACH | EXCEPTION | RISK_ACCEPTANCE
  title       String
  severity    String    // LOW | MEDIUM | HIGH | CRITICAL
  status      String    // OPEN | IN_PROGRESS | RESOLVED | CLOSED
  occurredAt  DateTime
  resolvedAt  DateTime?
  description String?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@index([vendorId])
  @@index([status])
}

model PerformanceRecord {
  id              String    @id @default(uuid())
  vendorId        String
  vendor          Vendor    @relation(fields: [vendorId], references: [id])
  periodStart     DateTime
  periodEnd       DateTime
  slaCompliancePct Decimal? @db.Decimal(5, 2)
  uptimePct       Decimal?  @db.Decimal(5, 2)
  incidentCount   Int?
  avgResponseHrs  Decimal?  @db.Decimal(8, 2)
  auditFindings   Int?
  complianceScore Int?      // 0–100
  securityScore   Int?      // 0–100
  overallRating   Decimal?  @db.Decimal(3, 1) // 0.0–5.0
  notes           String?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  @@index([vendorId])
  @@index([periodStart, periodEnd])
}

model LifecycleEvent {
  id          String        @id @default(uuid())
  vendorId    String
  vendor      Vendor        @relation(fields: [vendorId], references: [id])
  fromStatus  VendorStatus?
  toStatus    VendorStatus
  triggeredBy String?       // userId
  notes       String?
  occurredAt  DateTime      @default(now())

  @@index([vendorId])
}

// ─────────────────────────────────────────────
// AUDIT & NOTIFICATIONS
// ─────────────────────────────────────────────

model AuditLog {
  id            String      @id @default(uuid())
  vendorId      String?
  vendor        Vendor?     @relation(fields: [vendorId], references: [id])
  actorId       String?
  actor         User?       @relation(fields: [actorId], references: [id])
  action        AuditAction
  entityType    String      // e.g. "Vendor", "Contract", "Certificate"
  entityId      String
  previousValue Json?
  newValue      Json?
  ipAddress     String?
  userAgent     String?
  occurredAt    DateTime    @default(now())

  // IMMUTABLE — no updatedAt field; no update route in API
  @@index([vendorId])
  @@index([actorId])
  @@index([action])
  @@index([occurredAt])
  @@index([entityType, entityId])
}

model Notification {
  id              String            @id @default(uuid())
  recipientId     String
  recipient       User              @relation(fields: [recipientId], references: [id])
  vendorId        String?
  vendor          Vendor?           @relation(fields: [vendorId], references: [id])
  type            NotificationType
  title           String
  body            String
  linkUrl         String?
  isRead          Boolean           @default(false)
  readAt          DateTime?
  emailSent       Boolean           @default(false)
  emailSentAt     DateTime?
  createdAt       DateTime          @default(now())

  @@index([recipientId, isRead])
  @@index([vendorId])
  @@index([createdAt])
}
```

> **RLS Note:** After running migrations, apply RLS policies in a separate migration file. All SELECT/INSERT/UPDATE/DELETE on `Vendor` and related tables must check `current_setting('app.current_user_role')` and `current_setting('app.current_user_id')` against the appropriate permission rules. Prisma executes `SET LOCAL app.current_user_id = '...'` at the start of every request via a middleware hook.

---

## 7. Vendor Lifecycle & Workflow Engine

### State Machine

Implement as a NestJS service `VendorLifecycleService` with explicit allowed transitions:

```
PROSPECTIVE
  → REGISTRATION          (any user with VENDOR_MANAGER role)

REGISTRATION
  → DUE_DILIGENCE         (on form submission; triggers: auto-assign DD tasks)
  → ARCHIVED              (rejected at registration)

DUE_DILIGENCE
  → RISK_ASSESSMENT       (all DD assessments marked COMPLETED)
  → DUE_DILIGENCE         (loop: reassign failed items)

RISK_ASSESSMENT
  → SECURITY_REVIEW       (risk score calculated; risk rating stored)
  → DUE_DILIGENCE         (additional info required)

SECURITY_REVIEW
  → COMPLIANCE_REVIEW     (security assessment completed)
  → RISK_ASSESSMENT       (security findings require re-scoring)

COMPLIANCE_REVIEW
  → PENDING_APPROVAL      (all compliance checks done)

PENDING_APPROVAL
  → ACTIVE                (approved by GRC_ADMIN or RISK_MANAGER)
  → RISK_ASSESSMENT       (rejected; sent back for reassessment)

ACTIVE
  → PERIODIC_REVIEW       (triggered by scheduler: monthly/quarterly/annual)
  → OFFBOARDING           (initiated by VENDOR_MANAGER or GRC_ADMIN)

PERIODIC_REVIEW
  → ACTIVE                (review passed)
  → RISK_ASSESSMENT       (review flagged new risks)

OFFBOARDING
  → TERMINATED            (all offboarding tasks completed)

TERMINATED / ARCHIVED
  → (terminal states; no outbound transitions)
```

### Auto-Assignment Rules (triggered on `DUE_DILIGENCE` entry)

| Vendor Category | Auto-assigned Assessments | Assigned To Role |
|---|---|---|
| CLOUD_PROVIDER | InfoSec, Privacy, BC/DR, Compliance | COMPLIANCE_OFFICER, SECURITY_TEAM |
| PAYMENT_PROCESSOR | InfoSec, Compliance, Financial Stability, PCI | COMPLIANCE_OFFICER, RISK_MANAGER |
| SAAS_PROVIDER | InfoSec, Privacy, Compliance | COMPLIANCE_OFFICER |
| OUTSOURCING_PARTNER | InfoSec, Privacy, Compliance, Financial, BC | COMPLIANCE_OFFICER, RISK_MANAGER |
| MANAGED_SERVICE_PROVIDER | InfoSec, BC/DR, Operational Resilience | SECURITY_TEAM, RISK_MANAGER |
| All others | InfoSec, Compliance | COMPLIANCE_OFFICER |

Store assignment rules in a configurable table (not hardcoded) so GRC Admins can modify them from the UI.

---

## 8. API Design

### Base URL

```
/api/v1/
```

### Authentication

All routes require `Authorization: Bearer <access_token>` except `POST /auth/login` and `POST /auth/refresh`.

### Vendors

```
GET     /api/v1/vendors                    List vendors (paginated, filtered)
POST    /api/v1/vendors                    Create vendor
GET     /api/v1/vendors/:id               Get vendor by ID (full profile)
PATCH   /api/v1/vendors/:id               Update vendor fields
DELETE  /api/v1/vendors/:id               Soft delete (sets isDeleted=true)
POST    /api/v1/vendors/:id/transition     Trigger lifecycle transition
GET     /api/v1/vendors/:id/timeline       Lifecycle event history
GET     /api/v1/vendors/:id/audit-log      Audit trail for this vendor
```

### Assessments

```
GET     /api/v1/vendors/:id/assessments
POST    /api/v1/vendors/:id/assessments
GET     /api/v1/vendors/:id/assessments/:assessmentId
PATCH   /api/v1/vendors/:id/assessments/:assessmentId
POST    /api/v1/vendors/:id/assessments/:assessmentId/submit
```

### Contracts

```
GET     /api/v1/vendors/:id/contracts
POST    /api/v1/vendors/:id/contracts
GET     /api/v1/vendors/:id/contracts/:contractId
PATCH   /api/v1/vendors/:id/contracts/:contractId
DELETE  /api/v1/vendors/:id/contracts/:contractId
POST    /api/v1/vendors/:id/contracts/:contractId/upload    (multipart)
GET     /api/v1/vendors/:id/contracts/:contractId/download
```

### Certificates

```
GET     /api/v1/vendors/:id/certificates
POST    /api/v1/vendors/:id/certificates
PATCH   /api/v1/vendors/:id/certificates/:certId
DELETE  /api/v1/vendors/:id/certificates/:certId
POST    /api/v1/vendors/:id/certificates/:certId/upload
```

### Risk

```
GET     /api/v1/vendors/:id/risk
POST    /api/v1/vendors/:id/risk              Create/update risk assessment
GET     /api/v1/vendors/:id/risk/history      All past risk assessments
```

### Compliance

```
GET     /api/v1/vendors/:id/compliance
PUT     /api/v1/vendors/:id/compliance/:framework    Upsert mapping
```

### Dashboard

```
GET     /api/v1/dashboard/vendor-summary      KPI counts for all cards
GET     /api/v1/dashboard/risk-distribution   Risk rating breakdown
GET     /api/v1/dashboard/expiring-contracts  Contracts expiring ≤60 days
GET     /api/v1/dashboard/expiring-certs      Certs expiring ≤30 days
GET     /api/v1/dashboard/performance-trends  Historical performance data
```

### Notifications

```
GET     /api/v1/notifications               Current user's notifications (paginated)
PATCH   /api/v1/notifications/:id/read      Mark as read
POST    /api/v1/notifications/mark-all-read
```

### Audit (read-only — NO UPDATE/DELETE routes)

```
GET     /api/v1/audit-logs                  Global audit log (GRC_ADMIN only)
GET     /api/v1/vendors/:id/audit-log       Vendor-scoped audit log
POST    /api/v1/vendors/:id/audit-log/export  Trigger PDF/CSV export (queues job)
```

### Common Query Parameters

All list endpoints support:
- `page` (default: 1), `limit` (default: 20, max: 100)
- `sortBy`, `sortOrder` (`asc` | `desc`)
- `search` (full-text across name, legalName, vendorId)
- Entity-specific filters (e.g. `status`, `category`, `riskRating`, `country`)

### Response Envelope

```typescript
// Success
{
  success: true,
  data: T,
  meta?: {
    page: number,
    limit: number,
    total: number,
    totalPages: number
  }
}

// Error
{
  success: false,
  error: {
    code: string,       // e.g. "VENDOR_NOT_FOUND"
    message: string,
    details?: unknown
  }
}
```

---

## 9. Frontend Architecture

### Page Map

| Route | Component | Key Features |
|---|---|---|
| `/vendors` | `VendorListPage` | TanStack Table, advanced filters, bulk actions, skeleton loading |
| `/vendors/new` | `VendorOnboardingWizard` | 4-step wizard: Basic Info → Category & Services → Contacts → Review |
| `/vendors/kanban` | `VendorKanbanPage` | Columns = lifecycle stages; drag-to-transition (with permission check) |
| `/vendors/[id]` | `VendorProfilePage` | Tabbed layout: Overview, Risk, Assessments, Contracts, Certs, Compliance, Incidents, Performance, Audit |
| `/vendors/[id]/assessments` | `AssessmentsTab` | List of assessments, status badges, open questionnaire inline |
| `/dashboard` | `ExecutiveDashboard` | 8 KPI cards, risk distribution chart, trend lines — all clickable |
| `/calendar` | `RenewalCalendarPage` | Monthly view; contract + cert expiry events |

### React Query Hook Conventions

```typescript
// hooks/useVendors.ts
export const useVendors = (filters: VendorFilters) => {
  return useQuery({
    queryKey: ['vendors', filters],
    queryFn: () => api.get('/vendors', { params: filters }),
    staleTime: 1000 * 60 * 2,  // 2 min
  })
}

export const useCreateVendor = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateVendorDto) => api.post('/vendors', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('Vendor registered successfully')
    },
    onError: (err) => {
      toast.error(getApiError(err))
    }
  })
}
```

### Wizard State Management (Zustand)

```typescript
// stores/onboarding-store.ts
interface OnboardingStore {
  step: 1 | 2 | 3 | 4
  formData: Partial<CreateVendorDto>
  setStep: (step: number) => void
  updateFormData: (data: Partial<CreateVendorDto>) => void
  reset: () => void
}
```

### Key UI Components to Build

- `<VendorStatusBadge status={...} />` — colour-coded pill per lifecycle stage
- `<RiskRatingBadge rating={...} />` — LOW=green, MEDIUM=amber, HIGH=orange, CRITICAL=red
- `<VendorTimeline events={...} />` — vertical timeline of lifecycle events
- `<AssessmentProgressBar assessments={...} />` — shows % complete across DD checklist
- `<CertificateExpiryCard cert={...} />` — shows days remaining with colour threshold
- `<ContractRenewalAlert contract={...} />` — inline warning when ≤60 days to renewal
- `<AuditTrailTable logs={...} />` — sortable, filterable, exportable
- `<KpiCard title count trend clickRoute />` — all dashboard cards share this component

---

## 10. Background Worker Jobs

All jobs are BullMQ workers in `apps/worker`. Jobs are dispatched from `apps/api` via a shared BullMQ client instance.

### Job Definitions

#### `certificate-expiry` (cron: `0 2 * * *` — daily at 02:00 UTC)

```typescript
// Logic:
// 1. Query all VendorCertificate where expiryDate <= now + 90 days AND status != EXPIRED
// 2. For each cert:
//    - If daysRemaining <= 30: create CRITICAL notification, email vendor manager + compliance officer + escalate to GRC_ADMIN
//    - If daysRemaining <= 60: create WARNING notification, email vendor manager + compliance officer, flag vendor riskRating as PENDING_REVIEW
//    - If daysRemaining <= 90: create INFO notification, email vendor manager + compliance officer
// 3. Skip if a notification of same type was sent within the last 7 days (deduplication)
// 4. Log job completion to winston
```

#### `contract-renewal` (cron: `0 3 * * *` — daily at 03:00 UTC)

```typescript
// Logic:
// 1. Query all Contract where renewalDate <= now + 60 days AND status = ACTIVE
// 2. For each contract:
//    - If daysRemaining <= 14: CRITICAL alert + escalation
//    - If daysRemaining <= 30: HIGH alert
//    - If daysRemaining <= 60: INFO alert
// 3. Deduplication: skip if same alert sent within 3 days
```

#### `risk-rescore` (cron: `0 4 * * 1` — every Monday at 04:00 UTC)

```typescript
// Logic:
// 1. Find all ACTIVE vendors where riskLastReviewedAt < 90 days ago
// 2. For each: recalculate residualScore based on latest assessment scores
// 3. If rating changed: update vendor.overallRiskRating, write AuditLog, send notification
// 4. Dispatch cross-module event: { type: 'vendor.risk_changed', vendorId, oldRating, newRating }
```

#### `bulk-import` (triggered on demand)

```typescript
// Payload: { fileKey: string, userId: string }
// Logic:
// 1. Download CSV from S3
// 2. Parse and validate each row using shared Zod schema
// 3. Batch insert (250 rows per transaction)
// 4. Report: { totalRows, successCount, errorCount, errors[] }
// 5. Send completion notification to triggering user
// 6. Upload error report back to S3
```

#### `notification-dispatch` (triggered on every notification creation)

```typescript
// Payload: { notificationId: string }
// Logic:
// 1. Load notification record
// 2. If recipient has email preference: send via nodemailer / SendGrid
// 3. Update notification.emailSent = true, emailSentAt = now
// 4. Log delivery status
```

---

## 11. Security Requirements

### Input Validation

- All DTOs validated with `class-validator` decorators
- Global `ValidationPipe` with `whitelist: true, forbidNonWhitelisted: true, transform: true`
- Zod schemas in `packages/shared` used for frontend form validation (same rules, shared)

### Authentication

- Passwords hashed with `bcrypt`, cost factor 12
- Access token: JWT, 15-minute expiry
- Refresh token: JWT, 7-day expiry, stored in HttpOnly cookie
- Token rotation on every refresh
- Revocation: refresh token version stored in DB; increment on logout/password change

### Authorization

- `@Roles()` decorator on every controller method
- `RolesGuard` checks JWT claim against allowed roles
- Resource ownership check: `VendorOwnershipGuard` — verifies requesting user is vendor manager or GRC Admin before PATCH/DELETE

### File Uploads

- Allowed mime types: `application/pdf`, `image/png`, `image/jpeg`, `application/vnd.ms-excel`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
- Max file size: 25 MB
- Files are never served directly from the API; only pre-signed S3 URLs (15-min expiry) are returned
- File names are sanitised and stored as UUID keys in S3; original names stored in DB only

### SQL Injection Prevention

- All queries via Prisma Client parameterised queries; no raw template strings
- If raw SQL needed for RLS: use `$queryRaw` with tagged template literals only

### XSS Prevention

- All string inputs sanitised via `sanitize-html` before storage on rich-text fields
- React renders escape by default; no `dangerouslySetInnerHTML` usage

### CSRF

- `SameSite=Strict` cookies for refresh tokens
- CSRF token required on all state-mutating requests from browser clients (double-submit cookie pattern)

### Rate Limiting

```typescript
ThrottlerModule.forRoot([
  { name: 'short', ttl: 1000,  limit: 10  },  // 10 req/sec
  { name: 'medium', ttl: 60000, limit: 100 },  // 100 req/min
  { name: 'long',  ttl: 3600000, limit: 1000 }, // 1000 req/hr
])
```

### Security Headers

Apply via `helmet()` in `main.ts`:
- `Strict-Transport-Security`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Content-Security-Policy` (restrict to own origins + S3 domain)

---

## 12. Notifications & Event Bus

### In-App Notifications

- Stored in `Notification` table
- Fetched by frontend via React Query polling every 60 seconds (or WebSocket upgrade in Phase 2)
- Bell icon in top nav shows unread count
- Notification drawer lists all unread, with "Mark all read" action

### Email Notifications

- Dispatched via BullMQ `notification-dispatch` job
- Template engine: `mjml` for responsive HTML emails
- Transport: nodemailer with SMTP or SendGrid (configurable via `EMAIL_PROVIDER` env var)
- All email templates stored in `apps/worker/src/templates/`

### Domain Event Publishing (Cross-Module Integration)

Every significant state change publishes a domain event to a Redis Pub/Sub channel (`grc:events`):

```typescript
// Event structure
interface GrcDomainEvent {
  id:         string          // UUID
  type:       string          // e.g. 'vendor.risk_changed'
  source:     'vendor-module'
  occurredAt: string          // ISO timestamp
  payload:    Record<string, unknown>
}

// Events published by this module:
'vendor.created'              // payload: { vendorId, name, category, createdBy }
'vendor.status_changed'       // payload: { vendorId, fromStatus, toStatus, triggeredBy }
'vendor.risk_changed'         // payload: { vendorId, oldRating, newRating }
'vendor.contract_expiring'    // payload: { vendorId, contractId, daysRemaining }
'vendor.certificate_expiring' // payload: { vendorId, certId, daysRemaining }
'vendor.offboarded'           // payload: { vendorId, reason, offboardedBy }
```

Other GRC modules (Risk, Audit, Policy) subscribe to these events on their own workers.

---

## 13. Role-Based Access Control

### Permission Matrix

| Action | SUPER_ADMIN | GRC_ADMIN | VENDOR_MANAGER | COMPLIANCE_OFFICER | RISK_MANAGER | SECURITY_TEAM | AUDITOR | READ_ONLY |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Create vendor | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Edit vendor | ✅ | ✅ | Own only | ❌ | ❌ | ❌ | ❌ | ❌ |
| Delete (soft) vendor | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Approve vendor | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ |
| Manage contracts | ✅ | ✅ | Own only | ❌ | ❌ | ❌ | ❌ | ❌ |
| Upload certificates | ✅ | ✅ | Own only | ✅ | ❌ | ❌ | ❌ | ❌ |
| Run risk assessment | ✅ | ✅ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ |
| Map compliance | ✅ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| View audit log | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ |
| Export audit log | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ |
| Manage RBAC | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| View all vendors | ✅ | ✅ | Own only | ✅ | ✅ | ✅ | ✅ | ✅ |

### Implementation

```typescript
// Decorator
@Roles(UserRole.GRC_ADMIN, UserRole.VENDOR_MANAGER)
@UseGuards(JwtAuthGuard, RolesGuard)
@Patch(':id')
async updateVendor(...) {}

// Guard checks JWT role claim:
canActivate(context): boolean {
  const requiredRoles = this.reflector.get<UserRole[]>('roles', context.getHandler())
  const user = context.switchToHttp().getRequest().user
  return requiredRoles.some(role => user.role === role || user.role === UserRole.SUPER_ADMIN)
}
```

---

## 14. Audit Trail

### Rules (Non-Negotiable)

1. Every state-mutating operation writes an `AuditLog` record
2. Writes happen in the same database transaction as the mutation (atomicity)
3. `AuditLog` table has no UPDATE or DELETE routes in the API — ever
4. PostgreSQL RLS prevents direct row deletion even with DB access
5. `previousValue` and `newValue` are stored as JSON snapshots
6. IP address and user agent captured from every HTTP request

### AuditLog Decorator

```typescript
// Wrap any service method:
@AuditLog(AuditAction.VENDOR_UPDATED)
async updateVendor(id: string, dto: UpdateVendorDto, user: AuthUser): Promise<Vendor> {
  // The decorator captures before/after state automatically
}
```

### Immutability Enforcement

Apply a PostgreSQL trigger that raises an exception on any UPDATE or DELETE against `audit_logs`:

```sql
CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Audit log records are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_modification();
```

---

## 15. File & Document Storage

### S3 Structure

```
s3://{BUCKET_NAME}/
  vendors/
    {vendorId}/
      contracts/
        {uuid}.pdf
      certificates/
        {uuid}.pdf
      assessments/
        {uuid}.pdf
  exports/
    audit-trails/
      {userId}/
        {uuid}.pdf
  imports/
    bulk/
      {userId}/
        {uuid}.csv
```

### Upload Flow

1. Client requests `POST /api/v1/vendors/:id/contracts/:contractId/upload` with multipart form data
2. API validates mime type + file size
3. API uploads to S3 using `@aws-sdk/client-s3`; stores `fileKey` in DB
4. API returns `{ fileKey, fileName, fileSize, uploadedAt }`
5. Client never has the S3 URL; requests download via API

### Download Flow

1. Client calls `GET /api/v1/vendors/:id/contracts/:contractId/download`
2. API generates a pre-signed S3 URL (15-minute expiry)
3. Returns `{ downloadUrl }` — client redirects to it

### Local Development

Use MinIO (S3-compatible) via `docker-compose.yml`:
```yaml
minio:
  image: minio/minio
  command: server /data
  environment:
    MINIO_ROOT_USER: minioadmin
    MINIO_ROOT_PASSWORD: minioadmin
  ports:
    - "9000:9000"
    - "9001:9001"
```

---

## 16. Compliance Framework Mapping

Support these frameworks in Phase 1:

| Framework | Short Name | Region |
|---|---|---|
| ISO 27001:2022 | ISO_27001 | Global |
| ISO 27701:2019 | ISO_27701 | Global |
| ISO 22301:2019 | ISO_22301 | Global |
| SOC 2 Type II | SOC2 | US |
| PCI DSS v4.0 | PCI_DSS | Global |
| GDPR | GDPR | EU |
| RBI IT Framework | RBI_GUIDELINES | India |
| CERT-In Guidelines | CERT_IN | India |
| Internal Policy | INTERNAL_POLICY | Custom |

Each mapping stores:
- `coverageStatus`: FULL | PARTIAL | NONE | NOT_APPLICABLE
- `evidenceFileKey`: link to uploaded certificate or report
- `notes`: free text for compliance officer
- `reviewedAt` + `nextReviewDate`

Display a compliance heatmap on the vendor profile page showing each framework as a cell, colour-coded by coverage status.

---

## 17. Risk Assessment Engine

### Scoring Matrix (5×5)

| | Negligible (1) | Minor (2) | Moderate (3) | Major (4) | Catastrophic (5) |
|---|:---:|:---:|:---:|:---:|:---:|
| Almost Certain (5) | 5 | 10 | 15 | 20 | 25 |
| Likely (4) | 4 | 8 | 12 | 16 | 20 |
| Possible (3) | 3 | 6 | 9 | 12 | 15 |
| Unlikely (2) | 2 | 4 | 6 | 8 | 10 |
| Rare (1) | 1 | 2 | 3 | 4 | 5 |

### Score → Rating Map

| Score | Rating |
|---|---|
| 1–4 | LOW |
| 5–9 | MEDIUM |
| 10–16 | HIGH |
| 17–25 | CRITICAL |

### Service Implementation

```typescript
@Injectable()
export class RiskScoringService {
  calculateScore(likelihood: RiskLikelihood, impact: RiskImpact): number {
    const likelihoodMap = { RARE:1, UNLIKELY:2, POSSIBLE:3, LIKELY:4, ALMOST_CERTAIN:5 }
    const impactMap = { NEGLIGIBLE:1, MINOR:2, MODERATE:3, MAJOR:4, CATASTROPHIC:5 }
    return likelihoodMap[likelihood] * impactMap[impact]
  }

  scoreToRating(score: number): RiskRating {
    if (score <= 4)  return RiskRating.LOW
    if (score <= 9)  return RiskRating.MEDIUM
    if (score <= 16) return RiskRating.HIGH
    return RiskRating.CRITICAL
  }
}
```

Vendor's `overallRiskRating` is always the `residualRating` from the latest `RiskAssessment`.

---

## 18. Dashboard & Analytics

### KPI Cards (8 cards — all clickable, drill down to filtered vendor list)

| Card | Query | Drill-down filter |
|---|---|---|
| Total vendors | COUNT(*) | All vendors |
| Active vendors | COUNT WHERE status=ACTIVE | status=ACTIVE |
| Critical vendors | COUNT WHERE riskRating=CRITICAL | riskRating=CRITICAL |
| High-risk vendors | COUNT WHERE riskRating=HIGH | riskRating=HIGH |
| Pending approval | COUNT WHERE status=PENDING_APPROVAL | status=PENDING_APPROVAL |
| Expiring contracts (60d) | COUNT WHERE renewalDate ≤ now+60d | contractStatus=EXPIRING_SOON |
| Expiring certs (30d) | COUNT WHERE expiryDate ≤ now+30d | certStatus=EXPIRING_SOON |
| Open incidents | COUNT via VendorIncident WHERE status=OPEN | — |

### Risk Distribution Chart

Recharts `PieChart` showing vendor count by risk rating (LOW/MEDIUM/HIGH/CRITICAL).

### Performance Trends

Recharts `LineChart` showing monthly average SLA compliance % and security score across all active vendors for the past 12 months.

### Caching Strategy

Dashboard endpoints cached in Redis with a 5-minute TTL. Cache invalidated on:
- Any vendor status change
- Any contract/certificate status change
- Risk score update

---

## 19. Integration Contracts (Cross-Module)

### Events this module publishes

All events are JSON payloads published to Redis channel `grc:events`:

```typescript
'vendor.created'              → Risk module: initialise risk record
'vendor.status_changed'       → Audit module: log workflow event
'vendor.risk_changed'         → Risk module: update enterprise risk register; Policy module: re-evaluate control obligations
'vendor.contract_expiring'    → Compliance module: flag potential obligation gap
'vendor.certificate_expiring' → Compliance module: flag evidence gap
'vendor.offboarded'           → Asset module: trigger asset reassignment workflow; Access module: revoke vendor portal access
```

### Events this module consumes

```typescript
'incident.created'            → Link incident to vendor if vendorId present in payload
'risk.enterprise_changed'     → Trigger vendor risk re-score if affected control is vendor-related
```

### Shared Types (from `packages/shared`)

```typescript
// packages/shared/src/types/vendor.types.ts
export interface VendorSummary {
  id: string
  vendorId: string
  name: string
  category: VendorCategory
  status: VendorStatus
  riskRating: RiskRating
  country: string
}

// Used by Risk module, Audit module, Policy module
// to reference vendor without importing vendor module directly
```

---

## 20. Automated Testing Requirements

### Unit Tests (`apps/api/test/unit/`)

Write unit tests for:

- `VendorLifecycleService` — all allowed + disallowed transitions
- `RiskScoringService` — full 5×5 matrix; edge cases at rating boundaries
- `VendorService.createVendor` — mock Prisma, validate DTO mapping
- `AuditLogService` — verify write happens in same transaction
- `AssessmentAutoAssignService` — all category → assessment mappings
- Worker jobs: certificate expiry (all 3 thresholds), deduplication logic

### Integration Tests (`apps/api/test/integration/`)

Use a real PostgreSQL test database (spun up via Docker in CI):

- `POST /api/v1/vendors` — creates vendor, contact, audit log in one transaction
- `POST /api/v1/vendors/:id/transition` — lifecycle transition writes `LifecycleEvent`, updates `Vendor.status`, triggers assignment
- `POST /api/v1/vendors/:id/contracts/:cid/upload` — file stored in MinIO, `fileKey` saved in DB
- Auth guard: 401 without token, 403 with wrong role
- RLS: User A cannot read User B's vendors (if scoped)

### E2E Tests (`apps/api/test/e2e/` + `apps/web/e2e/`)

Using Playwright:

- `vendor-onboarding-cloud.spec.ts` — full US-01 scenario; assert total time ≤ 10 min (time travel with `page.clock`)
- `certificate-expiry-alert.spec.ts` — US-02 scenario; trigger worker, assert notifications created
- `audit-export.spec.ts` — US-03 scenario; export, assert PDF downloaded, assert `AUDIT_EXPORTED` event in log
- `vendor-list-filters.spec.ts` — apply filters, assert correct results
- `rbac-compliance-officer.spec.ts` — Sneha can map compliance but cannot create vendor
- `kanban-drag.spec.ts` — drag card to next column, assert status updated

### CI Pipeline (GitHub Actions)

```yaml
jobs:
  test:
    steps:
      - run: pnpm turbo lint
      - run: pnpm turbo type-check
      - run: docker compose -f docker-compose.test.yml up -d
      - run: pnpm turbo test:unit
      - run: pnpm turbo test:integration
      - run: pnpm turbo test:e2e
      - run: docker compose -f docker-compose.test.yml down
```

Minimum coverage gates: 80% statements, 75% branches for `apps/api`.

---

## 21. Deployment & Infrastructure

### Environment Variables

```env
# apps/api/.env
DATABASE_URL=postgresql://user:pass@postgres:5432/grc_db
REDIS_URL=redis://redis:6379
JWT_ACCESS_SECRET=<32-byte-random>
JWT_REFRESH_SECRET=<32-byte-random>
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d
AWS_REGION=ap-south-1
AWS_ACCESS_KEY_ID=<key>
AWS_SECRET_ACCESS_KEY=<secret>
S3_BUCKET_NAME=grc-vendor-docs
EMAIL_PROVIDER=smtp          # smtp | sendgrid
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SENDGRID_API_KEY=
FROM_EMAIL=grc@company.com
APP_URL=https://grc.company.com
LOG_LEVEL=info
NODE_ENV=production
```

### `docker-compose.prod.yml` Services

```yaml
services:
  postgres:
    image: postgres:15
    volumes: [postgres_data:/var/lib/postgresql/data]
    environment:
      POSTGRES_DB: grc_db
      POSTGRES_USER: grc_user
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U grc_user"]
      interval: 10s

  redis:
    image: redis:7-alpine
    volumes: [redis_data:/data]

  api:
    build: ./apps/api
    depends_on: [postgres, redis]
    environment:
      - DATABASE_URL
      - REDIS_URL
      # ... all env vars
    ports: ["3001:3001"]

  web:
    build: ./apps/web
    depends_on: [api]
    ports: ["3000:3000"]

  worker:
    build: ./apps/worker
    depends_on: [postgres, redis]
    environment:
      - DATABASE_URL
      - REDIS_URL
      # ... relevant env vars

volumes:
  postgres_data:
  redis_data:
```

---

## 22. Performance & Scalability Targets

| Metric | Target |
|---|---|
| Vendor list page load (500 vendors, filters applied) | < 500ms |
| Vendor profile page load (all tabs data) | < 800ms |
| Dashboard KPI cards load | < 300ms (Redis cache hit) |
| Bulk import (10,000 vendors CSV) | < 5 minutes |
| Concurrent users supported (Phase 1) | 500 |
| API p99 response time (non-dashboard) | < 1000ms |
| Database query time (indexed queries) | < 50ms |

### Optimisation Techniques

- Prisma `select` to avoid over-fetching; never `include` all relations
- TanStack Table virtualised rows (only render visible rows)
- React Query `staleTime` tuned per endpoint (dashboard: 5 min, vendor list: 2 min, vendor profile: 1 min)
- PostgreSQL indexes on all foreign keys, status fields, date fields, and commonly filtered columns
- Redis cache on dashboard endpoints (5-min TTL, invalidated on writes)
- Pagination enforced server-side; max `limit=100`
- S3 pre-signed URLs cached in-memory for 10 minutes (same file, same user)

---

## 23. UI/UX Requirements

### Design System

- shadcn/ui as the component primitive layer
- Tailwind extended with GRC-specific design tokens:
  - Risk colours: `risk-low`, `risk-medium`, `risk-high`, `risk-critical`
  - Status colours matching lifecycle stages
- Consistent spacing: 4px base grid
- Typography: shadcn default (Inter-compatible)

### Accessibility

- WCAG 2.1 AA compliance on all pages
- All interactive elements reachable via keyboard
- All images and icons have `aria-label` or `alt`
- Colour is never the only indicator (pair colour with icon + label)
- Focus visible on all interactive elements
- `axe-core` integrated in Playwright E2E tests

### UX Patterns

- Skeleton loading on all list and profile pages (never blank screens)
- Empty states with actionable CTAs (e.g. "No contracts yet — Upload your first contract →")
- Inline validation on all wizard steps (block next-step if invalid)
- Optimistic updates on status changes (UI updates immediately; rolls back on error)
- Confirmation dialogs on destructive actions (soft delete, offboarding initiation)
- Toast notifications for all async actions (Sonner, top-right, auto-dismiss 5s)
- Error boundaries on all page-level components with user-friendly fallback

### Responsive Breakpoints

- Mobile (≥320px): single column, drawer navigation
- Tablet (≥768px): sidebar collapsed, two-column content
- Desktop (≥1280px): full sidebar, multi-column layouts

---

## 24. Logging & Observability

### Application Logging (Winston)

```typescript
// Log levels: error | warn | info | http | debug
// Format: JSON in production, pretty-print in development

logger.info('Vendor created', {
  vendorId, createdBy: user.id, category, duration_ms
})
logger.warn('Certificate expiring soon', {
  certId, vendorId, daysRemaining, jobId
})
logger.error('Risk score calculation failed', {
  vendorId, error: err.message, stack: err.stack
})
```

Log every:
- Incoming HTTP request (method, path, statusCode, duration_ms, userId)
- Outgoing S3 operation (action, key, duration_ms)
- Database query (model, operation, duration_ms — in development only)
- BullMQ job start, completion, and failure
- Domain event published

### Structured Log Fields (Required on Every Log)

```json
{
  "level": "info",
  "message": "...",
  "service": "api | worker",
  "requestId": "uuid",
  "userId": "uuid | null",
  "timestamp": "ISO8601"
}
```

### Health Checks

Expose `GET /api/v1/health` returning:

```json
{
  "status": "ok",
  "checks": {
    "database": "ok",
    "redis": "ok",
    "storage": "ok"
  },
  "uptime": 12345,
  "version": "1.0.0"
}
```

---

## 25. Final Deliverables Checklist

### Code Deliverables

- [ ] Complete Turborepo monorepo with all apps and packages
- [ ] Prisma schema with all 15+ models, migrations, and seed script
- [ ] NestJS API with all modules, guards, interceptors, and Swagger docs
- [ ] Next.js 14 frontend with all pages, components, and hooks
- [ ] BullMQ worker with all 5 job types
- [ ] `packages/shared` with all types, schemas, and enums
- [ ] `docker-compose.prod.yml` and `docker-compose.dev.yml`
- [ ] All Dockerfiles for api, web, worker
- [ ] `.env.example` with all required variables documented

### Tests

- [ ] Unit tests: ≥80% coverage on api services
- [ ] Integration tests: all API routes tested
- [ ] E2E tests: all 3 user stories (US-01, US-02, US-03) covered
- [ ] GitHub Actions CI pipeline

### Documentation

- [ ] OpenAPI/Swagger spec (auto-generated at `/api/docs`)
- [ ] `README.md` in each app with setup, env vars, and run instructions
- [ ] `ARCHITECTURE.md` with system diagram and design decisions
- [ ] `DATABASE.md` with schema overview and index rationale
- [ ] Inline JSDoc on all service methods and DTO classes
- [ ] User guide: onboarding wizard walkthrough (Markdown)

### Infrastructure

- [ ] PostgreSQL RLS policies migration file
- [ ] Immutable audit log trigger migration file
- [ ] Redis cache configuration
- [ ] S3 bucket CORS policy and lifecycle rules
- [ ] Health check endpoints

---

*This prompt is a living document. Update the Phase column in Section 5 as features ship. All new engineers onboarding to this module should read Sections 3, 6, 7, and 8 first.*
