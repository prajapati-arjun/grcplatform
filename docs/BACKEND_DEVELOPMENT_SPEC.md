# Secureline GRC + CSPM — Backend Development Specification

> **Audience:** Cursor (or any LLM-driven coding agent) working in this repo.
> **Goal:** Bring the backend to feature-complete parity with the live
> frontend at `https://grc.secureline.in`, with sub-200 ms p95 latency on
> hot paths, no security regressions, and zero cross-tenant leaks.
>
> **You are NOT starting from zero.** ~75 % of the backend already exists
> and is running in production (ECS task def `grc-api:13`, image
> `grc-api:v12-scan-frequency-ui`). Your job is to fill the gaps,
> harden the slow paths, and finish the partial features. This document
> tells you exactly what's done, what's missing, and how to add the
> missing parts without breaking what works.

---

## 0. How to read this document

```
✅  DONE         — already shipped, do not change unless asked
⚠️  PARTIAL      — has CRUD or surface but logic is a stub; finish it
❌  MISSING      — no implementation yet; build from scratch
🔒  GUARD        — invariant the change must preserve
🚀  PERFORMANCE  — explicit latency / throughput target
🧪  TEST         — required test coverage before merge
```

Treat each module section as a self-contained ticket. You can work on
modules in parallel as long as you respect the cross-cutting invariants
in §3.

---

## 1. Project context (READ THIS FIRST)

### 1.1 Tech stack — non-negotiable

```
Runtime          Node.js 20-alpine (Docker), TypeScript 5.7, strict mode
Framework        NestJS 11 (modular, decorators, DI)
ORM              Prisma 5.9 (postgresql provider)
Database         PostgreSQL 16 (RDS, ap-south-1, encrypted, FORCE RLS)
Queue            BullMQ on Redis 7 (ElastiCache / Upstash)
Auth             jose (JWT verify + sign), bcrypt (password hash, cost 12)
Validation       class-validator + class-transformer
HTTP client      axios (server-to-server), AWS SDK v3 (cloud connectors)
Logging          Winston + nest-winston, JSON to stdout
Schedule         @nestjs/schedule (Cron, Interval)
Cache            Redis (BullMQ shares the same instance)
Object storage   S3 + presigned URLs (apps/api/src/modules/evidence)
Test             jest + supertest (unit + e2e)
```

**Do not introduce alternatives.** No `axios → fetch` migration, no
`prisma → typeorm`, no `bull → bullmq` (we already use BullMQ via
`@nestjs/bull`). If you genuinely need a new dep, add to
`apps/api/package.json` and bump the lockfile in the same commit.

### 1.2 Repository layout

```
apps/api/                            ← THE BACKEND. All your work lives here.
  src/
    main.ts                           ← bootstrap: helmet, cors, rate-limit, prefix /api/v1
    app.module.ts                     ← module registration + global guards/filters/interceptors
    config/                           ← env validation (joi), winston config
    database/
      prisma.service.ts               ← extends PrismaClient, emits query/error events
      prisma.module.ts
    common/
      decorators/                     ← @CurrentTenant, @CurrentUser, @Roles, @DenyAdminBypass
      guards/                         ← JwtAuthGuard, RolesGuard, OpaAuthGuard, TenantGuard
      interceptors/                   ← TenantContext, ActivityLog, Transform
      middleware/                     ← request-id, prisma-rls, auth-rate-limit
      filters/                        ← HttpExceptionFilter, PrismaExceptionFilter
      pipes/                          ← ParseUuidPipe
      services/                       ← CredentialVaultService (AES-256-GCM)
      dto/                            ← shared DTOs (pagination)
    modules/
      auth/                           ✅ login, refresh, logout, me, password reset
      tenants/                        ✅ CRUD, settings JSONB
      users/                          ✅ invite, deactivate, role assignment
      roles/                          ✅ catalogue + custom roles + permissions catalogue
      controls/                       ✅ controls + objectives + tests
      frameworks/                     ✅ list (read-only), 8 frameworks seeded
      risks/                          ✅ CRUD + heatmap
      audits/                         ⚠️ CRUD ok; sampling + retest stubs
      evidence/                       ✅ S3 presigned upload + versioning
      exceptions/                     ✅ CRUD + expiry
      vendors/                        ✅ CRUD + questionnaires + scorecards
      dashboard/                      ✅ stats + recent activity
      notifications/                  ⚠️ in-app + slack + webhook + email driver; per-user prefs missing
      activity-log/                   ✅ append-only via global interceptor
      integrations/                   ✅ providers, credentials vault, test-connection, sync trigger
        connectors/
          aws.connector.ts            ✅ 21 managed checks + Security Hub + GuardDuty pull
          azure.connector.ts          ✅ Defender + Policy
          gcp.connector.ts            ✅ Asset Inventory + SCC
          oci.connector.ts            ✅
          oracle-db.connector.ts      ✅
          slack.connector.ts          ✅
          jira.connector.ts           ✅
          servicenow.connector.ts     ✅
          pagerduty.connector.ts      ✅
      compliance/                     ✅ posture, gap analysis, framework crosswalk
      search/                         ⚠️ controller exists, OpenSearch not provisioned (DB fallback)
      reports/                        ⚠️ generator + UI; some report types render thin output
      health/                         ✅ /health → db + redis ping
      cloud-security/                 ✅ inventory, alerts, vulns, attack paths
      cspm/                           ✅ scan engine (BullMQ), scheduler (30-min cron)
      workflows/                      ⚠️ CRUD ok; runner is a stub (logs steps, no real fire)
      templates/                      ⚠️ CRUD ok; not yet integrated as a clone-source
      redis/                          ✅ shared Redis client
    
apps/web/                            ← THE FRONTEND. Read-only for backend work.
  src/
    hooks/api/                       ← TanStack Query hooks. Backend MUST match these contracts.
    types/                           ← Domain TypeScript types. Source of truth for API shapes.
    app/(dashboard)/                 ← Route → page mapping. See §4 for the route → endpoint map.

apps/worker/                         ❌ scaffolded but unused; see §6 for when to use it
infrastructure/docker/Dockerfile.api ✅ multi-stage Alpine build; do NOT edit unless asked
.github/workflows/ci.yml             ✅ lint + tsc + prisma validate + unit + e2e + build + security
prisma/                              ✅ schema (51 models), 4 migrations applied to grc-prod RDS
```

