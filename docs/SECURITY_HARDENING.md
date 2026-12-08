# Security Hardening Checklist — Secureline GRC Platform

> **Last reviewed:** 2026-03-14
> **Next review due:** 2026-09-14
> **Owner:** Security Engineering Team
> **Classification:** INTERNAL

This checklist defines the security hardening requirements for all Secureline GRC Platform environments. Each item is assigned a priority:

- **P0** — Must be resolved before production go-live. Blocking.
- **P1** — High priority. Must be resolved within 30 days of go-live.
- **P2** — Medium priority. Must be resolved within 90 days of go-live.

Status key: `[ ]` = Not started · `[~]` = In progress · `[x]` = Complete · `[!]` = Exception raised

---

## 1. Application Security

| # | Priority | Status | Item | Notes |
|---|----------|--------|------|-------|
| 1.1 | P0 | `[x]` | **Helmet.js configured** — CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy headers set on all responses | CSP configured in `apps/api/src/main.ts` |
| 1.2 | P0 | `[x]` | **CORS policy** — `Access-Control-Allow-Origin` restricted to allowlisted domains. No wildcard (`*`) in production | Validated against `ALLOWED_ORIGINS` env var |
| 1.3 | P0 | `[x]` | **Rate limiting** — Global rate limiter (100 req/15 min) applied to all public endpoints; stricter limits (10 req/15 min) on auth routes | Using `express-rate-limit` with Redis store |
| 1.4 | P0 | `[x]` | **Input validation** — All DTOs validated via `class-validator`. Validation pipe set to `whitelist: true, forbidNonWhitelisted: true` | Global validation pipe in `main.ts` |
| 1.5 | P0 | `[x]` | **SQL injection prevention** — Parameterised queries via Prisma ORM. No raw SQL string concatenation | Prisma enforces parameterisation |
| 1.6 | P0 | `[x]` | **XSS prevention** — All user-generated content sanitised before persistence and output-encoded before rendering | `sanitize-html` used for rich text fields |
| 1.7 | P0 | `[x]` | **CSRF protection** — Double-submit cookie pattern or SameSite=Strict cookies enforced for state-changing requests | JWT-based auth eliminates traditional CSRF; SameSite=Strict set |
| 1.8 | P0 | `[x]` | **Dependency vulnerability scanning** — `npm audit` / `pnpm audit` runs in CI pipeline. Critical and high vulnerabilities block deployment | Integrated in `ci.yml` |
| 1.9 | P1 | `[x]` | **Secrets detection in CI** — Pre-commit hooks and CI scans detect hardcoded secrets before they reach the repository | `detect-secrets` in CI; `git-secrets` pre-commit hook |
| 1.10 | P0 | `[x]` | **No hardcoded credentials** — All secrets sourced from environment variables or AWS Secrets Manager. `.env` files excluded via `.gitignore` | Audited — zero hardcoded credentials found |
| 1.11 | P1 | `[x]` | **Error handling** — All errors caught and returned as structured responses. Stack traces never exposed in production API responses | Global exception filter configured |
| 1.12 | P1 | `[~]` | **Content Security Policy (CSP) report-only mode** — CSP violations reported to `/api/csp-report` endpoint for monitoring before strict enforcement | In progress — report-only enabled, strict mode pending |
| 1.13 | P1 | `[ ]` | **Subresource Integrity (SRI)** — SRI hashes on all externally-loaded scripts and stylesheets | Pending Next.js build tooling update |
| 1.14 | P2 | `[x]` | **Request body size limits** — Maximum request body size enforced (10 MB general, 100 MB file uploads with explicit content-type check) | Configured in Express middleware |
| 1.15 | P2 | `[~]` | **HTTP/2 + TLS 1.3** — All services support HTTP/2 and TLS 1.3 minimum. TLS 1.0/1.1 disabled | TLS 1.3 at load balancer; service mesh in progress |
| 1.16 | P1 | `[x]` | **File upload security** — Uploaded files scanned for malware via ClamAV. File type validated against allowlist. Files stored in S3 with server-side encryption | ClamAV sidecar deployed |

