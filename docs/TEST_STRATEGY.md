# Test Strategy — Secureline GRC Platform

> **Version:** 1.0.0
> **Last Updated:** 2026-03-14
> **Owner:** Engineering Team
> **Status:** Approved

---

## 1. Overview & Objectives

This document defines the test strategy for the Secureline GRC Platform — an enterprise security Governance, Risk and Compliance (GRC) system. The strategy covers all testing disciplines from unit tests through production monitoring.

### Goals

- **Quality gate** — Prevent regressions from merging to `main`
- **Confidence** — Engineers deploy with confidence knowing automated tests validate critical paths
- **Coverage targets** — Maintain meaningful coverage thresholds, not just line-count metrics
- **Security assurance** — Validate security controls are correctly enforced at every layer
- **Compliance traceability** — Key compliance assertions (tenant isolation, RBAC, audit trail) must have explicit test coverage

---

## 2. Testing Pyramid

```
                     ┌─────────────────────────┐
                     │       E2E / Browser      │  ~5%
                     │    (Playwright, smoke)   │
                  ┌──┴─────────────────────────┴──┐
                  │       Integration Tests        │  ~25%
                  │  (Supertest, DB, Redis, Auth)  │
               ┌──┴────────────────────────────────┴──┐
               │           Unit Tests                  │  ~70%
               │  (Services, Guards, Validators, DTOs) │
               └──────────────────────────────────────┘
```

### Pyramid Rationale

| Layer | Scope | Speed | Cost | Confidence |
|-------|-------|-------|------|-----------|
| Unit | Single class/function with mocked dependencies | < 5ms/test | Low | High for business logic |
| Integration | Multiple layers: API → Service → Database | 50–500ms/test | Medium | High for I/O and contracts |
| E2E / Browser | Full user journey through UI | 2–10s/test | High | Highest for user-facing flows |

---

## 3. Coverage Targets

| App | Statement | Branch | Function | Lines |
|-----|-----------|--------|----------|-------|
| `apps/api` | ≥ 80% | ≥ 75% | ≥ 80% | ≥ 80% |
| `apps/web` | ≥ 70% | ≥ 65% | ≥ 70% | ≥ 70% |
| `packages/shared` | ≥ 90% | ≥ 85% | ≥ 90% | ≥ 90% |

> **Note:** Coverage thresholds are enforced in CI. A PR that drops coverage below thresholds is blocked from merging. Coverage is tracked over time via Codecov; ratcheting prevents regression.

### Critical Path Coverage (must be 100%)

The following modules must maintain 100% function coverage regardless of overall thresholds:

- Authentication & authorisation guards (`src/modules/auth/`)
- Tenant isolation interceptors (`src/common/interceptors/tenant.interceptor.ts`)
- Permission decorators and guards (`src/common/guards/`)
- Encryption service (`src/common/services/encryption.service.ts`)
- Audit log interceptor (`src/common/interceptors/activity-log.interceptor.ts`)

---

## 4. Unit Testing Guidelines

### Framework & Configuration

- **Framework:** Jest 29 + ts-jest
- **Location:** `*.spec.ts` colocated with source file OR in `test/unit/`
- **Test timeout:** 5,000ms (unit) — any test requiring more is not a unit test
- **Parallel execution:** `--maxWorkers=50%` to prevent resource contention

### Naming Conventions

```typescript
// Describe blocks: class name
describe('ControlsService', () => {
  // Nested describe: method name
  describe('createControl', () => {
    // It blocks: "should [verb] [condition] [expected outcome]"
    it('should create a control when provided valid data', async () => {});
    it('should throw ConflictException when control code already exists', async () => {});
    it('should throw NotFoundException when tenant does not exist', async () => {});
  });
});
```

### Mocking Strategy

- **External dependencies** (Prisma, Redis, S3, Email): Always mock at service level using `jest.mock()` or `@nestjs/testing` `TestingModule`
- **Never mock**: The class under test, pure functions within the same module
- **Use factories**: Create reusable mock data factories in `test/factories/`
- **Prefer** `jest.fn()` over `jest.spyOn()` for cleaner mock assertions