### 1.3 Conventions you MUST follow

```
✅  Prisma client column casing  Mostly camelCase via @map("snake_case").
                                 Some legacy models (Role, User, ActivityLog) are full snake_case.
                                 Match the surrounding model exactly.

✅  Tenant isolation             Every multi-tenant query MUST filter by tenant_id.
                                 The application layer does it, AND Postgres FORCE RLS
                                 enforces it at the row level. Never rely on RLS alone.

✅  DTO naming                   <Action><Entity>Dto in dto/<action>-<entity>.dto.ts
                                 Use class-validator decorators on every field.

✅  Controller path              @Controller({ path: 'kebab-name', version: '1' })
                                 ALL routes are prefixed with /api/v1 (set in main.ts).

✅  Service contract             Service methods return the shape the frontend expects.
                                 Convert Prisma rows to summary objects before return.

✅  Auth                         Global JwtAuthGuard runs first. To make a route public,
                                 add @Public() decorator. Read paths default to "any
                                 authenticated user". Write paths use @Roles(...).

✅  Error format                 throw NotFoundException / BadRequestException /
                                 ForbiddenException etc. — HttpExceptionFilter converts
                                 to { success: false, error: { code, message }, requestId }.

✅  Response envelope            TransformInterceptor wraps successful responses in
                                 { success: true, data: <payload> }. DO NOT manually wrap.

✅  Activity log                 ActivityLogInterceptor automatically logs every
                                 mutating request. DO NOT call it manually unless you
                                 need to log an internal/system action.

✅  Logger                       this.logger = new Logger(MyService.name).
                                 No console.log. Use logger.log / .warn / .error.
```

### 1.4 Things you must NOT do

```
❌  Do not change main.ts global pipeline order without explicit ask
❌  Do not skip ValidationPipe on any new endpoint
❌  Do not return raw Prisma rows from controllers (always map to DTO summary)
❌  Do not store secrets in env files committed to git
❌  Do not write migrations that drop columns without explicit user sign-off
❌  Do not introduce circular module deps; prefer queue-based decoupling
❌  Do not use `as any` to bypass type errors — fix the type
❌  Do not introduce blocking I/O in cron handlers — enqueue jobs instead
❌  Do not bypass the FORCE RLS by using $executeRaw without set_current_tenant
```

---

## 2. Performance targets (HARD requirements)

### 2.1 Latency budgets (p95 over 24 h, measured at the ALB target group)

```
Endpoint class                                  p95 target   p99 target
─────────────────────────────────────────────   ──────────   ──────────
Health / status / catalogue (static lookups)      <  50 ms    < 100 ms
List endpoints (paginated, single tenant)         < 150 ms    < 300 ms
Detail endpoints (single row + related counts)    < 100 ms    < 250 ms
Mutations (POST/PATCH/DELETE single row)          < 200 ms    < 500 ms
Aggregations (dashboard metrics, posture %)       < 400 ms    < 800 ms
Search (cross-entity)                             < 600 ms    < 1.2 s
Bulk imports / exports (CSV / XLSX)               async — return job id immediately
Report generation                                 async — return job id immediately
CSPM scan trigger                                 async — return scanRunId in <100 ms
```

🚀 **The frontend is built around React Query with 30 s stale time.**
Cold loads of dashboard pages currently make 3-7 parallel requests; if
each is >300 ms, the page feels slow. Optimise the dashboard
aggregator endpoint specifically — it should return everything one
page needs in a single round-trip.

### 2.2 Throughput targets

```
HTTP RPS (sustained)              500 req/s on a single ECS task
Concurrent CSPM scans              4 per task (BullMQ concurrency=4)
Tenant context-switch rate        unlimited (set_current_tenant is cheap)
Connection pool                   Prisma default 17, raise to 30 for prod
```

### 2.3 Where slowness comes from today (FIX THESE)

```
1. List endpoints with N+1 includes
   ── many controllers do `findMany({ include: { ...everything } })`.
   Replace with explicit `select:` of only the fields the frontend uses.

2. Dashboard aggregations
   ── /v1/dashboard/stats currently runs 7 sequential count queries.
   Convert to a single Prisma `$queryRaw` with CTEs or use
   `$transaction([count(), count(), ...])` for parallelism.

3. Posture / gap analysis
   ── joins controls + control_objectives + requirements + assessments.
   Add (tenantId, frameworkId) compound indexes; cache the result for
   60 s in Redis (key: `compliance:posture:{tenantId}:{frameworkId}`).

4. Cloud security inventory listing
   ── connector_assets table grows fast. Add cursor-based pagination
   (id, createdAt) — the existing offset pagination is O(N) on later
   pages. Frontend already accepts cursor-shaped responses.

5. Reports list
   ── reports table is small per tenant; not a real perf problem,
   but fix the N+1 on `_count.{generatedBy, framework}` includes.
```

