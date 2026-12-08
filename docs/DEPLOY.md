# Secureline GRC — Production Deployment Guide

## Architecture

```
[Vercel] ──→ Next.js Frontend (apps/web)
     │
     ▼
[Railway] ──→ NestJS API (apps/api)
     │
     ├──→ [Supabase] PostgreSQL
     ├──→ [Upstash] Redis
     └──→ [Supabase Storage / S3] Evidence & Report files
```

---

## ⚡ Current Deployment State (2026-04-20)

### ✅ Completed

| # | Task | Evidence |
|---|------|----------|
| 1 | Supabase PostgreSQL project provisioned | `tqgpfchppwozylcrkmdc` (ap-southeast-2, Postgres 17) |
| 2 | Prisma schema migrated to Supabase | 45 tables, RLS policies applied |
| 3 | Production data seeded | 8 frameworks, 427 requirements, 1 tenant (Acme Corp), 5 users, 12 controls, 6 risks, 3 findings, 5 evidence items, 2 exceptions, 3 vendors, 10 activity logs |
| 4 | Supabase Storage bucket created | Private `grc-evidence` bucket, 100MB limit, 16 MIME types, service_role RLS |
| 5 | Production env files generated | `apps/api/.env.production.local` + `apps/web/.env.production.local` (both git-ignored) |
| 6 | JWT secrets generated | 48-byte Base64, web + api share `JWT_SECRET` (required for edge middleware) |
| 7 | Vercel project relinked | `.vercel/project.json` and `apps/web/.vercel/project.json` → `prj_TBMjxLmvJ4EtRr6nhUOJY7KhP188` (secureline-19) |
| 8 | `vercel.json` fixed for Next.js monorepo | framework: nextjs, buildCommand + outputDirectory + installCommand for workspaces |

### ⏳ Pending — User Action Required

| # | Task | How |
|---|------|-----|
| A | Fill `[DB_PASSWORD]` placeholder in `apps/api/.env.production.local` | Copy from Supabase Dashboard → Project Settings → Database |
| B | Fill `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | Supabase Dashboard → Settings → Storage → S3 Access Keys → Create |
| C | Provision Upstash Redis | `./scripts/provision-upstash.sh` (interactive or `--auto` with `UPSTASH_EMAIL`+`UPSTASH_API_KEY`) |
| D | Deploy API to Railway | `./scripts/deploy-railway.sh` (runs `--check` preflight first to verify placeholders resolved) |
| E | Deploy frontend to Vercel | `./scripts/deploy-vercel.sh` (requires `npx vercel@latest login` once) |
| F | Update cross-service URLs | After both deploys: set `NEXT_PUBLIC_API_URL` on Vercel, `CORS_ORIGINS`+`FRONTEND_URL` on Railway |
| G | Smoke test | Login with `admin@acme-corp.com` / `Acme@Demo2026!` |

### 🔐 Secrets You Need to Gather

Before running the deploy scripts, open these dashboards and copy-paste into `apps/api/.env.production.local`:

```
┌──────────────────────────────────┬──────────────────────────────────────────────┐
│ Value                            │ Source                                       │
├──────────────────────────────────┼──────────────────────────────────────────────┤
│ [DB_PASSWORD]                    │ supabase.com/dashboard → Project Settings    │
│                                  │ → Database → Connection string (click eye)   │
│ AWS_ACCESS_KEY_ID                │ supabase.com/dashboard → Project Settings    │
│ AWS_SECRET_ACCESS_KEY            │ → Storage → S3 Access Keys → New access key  │
│ REDIS_HOST, REDIS_PASSWORD       │ console.upstash.com (or run provision script)│
│ UPSTASH_EMAIL + UPSTASH_API_KEY  │ console.upstash.com → Account → Management   │
│  (optional, enables --auto)      │   API → Create API Key                       │
└──────────────────────────────────┴──────────────────────────────────────────────┘
```

### 🚀 Recommended Deployment Order

```bash
# 0. Fill secrets in apps/api/.env.production.local (DB_PASSWORD, AWS S3 keys)

# 1. Provision Redis + patch env file
./scripts/provision-upstash.sh

# 2. Validate env file (no deploy)
./scripts/deploy-railway.sh --check

# 3. Deploy API
./scripts/deploy-railway.sh
#    → note the Railway URL, e.g. https://secureline-api.up.railway.app