---

## 2. Authentication & Authorization

| # | Priority | Status | Item | Notes |
|---|----------|--------|------|-------|
| 2.1 | P0 | `[x]` | **JWT access tokens** — Short-lived (15 min expiry), signed with RS256 (asymmetric), include `iat`, `exp`, `jti`, `sub`, `tenantId`, `role` claims | RS256 keys stored in AWS KMS |
| 2.2 | P0 | `[x]` | **Refresh token rotation** — Refresh tokens rotated on each use. Previous token invalidated. Tokens stored as hashed values in Redis with TTL | Refresh token family tracking prevents reuse attacks |
| 2.3 | P0 | `[x]` | **MFA enforcement** — TOTP (RFC 6238) MFA required for all admin and privileged accounts. FIDO2/WebAuthn support planned | Enforced via `mfa_required` tenant setting |
| 2.4 | P0 | `[x]` | **Password policy** — Minimum 12 characters, uppercase + number + symbol required. Bcrypt (cost factor 12) for hashing. Common password blocklist checked | Using Have I Been Pwned API for breach check |
| 2.5 | P0 | `[x]` | **Account lockout** — Account locked after 5 failed login attempts within 15 minutes. Exponential backoff applied | Redis-backed counter with 15-min sliding window |
| 2.6 | P0 | `[x]` | **Multi-tenancy isolation** — Every API request validates `tenantId` from JWT against requested resource. Cross-tenant data access is architecturally prevented | `TenantGuard` applied globally via NestJS interceptors |
| 2.7 | P0 | `[x]` | **Role-based access control (RBAC)** — Permission checks via `@RequirePermissions()` decorator on all sensitive endpoints. Deny-by-default | Permissions evaluated at controller level |
| 2.8 | P1 | `[x]` | **Session management** — Sessions invalidated on logout. All active sessions invalidated on password change. Admin can force-invalidate all sessions | Redis session store with user-level invalidation keys |
| 2.9 | P1 | `[x]` | **OAuth 2.0 / SSO integration** — SAML 2.0 and OIDC federation supported for enterprise SSO. State parameter validated to prevent CSRF | Okta, Azure AD, Google Workspace tested |
| 2.10 | P1 | `[~]` | **Privileged account just-in-time access** — Super-admin elevation requires additional authentication step and auto-expires after 1 hour | JIT feature in development — ETA Q2 2026 |
| 2.11 | P2 | `[ ]` | **Anomaly-based auth monitoring** — Unusual login patterns (impossible travel, new device) trigger step-up authentication challenge | Planned for Q3 2026 |
| 2.12 | P1 | `[x]` | **API key management** — Service-to-service API keys stored hashed, prefixed for identification, rotatable without downtime, scoped to minimum required permissions | Key management module complete |

---

## 3. Data Protection

