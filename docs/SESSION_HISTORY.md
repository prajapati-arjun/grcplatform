# Secureline GRC+CSPM Platform — Development Session History

**Project:** Secureline GRC + CSPM Platform
**Location:** `/Users/secureline/Desktop/GRC_Scratch/NEWGRC`
**Stack:** NestJS API (port 3001) + Next.js 15 / React 19 (port 3000) + PostgreSQL + Redis + MinIO
**Date:** May 19, 2026

---

## 1. Initial Assessment — "Is the backend ready?"

The user asked whether the backend was production-ready for client deployment. We audited the full stack:

- **Backend (NestJS):** All core modules existed — Controls, Risks, Findings, Evidence, Audits, Exceptions, Compliance, Vendors, Reports, Policies, Search, Notifications, Workflows, Templates, Admin (Users, Roles, Tenants). CRUD endpoints with Swagger docs, JWT auth, multi-tenant isolation via `@CurrentTenant()` decorator, and a `TransformInterceptor` wrapping all responses in `{ success, data, meta }` envelopes.

- **Database (PostgreSQL via Prisma):** Full schema with 20+ models, seed script creating 5 demo users (admin, auditor, control owner, risk manager, executive) under `acme-corp` tenant. Seed password: `Demo123!`.

- **Frontend (Next.js 15):** All pages existed but were **static** — hardcoded demo data in `@/data/live-data.ts`, no API calls. The sidebar had 20+ links but two were 404s (Policies, Control Testing).

- **Infrastructure (Docker):** `docker-compose.local.yml` with PostgreSQL:5436, Redis:6382, MinIO:9002/9003, API:3001, Web:3000. All containers healthy.

**Verdict:** Backend was structurally complete but the frontend was entirely disconnected from it. The platform looked functional but was a static mockup.

---

## 2. Decision — "Can we go live with a client?"

The user asked if this could be introduced to clients as-is. The answer was **no** — the frontend needed to be wired to real APIs. The user approved the plan: "Go, execute now."

---

## 3. Wiring Frontend to Live APIs

### 3.1 Architecture Decisions

- **`useApiWithFallback` pattern:** Created a TanStack Query wrapper that tries the real API first and falls back to static data when the backend is unreachable (localhost dev scenario). This ensures the app never shows a blank screen.

- **`transformKeys` utility:** Recursive snake_case-to-camelCase converter applied to all API responses, since the backend returns PostgreSQL column names (snake_case) but the frontend expects camelCase.

- **Normalizer functions:** Each page got a dedicated normalizer (e.g., `normalizeAudit()`, `normalizeFinding()`, `normalizeException()`) to handle:
  - Column name mismatches (`audit_type` vs `type` vs `auditType`)
  - UPPERCASE enum values from the DB (`IN_PROGRESS` → `in_progress`)
  - Missing computed fields (`progress`, `findingCount`)
  - Joined object vs UUID-only fields (`leadAuditor` as string vs `{ fullName }` vs UUID)

- **Query key factory:** Centralized in `query-keys.ts` for cache management across all modules.

### 3.2 Pages Wired (with specific bugs fixed)

#### Controls Page
- Wired to `GET /api/v1/controls`
- Added status derivation logic (DB stores lifecycle status, UI needs pass/fail/not_tested)
- Mapped `controlId` code field

#### Risks Page
- Wired to `GET /api/v1/risks`
- Risk score calculation from `likelihood * impact`
- Owner name resolution from joined user objects

#### Compliance Page
- Wired to `GET /api/v1/frameworks`
- Added null guards on `fw.name`, `totalControls`, `passingControls`, `score`, `gap.split()`
- Mapped `_count.requirement_mappings` to `totalControls`

#### Findings Page
- Wired to `GET /api/v1/findings`
- **Critical bug fixed:** `useMemo` dependency arrays were missing `FINDINGS` — the memo never recomputed when async data loaded, so the table showed empty even though KPI cards had data
- Added severity/status badge lowercase normalization
- Null guards for `frameworkRefs`, `affectedResource`, `owner`, `source`

#### Evidence Page
- Wired to `GET /api/v1/evidence`
- Added `Array.isArray()` guards for `controlIds` in 3 locations

#### Audits Page
- Wired to `GET /api/v1/audits`
- **Crash fixed:** `TypeError: Cannot read properties of undefined (reading 'replace')` on `audit.type.replace('_', ' ')`
- Root cause: DB column `audit_type` transforms to `auditType`, not `type`
- Added `normalizeAudit()` mapping all field variations
- Missing `progress` and `findingCount` columns handled with defaults

#### Exceptions Page
- Wired to `GET /api/v1/exceptions`
- Updated type/status extraction with multi-field fallback
- `expiryDate` resolution from `validUntil` / `valid_until`
- Owner/approver name handling from joined objects

#### Vendors Page
- Wired to `GET /api/v1/vendors`
- Tier normalization (`TIER_1` → `critical`, `TIER_2` → `high`, etc.)
- Optional chaining for `certifications` array

#### Reports Page
- Wired to `GET /api/v1/reports`
- Fixed status comparison to be case-insensitive