# 4. Update Vercel env with the Railway URL
#    Edit apps/web/.env.production.local:
#      NEXT_PUBLIC_API_URL=https://<railway-url>/api/v1
#    (or pass it via Vercel Dashboard)

# 5. Deploy frontend
./scripts/deploy-vercel.sh

# 6. Update Railway CORS_ORIGINS to include the Vercel domain, then redeploy
```

### 📁 Handoff Scripts Reference

| Script | Purpose | Key flags |
|--------|---------|-----------|
| `scripts/provision-upstash.sh` | Create Upstash Redis DB and patch env file | `--auto` (API-driven), `--interactive` (console-driven) |
| `scripts/deploy-railway.sh` | Push env + deploy NestJS API to Railway | `--check` (validate only), `--env-only` (push vars, no build) |
| `scripts/deploy-vercel.sh` | Push env + deploy Next.js frontend to Vercel | `--env-only` (push vars, no deploy), `--preview` (preview deploy) |

---

## Prerequisites

- [Supabase](https://supabase.com) account (free tier works)
- [Railway](https://railway.app) account (Hobby plan $5/mo or Team)
- [Vercel](https://vercel.com) account (free tier works)
- [Upstash](https://upstash.com) account (free tier: 10k commands/day)
- Node.js 20+, npm 10+

---

## Step 1: Supabase PostgreSQL

1. Create a new project at [supabase.com/dashboard](https://supabase.com/dashboard)
2. Choose a region close to your Railway deployment
3. Note your database password — you'll need it for connection strings
4. Go to **Settings → Database** and copy:
   - **Connection string (Transaction)** → use as `DATABASE_URL` (port 6543, pgbouncer)
   - **Connection string (Session)** → use as `DIRECT_URL` (port 5432, for migrations)

5. Run Prisma migrations against Supabase:

```bash
cd apps/api
DATABASE_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres" \
  npx prisma migrate deploy
```

6. Seed the production database:

```bash
DATABASE_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres" \
  npx prisma db seed
```

---

## Step 2: Upstash Redis

1. Create a new Redis database at [console.upstash.com](https://console.upstash.com)
2. Enable **TLS** (recommended)
3. Copy the connection details:
   - `REDIS_HOST` → Endpoint (e.g., `xxx.upstash.io`)
   - `REDIS_PORT` → `6379`
   - `REDIS_PASSWORD` → Password
   - `REDIS_TLS` → `true`

---

## Step 3: Deploy NestJS API to Railway

### Option A: Railway CLI

```bash
# Install Railway CLI
npm install -g @railway/cli
railway login

# Create new project
railway init

# Link to the apps/api directory
cd apps/api
railway link

# Set environment variables (copy from .env.production.example)
railway variables set NODE_ENV=production
railway variables set DATABASE_URL="postgresql://..."
railway variables set DIRECT_URL="postgresql://..."
railway variables set REDIS_HOST=xxx.upstash.io
railway variables set REDIS_PORT=6379
railway variables set REDIS_PASSWORD=xxx
railway variables set REDIS_TLS=true
railway variables set JWT_SECRET=$(openssl rand -base64 48)
railway variables set JWT_REFRESH_SECRET=$(openssl rand -base64 48)
railway variables set SESSION_SECRET=$(openssl rand -base64 48)
# F3 contract — these two MUST match the web side's JWT_AUDIENCE env var
# and the hardcoded issuer in apps/web/src/middleware.ts, or the edge
# middleware will reject every token and bounce users back to /login.
railway variables set JWT_AUDIENCE=secureline-grc-web
railway variables set JWT_ISSUER=secureline-grc
railway variables set CORS_ORIGINS=https://your-app.vercel.app
railway variables set FRONTEND_URL=https://your-app.vercel.app

# Deploy
railway up
```

### Option B: Railway Dashboard

1. New Project → Deploy from GitHub repo
2. Set root directory to `apps/api`
3. Railway detects the Dockerfile at `infrastructure/docker/Dockerfile.api`
4. Add all environment variables from `apps/api/.env.production.example`
5. Set start command: `npx prisma migrate deploy && node dist/main.js`
6. Deploy

### Verify

```bash
curl https://your-api.up.railway.app/api/v1/health
# Should return: {"status":"ok","database":"ok","timestamp":"...","uptime":...}
```

---

## Step 4: Deploy Next.js Frontend to Vercel

### Option A: Vercel CLI

```bash
npm install -g vercel
vercel login

