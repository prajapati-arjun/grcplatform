# Environment Variables

This document is the source of truth for environment variables required by
the Secureline GRC platform. It is amended as part of every security fix
that introduces or tightens an environment contract.

For the canonical list with defaults, see:
- `apps/api/.env.example` (backend)
- `apps/web/.env.local.example` (frontend — created per-fix as needed)

## Secret-handling rules

1. **Never commit secrets.** `.env` is in `.gitignore`. `.env.example`
   ships placeholder values only.
2. **Rotate on disclosure.** If any secret ever appears in git history
   (even in a deleted branch), rotate it.
3. **Minimum 32 characters** for every JWT, session, and HMAC secret.
4. **Generate with** `openssl rand -base64 48`.
5. **Boot must fail-fast** if a required secret is missing, too short, or
   equal to a known placeholder. The helper that enforces this lives in
   `apps/api/src/config/configuration.ts` (`requireSecret`).

## Required secrets (API) — B3

The following variables are **required** for the API to boot. There are
no defaults and no fallbacks. Boot hard-errors if any is missing, shorter
than 32 characters, or matches an entry in the PLACEHOLDER_SECRETS
blocklist in `apps/api/src/config/configuration.ts`:

| Name | Purpose | Generate |
|------|---------|----------|
| `JWT_SECRET` | Signs access tokens issued by the API. Minimum 32 chars. | `openssl rand -base64 48` |
| `JWT_REFRESH_SECRET` | Signs refresh tokens. Must be distinct from `JWT_SECRET`. Minimum 32 chars. | `openssl rand -base64 48` |
| `SESSION_SECRET` | Used by session middleware for HMAC. Minimum 32 chars. | `openssl rand -base64 48` |

### Rotation policy (default)

- **Dev**: rotate whenever you pull a new clone or if a teammate's laptop
  is compromised.
- **Staging / production**: rotate quarterly at minimum, and
  *immediately* on any disclosure event. Rotation is straightforward —
  issue a new secret, roll API pods, invalidate active sessions.

### What "placeholder" means

A placeholder is any string in the `PLACEHOLDER_SECRETS` set inside
`apps/api/src/config/configuration.ts`. That set includes:

- Former hardcoded fallbacks (e.g. `change-me-in-production`)
- Example values shipped in `.env.example`
- Trivial defaults (`changeme`, `secret`, `password`)

If you need to add a new placeholder-style example to `.env.example`,
also add it to `PLACEHOLDER_SECRETS` so it cannot be accidentally used
as a real secret.

## Required secrets (web) — F1

The Next.js edge middleware (`apps/web/src/middleware.ts`) verifies
session JWTs using the same secret the API signs them with. Because
Next.js bundles edge middleware at build time, a hardcoded fallback in
this file would be baked into every production artifact.

| Name | Purpose | Generate |
|------|---------|----------|
| `JWT_SECRET` | Verifies access tokens in the edge middleware. Must match `JWT_SECRET` in the API exactly. Minimum 32 chars. | `openssl rand -base64 48` |

The web and API share a single `PLACEHOLDER_SECRETS` contract — when
adding a new placeholder on one side, mirror it on the other. Both
sides' lists are covered by unit tests that assert parity (see
`apps/web/src/lib/edge-jwt.spec.ts` → "blocklist stays in sync with
the API-side placeholders").

## Demo-mode flag-gate (web) — F2

The Next.js API routes under `apps/web/src/app/api/v1/auth/*` serve a
mock auth provider with three fixture users and plaintext passwords
(`admin@secureline.in` / `compliance@secureline.in` /
`auditor@secureline.in`). It exists to support the frontend demo in
local dev and on staging walkthroughs, and **must not run in
production**.

The single kill-switch is `NEXT_PUBLIC_DEMO_MODE`:

| Name | Purpose | Required in production? |
|------|---------|--------------------------|
| `NEXT_PUBLIC_DEMO_MODE` | Set to the exact string `"true"` to enable the mock auth provider. Any other value — or unset — disables it. | **No. Do not define it.** |

When the flag is not `"true"`:

1. All three routes (`/api/v1/auth/login`, `/refresh`, `/me`) return
   HTTP 404 before doing any work.