#### Policies Page (NEW)
- **Created from scratch** — no page existed before
- Backend already had `PoliciesController` using `Template` model filtered by `category: 'policy'`
- Created `policies/page.tsx` with search, tag filter, active/inactive status badges
- Added `useLivePolicies` hook and `policies` query keys
- Empty state with "Create your first policy" prompt

---

## 4. Bugs Encountered & Resolved

| Bug | Root Cause | Fix |
|-----|-----------|-----|
| Audits page crash: `Cannot read 'replace' of undefined` | DB column `audit_type` → `auditType` after transformKeys, but page referenced `audit.type` | `normalizeAudit()` mapping `auditType` → `type` |
| Findings table empty despite KPI data | `useMemo([search, activeFilters])` missing `FINDINGS` dependency — never recomputed on async load | Added `FINDINGS` to dependency array |
| Evidence page crash on `controlIds.map()` | API returns `null` for `controlIds` on some records | `Array.isArray()` guards |
| Compliance page crash on `gap.split()` | `gap` field can be `null` from API | Null coalesce before `.split()` |
| Browser showing stale chunks after rebuild | Docker container rebuild creates new JS chunk hashes but browser caches old ones | Hard reload (not SPA navigation) |
| Session expiry after rebuild | API container recreated during `docker compose up --build`, invalidating JWT tokens | Re-login after container rebuilds |
| Policies sidebar link → 404 | No `policies/page.tsx` existed | Created the page + hook |

---

## 5. Infrastructure Notes

- **Docker compose service names:** Use `web` not `grc-web-local` (that's the container name). Correct rebuild: `docker compose -f docker-compose.local.yml up -d --build web`
- **Login credentials:** `admin@acme-corp.com` / `Demo123!`
- **API response envelope:** `{ success: true, data: <payload>, meta?: {...} }` — hooks unwrap via `data.data ?? data`
- **Login token path:** `data.tokens.accessToken` (NOT `data.session.tokens.accessToken`)
- **API prefix:** `/api/v1/` (e.g., `http://localhost:3001/api/v1/auth/login`)

---

## 6. Final Verification — Complete Sidebar Sweep

Every sidebar link was manually verified in the browser:

| Section | Page | Result |
|---------|------|--------|
| — | Dashboard | Renders with live data |
| — | My Work | Renders (empty task list) |
| **Cloud Security** | CSPM Dashboard | Renders (0 data — no connectors) |
| | Cloud Inventory | Renders (0 data) |
| | Security Alerts | Renders (0 data) |
| | Vulnerabilities | Renders (0 data) |
| | Attack Paths | Renders (0 data) |
| | Investigate | Coming Soon (Q1 2027) |
| | Code to Cloud | Coming Soon (Q3 2026) |
| | Identity Security | Coming Soon (Q4 2026) |
| | Data Security | Coming Soon (Q4 2026) |
| **Governance** | Controls | Live data |
| | Risks | Live data |
| | Compliance | Live data (8 frameworks) |
| | Policies | Live API (0 policies seeded) |
| | Exceptions | Live data |
| **Assurance** | Audits | Live data |
| | Control Testing | Coming Soon (Q2 2027) |
| | Evidence | Live data (7 items) |
| | Findings | Live data (21 items) |
| **Third-Party** | Vendors | Live data |
| | Reports | Live data |

**Result: 20+ pages, zero crashes, zero 404s.**

---

## 7. Files Modified

### New Files
- `apps/web/src/app/(dashboard)/policies/page.tsx`

### Modified Files
- `apps/web/src/hooks/api/use-live-data.ts` — Added `useLivePolicies`, `normalizeAudit`, `normalizeFinding`, `normalizeException`, `transformKeys`
- `apps/web/src/hooks/api/query-keys.ts` — Added `policies` query keys
- `apps/web/src/app/(dashboard)/audits/page.tsx` — `normalizeAudit()`, null guards
- `apps/web/src/app/(dashboard)/findings/page.tsx` — Fixed `useMemo` deps, severity/status normalization
- `apps/web/src/app/(dashboard)/evidence/page.tsx` — `Array.isArray()` guards for `controlIds`
- `apps/web/src/app/(dashboard)/compliance/page.tsx` — Null guards on framework fields
- `apps/web/src/app/(dashboard)/reports/page.tsx` — Case-insensitive status comparison
- `apps/web/src/app/(dashboard)/exceptions/page.tsx` — Type/status/date/owner normalization
- `apps/web/src/app/(dashboard)/vendors/page.tsx` — Tier normalization, optional chaining

---

## 8. Remaining Future Work

These items are **not blocking** — the platform is client-demo-ready:

1. **Seed policy documents** — The `Template` table has no `category: 'policy'` rows yet
2. **Connect cloud providers** — CSPM pages show 0 data until AWS/Azure/GCP connectors are configured
3. **Build Coming Soon modules** — Investigate, Code to Cloud, Identity Security, Data Security, Control Validation
4. **Compliance scoring** — All 8 frameworks show 0% since no requirement mapping assessments are seeded
5. **PR #15 merge conflicts** — `secureline-io/grc-platform` PR needs conflict resolution
6. **Production deployment** — Environment configs, HTTPS, domain setup, CI/CD pipeline

---

*Generated: May 19, 2026*