### 2.4 Caching strategy

```
What to cache                          Where         TTL         Invalidation
────────────────────────────────────   ─────────     ─────       ──────────────────
Permissions catalogue (static)         in-memory     forever     on deploy only
Workflow trigger catalogue (static)    in-memory     forever     on deploy only
Template category catalogue (static)   in-memory     forever     on deploy only
Scan-frequency catalogue (static)      in-memory     forever     on deploy only
Compliance posture aggregate           Redis         60 s        on assessment write
Dashboard stats                        Redis         30 s        on any mutation in tenant
Framework metadata                     Redis         5 min       on framework version bump
User → tenants list                    Redis         5 min       on tenant membership change
JWT decoded payload                    none — verify on every request
Scan run status (UI poll)              none — DB read is already fast
```

🔒 **Tenant-scope every Redis key.** Keys that aren't prefixed with
`tenant:{tenantId}:` are forbidden.

---

## 3. Cross-cutting invariants (DO NOT BREAK)

### 3.1 Tenant isolation

Every controller method that touches tenant data MUST:

1. Use `@CurrentTenant() tenantId: string` to get the tenant from JWT (NEVER trust the body).
2. Filter every Prisma query by `tenantId`.
3. Verify ownership before mutation (`findFirst({ where: { id, tenantId } })` first; throw `NotFoundException` if missing — not `ForbiddenException`, to avoid leaking existence).

The `TenantContextInterceptor` sets `set_current_tenant(uuid)` on the
Postgres session before the controller runs, so RLS catches you if you
forget the application-level filter — but **it's not an excuse to skip
the filter**.

### 3.2 RBAC + role guards

```ts
// Read paths — default open (any authenticated user in the tenant)
@Get()
list() { ... }

// Write paths — explicit role gate
@Post()
@Roles(UserRole.GRC_ADMIN, UserRole.SUPER_ADMIN)
create() { ... }

// Tenant-creation, cross-tenant ops — SUPER_ADMIN only
@Post('tenants')
@Roles(UserRole.SUPER_ADMIN)
@DenyAdminBypass()        // GRC_ADMIN bypass disabled
provisionTenant() { ... }
```

`UserRole` enum values are UPPERCASE (`SUPER_ADMIN`, `GRC_ADMIN`,
`COMPLIANCE_MANAGER`, `AUDITOR`, `CONTROL_OWNER`, `EXECUTIVE_VIEWER`).
The frontend's edge ACL (`apps/web/src/lib/route-acl.ts`) uses the same
codes — keep them in sync.

### 3.3 Audit log

Every mutating endpoint is logged automatically by
`ActivityLogInterceptor`. Ensure your endpoint:

1. Returns the entity id in the response body (so the interceptor can
   record `entityId` from `responseBody?.data?.id`).
2. Has a sensible URL pattern (`/v1/<entityType>/<id>`) — the
   interceptor extracts entity type from the URL.