2. Every exported function in `apps/web/src/lib/auth-config.ts` calls
   `assertDemoMode()` at entry and throws if the flag is off, even if
   a future route accidentally imports the module.
3. No JWT secret is read at module-load — so the web app boots
   cleanly in production without demand for `JWT_REFRESH_SECRET`.

When the flag **is** `"true"`, both `JWT_SECRET` and
`JWT_REFRESH_SECRET` must be set and must satisfy the same strength
rules as the API's (B3) — minimum 32 characters, not in the
`PLACEHOLDER_SECRETS` blocklist. The resolver reuses the blocklist
from `apps/web/src/lib/edge-jwt.ts` so web and API stay consistent.

Unit tests lock this behaviour in:
`apps/web/src/lib/auth-config.spec.ts` (23 tests covering module
loading in both modes, strict `"true"` parsing, every exported
function's gate, secret-strength rules, the JWT_AUDIENCE
requirement, and the happy-path sign → verify round-trip).

## Required JWT audience (web) — F3

The edge middleware (`apps/web/src/middleware.ts`) verifies the
`aud` claim on every access token in addition to the signature and
`iss`. This binds tokens to the web app specifically — a token
minted for a different consumer (the mobile client, an internal
machine token, another deployment of the platform) cannot be
replayed against this web app even if it was signed with the same
shared JWT_SECRET.

| Name | Purpose | Required? |
|------|---------|-----------|
| `JWT_AUDIENCE` | Audience value the edge middleware requires on every token's `aud` claim. Must match the API's `JWT_AUDIENCE` exactly. | **Yes.** Boot hard-errors if missing. |

The resolver `resolveEdgeJwtAudience()` in
`apps/web/src/lib/edge-jwt.ts` is the single source of truth —
both the edge middleware and the demo auth signer import from
there, so signer and verifier cannot drift.

Recommended value: `secureline-grc-web` (or any stable string that
identifies this frontend). Rotate only when introducing a new
audience boundary — rotating the audience value invalidates every
active session.

In addition to the audience check, the edge middleware now enforces
a role-based **route ACL** (`apps/web/src/lib/route-acl.ts`) against
the `role` claim on the access token. Routes that handle
privileged admin surfaces (`/tenants`, `/admin`, `/users`,
`/settings`, `/integrations`) are denied for under-privileged
roles and redirect to `/403`. This is defence in depth — the API
still enforces the same rules server-side. The ACL rule table is
the single source of truth; add a new rule there when a new
privileged route lands.

Unit tests:

- `apps/web/src/lib/route-acl.spec.ts` — covers uncovered paths
  default-allow, admin-only rules, management tier, missing role,
  and segment-aware prefix matching (so `/admin-preview` never
  matches `/admin`).
- `apps/web/src/lib/edge-jwt.spec.ts` — adds four tests on
  `resolveEdgeJwtAudience()` covering verbatim return, missing
  env var, empty string, and whitespace-only.
- `apps/web/src/lib/auth-config.spec.ts` — extended to prove
  `generateTokens` throws when `JWT_AUDIENCE` is unset, and to
  round-trip sign → verify with the audience baked in.

## History

- **B3 (SECURITY)**: Removed hardcoded JWT/refresh/session fallbacks in
  `apps/api/src/config/configuration.ts`. Introduced `requireSecret`
  helper + `PLACEHOLDER_SECRETS` blocklist. Documented here.
- **F1 (SECURITY)**: Removed hardcoded `JWT_SECRET` fallback in
  `apps/web/src/middleware.ts`. Extracted `resolveEdgeJwtSecret()` into
  `apps/web/src/lib/edge-jwt.ts` with the same fail-fast contract as
  the API's `requireSecret`. Added a jest harness to `apps/web`
  (versions pinned to match `apps/api` — jest 29.7.0, ts-jest 29.1.2,
  @types/jest 29.5.12 — so there is no drift between the two suites).
- **F2 (SECURITY)**: Flag-gated the demo auth provider behind
  `NEXT_PUBLIC_DEMO_MODE`. Removed hardcoded JWT/refresh fallbacks
  from `apps/web/src/lib/auth-config.ts`; secrets are now resolved
  lazily using the same PLACEHOLDER_SECRETS blocklist as `edge-jwt`
  (F1). All three `/api/v1/auth/*` routes fast-path 404 when demo
  mode is off. Created `apps/web/.env.local.example`.
