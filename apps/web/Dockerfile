# ═══════════════════════════════════════════════════════════════
# Secureline GRC — Next.js Production Dockerfile
# Multi-stage build for minimal image size (~200MB)
#
# WORKSPACE-AWARE BUILD (2026-05-02 fix)
# ─────────────────────────────────────
# This is a Turborepo / npm-workspaces monorepo. The previous version
# of this file only copied the ROOT `package.json` + lockfile and ran
# `npm ci` at the root, which failed to install the `@grc/web`
# workspace deps — so `apps/web/node_modules/.bin/next` was never
# created and `next build` died with `sh: next: not found` (exit 127).
#
# This rewrite scopes the install to the `apps/web` workspace, which
# has its own self-contained `package-lock.json` (lockfile name is
# `@grc/web`, no `@grc/*` workspace dependencies). That mirrors the
# proven pattern in `apps/api/Dockerfile`.
#
# Also note: `NODE_ENV=production` is now deferred until AFTER the
# build, so devDependencies (next, eslint, postcss plugins, etc.)
# remain available to `next build`.
# ═══════════════════════════════════════════════════════════════

# ── Stage 1: Install dependencies (workspace-aware) ───────────
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app/apps/web

# Install just the web workspace's deps. The lockfile is
# self-contained — no @grc/* workspace cross-deps to resolve, so we
# do not need the rest of the monorepo here.
COPY apps/web/package.json apps/web/package-lock.json ./

# `--include=dev` is the default when NODE_ENV != production, but
# pin it explicitly so a future Docker buildx env override cannot
# silently strip devDependencies (next-build needs them).
RUN npm ci --no-audit --no-fund --include=dev

# ── Stage 2: Build the Next.js app ────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app/apps/web

COPY --from=deps /app/apps/web/node_modules ./node_modules
COPY apps/web .

# Build args for public env vars (baked into the client bundle).
ARG NEXT_PUBLIC_API_URL=https://api.secureline.in/api/v1
ARG NEXT_PUBLIC_API_BASE_URL=https://api.secureline.in
ARG NEXT_PUBLIC_AUTH_BASE_URL=https://auth.secureline.in
ARG NEXT_PUBLIC_APP_NAME="Secureline GRC"
ARG NEXT_PUBLIC_TENANT_MODE=multi
ARG NEXT_PUBLIC_DEMO_MODE=false

ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
ENV NEXT_PUBLIC_AUTH_BASE_URL=${NEXT_PUBLIC_AUTH_BASE_URL}
ENV NEXT_PUBLIC_APP_NAME=${NEXT_PUBLIC_APP_NAME}
ENV NEXT_PUBLIC_TENANT_MODE=${NEXT_PUBLIC_TENANT_MODE}
ENV NEXT_PUBLIC_DEMO_MODE=${NEXT_PUBLIC_DEMO_MODE}
ENV NEXT_TELEMETRY_DISABLED=1

# IMPORTANT: do NOT set NODE_ENV=production here — `next build`
# needs devDependencies (eslint plugins, types, postcss plugins,
# etc.) to resolve. The runner stage sets NODE_ENV=production after
# the artefacts are copied in.
# Bump the V8 old-space heap to 4 GB — `next build` over this app
# OOMs under the default container heap ("Ineffective mark-compacts
# near heap limit").
RUN NODE_OPTIONS=--max-old-space-size=4096 npm run build

# ── Stage 3: Production runner ────────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Security: run as non-root user.
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Copy the standalone Next.js server artefacts. Because Next.js was
# built from `/app/apps/web` and the workspace had no cross-package
# imports (no outputFileTracingRoot above the workspace root), the
# standalone bundle puts `server.js` at the ROOT of the tracing
# root, alongside its own pruned node_modules and `.next/` server
# bundle. `next/dist/server/...` then chdirs into `__dirname` and
# looks up `public/` and `.next/static` relative to it, so we
# flatten everything onto `/app/`.
COPY --from=builder /app/apps/web/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./.next/static

USER nextjs

EXPOSE 3000

# Health check — `wget` is in the alpine base image.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/ || exit 1

CMD ["node", "server.js"]