### What to Test in Unit Tests

- Business logic and domain rules (validation, transformation, calculation)
- Error handling — every thrown exception must have a corresponding test
- Edge cases — null/undefined inputs, empty arrays, boundary values
- Guard conditions — `if/else` branches that affect behaviour
- Permission logic — RBAC permission checks return correct boolean

### What NOT to Test in Unit Tests

- Framework internals (NestJS DI, Prisma ORM query syntax)
- Simple getters/setters with no logic
- Pure I/O adapters without logic
- Generated code (Prisma client, OpenAPI types)

### Code Coverage Collection

```typescript
// jest.config.ts — Coverage collection scoped to prevent inflated numbers
collectCoverageFrom: [
  'src/**/*.ts',
  '!src/**/*.module.ts',      // NestJS boilerplate
  '!src/**/*.dto.ts',         // DTOs are tested through service tests
  '!src/main.ts',             // Application bootstrap
  '!src/**/*.interface.ts',   // Pure type definitions
  '!src/**/__mocks__/**',     // Mock files themselves
],
```

---

## 5. Integration Testing Approach

### Framework & Configuration

- **Framework:** Jest + Supertest for HTTP, direct Prisma client for DB assertions
- **Database:** Dedicated PostgreSQL test database (`grc_test`). Seeded before each test file, cleaned up after
- **Test isolation:** Each test file runs in a separate database transaction that is rolled back after the test suite completes
- **Redis:** `ioredis-mock` for unit/integration tests; real Redis for E2E
- **Location:** `test/integration/`

### Database Strategy

```typescript
// Test database lifecycle
beforeAll(async () => {
  app = await createTestApp();
  prisma = app.get(PrismaService);
  await prisma.$transaction(async (tx) => {
    // Seed minimal required data
    await seedTestTenant(tx);
    await seedTestUsers(tx);
  });
});

afterAll(async () => {
  // Rollback via truncation in reverse FK order
  await prisma.$executeRaw`TRUNCATE TABLE activity_logs, ... CASCADE`;
  await app.close();
});
```

### Integration Test Scope

Each integration test file covers one resource module end-to-end:

| File | Covers |
|------|--------|
| `auth.e2e-spec.ts` | Login, refresh, logout, tenant switching, RBAC |
| `controls.e2e-spec.ts` | Full CRUD, tenant isolation, pagination, requirement mapping |
| `risks.e2e-spec.ts` | Risk creation, scoring, risk-control links |
| `audits.e2e-spec.ts` | Audit lifecycle, findings, evidence requests |
| `evidence.e2e-spec.ts` | Upload flow, hash verification, review workflow |
| `exceptions.e2e-spec.ts` | Exception request/approval workflow |
| `vendors.e2e-spec.ts` | Vendor management and assessment lifecycle |

### Integration Test Assertions

Each integration test must verify:
1. **HTTP status code** — Correct 2xx/4xx/5xx
2. **Response schema** — Shape matches expected DTO
3. **Database state** — Row created/updated/deleted as expected
4. **Audit log** — Activity log entry created with correct metadata
5. **Security** — Auth and tenant isolation enforced (test with wrong tenant, wrong role)

---

## 6. E2E Test Scenarios

### Framework

- **UI E2E:** Playwright 1.40+ with TypeScript
- **API smoke tests:** Supertest against deployed environment
- **Location:** `apps/web/e2e/`

### Critical User Journey Tests

#### Authentication Journeys
- [ ] Login with valid credentials → dashboard visible
- [ ] Login with invalid password → error message, account locks after 5 attempts
- [ ] Login with MFA → TOTP prompt, correct code grants access
- [ ] SSO login via Okta → redirect, callback, session established
- [ ] Session expiry → user redirected to login with return URL preserved
- [ ] Logout → session invalidated, protected routes inaccessible