3. Does not double-log (don't call `activityLog.append` manually unless
   the action isn't HTTP-driven).

### 3.4 Error responses

```ts
// Wrong (manual envelope, breaks the global interceptor):
return { success: false, error: 'not found' };

// Correct:
throw new NotFoundException(`Workflow ${id} not found`);
// → HttpExceptionFilter formats as
//   { success: false, error: { code: 'NOT_FOUND', message: '...' },
//     requestId, timestamp }
```

### 3.5 Validation

```ts
// Every DTO field must have a class-validator decorator
@IsString() @IsNotEmpty() @MaxLength(200) name: string;

// Use @IsIn for closed enums — cheaper + clearer than @IsEnum
@IsIn(SCAN_FREQUENCY_KEYS) syncScheduleCron?: string;

// Nested objects: @ValidateNested({ each: true }) + @Type(() => Dto)
@IsArray() @ValidateNested({ each: true }) @Type(() => StepDto) steps: StepDto[];
```

`ValidationPipe` is global with `{ whitelist: true, forbidNonWhitelisted: true, transform: true }` — unknown fields are rejected, not silently dropped.

---

## 4. Frontend → Backend contract map

The frontend hooks at `apps/web/src/hooks/api/` are the source of truth
for the API contract. Match them exactly — same paths, same response
shapes, same field names.

### 4.1 Module-level mapping

| Frontend hook file | Backend module | Status |
|---|---|---|
| `use-controls.ts` | `controls/` | ✅ |
| `use-risks.ts` | `risks/` | ✅ |
| `use-findings.ts` | `findings/` | ✅ |
| `use-evidence.ts` | `evidence/` | ✅ |
| `use-audits.ts` | `audits/` | ⚠️ — sampling + retest endpoints missing |
| `use-compliance.ts` | `compliance/` | ✅ |
| `use-vendors.ts` | `vendors/` | ✅ |
| `use-dashboard.ts` | `dashboard/` | ✅ — optimise per §2.3 |
| `use-cloud-security.ts` | `cloud-security/` | ✅ |
| `use-reports.ts` | `reports/` | ⚠️ — generator content thin on some types |
| `use-search.ts` | `search/` | ⚠️ — DB fallback only |
| `use-notifications-api.ts` | `notifications/` | ⚠️ — per-user prefs API missing |
| `use-workflows.ts` | `workflows/` | ⚠️ — runner is a stub |
| `use-templates.ts` | `templates/` | ⚠️ — clone-into-X integrations missing |
| `use-roles.ts` | `roles/` | ✅ |
| `use-integrations.ts` | `integrations/` | ✅ |
| `use-live-data.ts` | several | ✅ — fallback hook, do not modify |

🔒 **Rule:** if you add or change an endpoint, update the matching hook
in the same PR. The frontend's TanStack Query keys live in
`apps/web/src/hooks/api/query-keys.ts` — invalidate the right keys on
mutation success.

### 4.2 Standard list response shape

```ts
{
  success: true,
  data: {
    data: [<row>, <row>, ...],
    meta: {
      page: number,        // 1-indexed
      limit: number,       // page size
      total: number,       // total matching rows
      totalPages: number   // ceil(total / limit)
    }
  }
}
```

The `data.data` nesting is intentional — the outer envelope is
`TransformInterceptor`'s `{ success, data }`; the inner is the
paginated payload. Frontend hooks unwrap both.

### 4.3 Standard list query params

```ts
// PaginationQueryDto — extend in your filter DTO
page?: number = 1;
limit?: number = 20;       // max 100
sortBy?: string;
sortOrder?: 'asc' | 'desc' = 'desc';
search?: string;           // free-text, applied to name + description
```

---

## 5. Module-by-module spec — the work to do

For each module below: file paths, endpoints, DTOs, validation, perf
notes, tests required. Modules already at ✅ status are listed for
context but no work is required.

### 5.1 Workflows ⚠️ — finish the runner

**Current state:** CRUD complete, manual "Run" button enqueues a job
that walks steps and logs them. No real side effects fire.

**Goal:** Turn the runner into a real executor that fires
notifications, creates tasks, makes HTTP calls, and waits.

**Files to create/modify:**

```
apps/api/src/modules/workflows/
  workflow-runner.service.ts          ← NEW. Step executor with handlers per type.
  workflow-runner.processor.ts        ← NEW. BullMQ processor, queue: 'workflow-run'
  step-handlers/
    notification.handler.ts           ← NEW. Email/Slack/webhook dispatch
    task.handler.ts                   ← NEW. Creates Task row, optionally assigned
    transition.handler.ts             ← NEW. Updates an entity's state field
    wait.handler.ts                   ← NEW. Delays job by N hours via BullMQ delay
    http_call.handler.ts              ← NEW. axios POST/GET with allowlist guard
    approval.handler.ts               ← NEW. Creates ApprovalRequest, blocks until resolved
  dto/run-workflow-result.dto.ts      ← UPDATE. Real status: COMPLETED / FAILED / WAITING
  workflows.module.ts                 ← UPDATE. Register new providers + queue.
  workflows.service.ts                ← UPDATE. `run()` now enqueues to workflow-run queue.

prisma/schema.prisma
  + model WorkflowRun {                 ← already exists for stub; extend
      id, tenantId, workflowId, status, startedAt, completedAt,
      stepsExecuted, currentStepId, errorMessage,
      log: Json (per-step records: stepId, type, status, output, durationMs)
    }
  + model ApprovalRequest {             ← NEW
      id, tenantId, workflowRunId, stepId, requestedFrom (userId | role),
      status (PENDING | APPROVED | REJECTED | EXPIRED),
      decisionBy, decisionAt, expiresAt, metadata
    }
```

**Endpoints to add/change:**

```
POST   /v1/workflows/:id/run                  → enqueues, returns { runId, status: 'PENDING' }
GET    /v1/workflows/:id/runs                 → paginated run history
GET    /v1/workflows/:id/runs/:runId          → run detail incl. step log
POST   /v1/approval-requests/:id/decide       → { decision: 'APPROVED'|'REJECTED', comment? }
       Roles: anyone in `requestedFrom` (user id match OR role match)
GET    /v1/approval-requests                  → my pending approvals (filter by current user)
```

**Step handler contract:**

```ts
export interface StepHandler {
  type: string;                         // 'notification' | 'task' | ...
  execute(input: StepExecutionInput): Promise<StepExecutionResult>;
}

export interface StepExecutionInput {
  tenantId: string;
  workflowRunId: string;
  step: WorkflowStep;
  payload: Record<string, unknown>;     // pass-through from trigger
  context: { triggeredBy: string; trigger: string };
}

export interface StepExecutionResult {
  status: 'COMPLETED' | 'FAILED' | 'WAITING';
  output?: Record<string, unknown>;
  errorMessage?: string;
  // For WAITING (e.g. approval), the runner persists this and re-queues
  // when the wait condition resolves
  resumeAfterMs?: number;
}
```

**🚀 Performance:** A workflow run with 5 step `notification`
should complete in < 3 s. HTTP calls timeout at 10 s with 1 retry.
Approval steps run async (return WAITING, separate job re-enqueues
when decided).

**🔒 Guards:**
- HTTP-call destinations must pass an SSRF allowlist (no `localhost`,
  no link-local, no `10.0.0.0/8`).
- Notification recipients must be valid email/slack handle (lib regex);
  invalid inputs are dropped with a step log entry.
- Approval requestedFrom roles must be in the tenant; user IDs must
  belong to the tenant.

**🧪 Tests required:**
- Unit: each step handler — happy path + 2 failure modes
- E2E: create workflow with 3 steps → run → all 3 fire → run row
  COMPLETED with correct log
- E2E: workflow with approval step → run → APPROVAL pending → user
  decides → workflow resumes → COMPLETED
- E2E: HTTP-call to disallowed host → step FAILED with SSRF message

---

### 5.2 Templates ⚠️ — integrate as clone-source

**Current state:** CRUD complete; `templates` table holds JSON content;
no consumer module reads from it.

**Goal:** Make templates *useful* — let users clone a template into a
new entity (policy/evidence-request/RFI/questionnaire).

**Files to add:**

```
apps/api/src/modules/templates/
  template-clone.service.ts           ← NEW
  dto/clone-template.dto.ts           ← NEW { targetEntity, overrides: { ... } }
  templates.controller.ts             ← UPDATE: + POST /v1/templates/:id/clone
  templates.service.ts                ← UPDATE: increment usageCount on clone

apps/api/src/modules/templates/clone-strategies/   ← NEW
  policy.strategy.ts                  ← clones into a Policy row (Policy module is new — see below)
  evidence-request.strategy.ts        ← clones into an EvidenceRequest
  audit-request.strategy.ts           ← clones into an AuditRequest
  questionnaire.strategy.ts           ← clones into a VendorQuestionnaire
  finding-response.strategy.ts        ← clones into a CAPA action template
```

**Endpoint:**

```
POST /v1/templates/:id/clone
Body: {
  targetEntity: 'policy' | 'evidence_request' | 'audit_request' | 'questionnaire',
  overrides?: { name?, description?, assigneeId?, dueDate?, ... }
}
Response: { entityType, entityId }   // so the frontend can navigate to it
```

**🔒 Guards:**
- Template `category` must match `targetEntity` (e.g. cannot clone a
  `questionnaire` template into a policy).
- Variables in the template are interpolated against the override
  values + the current tenant context (`{{tenant.name}}`,
  `{{user.fullName}}`, `{{currentDate}}`).

**🧪 Tests:**
- Each strategy: clone produces a valid target row + linkage back to
  source template id (for traceability)
- Unit: variable interpolation handles missing variables (renders as
  literal `{{var}}` rather than throwing)

---

### 5.3 Audits ⚠️ — sampling + retest

**Current state:** Audits + walkthroughs + RFI list work. Sample-testing
helper and retest workflow are partial.

**Files to add:**

```
apps/api/src/modules/audits/
  audit-sampling.service.ts           ← NEW
  audit-retest.service.ts             ← NEW
  dto/generate-sample.dto.ts          ← NEW
  dto/retest-finding.dto.ts           ← NEW

prisma/schema.prisma
  + model AuditSample {
      id, tenantId, auditId, requestId,
      populationSize, sampleSize, samplingMethod (RANDOM | JUDGMENTAL | STRATIFIED),
      seed, samples: Json (array of selected entity ids),
      createdBy, createdAt
    }
  Update Finding model:
    + retestStatus (NOT_RETESTED | PASS | FAIL | IN_PROGRESS)
    + retestEvidence: relation to EvidenceItem[]
    + retestNotes: String?
    + retestedBy: relation to User?
    + retestedAt: DateTime?
```

**Endpoints:**

```
POST /v1/audits/:id/samples
  Body: { requestId, populationSize, sampleSize, method, seed?, populationFilter? }
  Returns: { id, samples: [{ entityType, entityId, label }] }
  Logic: deterministic random with seed (for reproducibility)
        / judgmental (admin picks manually)
        / stratified (oversample HIGH severity, fewer LOW)

GET  /v1/audits/:id/samples            list samples
GET  /v1/audits/:id/samples/:sampleId  detail

POST /v1/findings/:id/retest
  Body: { result: 'PASS' | 'FAIL', notes?, evidenceIds? }
  Updates Finding.retestStatus + closes/re-opens accordingly
```

**🚀 Performance:** Sample generation must handle populations up to
100 k rows in < 1 s. Use `Math.random` seeded via mulberry32 (cheap +
deterministic) — don't load the full population into memory; SELECT
IDs in chunks.

---

### 5.4 Notifications ⚠️ — per-user preferences

**Current state:** In-app feed, Slack, webhook, email driver all work
at tenant level. No per-user opt-in/out.

**Files to add:**

```
apps/api/src/modules/notifications/
  user-preferences.service.ts         ← NEW
  user-preferences.controller.ts      ← NEW
  dto/update-preferences.dto.ts       ← NEW

prisma/schema.prisma
  + model UserNotificationPreference {
      id, tenantId, userId,
      eventKey,                       // e.g. 'finding.created.high', 'evidence.expiring'
      channels: Json (array of: 'in_app' | 'email' | 'slack')
      isEnabled, updatedAt
      @@unique([tenantId, userId, eventKey])
    }
```

**Endpoints:**

```
GET   /v1/notifications/preferences          → list current user's prefs (with defaults applied)
PUT   /v1/notifications/preferences          → bulk replace
GET   /v1/notifications/event-catalogue      → list of all event keys + default channels
```

**Default behaviour:** when no preference row exists, fall back to
tenant-level setting → fall back to a hardcoded sensible default
(in-app + email for HIGH/CRITICAL, in-app only for INFO).

---

### 5.5 Reports ⚠️ — fill out thin report types

**Current state:** Generator + 6 report types exist;
EXECUTIVE_DASHBOARD + COMPLIANCE_POSTURE render real content.
AUDIT_SUMMARY, EVIDENCE_STATUS, VENDOR_RISK are thin.

**Files to modify:**

```
apps/api/src/modules/reports/generators/
  audit-summary.generator.ts          ← FLESH OUT
  evidence-status.generator.ts        ← FLESH OUT
  vendor-risk.generator.ts            ← FLESH OUT

apps/api/src/modules/reports/aggregators/
  audit-summary.aggregator.ts         ← NEW (data layer for the generator)
  evidence-status.aggregator.ts       ← NEW
  vendor-risk.aggregator.ts           ← NEW
```

Each report needs:

```
1. Cover page (logo, title, tenant name, date range, generated by)
2. Executive summary (1 page, 3-5 KPIs, trend lines)
3. Detail sections (specific to report type — see frontend report wireframes)
4. Appendix (raw data, methodology)
```

**🚀 Async:** Reports run via the `report-generation` BullMQ queue.
The POST endpoint returns `{ reportId, status: 'GENERATING' }` in
< 100 ms. Frontend polls `GET /v1/reports/:id` until `status =
COMPLETED`, then calls `GET /v1/reports/:id/download` for the
presigned S3 URL.

---

### 5.6 Search ⚠️ — real cross-entity search

**Current state:** Endpoint exists; falls back to a Postgres ILIKE
query joined across 6 tables. Slow at >10k rows per tenant.

**Goal:** Real cross-entity search backed by a single materialised
view + GIN index, OR OpenSearch when corpus grows.

**Phase 1 (this spec):** Materialised view approach — no new
infrastructure.

```
prisma migration: NEW
  CREATE MATERIALIZED VIEW search_index AS
    SELECT 'control' AS entity_type, id, tenant_id, name AS title,
           description AS body, updated_at FROM controls WHERE deleted_at IS NULL
    UNION ALL
    SELECT 'risk', id, tenant_id, title, description, updated_at FROM risks ...
    UNION ALL
    -- evidence, audits, findings, vendors, workflows, templates
    ;
  CREATE INDEX search_index_tsvector_idx ON search_index
    USING GIN (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(body, '')));
  CREATE INDEX search_index_tenant_idx ON search_index (tenant_id);

apps/api/src/modules/search/
  search.service.ts                   ← REWRITE
  search-refresher.service.ts         ← NEW. @Cron(EVERY_5_MINUTES) refresh CONCURRENTLY
```

**Endpoint shape unchanged:**

```
GET /v1/search?q=<query>&types=control,risk,...&limit=20
```

**🚀 Target:** < 200 ms p95 for queries on a corpus of 50 k rows.

---

### 5.7 MFA enrollment ❌ — not started

**Files to add:**

```
apps/api/src/modules/auth/mfa/
  mfa.controller.ts                   ← NEW. 4 endpoints below.
  mfa.service.ts                      ← NEW. TOTP via `otplib`.
  dto/mfa-setup-response.dto.ts
  dto/mfa-verify.dto.ts
  dto/mfa-recovery.dto.ts

prisma/schema.prisma
  Update User model:
    + mfaSecret String?               // encrypted with vault.encrypt
    + mfaRecoveryCodes Json?          // array of bcrypt-hashed codes
    + mfaEnabledAt DateTime?
```

**Endpoints:**

```
POST /v1/auth/mfa/setup            (authenticated, mfaEnabled=false)
  Returns: { qrCodeDataUrl, secret (base32), recoveryCodes }   ← shown ONCE
  Stores: encrypted secret + bcrypt-hashed recovery codes
  Does NOT enable MFA yet — user must verify

POST /v1/auth/mfa/verify           (authenticated, mfaEnabled=false)
  Body: { code: 6-digit }
  On success: sets mfaEnabledAt = now(), invalidates non-MFA sessions
  Returns: { mfaEnabled: true }

POST /v1/auth/mfa/disable          (authenticated, mfaEnabled=true)
  Body: { code: 6-digit }   ← user must prove possession before disabling
  Returns: { mfaEnabled: false }

POST /v1/auth/login                (UPDATE existing endpoint)
  When mfaEnabled=true:
    Step 1: email+password → returns { mfaRequired: true, mfaToken }
    Step 2: POST /v1/auth/mfa/login { mfaToken, code }
            → returns full token pair
```

**🔒 Guards:**
- TOTP secrets encrypted with the same vault that handles connector
  credentials (AES-256-GCM).
- Recovery codes bcrypt-hashed; show plaintext exactly once at setup.
- Rate limit `mfa/verify` and `mfa/login` to 5 attempts / 15 min / IP.

---

### 5.8 Email transport (SES) ❌ — not started

**Current state:** Tenant notifications drop to a console log when
`MAIL_TRANSPORT=stub`. Auth emails (password reset) use a separate
path.

**Goal:** Wire AWS SES with proper bounce/complaint handling.

```
apps/api/src/common/services/email/
  email.module.ts
  email.service.ts                    ← Single send + batch (uses SES SendEmail / BulkSendEmail)
  ses-bounce-handler.controller.ts    ← Webhook endpoint for SES SNS notifications

prisma/schema.prisma
  + model EmailSuppression {
      id, email, reason (BOUNCE | COMPLAINT | UNSUBSCRIBE),
      bouncedAt, metadata: Json
      @@unique(email)
    }
```

**Pre-flight requires AWS-side setup (document in deployment guide):**
- Verify a sender domain (`secureline.in`) in SES
- DKIM enabled
- SPF + DMARC records on Route 53
- Sandbox exit request (or send only to verified addresses initially)
- SNS topic for bounces + complaints, subscribed to `/v1/email/bounce-webhook`

**🔒 Guards:**
- Before `EmailService.send()`, query EmailSuppression — skip if hit.
- All outgoing emails carry an `X-Tenant-Id` header for forensic
  tracing.
- Reply-To domain pinned to `{tenant.slug}@reply.secureline.in` (or
  `noreply@` if not configured) so customers can route replies.

---

### 5.9 Connect-wizard polish ⚠️ — auto-generate External ID

**Current state:** External ID field is empty in the wizard; user has
to invent one. This bit a real customer in onboarding.

**Files to modify:**

```
apps/api/src/modules/integrations/integrations.service.ts
  ── Update create() to auto-generate externalId (UUID v4 prefixed
     with tenant slug for human readability):
     externalId = `secureline-${tenant.slug}-${randomUuid()}`
  ── Persist on integration row:
     + externalId String?    // returned in GET responses, customer
                             // pastes into AWS role trust policy

apps/web/src/components/integrations/connect-dialog.tsx
  ── Pre-populate the External ID field from the just-created
     integration response. Show a copy button.
```

**Endpoint shape change:**

```
POST /v1/integrations
  Response (UPDATED):
    {
      ...,
      externalId: 'secureline-acme-corp-7f3a2c...',   ← NEW
      iamRoleTrustTemplate: '...'                      ← NEW (CloudFormation/JSON)
    }
```

🚀 **No perf concern** — single UUID generation. Just do it.

---

## 6. Background workers — when to use apps/worker/

`apps/worker/` is scaffolded but unused. Today the BullMQ processors
run in-process on the API task. **Move a processor to apps/worker/
when:**

```
1. Its work consistently exceeds 5 s wall-clock
2. It would block API request handlers if it ran in-process
3. It needs different scaling characteristics (e.g. CPU-bound)
4. It produces noisy logs that pollute API observability
```

**Candidates today:**
- Report generation (PDF rendering with puppeteer / @react-pdf is
  CPU-heavy)
- Bulk evidence imports (XLSX → 1000 rows takes ~10-30 s)
- Search index refresh (Postgres `REFRESH MATERIALIZED VIEW
  CONCURRENTLY` can take minutes on large tenants)

**Out of scope for v1:** moving the CSPM scan processor — single-task
scan throughput is fine for <50 tenants.

---

## 7. Database migrations — rules of engagement

```
✅  Use `prisma migrate dev --create-only` to scaffold, then HAND-WRITE
    the SQL to add IF NOT EXISTS guards. Migrations must be
    idempotent — they run on every prod deploy.

✅  Wrap RLS policy creation in `DO ... END $$` blocks that check
    for `get_current_tenant()` function existence first. Migration
    20260425090000 has the canonical pattern.

✅  Add indexes on every (tenantId, X) compound where X is a hot
    filter (status, createdAt, severity, etc).

❌  Never DROP a column without explicit user sign-off in the spec.
❌  Never ALTER TYPE on a Prisma enum without a migration that adds
    the new value first, deploys, then removes the old.
❌  Never add a NOT NULL column to a non-empty table without a
    backfill step in the same migration.
```

**Migration template:**

```sql
-- Migration: <one-line summary>
--
-- Context: <why this is needed, what it enables>
-- Idempotent: yes (uses IF NOT EXISTS guards)

-- Schema changes
CREATE TABLE IF NOT EXISTS "..." ( ... );
CREATE INDEX IF NOT EXISTS "..." ON "..." (tenant_id, ...);

-- RLS policies (only if get_current_tenant() exists)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_current_tenant'
  ) THEN
    EXECUTE 'ALTER TABLE <name> ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE <name> FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_select ON <name>';
    EXECUTE 'CREATE POLICY tenant_isolation_select ON <name>
             FOR SELECT USING (tenant_id = get_current_tenant())';
    -- ...same for INSERT / UPDATE / DELETE
    RAISE NOTICE '<name>: tenant isolation policies installed';
  ELSE
    RAISE NOTICE 'get_current_tenant() not found — skipping RLS for <name>';
  END IF;
END $$;
```

---

## 8. Testing requirements

### 8.1 Coverage gates (CI enforces these)

```
Unit tests              ≥ 70 % statement coverage on services
Integration tests       every controller has at least one happy-path e2e
Cross-tenant isolation  the existing apps/api/test/integration/cross-tenant-isolation.e2e-spec.ts
                        must keep passing — every new module that touches tenant data
                        adds 4 assertions to it (list, get-by-id, patch, delete on foreign tenant → 404)
```

### 8.2 Required test files for every new module

```
apps/api/src/modules/<name>/<name>.service.spec.ts        unit, mocks Prisma
apps/api/src/modules/<name>/<name>.controller.spec.ts     unit, mocks service
apps/api/test/integration/<name>.e2e-spec.ts              real DB + supertest
apps/api/test/integration/cross-tenant-isolation.e2e-spec.ts   ADD foreign-tenant cases
```

### 8.3 What to test specifically

- Happy path mutation + read-back
- Validation rejects missing required fields with 400
- Auth: unauthenticated → 401
- Authz: low-privilege role on a write endpoint → 403
- Tenant isolation: foreign-tenant access → 404 (NEVER 403 — don't leak existence)
- Pagination: page=2, large dataset, returns expected slice
- Search: q=<term> filters correctly
- Idempotent mutation: PATCH same body twice yields same state
- Soft delete: deleted_at set; subsequent reads exclude

---

## 9. Order of work — recommended

```
Wave 1 — quick polish (≤ 1 day each, ship in parallel)
  □ Connect-wizard External ID auto-generate (§5.9)
  □ Reports thin types (audit-summary first) (§5.5)
  □ User notification preferences (§5.4)

Wave 2 — feature completion (1-3 days each)
  □ MFA enrollment (§5.7)
  □ Audits sampling + retest (§5.3)
  □ Templates clone-into-X (§5.2)
  □ SES email transport (§5.8)

Wave 3 — performance + scale (3-5 days)
  □ Workflow runner (§5.1)
  □ Materialised-view search (§5.6)
  □ Dashboard aggregator query optimisation (§2.3)
  □ List-endpoint cursor pagination (§2.3)
  □ Redis caching layer for static + posture (§2.4)

Wave 4 — operational (separate ticket)
  □ Move report generator to apps/worker/
  □ Move bulk-import processors to apps/worker/
  □ Multi-AZ RDS (requires AWS plan)
  □ Backup retention 14 d (requires AWS plan)
```

---

## 10. Acceptance criteria — how we'll know you're done

### 10.1 Per-PR checklist (CI enforces)

```
□  Lint + tsc clean (`pnpm lint && pnpm exec tsc --noEmit`)
□  Prisma schema validates (`pnpm exec prisma validate`)
□  Unit tests pass with ≥ 70 % coverage on changed files
□  E2E tests pass against real Postgres + Redis
□  Cross-tenant isolation E2E still passes
□  Security scan (CodeQL) clean
□  No new `as any`, no new `// @ts-ignore`, no new `console.log`
□  Migration is idempotent + tested locally against the dev Postgres
□  Frontend hook + types updated in same PR (if endpoint contract changed)
□  PR description includes: motivation, scope, perf impact, test plan
```

### 10.2 Module-level "done" criteria

A module is "done" when:

```
1. Every endpoint declared in §5 returns the documented shape
2. p95 latency on the staging environment matches §2.1 budget
3. The frontend page that consumes it works end-to-end with real data
4. Cross-tenant isolation tests cover the module
5. Activity log records every mutation
6. README.md exists at module root explaining the data model
   + workflows (1 page max)
```

### 10.3 Project-level "done" criteria

```
□  Every page on grc.secureline.in renders with real backend data
□  No "Coming Soon" stubs anywhere
□  No unimplemented endpoint that the frontend calls
□  All 7 admin modules reachable + functional for GRC_ADMIN
□  CSPM scan cycle (connect → auto-scan → findings → re-scan) works
   for AWS / Azure / GCP / OCI
□  At least one paying customer onboarded and using the platform
   without escalation
```

---

## 11. Open questions (answer before starting)

```
[Q-001]  Workflow approval steps: should the runner block on a single
         decision, or support quorum (e.g. "any 2 of 3")? (PM)
[Q-002]  SES region: keep ap-south-1 or use us-east-1 for better
         deliverability? (Ops)
[Q-003]  MFA recovery: do we want WebAuthn / hardware keys eventually,
         or stick to TOTP + recovery codes? (Security)
[Q-004]  Search index refresh cadence — every 5 min ok, or do we need
         <1 min for compliance-officer use cases? (Customer feedback)
[Q-005]  Report retention: generated PDFs in S3 for 90 d (current
         default). Bump to 365 d for SOC 2? (Legal)
```

These are non-blocking — Cursor can proceed with sensible defaults
matching this spec. Surface answers as ADRs in `docs/decisions/` when
they land.

---

## 12. Reference material — read these alongside the spec

```
docs/SECURITY_HARDENING.md           Multi-layer tenant isolation, vault, audit
docs/CLIENT_ONBOARDING.md            How a customer gets to "first scan complete"
docs/ENVIRONMENT.md                  Required env vars + Secrets Manager keys
docs/TEST_STRATEGY.md                Where unit / integration / e2e fit
.github/workflows/ci.yml             What CI actually checks
apps/api/prisma/schema.prisma        51 models — read top to bottom for the data model
apps/api/test/integration/cross-tenant-isolation.e2e-spec.ts
                                     The most-important test in the repo
apps/api/src/modules/cspm/aws.connector.ts
                                     Reference for how connectors are structured
apps/api/src/modules/integrations/integrations.service.ts
                                     Reference for credential vault + auto-scan wiring
apps/web/src/hooks/api/                The contract — match what these hooks expect
apps/web/src/types/                    The TypeScript types both ends share
```

---

## 13. When in doubt

```
✅  DO  Read the existing pattern in a sibling module before writing new code.
✅  DO  Match the casing + import order + file layout of nearby modules.
✅  DO  Add a unit test before the implementation (test-driven discipline).
✅  DO  Run the cross-tenant isolation E2E locally before opening a PR.
✅  DO  Tag this spec's section number (§5.4) in PR descriptions.

❌  DON'T  Assume. Ask. Comments in PRs are free.
❌  DON'T  Refactor adjacent code "while you're there." Separate PR.
❌  DON'T  Skip ValidationPipe, RolesGuard, or activity logging.
❌  DON'T  Move fast on multi-tenant security. Slow is correct.
```

---

**This spec is the contract.** If reality differs from what's written
here, the spec wins until updated. Update it in the same PR if your
implementation diverges and you have a good reason.

— Generated 2026-04-27. Owner: GRC Platform Team. Last review: this commit.
