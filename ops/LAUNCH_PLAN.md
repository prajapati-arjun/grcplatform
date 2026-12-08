# Secureline GRC — Launch Execution Plan

> **Goal:** go from "demo-ready with mock data" → "paid-pilot-ready on grc.secureline.in + api.secureline.in".
> **Target completion:** 3–5 working days assuming no user-input stalls.
> **Risk posture:** do not break current prod; ship behind feature-flags or on staging first where possible.
> Owner: claude (execution) → you (decisions + external access only).

---

## TL;DR — what I need from you, ONE-TIME, to unblock everything

Paste any of these into chat when you have them (any order, any timing):

| # | What | Why it unblocks |
|---|------|-----------------|
| 1 | **GitHub repo slug** (e.g. `secureline-io/grc-platform`) — private, empty, I'll push | CI/CD, versioned history, disaster recovery |
| 2 | **`vercel login` done locally** (just run `npx vercel@latest login` once in this repo) | Automated frontend deploys + env var updates |
| 3 | **Registrar for `secureline.in`** (GoDaddy? Cloudflare? Namecheap?) + either (a) DNS admin access, or (b) commitment to paste 3–4 CNAME records I'll send you | `api.secureline.in` custom domain, SES DKIM, future subdomains |
| 4 | **Approval**: AWS SES for `@secureline.in` sending (cost: ~$0.10 per 1000 emails — effectively free for us) | Transactional email (login, evidence links, report ready, password reset) |
| 5 | **Approval**: Sentry free tier signup under your email (`imashishmathur@gmail.com` or `ashish.mathur@secureline.in`?) | Production error monitoring; zero cost for <5k errors/mo |
| 6 | **Go-signal for secret rotation** (`go rotate` in chat) — whenever, has ~2-min auth blip | Closes audit loop; rotates compromised-during-dev secrets |

**That's it.** Six items. Everything else — frontend pages, backend endpoints, DNS records, CI/CD workflows, test suites, docs — I do autonomously and report back.

---

## Scope cut (MVP vs. post-MVP)

### ✅ IN — MVP pilot (ship within 5 days)

**Frontend (all real data)**
- Login, dashboard home, Controls, Risks, Evidence, Audits, Compliance, Findings, Reports, My Work, Exceptions, Vendors
- Evidence upload/download (multipart → S3)
- Report generate → PDF (synchronous for MVP, up to 20 pages)
- Multi-tenant (scoped by `tenantId` on JWT)
- RBAC (5 roles: GRC_ADMIN, AUDITOR, CTRL_OWNER, GRC_ADMIN risk-flavor, EXEC_VIEW)

**Backend**
- All 19 modules surfaced in MVP frontend, verified with smoke tests
- JWT auth (access + refresh + edge middleware lockstep)
- SES transactional emails
- S3 evidence storage (pre-signed URLs)
- PDF reports (puppeteer)

**Infrastructure**
- `grc.secureline.in` (Vercel, live)
- `api.secureline.in` (CloudFront → ALB → ECS, new)
- ACM cert, HSTS, CSP, secure cookies
- GitHub Actions CI/CD → auto-deploy on `main` push
- Sentry error tracking (both apps)
- CloudWatch log retention: 30 days
- Automated RDS snapshots: 7-day retention
- Rotated secrets + scoped IAM

### ❌ OUT — deferred to Post-MVP (pilot+1)

| Feature | Why deferred | When |
|---------|-------------|------|
| **Real AWS/Azure/GCP cloud connectors** (live resource sync) | Needs each connector's API auth + webhook fanout + polling scheduler. ~2 weeks. | Post-pilot sprint 1 |
| **CSPM continuous scanning** | Has scaffolding but needs scheduler + detection rules catalog. | Post-pilot sprint 1 |
| **Attack-path graph analysis** | Visualisation complete; graph engine needs compute pipeline. Mock for MVP, engine post-pilot. | Post-pilot sprint 2 |
| **Data-security + identity-security modules** | Need DSPM/ITDR engines — separate workstream. | Post-pilot sprint 2 |
| **Code-to-cloud** | SCA integration needs Snyk/Semgrep wiring. | Post-pilot sprint 2 |
| **Auditor portal** (`/auditor/*`) | Nice-to-have for selling "auditor-as-user"; post-pilot. | Post-pilot sprint 2 |
| **Real-time notifications (WebSocket/SSE)** | Polling works for MVP; SSE is optimization. | Post-pilot sprint 3 |
| **Advanced report builder** (drag-drop, custom templates) | Static templates fine for MVP. | Post-pilot sprint 3 |
| **Investigate / SIEM query page** | Requires OpenSearch + log ingest. | Post-pilot sprint 3 |
| **Control validation automation** | Needs detection rule engine. | Post-pilot sprint 3 |
| **Full test coverage (>80%)** | Critical-path smoke tests only for MVP. | Post-pilot sprint 1 |
| **SOC 2 / ISO 27001 audit evidence** for Secureline itself | Meta — do AFTER customers start paying. | Month 3 |

These pages stay in the frontend but show a polished **"Coming Soon — reach out for beta access"** panel.

---

## Phase sequence (what I'll execute, in order)

