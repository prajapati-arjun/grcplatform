# Security Fix Pack — Report

**Scope.** Ongoing backlog from the security review, tracked
continuously. Findings closed so far: five API-tier (B1, B2, B3,
B5-scoped, B6), five web-tier (F1, F2, F3, F4, F4-nonce phase 1),
and one CI/CD infrastructure (I1). Each finding is addressed in a
single, scoped commit with a proving test that fails before the
fix and passes after.

**Rules honored.**
- One finding per commit, prefixed `fix(security): <ID> —`.
- Every finding ships a test that was red before the fix and is green
  now. No placeholder or skipped tests.
- No out-of-scope files touched within a commit.
- No dependency bumps except where the fix requires them (F1 pinned
  `jest`, `ts-jest`, and `@types/jest` at exact versions matching the
  API's existing harness — no drift).
- Every new env var is reflected in `.env.example` / `.env.local.example`
  and documented in `docs/ENVIRONMENT.md`.

---

## Finding index

| ID | Severity | Title | Commit | Proving test |
|----|----------|-------|--------|---------------|
| B1 | High     | SQL-injection risk via `$executeRawUnsafe` in tenant-scope setter | `0633b1d` | `apps/api/src/database/prisma.service.spec.ts` |
| B2 | High     | Tenant context leak between concurrent requests | `dd62d58` | `apps/api/src/common/interceptors/tenant-context.interceptor.spec.ts`, `apps/api/src/database/prisma.service.spec.ts` |
| B3 | Critical | Hardcoded JWT / session secret fallbacks in API config | `71131b9` | `apps/api/src/config/configuration.spec.ts` |
| F1 | Critical | Hardcoded JWT fallback baked into Next.js edge middleware bundle | `56570df` | `apps/web/src/lib/edge-jwt.spec.ts` |
| F2 | High     | Demo auth provider (plaintext passwords + bundled fallbacks) live in prod | `d0dd84b` | `apps/web/src/lib/auth-config.spec.ts` |
| F3 | High     | Missing `aud` verification + no edge-level RBAC on privileged routes | `69bf6ba` | `apps/web/src/lib/route-acl.spec.ts`, `apps/web/src/lib/edge-jwt.spec.ts`, `apps/web/src/lib/auth-config.spec.ts` |
| F4 | Medium   | Deprecated `X-XSS-Protection`; no CSP; no HSTS from the app tier | `f811e0e` | `apps/web/src/next-config.spec.ts` |
| I1 | High     | Static AWS IAM user keys in GitHub Actions (long-lived CI creds) | `371125c` | `apps/api/src/github-actions-oidc.spec.ts` |
| B6 | High     | `(prisma as any).tenantMember` + dead email/password auth path (runtime crash on every `/auth/*` and `/users/*` call) | `d27c364` | `apps/api/src/modules/auth/auth.service.spec.ts`, `apps/api/src/modules/users/users.service.spec.ts`, `apps/api/src/auth-dead-code-guard.spec.ts` |
| F4-nonce | Medium | Static CSP cannot nonce `script-src`; without a per-request nonce the App Router ships inline hydration scripts that would only be executable under `'unsafe-inline'` — re-opening the XSS surface CSP is meant to close. Phase 1 adds Report-Only burn-in. | `f0e105e` | `apps/web/src/lib/csp.spec.ts`, `apps/web/src/middleware.spec.ts` |
| B5-scoped | Medium | Global 500 req/15-min cap is satisfied by refresh-token loops; `/auth/refresh` has no per-route ceiling to limit stolen-refresh-token lifetime, and `/auth/logout` has no cap against session-disruption floods. | `a526178` | `apps/api/src/common/middleware/auth-rate-limit.spec.ts` |

---

## B1 — Parameterize `set_current_tenant`

**Commit:** `0633b1d`
**Files:** `apps/api/src/database/prisma.service.ts`, `apps/api/src/database/prisma.service.spec.ts`

**Vulnerability.** `PrismaService.setCurrentTenant()` built a SQL
string with `$executeRawUnsafe` and the tenant ID concatenated in.
Any code path that could influence the tenant ID argument (e.g. a
header parser that forgot to validate) would give the caller full
SQL-injection on the session-variable setter, bypassing the RLS
policy that relies on that variable.

**Fix.** Switched to `$executeRaw` with a tagged template so the
tenant ID travels as a bound parameter. A UUID shape check on the
argument was retained as defence in depth.

**Proving test.**
`apps/api/src/database/prisma.service.spec.ts` — injects a UUID
containing a SQL payload and asserts (a) the prisma client receives
it as a parameter, not an interpolated string, and (b) non-UUID
inputs throw before any query runs.

---

## B2 — Transaction-scoped tenant context via AsyncLocalStorage

**Commit:** `dd62d58`
**Files:** `apps/api/src/common/context/tenant-context.store.ts` (new),
`apps/api/src/common/interceptors/tenant-context.interceptor.ts`,
`apps/api/src/database/prisma.service.ts`,
`apps/api/src/common/interceptors/tenant-context.interceptor.spec.ts` (new),
`apps/api/src/database/prisma.service.spec.ts` (expanded)

**Vulnerability.** The `set_current_tenant` session variable was set
on the shared Prisma connection at request entry, but the connection
is reused across concurrent requests. Two overlapping requests from
different tenants could see each other's `set_current_tenant` value
between the "set" and the actual query — i.e. Request A's query could
run under Request B's tenant, silently bypassing RLS.

**Fix.** Tenant ID lives in an `AsyncLocalStorage`-backed store for
the life of the request. Every tenant-scoped query executes inside a
Prisma transaction that calls `set_current_tenant` as its first
statement — the transaction holds a dedicated connection, so the
setter and the query share the same session and no other request can
observe (or clobber) the value.

**Proving test.**
`tenant-context.interceptor.spec.ts` — concurrent requests with
different tenant IDs assert the store returns the correct value in
each async context. `prisma.service.spec.ts` — asserts every
tenant-scoped query is executed inside a transaction and that the
`set_current_tenant` call is the first statement of that transaction.

---

## B3 — Remove hardcoded JWT / session-secret fallbacks in API config

**Commit:** `71131b9`
**Files:** `apps/api/src/config/configuration.ts`,
`apps/api/src/config/configuration.spec.ts` (new),
`apps/api/.env.example`, `docs/ENVIRONMENT.md`

**Vulnerability.** `configuration.ts` previously read
`process.env.JWT_SECRET || 'change-me-in-production'` (and similar
for `JWT_REFRESH_SECRET`, `SESSION_SECRET`). Any production deploy
that forgot to set the env var booted cleanly and signed tokens with
the attacker-known placeholder — a full authentication bypass.

**Fix.** Introduced a `requireSecret(name)` helper that hard-errors
on boot if the env var is missing, shorter than 32 characters, or
matches a `PLACEHOLDER_SECRETS` blocklist (former fallbacks, values
from `.env.example`, and trivial defaults like `changeme`). All three
secrets now route through this helper, so the API fails fast instead
of silently starting with weak crypto.

**Proving test.**
`configuration.spec.ts` — covers missing env, short env, each
placeholder string, env equal to `JWT_SECRET` for `JWT_REFRESH_SECRET`
(must be distinct), and the happy path.

---

## F1 — Remove hardcoded JWT fallback in Next.js edge middleware

**Commit:** `56570df`
**Files:** `apps/web/src/middleware.ts`,
`apps/web/src/lib/edge-jwt.ts` (new),
`apps/web/src/lib/edge-jwt.spec.ts` (new),
`apps/web/package.json` (pinned `jest@29.7.0`, `ts-jest@29.1.2`,
`@types/jest@29.5.12` to match the API),
`apps/web/tsconfig.jest.json` (new), `docs/ENVIRONMENT.md`

**Vulnerability.** The edge middleware verified access tokens with
`new TextEncoder().encode(process.env.JWT_SECRET || 'change-me-in-production')`.
Next.js bundles edge middleware at build time, so the placeholder was
baked into every production artifact — every session in prod was
verifiable with a string known to the repo.

**Fix.** Extracted `resolveEdgeJwtSecret()` into
`apps/web/src/lib/edge-jwt.ts` with the same fail-fast contract as
the API's `requireSecret`. The blocklist is shared with the API by
the test harness (both sides have a parity test). Stood up a jest
rig in `apps/web` with exact-version pinning so the web suite does
not drift from the API's.

**Proving test.**
`edge-jwt.spec.ts` — asserts missing env, short env, every blocklist
entry, and happy-path return. Parity case also asserts the web
blocklist equals the API blocklist so the two cannot diverge.

---

## F2 — Flag-gate the demo auth provider behind `NEXT_PUBLIC_DEMO_MODE`

**Commit:** `d0dd84b`
**Files:** `apps/web/src/lib/auth-config.ts`,
`apps/web/src/lib/auth-config.spec.ts` (new),
`apps/web/src/app/api/v1/auth/login/route.ts`,
`apps/web/src/app/api/v1/auth/refresh/route.ts`,
`apps/web/src/app/api/v1/auth/me/route.ts`,
`apps/web/.env.local.example` (new), `docs/ENVIRONMENT.md`

**Vulnerability.** `auth-config.ts` held three fixture users with
plaintext passwords and hardcoded JWT/refresh fallbacks
(`dev-secret`, `dev-refresh-secret`). The module was module-loaded
eagerly, so the fallbacks entered every bundle; any request handler
that imported the module in production could issue tokens against
those known strings.

**Fix.** Every exported function in `auth-config.ts` calls
`assertDemoMode()` before doing any work and throws unless
`NEXT_PUBLIC_DEMO_MODE === 'true'` (strict equality — no
case-folding, no whitespace tolerance). Secrets are resolved lazily
through the F1 blocklist, so production never touches them at module
load. All three `/api/v1/auth/*` routes also fast-path 404 when the
flag is off.

**Proving test.**
`auth-config.spec.ts` — 23 tests covering module loading in both
modes, strict `"true"` parsing (`"TRUE"`, `"1"`, `"  true  "` all
disable), every exported function's gate, secret-strength rules, and
the happy-path sign → verify round-trip.

---

## F3 — Verify `aud` claim and enforce role-based route ACL at the edge

**Commit:** `69bf6ba`
**Files:** `apps/web/src/middleware.ts`,
`apps/web/src/lib/edge-jwt.ts` (added `resolveEdgeJwtAudience`),
`apps/web/src/lib/route-acl.ts` (new),
`apps/web/src/lib/auth-config.ts` (demo signer now embeds
`aud`/`role`/`tid`/`permissions`),
`apps/web/src/lib/route-acl.spec.ts` (new),
`apps/web/src/lib/edge-jwt.spec.ts` (extended),
`apps/web/src/lib/auth-config.spec.ts` (extended),
`apps/web/.env.local.example`, `apps/web/.env.production.example`,
`docs/ENVIRONMENT.md`

**Vulnerability.**
1. The edge middleware verified signature + `iss` only. A token
   signed with the shared `JWT_SECRET` but minted for a different
   consumer (the mobile client, an internal machine token, a
   separate deployment) was accepted.
2. No role-based authorization ran at the edge. Privileged
   route shells (`/tenants`, `/admin`, `/users`, `/settings`,
   `/integrations`) were reachable by any authenticated caller
   regardless of role — the API enforced it server-side, but the
   SSR data fetches and route shells ran anyway.

**Fix.**
- `JWT_AUDIENCE` is now a **required** env var on the web tier.
  `resolveEdgeJwtAudience()` hard-errors on boot if it is missing.
- The middleware verifies `aud` on every token in addition to
  signature + `iss`.
- `route-acl.ts` exposes `checkRouteACL(pathname, role)` with a
  declarative rule table and segment-aware prefix matching (so
  `/admin-preview` never matches `/admin`). The middleware runs it
  against the `role` claim on the token and redirects to `/403` on
  deny.
- The demo token signer now embeds `aud` + `role` + `tid` +
  `permissions` so verifier and signer cannot drift.

**Proving test.**
`route-acl.spec.ts` — uncovered paths default-allow, admin-only
rules, management tier, missing role, segment-aware prefix
matching. `edge-jwt.spec.ts` — four tests on
`resolveEdgeJwtAudience()` (verbatim return, missing, empty,
whitespace-only). `auth-config.spec.ts` — extended to prove
`generateTokens` throws when `JWT_AUDIENCE` is unset, and to
round-trip sign → verify with the audience baked in.

---

## F4 — Remove `X-XSS-Protection`, add strict CSP and HSTS

**Commit:** `f811e0e`
**Files:** `apps/web/next.config.ts`,
`apps/web/src/next-config.spec.ts` (new), `docs/ENVIRONMENT.md`

**Vulnerability.**
- `X-XSS-Protection: 1; mode=block` was being shipped on every
  response. Every modern browser has removed the Chrome-era XSS
  auditor it enables, and multiple bypass CVEs have been published
  against the auditor itself. Sending it is net-negative on the
  last Safari / legacy Edge versions that still honour it — MDN +
  OWASP recommend removal.
- No `Content-Security-Policy` was present at all. A reflected-HTML
  injection would have had full license to pull scripts from any
  origin, frame the app inside an attacker page, or exfiltrate to
  arbitrary domains.
- No `Strict-Transport-Security` from the app tier. The hosting CDN
  may or may not add it — self-hosted deploys (Railway, Render,
  bare Docker) had nothing pinning the browser to HTTPS on the
  first-ever request.

**Fix.**
- Removed `X-XSS-Protection` from the catch-all header block.
- Added `Content-Security-Policy` with strict defaults:
  `default-src 'self'`, `frame-ancestors 'none'`, `object-src
  'none'`, `base-uri 'self'`, `form-action 'self'`, and no
  `'unsafe-eval'`. `connect-src` is built from `NEXT_PUBLIC_API_URL`
  at build time so the CSP does not block the API origin when the
  frontend is deployed separately.
- Added `Strict-Transport-Security: max-age=63072000;
  includeSubDomains` (2 years, subdomains included, preload
  intentionally omitted so apex-domain rotation stays reversible).

**Proving test.**
`next-config.spec.ts` — 13 tests. `X-XSS-Protection` must be
absent. CSP must be present with every required directive. HSTS
must be present with `max-age >= ~4 months` and
`includeSubDomains`. Legacy headers (XCTO, XFO, Referrer-Policy,
Permissions-Policy) must remain so the refactor does not silently
drop them.

---

## I1 — Replace static AWS IAM user keys with GitHub OIDC federation

**Commit:** `371125c`
**Files:** `.github/workflows/deploy-staging.yml`,
`.github/workflows/deploy-prod.yml`,
`.github/workflows/db-migrate.yml`,
`apps/api/src/github-actions-oidc.spec.ts` (new),
`docs/ENVIRONMENT.md`

**Vulnerability.** All three deploy/migrate workflows pulled
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` from repo secrets
and passed them to `configure-aws-credentials`. Static IAM user
keys on CI are a high-value target — they do not rotate, they grant
long-lived access, and any leak (log output, forked PR, malicious
dependency in a build step) yields credentials valid until a human
notices and rotates them.

**Fix.**
- Every workflow now declares `permissions: id-token: write,
  contents: read` at the workflow level.
- Every `aws-actions/configure-aws-credentials@v4` step uses
  `role-to-assume: ${{ secrets.AWS_DEPLOY_ROLE_STAGING }}` (or
  `AWS_DEPLOY_ROLE_PRODUCTION`) with a distinct `role-session-name`
  per job for STS audit trails.
- `db-migrate.yml`'s `validate-inputs` job resolves the correct
  role ARN from the environment input and exposes it as a job
  output consumed by `configure-aws-credentials`.
- Opportunistically hardened incidental command-injection risks in
  the Datadog notification step of `deploy-prod.yml` by moving
  `github.event.release.tag_name`, `github.actor`, and
  `validate-release.outputs.version` into env vars and building the
  JSON body with `jq -n --arg`.

**New required repo secrets.** `AWS_DEPLOY_ROLE_STAGING`,
`AWS_DEPLOY_ROLE_PRODUCTION` — each an IAM role ARN whose trust
policy restricts `token.actions.githubusercontent.com:sub` to this
repo plus the relevant ref/environment.

**Retired repo secrets (safe to delete after rollout).**
`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`.

**Proving test.**
`github-actions-oidc.spec.ts` — 21 tests. Parses every workflow
YAML with `js-yaml` and asserts:
1. No reference to `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`
   anywhere in the payload.
2. No `aws-access-key-id` / `aws-secret-access-key` input passed
   to any `configure-aws-credentials` step.
3. Every `configure-aws-credentials` step passes a non-empty
   `role-to-assume`.
4. Every job that uses `configure-aws-credentials` declares
   `permissions: id-token: write` (at job or workflow level) —
   otherwise the OIDC exchange fails at runtime with an opaque
   "no identity token available" error.

An opt-in `STATIC_KEY_EXCEPTIONS` set is defined empty; any future
workflow that legitimately needs a long-lived credential (e.g. a
vendor that does not support STS) must name itself there with a
justification comment on the workflow file.

---

## B6 — Park dead email/password auth path (Keycloak pending)

**Commit:** `d27c364`
**Files:**
- `apps/api/src/modules/auth/auth.service.ts`
- `apps/api/src/modules/users/users.service.ts`
- `apps/api/src/modules/auth/strategies/jwt.strategy.ts`
- `apps/api/prisma/seed.ts`
- `apps/api/src/modules/auth/auth.service.spec.ts` *(new)*
- `apps/api/src/modules/users/users.service.spec.ts` *(new)*
- `apps/api/src/auth-dead-code-guard.spec.ts` *(new)*
- `docs/ENVIRONMENT.md`

**Risk.** Every authenticated request to `/api/v1/auth/*` and
`/api/v1/users/*` crashed at runtime with a Prisma "unknown field"
error. The services cast `this.prisma` to `any` and then read
columns that do not exist on the `User` table (`passwordHash`,
`isActive`, `deletedAt`, `role`, `tenantId`) and called models
that do not exist in the schema (`tenantMember`, `invitation` —
the real model is `UserTenant`). The `as any` suppression hid the
type mismatch at build time, so the break did not appear until
first hit in staging.

Two compounding problems:
1. **Availability.** The auth surface was a single-request
   denial-of-service for anyone who stood the API up against the
   real schema.
2. **Security posture drift.** The `(prisma as any)` escape hatch
   is the same pattern that masks SQL-injection risks elsewhere
   (see B1). Leaving it in the codebase as a normalised idiom
   trains reviewers to scroll past future uses.

`JwtStrategy.validate()` was also doing a `prisma.user.findFirst`
that selected `isActive`, `deletedAt`, `role`, and `tenantId` on
every authenticated request — so even bearer-token-authenticated
calls to endpoints that did not touch `AuthService` or
`UsersService` still crashed at the passport layer.

**Fix.** Secureline federates identity through Keycloak (see
`apps/api/src/modules/auth/keycloak/`). There is no local
password store on this product by design. The correct bridge
until the Keycloak/JWKS wiring lands (tracked as B4) is to
return `501 Not Implemented` with a stable error code so clients
can detect "provider not configured" and fall back to the
demo-mode web path where appropriate.

- `/auth/login`, `/auth/me`, `/auth/refresh`, `/auth/switch-tenant`
  → 501 with `{ code: "auth_provider_not_configured", hint: … }`.
- `/auth/logout` → still 204. The implementation only touches
  Redis (refresh-token blacklist) and does not read any user
  column, so it keeps working across the migration.
- `/users/*` (all methods) → 501 with
  `{ code: "user_provisioning_not_configured", hint: … }`.
- `JwtStrategy.validate()` now returns the JWT payload unchanged
  after the access-token-type check; the DB round-trip is
  removed. Signature verification already ran in passport-jwt
  before `validate()` is called, so the short-term contract is
  safe until B4 swaps in RS256 + JWKS.
- `AuthService`'s `PrismaService`, `JwtService`, and `bcrypt`
  imports were removed — none are needed by the surviving
  Redis-only `logout()` path.

`prisma/seed.ts` was writing `password_hash`, `job_title`, and
`mfa_enabled` onto every demo user — none of those columns
exist on the `User` table, so `pnpm db:seed` used to crash on
the first user insert. Fixed to seed users keyed by
`external_id` so they can be claimed by Keycloak (or any
SCIM-capable IdP) later. The `bcrypt` import and the
`hashPassword` / `DEFAULT_PASSWORD` helpers were removed.

**Proving tests.**
- `auth.service.spec.ts` (10 tests) — every stubbed method
  throws `NotImplementedException` with the stable
  `auth_provider_not_configured` code and a Keycloak-mentioning
  hint; `logout()` still blacklists the refresh token in Redis
  with a positive TTL derived from `jwt.refreshExpiresIn`.
- `users.service.spec.ts` (8 tests) — every method throws
  `NotImplementedException` with the stable
  `user_provisioning_not_configured` code.
- `auth-dead-code-guard.spec.ts` (8 tests) — scans the three
  touched source files with comments stripped and fails the
  build if any of the removed tokens reappear:
  `(this.prisma as any).tenantMember`, `(this.prisma as any).invitation`,
  `passwordHash`, `deletedAt: null`, `isActive: true`, bcrypt
  imports, and `prisma.user.findFirst/findUnique` inside
  `jwt.strategy.ts`.

**Out of scope for this commit.** The Keycloak scaffolding under
`apps/api/src/modules/auth/keycloak/` still contains the same
`(this.prisma as any).tenantMember` pattern, but the module is
only loaded when `KEYCLOAK_ENABLED=true`. The replacement pass
is tracked as the Keycloak integration commit (Phase 2).

---

## B5-scoped — Per-route rate limits on the surviving `/auth/*` endpoints

**Commit:** `a526178`
**Files:**
- `apps/api/src/common/middleware/auth-rate-limit.ts` *(new)*
- `apps/api/src/common/middleware/auth-rate-limit.spec.ts` *(new)*
- `apps/api/src/main.ts`
- `docs/ENVIRONMENT.md`

**Risk.** The only rate cap on the API before this commit was the
bootstrap-level `express-rate-limit` instance in `main.ts` — 500
requests per 15 minutes per IP across every endpoint. That cap is
easy to satisfy from a refresh-token loop:

- `/auth/refresh` is a token-exchange endpoint. An attacker who
  holds a stolen refresh token can keep the session alive
  indefinitely by refreshing at arbitrary frequency. With the
  global cap set high enough to let legitimate traffic through,
  a refresh-abuse loop has ample budget.
- `/auth/logout` blacklists the supplied refresh token in Redis
  WITHOUT verifying its signature (the endpoint writes to a Redis
  key named after the token). Without a per-route cap it can be
  weaponised as a cheap session-disruption primitive against any
  token an attacker guesses, and it is a low-effort way to spike
  Redis writes.

`/auth/login` is intentionally unlimited here because B6 parked it
behind a 501 — a tighter cap will move back when B4/Keycloak lights
the endpoint up again.

**Fix.**
- New `apps/api/src/common/middleware/auth-rate-limit.ts` exports
  `buildAuthRateLimiters()` which returns two `express-rate-limit`
  instances:
  - `refresh` — 30 requests per 15 min per IP, message body carries
    the stable code `auth_refresh_rate_limited`.
  - `logout` — 20 requests per 15 min per IP, message body carries
    the stable code `auth_logout_rate_limited`.
- `main.ts` mounts the limiters with `app.use('/api/v1/auth/refresh',
  limiters.refresh)` and `app.use('/api/v1/auth/logout',
  limiters.logout)`, positioned AFTER the global 500/15-min cap so
  the tighter per-route budgets stack on top.
- Both limiters emit `standardHeaders: true` — clients see
  `RateLimit-Limit` / `RateLimit-Remaining` / `RateLimit-Reset`
  and can back off gracefully. Legacy `X-RateLimit-*` headers are
  disabled.

**Keying caveat.** `express-rate-limit` keys on `req.ip`. Direct-
to-node deploys behave as expected; deploys behind a trusted
reverse proxy need `app.set('trust proxy', N)` with a conservative
hop count so `req.ip` reflects the real client address. That is a
deployment-infrastructure concern tracked in the (pending)
`docs/DEPLOY-PRODUCTION.md` runbook, out of scope for this commit.

**No dependency bump.** The rule "no dependency bumps except where
the fix requires them" is honoured — the project already depends on
`express-rate-limit@^7.2.0` for the global limiter, so this commit
reuses it rather than pulling `@nestjs/throttler`.

**Proving tests.**
`auth-rate-limit.spec.ts` (12 tests) — spins up a minimal Express
app via `supertest` (already bundled for NestJS e2e tests), mounts
the limiters exactly the way `main.ts` does, and drives bursts
through each route:

1. Default constants — `AUTH_RATE_LIMIT_WINDOW_MS` is 15 min,
   `AUTH_REFRESH_MAX` is 30, `AUTH_LOGOUT_MAX` is 20 (blocklist-
   of-one to catch an unreviewed loosening of the cap).
2. Refresh — burst up to the cap returns 200; the first request
   past the cap returns 429 with
   `{ code: "auth_refresh_rate_limited" }` and emits
   `RateLimit-Limit` / `RateLimit-Remaining` headers.
3. Logout — same shape with `{ code: "auth_logout_rate_limited" }`.
4. Scoping — traffic to `/api/v1/health` (not rate-limited) does
   NOT consume the auth budget even after 10 hits, proving the
   path mount scopes correctly.
5. Bucket independence — burning the refresh budget does not
   starve the logout budget (each route has its own counter).

---

## F4-nonce phase 1 — Report-Only nonce CSP via middleware

**Commit:** `f0e105e`
**Files:**
- `apps/web/src/lib/csp.ts` *(new)*
- `apps/web/src/lib/csp.spec.ts` *(new)*
- `apps/web/src/middleware.ts`
- `apps/web/src/middleware.spec.ts` *(new)*
- `apps/web/.env.local.example`
- `docs/ENVIRONMENT.md`

**Risk.** The F4 baseline ships a **static** CSP — identical
bytes for every response — which is incompatible with a
per-request nonce on `script-src`. Without a nonce, Next.js's
App Router can only ship hydration scripts through
`'unsafe-inline'` (which the F4 policy does NOT grant) or by
relying on browser leniency that has been tightened in every
Chrome release since v85. The practical effect today is that
the `script-src 'self'` directive in F4 is permissive in
practice (because the Next bootstrap lives on the same origin),
but it has **no defence-in-depth against a reflected-HTML
injection** — any attacker who lands content on the page can
inline a `<script>` that the browser will execute.

Locking `script-src` down to `'self' 'nonce-<N>' 'strict-dynamic'`
is the modern answer: the browser executes a script only if it
carries the exact per-request nonce, and `'strict-dynamic'` then
lets nonced scripts chain-load their own dependencies
(webpack's runtime bundle fetches, React Server Component
payloads, etc.) without requiring every origin to be whitelisted.

The rollout is split into two phases:

- **Phase 1 (this commit).** Add the nonce primitive, emit
  a `Content-Security-Policy-Report-Only` header on every
  response (so the browser *reports* violations without
  blocking), and keep the static enforced CSP from F4. Any
  surface that forgot to stamp the nonce surfaces immediately
  in the violation report, not in a broken page. Low-risk
  burn-in.
- **Phase 2 (follow-up commit).** Read `x-nonce` from the
  middleware-set response header in `app/layout.tsx`, stamp
  it on every `<script>` and `next/script` element, and flip
  the header from Report-Only to enforced. The F4 static
  header stays in place as a fallback.

**Fix (phase 1).**
- New `apps/web/src/lib/csp.ts` holds three pure functions:
  - `generateNonce()` — 16 random bytes from the Web Crypto
    API (available in the edge runtime and Node 18+),
    encoded as standard base64 (CSP spec requires the standard
    alphabet — NOT base64url). Never falls back to
    `Math.random()`; throws if crypto is unavailable.
  - `resolveApiConnectOrigin(apiUrl)` — extracts the absolute
    origin `${protocol}//${host}` from `NEXT_PUBLIC_API_URL` so
    the policy's `connect-src` permits XHR/fetch to the API when
    the two apps are deployed to different origins. Mirrors the
    F4 same-origin fallback when the URL is relative.
  - `buildNoncedCsp({ nonce, apiOrigin, reportUri })` — emits
    the directive string. Every directive from the F4 baseline
    is preserved byte-for-byte with the single difference that
    `script-src` now carries `'nonce-<N>' 'strict-dynamic'`
    alongside `'self'`. Appends `report-uri <url>` iff the
    endpoint is configured.
- The module intentionally does not import `next/server` so
  `csp.spec.ts` can run under jest/Node without pulling in
  the edge runtime.
- `apps/web/src/middleware.ts` gains an `attachCspReportOnly()`
  helper that runs on every `NextResponse` the middleware
  returns (public-path passthrough, redirect-to-login,
  redirect-after-invalid-token, redirect-to-403, success
  passthrough). The helper sets:
  - `x-nonce: <nonce>` — phase 2 will read this in the layout.
  - `Content-Security-Policy-Report-Only: <policy>` — the
    browser parses it, reports violations to
    `NEXT_PUBLIC_CSP_REPORT_URI` if set, and does NOT block.

**New optional env var.** `NEXT_PUBLIC_CSP_REPORT_URI` — HTTPS
endpoint that receives `application/csp-report` POSTs during
the burn-in window. Leave unset to get DevTools-console
reporting only; recommended value during phase 1 is a
dedicated endpoint on your observability provider.

**Proving tests.**
- `apps/web/src/lib/csp.spec.ts` (25 tests) — crypto-random
  nonce (24-char standard base64, unique across 64 samples,
  16-byte payload constant), nonce delegation to an injected
  crypto stub, base64-alphabet invariant, directive shape
  (`script-src` has `'nonce-<N>'` + `'strict-dynamic'`, never
  `'unsafe-inline'`, never `'unsafe-eval'`), `connect-src` API-
  origin handling for HTTPS/port/relative/unset/unparseable
  inputs, `report-uri` presence/absence, empty-nonce throw,
  and preservation of every F4 directive (`default-src
  'self'`, `frame-ancestors 'none'`, `object-src 'none'`,
  `base-uri 'self'`, `form-action 'self'`).
- `apps/web/src/middleware.spec.ts` (10 tests) — integration
  tests that invoke the exported `middleware()` through each
  code path (public path, `/api/` passthrough, page-redirect,
  non-page passthrough, invalid-token redirect, ACL-deny
  redirect, success passthrough) and assert every response
  carries both `x-nonce` and
  `Content-Security-Policy-Report-Only`, that the nonce on
  `script-src` matches `x-nonce` on the same response, that
  the enforced `Content-Security-Policy` header is NOT set
  yet, that 16 consecutive invocations produce 16 distinct
  nonces, and that `report-uri` is appended iff
  `NEXT_PUBLIC_CSP_REPORT_URI` is configured.

**Follow-up tracked.** Phase 2 commit will:
1. Update `app/layout.tsx` to read `x-nonce` from the incoming
   `headers()` chain and pass it to every `<script>` / `next/script`
   element.
2. Flip the middleware from `Content-Security-Policy-Report-Only`
   to `Content-Security-Policy` once reports have been green for
   at least one full deploy cycle.
3. Retire the `script-src` allowance in the F4 static header so
   there is a single source of truth.

---

## Environment variables introduced by this pack

| Variable | Tier | Introduced in | Required? |
|----------|------|----------------|-----------|
| `JWT_SECRET` (strength contract) | API | B3 | **Yes**, boot fails fast |
| `JWT_REFRESH_SECRET` | API | B3 | **Yes**, must be distinct from `JWT_SECRET` |
| `SESSION_SECRET` | API | B3 | **Yes** |
| `JWT_SECRET` (web) | Web | F1 | **Yes**, must match API |
| `NEXT_PUBLIC_DEMO_MODE` | Web | F2 | **No** — set to `"true"` only in dev/staging demo |
| `JWT_AUDIENCE` | Web + API | F3 | **Yes**, must match on both sides |
| `AWS_DEPLOY_ROLE_STAGING` (repo secret) | CI | I1 | **Yes** |
| `AWS_DEPLOY_ROLE_PRODUCTION` (repo secret) | CI | I1 | **Yes** |
| `NEXT_PUBLIC_CSP_REPORT_URI` | Web | F4-nonce phase 1 | **No** — optional; enables browser-reported CSP violation POSTs during Report-Only burn-in |

All variables are documented with rationale, generation command
(`openssl rand -base64 48` for secrets), and rotation policy in
`docs/ENVIRONMENT.md`.

---

## Verification

- Every commit above was produced with the repo's hooks enabled.
  No `--no-verify` was used on any commit.
- `apps/api` jest suite: green, **87 tests** including the new B1 /
  B2 / B3 / B5-scoped / B6 / I1 cases.
- `apps/web` jest suite: green, **106 tests** covering F1 / F2 / F3 /
  F4 / F4-nonce phase 1 cases.
- `pnpm typecheck` on the files touched by each commit reports clean
  (pre-existing typecheck noise in unrelated frontend files is noted
  and out of scope for this pack).
- No dependency was bumped except the F1 harness pinning, which
  matches the API's existing versions exactly.

---

## Open backlog

- **B4** — Retire HS256 on the API verifier and point it at
  Keycloak's JWKS endpoint so RS256 + key rotation work out of
  the box. Unblocks the "unpark" of the `/auth/*` and `/users/*`
  surfaces parked in B6.
- **B5-scoped** — *Closed this pack.* Per-route 429 caps on
  `/auth/refresh` (30/15min/IP) and `/auth/logout` (20/15min/IP).
  The tighter `/auth/login` cap is deferred until B4/Keycloak
  lights the endpoint back up.
- **F4-nonce phase 2** — Flip the middleware from Report-Only to
  enforced once burn-in is green, and have `app/layout.tsx` read
  `x-nonce` from the response-header chain and stamp it on every
  `<script>` / `next/script` element. F4-nonce phase 1 (this pack)
  shipped the nonce primitive and Report-Only emission.
- **Keycloak integration** — Multi-commit effort. Ships a real
  realm, the strategy glue, the controller endpoints, and a SCIM
  groundwork commit for user provisioning (unblocks the
  `/users/*` unpark).
- **Rotation runbook** for the new secrets — captured in
  `docs/ENVIRONMENT.md` as policy, but no scripted rotator yet.
- **HSTS preload submission** is deferred: the header is emitted
  without `preload`, so submitting to `hstspreload.org` remains a
  conscious opt-in.
- **Mobile client contract** for the `JWT_AUDIENCE` split — once
  the mobile app ships, it should use a distinct audience value
  and the API's verifier should accept the set `{ web, mobile }`.

---

**Report last updated:** 2026-04-19
**Author:** Ashish Mathur <ashish.mathur@secureline.in>

*Changelog*
- 2026-04-18: Initial security pack (B1, B2, B3, F1, F2, F3, F4, I1).
- 2026-04-19: Added B6 (park dead email/password auth path).
- 2026-04-19: Added F4-nonce phase 1 (Report-Only nonce CSP via middleware).
- 2026-04-19: Added B5-scoped (per-route rate limits on `/auth/refresh` + `/auth/logout`).
