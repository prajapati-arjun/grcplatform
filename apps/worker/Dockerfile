# ═══════════════════════════════════════════════════════════════
# Secureline GRC — Temporal Worker Production Dockerfile
# Multi-stage build for minimal image size (~150MB)
# ═══════════════════════════════════════════════════════════════

# ── Stage 1: Install dependencies ─────────────────────────────
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat python3 make g++
WORKDIR /app/apps/worker

COPY apps/worker/package.json apps/worker/package-lock.json ./
RUN npm ci --no-audit --no-fund

# ── Stage 2: Build the worker ────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app/apps/worker

COPY --from=deps /app/apps/worker/node_modules ./node_modules
COPY apps/worker .

ENV NODE_ENV=production

RUN npm run build

# ── Stage 3: Production runner ───────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app/apps/worker

ENV NODE_ENV=production

# Security: Run as non-root user
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 worker

# Copy production dependencies
COPY --from=builder /app/apps/worker/node_modules ./node_modules

# Copy built application
COPY --from=builder --chown=worker:nodejs /app/apps/worker/dist ./dist
COPY --from=builder --chown=worker:nodejs /app/apps/worker/package.json ./package.json

USER worker

# Health check: verify process is running
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ps aux | grep "[d]ist/index.js" || exit 1

CMD ["node", "dist/index.js"]