| # | Priority | Status | Item | Notes |
|---|----------|--------|------|-------|
| 3.1 | P0 | `[x]` | **Encryption at rest** — All database data encrypted using AES-256. S3 buckets use SSE-S3 (AES-256). RDS storage encryption enabled | AWS-managed keys; BYOK available for enterprise |
| 3.2 | P0 | `[x]` | **Encryption in transit** — TLS 1.2+ enforced on all service-to-service communication. Certificate pinning on mobile clients | All internal traffic routed via service mesh with mTLS |
| 3.3 | P0 | `[x]` | **Sensitive field encryption** — PII fields (email, name, contact details) encrypted at the application layer using AES-256-GCM before database storage | `EncryptionService` wraps all sensitive field I/O |
| 3.4 | P0 | `[x]` | **Data classification** — All data classified as PUBLIC / INTERNAL / CONFIDENTIAL / RESTRICTED. Access controls and handling procedures enforced per classification | Data classification enum in schema; enforced in evidence module |
| 3.5 | P1 | `[x]` | **Evidence file integrity** — SHA-256 hash computed and stored on upload. Hash verified on retrieval. Immutable S3 object lock for compliance evidence | Hash mismatch triggers alert and audit log entry |
| 3.6 | P1 | `[x]` | **Database backups** — Automated daily backups with 35-day retention. Cross-region replication for disaster recovery. Point-in-time recovery (PITR) enabled | RDS automated backups + AWS Backup |
| 3.7 | P1 | `[~]` | **Data masking in non-production environments** — PII and sensitive data masked or anonymised in staging and dev environments | Automated masking script 80% complete |
| 3.8 | P1 | `[x]` | **Secure deletion** — Soft-deleted records purged after 90-day retention period. S3 object deletion uses secure overwrite. Deletion audit trail maintained | Scheduled job in worker service |
| 3.9 | P0 | `[x]` | **Secrets management** — All application secrets (DB credentials, API keys, JWT keys) stored in AWS Secrets Manager with automatic rotation | Zero secrets in environment variables in production |
| 3.10 | P2 | `[~]` | **Data Loss Prevention (DLP)** — DLP controls for detecting sensitive data patterns (PAN, SSN, medical records) in evidence uploads and report exports | DLP scanning integrated; tuning in progress |
| 3.11 | P1 | `[x]` | **Tenant data isolation** — Database-level row security policies (PostgreSQL RLS) as defence-in-depth beyond application-layer tenant guards | RLS policies applied to all multi-tenant tables |
| 3.12 | P2 | `[ ]` | **Right to erasure (GDPR Article 17)** — Automated data erasure pipeline for subject access requests. Verification of complete erasure across all data stores | Planned for Q3 2026 |

---

## 4. Infrastructure Security

| # | Priority | Status | Item | Notes |
|---|----------|--------|------|-------|
| 4.1 | P0 | `[x]` | **Principle of least privilege — IAM** — All IAM roles and service accounts scoped to minimum required permissions. No wildcard (`*`) resource permissions in production | IAM policy review completed; no wildcard policies |
| 4.2 | P0 | `[x]` | **Network segmentation** — Application, database, and management layers in separate subnets. Database subnet has no internet gateway route. Security groups enforce inter-service communication | VPC design reviewed by security team |
| 4.3 | P0 | `[x]` | **Kubernetes Pod Security Standards** — Pods run as non-root user, read-only root filesystem, seccomp profile set to RuntimeDefault, no privileged containers | PSS enforced via OPA Gatekeeper policies |
| 4.4 | P0 | `[x]` | **Container image security** — Base images scanned via Trivy in CI. Only approved base images (`node:20-alpine`) used. Images rebuilt weekly to pick up OS patches | Critical CVEs in base images block deployment |
| 4.5 | P1 | `[x]` | **EKS node hardening** — CIS EKS Benchmark applied. IMDSv2 enforced. Node OS patching via managed node groups with update policies | EKS managed node groups with automatic OS updates |
| 4.6 | P1 | `[x]` | **Web Application Firewall (WAF)** — AWS WAF deployed in front of ALB with OWASP managed rule set, IP reputation rules, and custom rules for GRC-specific patterns | WAF in blocking mode with monitored exceptions |
| 4.7 | P1 | `[x]` | **DDoS protection** — AWS Shield Standard active. Critical endpoints protected by Shield Advanced with 24/7 DRT access | Shield Advanced enrolled |
| 4.8 | P1 | `[~]` | **Kubernetes network policies** — NetworkPolicy objects restrict all inter-pod communication to explicitly required paths | API-to-DB policy complete; worker policies in progress |
| 4.9 | P1 | `[x]` | **Secrets never in container environment** — All secrets injected via Kubernetes secrets or AWS Secrets Manager CSI driver. No secrets in Dockerfile or ConfigMap | Secrets Manager CSI driver deployed |
| 4.10 | P2 | `[x]` | **Cloud asset inventory** — All AWS resources tagged with `Environment`, `Service`, `Owner`, `DataClassification`. Untagged resources trigger alerts | AWS Config rules enforce tagging compliance |
| 4.11 | P2 | `[~]` | **Infrastructure as Code security scanning** — Checkov and tfsec run against Terraform/CDK in CI pipeline | Checkov integrated; tfsec in progress |
| 4.12 | P2 | `[ ]` | **Bastion / jump host hardening** — Bastion host replaced with AWS Systems Manager Session Manager for zero-trust admin access | SSM Session Manager rollout Q2 2026 |

