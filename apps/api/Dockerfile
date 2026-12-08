# ═══════════════════════════════════════════════════════════════
# Secureline GRC — NestJS API Production Dockerfile
# Multi-stage build for minimal image size (~200MB)
# ═══════════════════════════════════════════════════════════════

# ── Stage 1: Install dependencies ─────────────────────────────
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat python3 make g++ openssl
WORKDIR /app/apps/api

COPY apps/api/package.json apps/api/package-lock.json ./
COPY apps/api/prisma ./prisma
RUN npm ci --no-audit --no-fund

# ── Stage 2: Build the application ───────────────────────────
FROM node:20-alpine AS builder
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app/apps/api

COPY --from=deps /app/apps/api/node_modules ./node_modules
COPY apps/api .

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
# nest build needs >4GB heap on this codebase (53 Prisma models +
# ~28 Nest modules → ts-loader + tsc holds the full type graph in RAM).
ENV NODE_OPTIONS="--max-old-space-size=6144"

RUN npx prisma generate
RUN npm run build

# ── Stage 3: Production runner ────────────────────────────────
FROM node:20-alpine AS runner
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app/apps/api

ENV NODE_ENV=production
ENV PORT=3001

# Security: Run as non-root user
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nestjs

# Copy production dependencies
COPY --from=builder /app/apps/api/node_modules ./node_modules

# Copy built application
COPY --from=builder --chown=nestjs:nodejs /app/apps/api/dist ./dist
COPY --from=builder --chown=nestjs:nodejs /app/apps/api/prisma ./prisma
COPY --from=builder --chown=nestjs:nodejs /app/apps/api/package.json ./package.json

USER nestjs

EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3001/api/health || exit 1

CMD ["node", "dist/main.js"]