# From project root
vercel --prod
```

### Option B: Vercel Dashboard

1. Import from GitHub
2. Set **Root Directory** to `apps/web`
3. Framework Preset: **Next.js** (auto-detected)
4. Add environment variables:
   - `NEXT_PUBLIC_API_URL` = `https://your-api.up.railway.app/api/v1`
   - `NEXT_PUBLIC_APP_NAME` = `Secureline GRC`
   - `JWT_SECRET` = **same value as Railway** — the edge middleware verifies
     tokens with the same HS256 secret that the API signs them with.
   - `JWT_AUDIENCE` = `secureline-grc-web` — the middleware hard-errors at
     module-load if this is missing (fail-closed, F3 contract).
5. Deploy

### Custom Domain

```bash
vercel domains add grc.yourdomain.com
```

Then update `CORS_ORIGINS` on Railway to include the new domain.

---

## Step 5: Supabase Storage (Evidence Files)

Supabase Storage is S3-compatible. To use it:

1. Go to Supabase Dashboard → Storage → Create bucket: `grc-evidence`
2. Set bucket to **private**
3. Go to Settings → API → find your S3 credentials:
   - Access Key ID and Secret Access Key under "S3 Access Keys"
4. Set these in Railway:

```bash
railway variables set AWS_S3_ENDPOINT=https://[PROJECT_REF].supabase.co/storage/v1/s3
railway variables set AWS_S3_FORCE_PATH_STYLE=true
railway variables set AWS_ACCESS_KEY_ID=your-s3-access-key
railway variables set AWS_SECRET_ACCESS_KEY=your-s3-secret-key
railway variables set AWS_S3_BUCKET=grc-evidence
```

Alternatively, use AWS S3 directly by setting standard AWS credentials without the endpoint/force-path-style options.

---

## Step 6: Post-Deployment Checklist

- [ ] API health check returns `ok`: `curl $API_URL/health`
- [ ] Frontend loads and shows login page
- [ ] Login works with seeded demo user (`admin@acme-corp.com` / `Acme@Demo2026!`)
- [ ] Dashboard shows real data from Supabase
- [ ] Evidence upload stores files in S3/Supabase Storage
- [ ] Report generation produces downloadable PDF/XLSX
- [ ] Update `CORS_ORIGINS` to include your production domain(s)
- [ ] Generate strong JWT secrets (not the dev defaults)
- [ ] Set `RATE_LIMIT_MAX` to a reasonable production value (e.g., 100)
- [ ] Consider enabling Keycloak SSO for enterprise auth

---

## Local Development

```bash
# Start Docker services (PostgreSQL, Redis, MinIO)
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d

# Install and setup API
cd apps/api
npm install
cp .env.example .env  # Edit with local connection strings
npx prisma generate
npx prisma migrate dev
npx prisma db seed
npm run start:dev

# Install and start frontend
cd apps/web
npm install
echo 'NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1' > .env.local
npm run dev
```

---

## Environment Variable Reference

| Variable | Where | Description |
|---|---|---|
| `DATABASE_URL` | Railway | Supabase connection (pgbouncer, port 6543) |
| `DIRECT_URL` | Railway | Supabase connection (direct, port 5432) |
| `REDIS_HOST` | Railway | Upstash Redis endpoint |
| `REDIS_PASSWORD` | Railway | Upstash Redis password |
| `REDIS_TLS` | Railway | `true` for Upstash |
| `JWT_SECRET` | Railway | Random 48+ char secret |
| `JWT_REFRESH_SECRET` | Railway | Random 48+ char secret |
| `JWT_AUDIENCE` | Railway + Vercel | F3 claim — must match on both sides (`secureline-grc-web`) |
| `JWT_ISSUER` | Railway | F3 claim — must match web middleware's hardcoded issuer (`secureline-grc`) |
| `CORS_ORIGINS` | Railway | Comma-separated allowed origins |
| `AWS_S3_BUCKET` | Railway | S3/Supabase Storage bucket name |
| `AWS_S3_ENDPOINT` | Railway | Supabase Storage S3 endpoint (if using) |
| `NEXT_PUBLIC_API_URL` | Vercel | Full API URL with `/api/v1` suffix |