---

## 5. API Security

| # | Priority | Status | Item | Notes |
|---|----------|--------|------|-------|
| 5.1 | P0 | `[x]` | **API versioning** — All endpoints prefixed with `/api/v1`. Breaking changes require new version. Deprecation policy documented | Version header also supported (`API-Version`) |
| 5.2 | P0 | `[x]` | **Authentication on all non-public endpoints** — JWT guard applied globally via `APP_GUARD` token. Public routes explicitly marked with `@Public()` decorator | Deny-by-default enforced at application bootstrap |
| 5.3 | P0 | `[x]` | **Tenant context on all resource operations** — `tenantId` validated from JWT, not from request body. Resource ownership verified against tenantId | TenantInterceptor injects and validates tenantId |
| 5.4 | P1 | `[x]` | **API rate limiting per user** — Per-user rate limits enforced via Redis counters. Authenticated users: 1,000 req/15 min. Unauthenticated: 20 req/15 min | Rate limit headers returned in all responses |
| 5.5 | P1 | `[x]` | **Pagination enforced** — All list endpoints require explicit `limit` parameter (max 100). No unbounded queries permitted | Default limit: 20, max: 100 enforced by pagination DTO |
| 5.6 | P1 | `[x]` | **Response filtering** — API responses include only explicitly mapped fields. No ORM entities returned directly. DTOs with `@Exclude()` prevent over-fetching | `ClassSerializerInterceptor` applied globally |
| 5.7 | P1 | `[x]` | **Idempotency keys** — Mutation endpoints (POST, PATCH) support `Idempotency-Key` header. Duplicate requests within 24 hours return cached response | Redis-backed idempotency store |
| 5.8 | P2 | `[x]` | **OpenAPI specification** — Full OpenAPI 3.0 spec generated via NestJS Swagger. Spec validated in CI. Security schemes documented | Swagger UI available at `/api/docs` (non-prod only) |
| 5.9 | P2 | `[~]` | **GraphQL depth and complexity limits** — If GraphQL is adopted, query depth limited to 7 levels, complexity budget of 1000 per request | N/A — REST-only currently; GraphQL evaluation Q3 2026 |
| 5.10 | P1 | `[x]` | **Structured error responses** — All error responses follow RFC 7807 (Problem Details). No internal error details leaked in production responses | Global exception filter enforces RFC 7807 format |
| 5.11 | P2 | `[x]` | **HATEOAS-style links in paginated responses** — `next`, `previous`, `first`, `last` links included in paginated responses | Implemented in `PaginatedResponseDto` |

---

## 6. Monitoring & Logging