- **F3 (SECURITY)**: Added `JWT_AUDIENCE` as a required env var
  for the web app. The edge middleware now verifies `aud` in
  addition to signature + `iss`, and enforces a role-based route
  ACL (`apps/web/src/lib/route-acl.ts`) at the edge against the
  `role` claim carried on the access token. Demo token signer
  now embeds `aud` + `role` + `tid` + `permissions` so the
  middleware can make its decision without an API round-trip.
  The audience resolver (`resolveEdgeJwtAudience`) lives in
  `apps/web/src/lib/edge-jwt.ts` and is shared between signer
  and verifier so they cannot drift.
- **F4 (SECURITY)**: Rewrote the web app's response-header
  contract in `apps/web/next.config.ts`. Removed the deprecated
  `X-XSS-Protection` header (the Chrome-era XSS auditor it
  enabled has been removed from modern browsers and was the
  source of multiple bypass CVEs). Added `Content-Security-Policy`
  with strict defaults (`default-src 'self'`, `frame-ancestors
  'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action
  'self'`, no `'unsafe-eval'`). `connect-src` is built from
  `NEXT_PUBLIC_API_URL` at build time so the CSP does not block
  the API origin when the frontend is deployed separately from
  the API. Added `Strict-Transport-Security: max-age=63072000;
  includeSubDomains` so self-hosted deployments get HSTS without
  relying on the CDN edge. Contract locked by
  `apps/web/src/next-config.spec.ts` (13 tests).
- **B5-scoped (SECURITY)**: Added per-route rate limits on the
  surviving `/auth/*` endpoints
  (`apps/api/src/common/middleware/auth-rate-limit.ts` →
  `buildAuthRateLimiters`). The existing global 500 req/15-min
  cap in `main.ts` stays — these limiters mount on top with
  tighter per-route budgets:

  - `POST /api/v1/auth/refresh` — **30 requests per 15 minutes
    per IP**. Sized for 10+ users behind a shared NAT at peak
    (each user refreshes ~once per access-token TTL, typically
    every 15 min), with headroom for transient on-401 retries.
    Beyond the cap the endpoint returns 429 with
    `{ code: "auth_refresh_rate_limited" }`.
  - `POST /api/v1/auth/logout` — **20 requests per 15 minutes
    per IP**. Logout is a terminal action per session; the
    legitimate peak is the total number of active sessions
    behind a single IP in the window. Beyond the cap the
    endpoint returns 429 with
    `{ code: "auth_logout_rate_limited" }`.

  `/auth/login` is intentionally NOT per-route rate-limited
  here because B6 parked the endpoint behind a 501 Not
  Implemented — the tighter cap will move back when
  B4/Keycloak lights the endpoint up again.

  **Proxy deployments.** The limiters key on `req.ip`. For
  deploys behind a trusted reverse proxy (Vercel, Railway,
  Cloudflare), the Express app must call
  `app.set('trust proxy', ...)` with a conservative hop count
  so `req.ip` reflects the real client address. That is a
  deployment-infrastructure concern tracked by the (pending)
  `docs/DEPLOY-PRODUCTION.md` runbook and intentionally out of
  scope for B5-scoped.

  Tests: `apps/api/src/common/middleware/auth-rate-limit.spec.ts`
  (12 tests covering default constants, allow-up-to-cap / 429-
  past-cap on both routes, stable error codes, standard
  `RateLimit-*` headers, path scoping so `/health` does not
  consume the auth budget, and independence of the refresh and
  logout buckets).