#### GRC Admin Journeys
- [ ] Create a new control → visible in control list
- [ ] Map control to framework requirements → crosswalk table updated
- [ ] Upload evidence to control → evidence linked, hash displayed
- [ ] Create risk → risk appears in risk register
- [ ] Link risk to controls → risk-control links visible on both records
- [ ] Approve an exception → status changes, audit trail updated

#### Auditor Journeys
- [ ] Create audit → audit appears in audit list
- [ ] Add audit request to control → control owner receives notification
- [ ] Create finding against audit → finding appears in findings list
- [ ] Mark finding as resolved → status transitions correctly

#### Control Owner Journeys
- [ ] View assigned controls dashboard
- [ ] Upload evidence from assigned control detail page
- [ ] View open evidence requests and mark submitted

#### Executive Viewer Journeys
- [ ] View risk dashboard — no edit controls visible
- [ ] Export compliance report
- [ ] Cannot access admin settings page (403 enforced in UI)

#### Multi-Tenant Isolation
- [ ] User in Tenant A cannot access Tenant B's controls
- [ ] API requests with manipulated `tenantId` in body are rejected
- [ ] Tenant switching changes all visible data to new tenant context

---

## 7. Performance Testing

### Tools

- **Load testing:** k6 (Grafana Labs)
- **Profiling:** Clinic.js (Node.js profiler)
- **APM:** Datadog APM

### Performance Targets

| Endpoint Category | p50 | p95 | p99 | Max Concurrent Users |
|------------------|-----|-----|-----|---------------------|
| Authentication | 100ms | 300ms | 500ms | 500 |
| Dashboard (read) | 150ms | 500ms | 800ms | 200 |
| List endpoints (paginated) | 100ms | 400ms | 700ms | 200 |
| Report generation | 500ms | 3s | 5s | 50 |
| File upload (10 MB) | 1s | 3s | 5s | 20 |

### Load Test Scenarios

```javascript
// k6 scenarios defined in infrastructure/k6/
export const options = {
  scenarios: {
    // 1. Steady-state load — normal business operations
    steady_state: {
      executor: 'constant-vus',
      vus: 50,
      duration: '10m',
    },
    // 2. Ramp-up — gradual increase to peak load
    ramp_up: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '5m', target: 100 },
        { duration: '10m', target: 200 },
        { duration: '5m', target: 0 },
      ],
    },
    // 3. Spike test — sudden traffic burst (report generation day)
    spike: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 100,
      stages: [
        { duration: '1m', target: 100 },
        { duration: '2m', target: 500 },
        { duration: '1m', target: 10 },
      ],
    },
  },
};
```

### Performance Test Triggers

- **PR gate:** Light smoke load test (50 VUs, 2 min) on feature branches touching API
- **Pre-release:** Full load test suite run against staging before production deploy
- **Monthly:** Baseline performance test to track trends

---

## 8. Security Testing

### SAST (Static Application Security Testing)

- **Tool:** CodeQL (GitHub Actions integration)
- **Trigger:** Every PR to `main` / `develop`
- **Rules:** `security-extended` query pack
- **Policy:** High or critical findings block merge

### Dependency Vulnerability Scanning

- **Tool:** `pnpm audit` + GitHub Dependabot
- **Trigger:** PR pipeline + daily scheduled scan
- **Policy:** Critical/high vulnerabilities must have a resolution plan within 24 hours

### DAST (Dynamic Application Security Testing)

- **Tool:** OWASP ZAP (Baseline scan) + Burp Suite (manual)
- **Trigger:** Weekly automated baseline scan against staging
- **Manual:** Quarterly targeted testing of authentication, authorisation, and input validation flows

### Penetration Testing

- **Frequency:** Annual external pen test by CREST-accredited firm
- **Scope:** API, authentication, tenant isolation, file upload, export functions
- **Policy:** Critical findings: remediated within 72 hours; High: within 14 days; Medium: within 30 days

### Security Unit Tests

Every security-sensitive service must have explicit negative tests:

```typescript
// Example: Tenant isolation must be tested explicitly
it('should reject access to controls belonging to a different tenant', async () => {
  const response = await request(app.getHttpServer())
    .get(`/api/v1/controls/${controlFromTenantB.id}`)
    .set('Authorization', `Bearer ${tokenForTenantA}`)
    .expect(404); // Not 403 — don't leak existence of resources in other tenants

  expect(response.body.controlId).toBeUndefined();
});
```

---

## 9. Test Data Management

### Principles

1. **Tests own their data** — Each test creates its own data and cleans it up. No shared mutable state between tests
2. **Factories over fixtures** — Use factory functions (`createTestControl()`, `createTestUser()`) for flexible, type-safe test data creation
3. **Minimal seed data** — Seed only what is required for the test. Avoid large seed files that slow test startup
4. **Production data is never used** — PII and production data must never appear in test environments. Use synthetic data only

### Factory Pattern

```typescript
// test/factories/control.factory.ts
import { Prisma } from '@prisma/client';
import { faker } from '@faker-js/faker';

export function buildControl(
  overrides: Partial<Prisma.ControlCreateInput> = {},
): Prisma.ControlCreateInput {
  return {
    code: `TST-${faker.string.alphanumeric(3).toUpperCase()}`,
    title: faker.lorem.words(3),
    description: faker.lorem.paragraph(),
    category: 'Access Control',
    automation_level: 'MANUAL',
    frequency: 'MONTHLY',
    status: 'ACTIVE',
    health_score: faker.number.float({ min: 50, max: 100, fractionDigits: 1 }),
    ...overrides,
  };
}
```

### Test Database Lifecycle

| Phase | Action |
|-------|--------|
| `beforeAll` | Create test app, apply migrations, seed minimal global data |
| `beforeEach` | Create test-specific records within transaction |
| `afterEach` | Rollback transaction (preserves speed) |
| `afterAll` | Truncate all tables, close connections |

---

## 10. CI/CD Integration

### PR Pipeline (`.github/workflows/ci.yml`)

```
lint → typecheck → prisma-validate
                            ↓
               ┌────────────────────────┐
               ↓                        ↓
         test-unit                   build
               ↓                        ↓
         security-scan           (artifact uploaded)
               └──────────┬─────────────┘
                           ↓
                     ci-status gate
```

### Quality Gates

| Gate | Threshold | Action on Failure |
|------|-----------|-------------------|
| Test pass rate | 100% | Block PR merge |
| Coverage (statements) | ≥ 80% API, ≥ 70% Web | Block PR merge |
| Lint errors | 0 | Block PR merge |
| TypeScript errors | 0 | Block PR merge |
| npm audit (critical/high) | 0 | Block PR merge |
| CodeQL high/critical | 0 | Block PR merge |

### Test Reports

- Coverage reports uploaded as GitHub Actions artifacts (14-day retention)
- Test results reported as GitHub Check annotations on the PR
- Coverage trends tracked in Codecov with 90-day history

---

## 11. Test Environments

| Environment | Database | External Services | Auth | Purpose |
|-------------|----------|-------------------|------|---------|
| Local | Docker PostgreSQL | Mocked | Test JWTs | Developer TDD loop |
| CI | GitHub Actions PostgreSQL service | Mocked | Test JWTs | PR validation |
| Staging | RDS (separate instance) | Real (sandbox accounts) | Real Auth | Pre-production validation |
| Production | RDS (production) | Real | Real Auth | Monitoring only |

---

## 12. Roles & Responsibilities

| Role | Responsibility |
|------|---------------|
| Feature developer | Write unit and integration tests for new features. Maintain coverage above thresholds |
| Tech Lead | Review test quality in PRs. Ensure critical paths are covered. Update this strategy document |
| QA Engineer | Own E2E test suite. Coordinate external pen tests. Track security test coverage |
| Security Engineer | Define security test cases. Review auth and authorisation test coverage |
| DevOps / Platform | Maintain test infrastructure. Optimise CI pipeline performance |