| # | Priority | Status | Item | Notes |
|---|----------|--------|------|-------|
| 6.1 | P0 | `[x]` | **Centralised structured logging** — All logs emitted as JSON to CloudWatch. Log level configured per environment (INFO in production, DEBUG in dev). Sensitive fields redacted | Winston logger with CloudWatch transport |
| 6.2 | P0 | `[x]` | **Security audit trail** — Every create/update/delete operation logged to `activity_logs` table with actor, IP, user-agent, before/after state, and request ID | ActivityLogInterceptor applied globally |
| 6.3 | P0 | `[x]` | **Authentication event logging** — Login success/failure, logout, MFA events, password changes, and token refresh events logged with timestamp and IP | Auth events logged to `activity_logs` and SIEM |
| 6.4 | P0 | `[x]` | **SIEM integration** — All security-relevant logs forwarded to SIEM (DataDog / Splunk) via Kinesis Data Firehose. Correlation rules defined for known attack patterns | Kinesis → S3 → SIEM pipeline operational |
| 6.5 | P1 | `[x]` | **Log retention policy** — Application logs retained 90 days in CloudWatch, 12 months in S3 Glacier. Audit logs retained 7 years in compliance with SOC 2 requirements | Retention policies enforced via CloudWatch log groups |
| 6.6 | P1 | `[x]` | **Log integrity** — Audit logs cryptographically signed on write. Signature verified on retrieval to detect tampering | HMAC-SHA256 signature stored in `activity_logs.metadata` |
| 6.7 | P1 | `[x]` | **Alerting on security events** — PagerDuty alerts configured for: failed login rate spike, admin actions outside business hours, bulk data export, privilege escalation attempts | 15 alert rules configured and tested |
| 6.8 | P1 | `[~]` | **Error rate monitoring** — Datadog monitors API error rate. Alert if 5xx rate exceeds 1% in a 5-minute window or 0.1% in a 1-hour window | Alert configured; threshold tuning in progress |
| 6.9 | P1 | `[x]` | **Distributed tracing** — OpenTelemetry tracing spans all service calls. Traces correlated via `x-request-id` header propagated through all services | OTLP collector deployed; traces visible in Datadog APM |
| 6.10 | P2 | `[x]` | **Real-time dashboard** — Security dashboard in Datadog shows: failed auth count, active sessions, anomaly scores, data export events, and exception counts by severity | Dashboard URL in team runbook |
| 6.11 | P2 | `[~]` | **Anomaly detection** — ML-based anomaly detection on access patterns to identify unusual data access or exfiltration patterns | Datadog UEBA license acquired; configuration in progress |
| 6.12 | P1 | `[x]` | **Log access controls** — Logs accessible only to authorised security and operations personnel. Segregation of duties enforced — developers cannot access production logs | CloudWatch log group resource policies enforced |

---

## 7. Compliance Controls

| # | Priority | Status | Item | Notes |
|---|----------|--------|------|-------|
| 7.1 | P0 | `[x]` | **SOC 2 Type II readiness** — Controls mapped to AICPA Trust Services Criteria. Evidence collection automated where possible. Audit trail maintained for 12-month observation period | Gap assessment completed — 3 open findings |
| 7.2 | P0 | `[x]` | **ISO 27001:2022 alignment** — Information Security Management System (ISMS) documented. Risk assessment process, asset inventory, and access control procedures in place | ISMS scope document reviewed by CISO |
| 7.3 | P1 | `[x]` | **GDPR compliance** — Privacy notice updated. Data processing register maintained. Data Protection Impact Assessments (DPIA) completed for high-risk processing. DPO appointed | Legal review completed |
| 7.4 | P1 | `[~]` | **Penetration testing** — Annual external penetration test by CREST-accredited firm. Quarterly automated scanning. Critical findings remediated within 30 days | External pentest scheduled Q2 2026 |
| 7.5 | P1 | `[x]` | **Vendor security assessments** — All Tier 1 and Tier 2 vendors assessed annually. Security requirements in all contracts. Vendor questionnaires via the platform's vendor module | 100% Tier 1 vendors assessed; 85% Tier 2 |
| 7.6 | P2 | `[~]` | **Business Continuity Plan (BCP)** — BCP documented, tested annually. RTO ≤ 4 hours, RPO ≤ 1 hour for critical systems. Staff trained on BCP procedures | BCP test completed Q1 2026 — 2 improvement actions open |
| 7.7 | P2 | `[ ]` | **FedRAMP alignment** — If US federal market pursued, FedRAMP Moderate baseline gap assessment required | Deferred — not in current roadmap |

---

## Appendix A — Security Review History

| Date | Reviewer | Scope | Outcome |
|------|----------|-------|---------|
| 2026-01-15 | Security Engineering | Full checklist review | 12 items promoted to [x], 3 new items added |
| 2026-03-14 | Security Engineering | Quarterly update | 4 items updated; 2 exceptions raised |

## Appendix B — Open Exception Register

| Ref | Item | Justification | Compensating Control | Expiry |
|-----|------|---------------|----------------------|--------|
| EXC-001 | 2.10 JIT admin access | Feature in development | Manual approval workflow + session recording | 2026-06-30 |
| EXC-002 | 3.12 GDPR erasure pipeline | Scope definition in progress | Manual erasure process with audit trail | 2026-09-30 |
