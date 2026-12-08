# Secureline GRC Platform

**Governance, Risk & Compliance — Made Simple**

A unified, enterprise-grade Security GRC platform that combines compliance management, risk assessment, audit workflows, and evidence management into a single intelligent platform.

[![Live Platform](https://img.shields.io/badge/Platform-Live-brightgreen)](https://grc.secureline.in)
[![Status](https://img.shields.io/badge/status-monitored-success)](./LAUNCH_CHECKLIST.md)
[![Security](https://img.shields.io/badge/security-disclosure_policy-informational)](./SECURITY.md)
[![Multi-tenant](https://img.shields.io/badge/tenant_isolation-RLS_+_app_+_edge-success)](./apps/api/prisma/schema.prisma)
[![TypeScript](https://img.shields.io/badge/TypeScript-100%25-blue)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![NestJS](https://img.shields.io/badge/NestJS-10.3-red)](https://nestjs.com/)
[![License](https://img.shields.io/badge/License-Proprietary-orange)]()

---

## Quick Links

| Resource | URL |
|----------|-----|
| **Live Platform** | [grc.secureline.in](https://grc.secureline.in) |
| **Company Website** | [secureline.in](https://secureline.in) |
| **API Docs** | `https://api.secureline.in/api/docs` (Swagger) |
| **Vercel Dashboard** | [vercel.com](https://vercel.com) — Project: `web` |

### Demo Credentials

| Role | Email | Password |
|------|-------|----------|
| Super Admin | `admin@secureline.in` | `Admin@2026` |
| Compliance Manager | `compliance@secureline.in` | `Compliance@2026` |
| Auditor | `auditor@secureline.in` | `Auditor@2026` |

---

## Tech Stack

### Frontend
- **Framework:** Next.js 15 (App Router, Server Components)
- **Language:** TypeScript 5.x
- **Styling:** Tailwind CSS 3.x
- **State Management:** Zustand (persisted stores)
- **Data Fetching:** TanStack React Query
- **Forms:** React Hook Form + Zod validation
- **Charts:** Apache ECharts
- **Icons:** Lucide React
- **Deployment:** Vercel (Edge Network)

### Backend
- **Framework:** NestJS 10.3
- **Language:** TypeScript 5.x
- **ORM:** Prisma 5.9.1
- **Database:** PostgreSQL 16 (multi-tenant RLS)
- **Cache:** Redis
- **Search:** OpenSearch
- **Auth:** JWT + Keycloak OIDC
- **Authorization:** OPA (Open Policy Agent) — RBAC/ABAC
- **Object Storage:** MinIO (S3-compatible)
- **Workflows:** Temporal
- **Deployment:** Docker / Kubernetes

### Infrastructure
- **IaC:** Terraform (AWS modules)
- **Container Orchestration:** Kubernetes (EKS)
- **CI/CD:** GitHub Actions (4 workflows)
- **Reverse Proxy:** Nginx
- **SSL:** Auto-provisioned via Vercel / Let's Encrypt

---

## Directory Structure

```
NEWGRC/
├── apps/
│   ├── api/                          # NestJS Backend API
│   │   ├── src/
│   │   │   ├── main.ts               # Entry point (port 3001, prefix /api)
│   │   │   ├── app.module.ts          # Root module
│   │   │   ├── common/               # Shared utilities
│   │   │   │   ├── decorators/        # @CurrentUser, @CurrentTenant, @Roles, @Public
│   │   │   │   ├── dto/               # ApiResponse, Pagination DTOs
│   │   │   │   ├── filters/           # HTTP & Prisma exception filters
│   │   │   │   ├── guards/            # JWT, Roles, Tenant guards
│   │   │   │   ├── interceptors/      # Activity log, Tenant context, Transform
│   │   │   │   ├── middleware/         # Request ID middleware
│   │   │   │   ├── pipes/             # UUID validation pipe
│   │   │   │   └── services/          # Credential vault service
│   │   │   ├── config/               # App configuration & Winston logging
│   │   │   ├── database/             # Prisma module & service
│   │   │   └── modules/              # 19 Feature Modules
│   │   │       ├── activity-log/      # Activity & audit trail logging
│   │   │       ├── audits/            # Internal/external audit management
│   │   │       ├── auth/              # Authentication (JWT + Keycloak)
│   │   │       ├── compliance/        # Compliance posture & scoring
│   │   │       ├── controls/          # Control library & testing
│   │   │       ├── dashboard/         # Aggregated metrics & KPIs
│   │   │       ├── evidence/          # Evidence vault & versioning
│   │   │       ├── exceptions/        # Policy & control exceptions
│   │   │       ├── frameworks/        # Framework & requirement mapping
│   │   │       ├── integrations/      # Third-party connectors (AWS, OCI)
│   │   │       ├── notifications/     # Email, Slack, webhook notifications
│   │   │       ├── redis/             # Redis caching module
│   │   │       ├── risks/             # Risk register & heatmap
│   │   │       ├── search/            # OpenSearch full-text search
│   │   │       ├── tenants/           # Multi-tenant management
│   │   │       ├── users/             # User management & RBAC
│   │   │       ├── vendors/           # Third-party vendor risk
│   │   │       └── workflows/         # Temporal workflow orchestration
│   │   ├── prisma/
│   │   │   ├── schema.prisma          # 25+ models, UUID PKs, multi-tenant
│   │   │   ├── seed.ts               # Database seeding (~83KB)
│   │   │   └── migrations/            # Database migrations
│   │   └── test/                      # E2E & integration tests
│   │
│   ├── web/                          # Next.js Frontend
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── (auth)/            # Auth pages (login, SSO)
│   │   │   │   │   └── login/
│   │   │   │   ├── (dashboard)/       # Protected dashboard pages
│   │   │   │   │   ├── page.tsx       # Security Command Center
│   │   │   │   │   ├── admin/
│   │   │   │   │   ├── attack-paths/
│   │   │   │   │   ├── audits/
│   │   │   │   │   ├── cloud-inventory/
│   │   │   │   │   ├── cloud-security/
│   │   │   │   │   ├── code-to-cloud/
│   │   │   │   │   ├── compliance/
│   │   │   │   │   ├── control-validation/
│   │   │   │   │   ├── controls/
│   │   │   │   │   ├── data-security/
│   │   │   │   │   ├── evidence/
│   │   │   │   │   ├── exceptions/
│   │   │   │   │   ├── findings/
│   │   │   │   │   ├── identity-security/
│   │   │   │   │   ├── investigate/
│   │   │   │   │   ├── my-work/
│   │   │   │   │   ├── reports/
│   │   │   │   │   ├── risks/
│   │   │   │   │   ├── security-alerts/
│   │   │   │   │   ├── settings/
│   │   │   │   │   ├── vendors/
│   │   │   │   │   └── vulnerabilities/
│   │   │   │   └── api/v1/auth/       # Local auth API routes
│   │   │   │       ├── login/
│   │   │   │       ├── logout/
│   │   │   │       ├── me/
│   │   │   │       └── refresh/
│   │   │   ├── components/
│   │   │   │   ├── ui/                # 30+ reusable UI components
│   │   │   │   ├── charts/            # ECharts visualizations
│   │   │   │   ├── forms/             # Form components
│   │   │   │   ├── integrations/      # Integration UI components
│   │   │   │   ├── layout/            # Command palette, nav items
│   │   │   │   ├── layouts/           # AppShell, Sidebar, TopBar
│   │   │   │   └── tables/            # Data table components
│   │   │   ├── data/                  # Mock/live data for dashboards
│   │   │   ├── hooks/                 # Custom React hooks
│   │   │   │   ├── use-auth.ts        # Auth, RequireAuth, Tenant hooks
│   │   │   │   ├── use-debounce.ts
│   │   │   │   ├── use-integrations.ts
│   │   │   │   └── use-media-query.ts
│   │   │   ├── lib/                   # Utility libraries
│   │   │   │   ├── api-client.ts      # Axios client + token refresh
│   │   │   │   ├── auth-config.ts     # Demo auth provider + JWT
│   │   │   │   └── utils.ts           # cn() and helpers
│   │   │   ├── stores/                # Zustand state stores
│   │   │   │   ├── auth-store.ts      # Authentication state
│   │   │   │   ├── ui-store.ts        # Sidebar, theme, preferences
│   │   │   │   └── attachment-store.ts
│   │   │   ├── types/                 # TypeScript type definitions
│   │   │   │   └── api.ts             # All API types (60+ interfaces)
│   │   │   └── middleware.ts          # Route protection middleware
│   │   ├── next.config.ts
│   │   ├── tailwind.config.ts
│   │   └── tsconfig.json
│   │
│   ├── docs/                         # Documentation app
│   └── worker/                       # Background worker service
│
├── packages/
│   └── shared/
│       ├── types/                     # Shared TypeScript types
│       ├── utils/                     # Shared utility functions
│       └── validators/                # Shared validation schemas
│
├── infrastructure/
│   ├── docker/
│   │   ├── Dockerfile.api             # Multi-stage API build (Node 20 Alpine)
│   │   ├── Dockerfile.web             # Multi-stage Web build
│   │   ├── docker-compose.yml         # Development compose
│   │   └── policies/grc/             # OPA Rego policies
│   │       ├── authz.rego             # Authorization policies
│   │       ├── evidence.rego          # Evidence access policies
│   │       └── exceptions.rego        # Exception handling policies
│   ├── k8s/
│   │   └── base/                      # Kubernetes manifests
│   │       ├── api-deployment.yaml
│   │       ├── web-deployment.yaml
│   │       ├── configmap.yaml
│   │       ├── ingress.yaml
│   │       └── kustomization.yaml
│   └── terraform/
│       ├── environments/dev/          # Dev environment config
│       └── modules/                   # Terraform modules
│           ├── eks/                    # EKS cluster
│           ├── rds/                    # PostgreSQL RDS
│           ├── redis/                  # ElastiCache Redis
│           ├── opensearch/            # OpenSearch domain
│           ├── s3/                     # S3 buckets
│           └── vpc/                    # VPC networking
│
├── scripts/
│   ├── deploy-utho.sh                 # Utho Cloud deployment script
│   ├── nginx-grc.conf                 # Nginx reverse proxy config
│   ├── register-aws-integration.ts    # AWS integration setup
│   └── setup-integrations.ts          # Integration bootstrapping
│
├── .github/workflows/
│   ├── ci.yml                         # CI pipeline (lint, test, build)
│   ├── db-migrate.yml                 # Database migration workflow
│   ├── deploy-staging.yml             # Staging deployment
│   └── deploy-prod.yml               # Production deployment
│
├── docker-compose.prod.yml           # Production compose (11 services)
├── package.json                       # Monorepo root (Turborepo)
├── turbo.json                         # Turborepo pipeline config
├── tsconfig.base.json                 # Shared TS config
└── .env.example                       # Environment variable template
```

---

## Platform Modules

### Risk & Compliance
| Module | Route | Description |
|--------|-------|-------------|
| Dashboard | `/` | Security Command Center |
| Controls | `/controls` | Control library & health monitoring |
| Control Validation | `/control-validation` | Automated control testing |
| Risks | `/risks` | Risk register & 5x5 heatmap |
| Compliance | `/compliance` | Compliance posture & gap analysis |
| Findings | `/findings` | Finding lifecycle management |
| Exceptions | `/exceptions` | Policy exception workflows |

### Management
| Module | Route | Description |
|--------|-------|-------------|
| Evidence | `/evidence` | Evidence vault & version control |
| Audits | `/audits` | Audit workflow orchestration |
| Vendors | `/vendors` | Third-party risk management |
| My Work | `/my-work` | Personal task queue & approvals |
| Reports | `/reports` | Compliance & risk reporting |
| Settings | `/settings` | Platform configuration |
| Integrations | `/settings/integrations` | Third-party tool connections |

---

## Supported Frameworks

- ISO 27001:2022
- SOC 2 Type II
- HIPAA
- PCI DSS 4.0
- NIST CSF 2.0
- DPDP Act (India)
- CIS AWS Benchmarks
- GDPR

---

## Docker Services (Production)

The production stack runs **11 services** via `docker-compose.prod.yml`:

| Service | Port | Description |
|---------|------|-------------|
| `grc-api` | 3001 | NestJS API server |
| `grc-web` | 3000 | Next.js frontend |
| `postgres` | 5432 | PostgreSQL 16 database |
| `redis` | 6379 | Redis cache |
| `opensearch` | 9200 | Full-text search engine |
| `minio` | 9000 | S3-compatible object storage |
| `temporal` | 7233 | Workflow engine |
| `temporal-ui` | 8233 | Temporal dashboard |
| `keycloak` | 8080 | Identity & access management |
| `opa` | 8181 | Policy engine (RBAC/ABAC) |
| `nginx` | 80/443 | Reverse proxy & SSL |

---

## Getting Started

### Prerequisites

- Node.js 20.x
- pnpm 8.x+
- Docker & Docker Compose
- PostgreSQL 16 (or use Docker)

### Development Setup

```bash
# 1. Clone the repository
git clone <repo-url>
cd NEWGRC

# 2. Install dependencies
pnpm install

# 3. Copy environment config
cp .env.example .env

# 4. Start infrastructure services
docker compose -f infrastructure/docker/docker-compose.yml up -d

# 5. Run database migrations
cd apps/api && npx prisma migrate dev && npx prisma db seed

# 6. Start development servers
pnpm dev   # Runs both API (3001) and Web (3000) via Turborepo
```

### Production Deployment

```bash
# Using Docker Compose
docker compose -f docker-compose.prod.yml up -d

# Or deploy to Utho Cloud
./scripts/deploy-utho.sh
```

---

## Environment Variables

See [`.env.example`](.env.example) for the complete list. Key variables:

```env
# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/grc

# Redis
REDIS_URL=redis://localhost:6379

# Auth
JWT_SECRET=your-jwt-secret
JWT_REFRESH_SECRET=your-refresh-secret
KEYCLOAK_BASE_URL=http://localhost:8080
KEYCLOAK_REALM=secureline
KEYCLOAK_CLIENT_ID=grc-api

# Storage
S3_ENDPOINT=http://localhost:9000
S3_ACCESS_KEY=minioadmin
S3_SECRET_KEY=minioadmin
S3_BUCKET=grc-evidence

# Search
OPENSEARCH_NODE=http://localhost:9200

# Workflows
TEMPORAL_ADDRESS=localhost:7233

# Authorization
OPA_BASE_URL=http://localhost:8181

# Frontend
NEXT_PUBLIC_API_URL=/api/v1
WEB_BASE_URL=https://grc.secureline.in
```

---

## Security

- **Authentication:** JWT tokens (4hr access + 7-day refresh) with Keycloak OIDC
- **Authorization:** OPA-powered RBAC/ABAC with granular permissions
- **Multi-Tenancy:** PostgreSQL Row-Level Security (RLS)
- **Encryption:** AES-256 at rest, TLS 1.3 in transit
- **Audit Logging:** Full activity trail on all operations
- **Input Validation:** Zod schemas on frontend, class-validator on backend
- **OWASP Top 10:** Hardened against all OWASP Top 10 vulnerabilities
- **Security Headers:** CSP, HSTS, X-Frame-Options, X-Content-Type-Options

---

## API Overview

All API endpoints are prefixed with `/api/v1/` and follow RESTful conventions.

```
POST   /api/v1/auth/login           # Email/password authentication
POST   /api/v1/auth/logout          # Session termination
POST   /api/v1/auth/refresh         # Token refresh
GET    /api/v1/auth/me              # Current user profile

GET    /api/v1/controls             # List controls (paginated)
POST   /api/v1/controls             # Create control
GET    /api/v1/controls/:id         # Get control details
PATCH  /api/v1/controls/:id         # Update control
DELETE /api/v1/controls/:id         # Delete control

GET    /api/v1/risks                # List risks
GET    /api/v1/audits               # List audits
GET    /api/v1/evidence             # List evidence
GET    /api/v1/findings             # List findings
GET    /api/v1/frameworks           # List frameworks
GET    /api/v1/vendors              # List vendors
GET    /api/v1/dashboard/metrics    # Dashboard KPIs
```

---

## User Roles

| Role | Description | Access Level |
|------|-------------|--------------|
| `super_admin` | Platform administrator | Full access to all modules and settings |
| `tenant_admin` | Tenant administrator | Full access within tenant scope |
| `compliance_manager` | Compliance lead | Manage controls, frameworks, evidence, audits |
| `auditor` | Internal/external auditor | Manage audits, view controls and risks |
| `control_owner` | Control responsible person | Manage assigned controls and evidence |
| `viewer` | Read-only access | View dashboards and reports |

---

## License

Proprietary. Copyright 2024-2026 Secureline Technologies Pvt. Ltd. All rights reserved.