### Phase 1 — Frontend wiring (2 days, zero prod risk)
Swap `live-data` imports for existing React Query hooks on 13 mock-only pages + complete 6 partially-wired ones.

Already-wired pages to complete (partial → full): `/`, `/controls`, `/risks`, `/evidence`, `/cloud-security/dashboard`, `/attack-paths` (list)

Mock-only pages to wire fully: `/audits`, `/compliance`, `/findings`, `/reports`, `/my-work`, `/exceptions`, `/vendors`

Mock-only pages to MVP-stub (polished "coming soon" card, hook still present for later): `/control-validation`, `/investigate`, `/code-to-cloud`, `/data-security`, `/identity-security`, `/attack-paths/[id]`, `/auditor/dashboard`, `/auditor/evidence`

### Phase 2 — Backend hardening (1 day, zero prod risk)
- Smoke-test each endpoint the MVP frontend calls (goal: 100% 2xx/401/403, zero 500s)
- Wire evidence upload: NestJS → AWS SDK v3 → S3 `grc-evidence-prod` bucket with pre-signed URLs
- Wire PDF generation: puppeteer-core + @sparticuz/chromium (ECS-compatible, no display server)
- Wire SES transactional email (3 templates: login link, evidence-ready, report-ready, password-reset, invite)

### Phase 3 — Infrastructure (1 day, ~90 min user input)
- Custom domain `api.secureline.in` (ACM + CloudFront alt + CNAME at registrar)
- SES domain verification for `secureline.in` (DKIM + MAIL FROM + SPF)
- S3 bucket `grc-evidence-prod` with bucket policy + CORS
- GitHub repo + CI/CD workflows + branch protection
- Sentry project init + DSN in both apps

### Phase 4 — Production cutover (2 hours, ~5 min user input)
- Rotate 4 app secrets (Secrets Manager + Vercel env)
- Scoped IAM policy attached (AdministratorAccess retained as break-glass for 24h)
- Final smoke tests against `api.secureline.in`
- Sentry error-free verification

### Phase 5 — Launch checklist (30 minutes)
- Brief go-live run book
- Rollback playbook
- First 48-hour monitoring schedule
- Pilot customer onboarding template

---

## Progress reporting

I'll post progress in-chat at these milestones:

1. Phase 1 start ← **happening now**
2. Phase 1 halfway (8/19 pages wired)
3. Phase 1 complete + Phase 2 start
4. Phase 2 complete + Phase 3 blockers surfaced (if any)
5. Phase 3 complete + final cutover plan
6. Launch verification

If I hit a question I can't decide autonomously, I'll stop and ask — ONE question at a time, not 36.

---

## Default decisions (tell me now if any are wrong)

I'll proceed with these defaults. Tell me to change any:

| Decision | My default | Reason |
|----------|-----------|--------|
| Primary tenant for pilot | `Acme Corporation` (existing seed) | Already demo-ready |
| Pilot customer onboarding | Single-tenant to start; multi-tenant code is there but we don't expose self-signup yet | Reduces abuse surface |
| Self-signup | Disabled. Admins invite users by email | Closed beta |
| Password reset flow | Email magic-link via SES (passwordless); traditional password optional via env flag | Faster to ship; more secure |
| MFA | TOTP optional for users, required for GRC_ADMIN role in post-MVP | Don't break pilot velocity |
| File upload size limit | 25 MB per evidence file (Vercel/ALB/CF friendly) | Covers 99% of use cases |
| PDF report max pages | 50 pages (memory-safe on 512MB ECS task) | Enough for pilot-size reports |
| Report async queue | **No** for MVP (synchronous, <30s). Add queue post-MVP if slow. | Avoid Redis/BullMQ setup this week |
| Notifications | In-app + email (no Slack/Teams yet) | Simplest |
| Log retention | CloudWatch 30 days, S3 access logs 90 days | Balance cost vs. investigation |
| Backup retention | RDS: 7 days automated + manual snapshot before every release | Restore-within-a-week |
| Rate limiting | Auth endpoints 5 req/min/IP; general API 120 req/min/token | Reasonable for pilot |
| CSP policy | Strict: `default-src 'self'`; allow Vercel, CloudFront, Sentry | OWASP baseline |
| Session timeout | Access token 15 min, refresh token 7 days | Balance UX + security |
| Tenant branding | None yet (Secureline logo everywhere) | Defer to paid tier |
| Pricing / billing | Not in MVP — manual invoice | Ship product first, commerce later |

---

## What I will NOT do without explicit approval

- Push code to any git remote (need your `go git` with slug)
- Register/purchase any new domain
- Sign up for paid services (Sentry Team, Vercel Pro, Upstash paid, etc.)
- Send any real email (SES verification only)
- Create real production customer tenants (pilot = Acme demo tenant)
- Delete any existing resource
- Rotate RDS master password (needs coordinated window; deferred to Block 2)
- Change AWS root account configuration (you must MFA + delete root keys yourself)

---

## Starting now: Phase 1

Wire `/audits` first (heaviest page, good baseline). Then `/compliance`, `/findings`, `/reports`, `/my-work`, `/exceptions`, `/vendors` in sequence. Commit after every 2 pages with conventional commit messages.
