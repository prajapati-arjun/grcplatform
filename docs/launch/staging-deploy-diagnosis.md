# Staging Deploy Diagnosis — 2026-04-28 Failures

> Why staging-deploy CI has been red since 2026-04-28, the root cause,
> and the minimal patch to ship. Updated 2026-05-02 by Claude.

## TL;DR

Staging deploy fails at **`Build & Push Docker Images`** with:

```
@grc/web:build: sh: next: not found
ERROR  @grc/web#build: command (/app/apps/web) /usr/local/bin/npm run build exited (127)
```

The two recent fix commits (`d7c2768`, `c2a9eeb`) addressed Slack
notification flow / workflow validation — they did **not** address this
build error. The Dockerfile bug has been latent since the monorepo
restructure.

## Root cause (from systematic-debugging Phase 1)

`apps/web/Dockerfile` (lines 11-21):

```dockerfile
COPY package.json pnpm-lock.yaml* package-lock.json* yarn.lock* ./
RUN \
  if [ -f pnpm-lock.yaml ]; then ... pnpm install --frozen-lockfile; \
  elif [ -f package-lock.json ]; then npm ci; \
  ...
```

Two separate problems:

1. **Workspace-blind install.** It copies only the *root* `package.json`
   + lockfile, then runs `npm ci` at the root. This is a Turborepo /
   npm-workspaces monorepo. Without `apps/web/package.json` (which
   declares `next` as a dep) and `apps/api/package.json` (which
   declares `nest`) being present at install time, npm cannot install
   workspace packages. Result: `apps/web/node_modules/.bin/next` is
   never created.

2. **`NODE_ENV=production` set before build (line 45).** Even if the
   install succeeded, npm skips `devDependencies` when
   `NODE_ENV=production` is set during install. Some Next.js build
   tooling (eslint, types, postcss plugins, sometimes `next` itself
   depending on `package.json` placement) lives in `devDependencies`.

## Why the 2026-04-28 fix commits did not solve it

- `c2a9eeb fix(ci): make staging Slack gate workflow-valid` — fixed the
  Slack notification step's workflow YAML, not the build
- `d7c2768 fix(ci): unblock staging deploy build and notification flow`
  — confusing commit message; the diff is workflow concurrency tweaks,
  not Dockerfile edits

Verify: `git show d7c2768 --stat` shows only `.github/workflows/*`
files changed, no Dockerfile changes.

## Why local docker-compose works

`docker-compose.local.yml` uses `target: build` against
`apps/api/Dockerfile`, not `apps/web/Dockerfile`. The API Dockerfile is
workspace-aware (it copies the full workspace before installing). The
web Dockerfile was either copy-pasted from a single-app template or
predates the monorepo migration.

## The fix (one Dockerfile rewrite)

Replace `apps/web/Dockerfile` with a workspace-aware multi-stage build.
Sketch:

```dockerfile
# ── Stage 1: deps (workspace-aware install) ───────────────────
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

# Copy all package.jsons + lockfile so npm sees the full workspace
COPY package.json package-lock.json turbo.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/types/package.json packages/types/
COPY packages/utils/package.json packages/utils/
COPY packages/validators/package.json packages/validators/

# Install with devDeps available (next build needs them)
RUN npm ci --include=dev

# ── Stage 2: build ────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/web/node_modules ./apps/web/node_modules
COPY . .

# Build args (unchanged from current Dockerfile)
ARG NEXT_PUBLIC_API_URL=https://api.secureline.in/api/v1
# ... rest of NEXT_PUBLIC_* args ...
ENV NEXT_TELEMETRY_DISABLED=1
# Do NOT set NODE_ENV=production yet — next build needs devDeps

WORKDIR /app/apps/web
RUN npx next build

# ── Stage 3: runner (unchanged) ───────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=builder /app/apps/web/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./.next/static

USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/ || exit 1
CMD ["node", "server.js"]
```

## Verification before shipping

1. `docker build -t grc-web:test -f apps/web/Dockerfile .` from repo root
2. `docker run -p 3000:3000 grc-web:test` → curl localhost:3000 → 200
3. Push to a `staging-deploy-fix` branch and watch staging-deploy.yml
   go green
4. Only after green: merge to main, fast-forward staging deploy

## Why this is NOT pushed yet

The user has explicit standing instruction since 2026-04-28: "host this
code over docker first of all i want this to be run in my mac docker
and analyse the response of the platform then i will commit the code
on production environment". A Dockerfile change touches the prod build
pipeline. Staging is currently broken anyway, but the right move is to
test the Dockerfile fix locally first before pushing.

The change above is left as a documented patch. User decision needed:
go ahead with the fix, or escalate the rewrite (e.g. switch the web
Dockerfile to use turbo's `prune` for a tighter image).

## Related: 3 open Cursor PRs

PRs #12, #13, #14 are not "yellow CI" as previously thought — they are
**draft** PRs and the workflow's draft guard skips all checks for
drafts without the `ci:run` label.

```
gh pr view 14 --json isDraft → "isDraft": true
gh pr view 13 --json isDraft → "isDraft": true
gh pr view 12 --json isDraft → "isDraft": true
```

To merge any of them safely:

1. `gh pr ready 14` (mark ready for review, un-drafts and triggers CI)
2. Wait for CI to go green
3. Merge

Or (if user wants to merge without CI), add the `ci:run` label and let
the full pipeline run while keeping the draft state.

PR #14 is the security fix referenced in `LAUNCH_CHECKLIST.md` line A4
(deactivated-user check on MFA login). It is the highest priority of
the three. Before launch, this MUST be merged. Until merged, MFA login
is exploitable for deactivated users.

## Recommendations (priority order)

1. **Highest priority** — un-draft PR #14, run CI, merge it. Without
   this, the announcement cannot go out (per LAUNCH_CHECKLIST.md line
   A4 "absolute blocker").
2. **High priority** — apply the Dockerfile fix above, push to a
   branch, verify staging green.
3. **Medium priority** — review PRs #12, #13. They are minor UX fixes
   (local-dev login routing, connect-dialog state). They are not
   launch-blockers but should land before the public ProductHunt push
   so QA isn't fighting them on launch day.
4. **Low priority** — bump GitHub Actions Node 20 deprecation
   (FORCE_JAVASCRIPT_ACTIONS_TO_NODE24=true). The runner is
   broadcasting a warning. Not blocking, but cleanup before 2026-09-16
   forced cutover.

---

*Authored 2026-05-02. Hand-off doc — user makes the merge call.*