- **F4-nonce phase 1 (SECURITY)**: Introduced a per-request
  nonce primitive (`apps/web/src/lib/csp.ts` —
  `generateNonce`, `resolveApiConnectOrigin`, `buildNoncedCsp`)
  and attached a **Report-Only** nonce CSP on every response the
  edge middleware touches. Report-Only is observability-only:
  the browser POSTs violation reports but does not block, which
  gives operators a burn-in window to confirm every legitimate
  inline script carries the nonce before promoting the policy
  to enforced mode in phase 2.

  The static enforced CSP in `next.config.ts` (F4) still ships
  — the Report-Only header runs alongside it, so nothing
  regresses during burn-in. Both headers are in the response;
  the browser obeys the enforced one and reports on the nonced
  one.

  | Name | Purpose | Required? |
  |------|---------|-----------|
  | `NEXT_PUBLIC_CSP_REPORT_URI` | Endpoint that receives `application/csp-report` POSTs on Report-Only violations. | **Optional.** If unset the header is emitted without a `report-uri` directive (still useful for DevTools console warnings). |

  Recommended value during burn-in: a dedicated endpoint at
  your observability provider (Datadog, Sentry, or a self-
  hosted `/api/csp-report` route). Sample volume is low — the
  browser only reports on violations, and legitimate traffic
  should produce none once the nonce is stamped on every
  inline script in phase 2.

  Unit tests:

  - `apps/web/src/lib/csp.spec.ts` — 25 tests locking in:
    crypto-random nonce (24-char standard base64, unique across
    64 samples), nonce delegation to an injected crypto stub,
    directive shape (`script-src 'self' 'nonce-<N>'
    'strict-dynamic'`, never `'unsafe-inline'`, never
    `'unsafe-eval'`), `connect-src` API-origin handling,
    `report-uri` presence/absence, empty-nonce throw.
  - `apps/web/src/middleware.spec.ts` — 10 integration tests
    proving `x-nonce` + `Content-Security-Policy-Report-Only`
    are attached on every code path (public path, page
    redirect, non-page passthrough, invalid token, ACL deny,
    success passthrough), that the nonce on `script-src`
    matches `x-nonce` on the same response, that each
    invocation produces a distinct nonce, and that
    `report-uri` is appended if and only if
    `NEXT_PUBLIC_CSP_REPORT_URI` is set.
- **I1 (SECURITY)**: Replaced static AWS IAM user keys in all
  three deploy/migrate workflows with GitHub OIDC federation.
  `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` repo secrets
  are no longer used by CI; each workflow assumes a
  least-privilege role via `role-to-assume`. New required repo
  secrets: `AWS_DEPLOY_ROLE_STAGING` and
  `AWS_DEPLOY_ROLE_PRODUCTION` (each should be an IAM role ARN
  whose trust policy restricts `token.actions.githubusercontent.com:sub`
  to this repo + the relevant ref/environment). Contract locked
  by `apps/api/src/github-actions-oidc.spec.ts` (21 tests
  parsing every workflow YAML).
- **B6 (SECURITY)**: Parked the dead email/password auth path.
  `apps/api/src/modules/auth/auth.service.ts`,
  `apps/api/src/modules/users/users.service.ts`, and the
  `JwtStrategy.validate()` DB lookup were all reading/writing
  columns that do not exist on the `User` table (`passwordHash`,
  `isActive`, `deletedAt`, `role`, `tenantId`) through
  `(this.prisma as any).*` casts that hid the mismatch, and the
  user/tenant linkage went through a non-existent `tenantMember`
  Prisma model (real model: `UserTenant`). Every authenticated
  endpoint would therefore crash on the first request with a
  Prisma "unknown field" error.

  Secureline federates identity through Keycloak — there is no
  local password store by design. Until the Keycloak/JWKS
  migration (B4) lands, the affected endpoints return
  `501 Not Implemented` with the stable error codes
  `auth_provider_not_configured` (on `/auth/*`) and
  `user_provisioning_not_configured` (on `/users/*`). The `logout`
  endpoint still works because it only touches Redis.

  `prisma/seed.ts` was also corrected — the `password_hash`,
  `job_title`, and `mfa_enabled` fields it was writing do not
  exist on `User`, so `pnpm db:seed` used to crash on first run.
  The seed now creates users keyed by `external_id` ready to be
  claimed by the IdP later.

  Guard tests: `apps/api/src/auth-dead-code-guard.spec.ts` fails
  the build if any of the removed patterns reappear, and
  `apps/api/src/modules/{auth,users}/*.service.spec.ts` locks in
  the 501 contract. Follow-ups tracked: B4 (Keycloak JWKS for
  the API verifier) and a SCIM provisioning bridge for `/users/*`.
