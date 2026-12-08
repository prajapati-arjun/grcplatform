# Secureline GRC — Public Launch Checklist

> The only document that answers "are we ready to announce on
> ProductHunt / Hacker News / LinkedIn yet?" Updated 2026-05-02.
> Owner: Founders. Status legend: ✅ done · 🟡 partial · ❌ missing.

---

## Bucket A — Product (the thing being announced)

| | Item | Status | Blocker / next step |
|---|---|---|---|
| A1 | Auth: email + password + bcrypt | ✅ | — |
| A2 | Auth: refresh-token rotation | ✅ | — |
| A3 | Auth: TOTP MFA (enroll, 2-step, recovery codes) | ✅ | Wave 1 v15 in prod |
| A4 | Auth: deactivated-user check on MFA login | 🟡 | **PR #14** open, CI yellow |
| A5 | Multi-tenant isolation (3 layers: app + RLS + edge) | ✅ | 43 tables FORCE RLS |
| A6 | RBAC + custom roles + permissions catalogue | ✅ | — |
| A7 | Cloud connectors: AWS / Azure / GCP / OCI / Oracle DB | ✅ | recently added Azure + GCP |
| A8 | CSPM scan engine: 21+ AWS managed checks | ✅ | — |
| A9 | Auto-scan on connect + 30-min scheduler | ✅ | — |
| A10 | GRC core: Controls, Risks, Findings, Evidence, Audits, Vendors, Exceptions | ✅ | — |
| A11 | Reports: 6 types, PDF/XLSX/CSV | ✅ | — |
| A12 | Workflows + Templates: CRUD UI | ✅ | runner is logging-only stub |
| A13 | Workflow runner: real execution (notification/http/task/approval) | ❌ | Wave 2 — biggest gap |
| A14 | Templates clone-into-X (policy / RFI / questionnaire) | ❌ | Wave 2 |
| A15 | Audits: sampling + retest endpoints | 🟡 | service written, not wired |
| A16 | Notifications: in-app + Slack + webhook + email driver | ✅ | per-user prefs API done; UI partial |
| A17 | SES email transport for tenant notifications | ❌ | needs domain verification |
| A18 | Search: cross-entity full-text | 🟡 | DB fallback only; OpenSearch not provisioned |
| A19 | Activity log on every mutation | ✅ | — |
| A20 | Audit log retention policy + export | 🟡 | rows persisted indefinitely; no UI export |

**Verdict:** product is **launch-able for friendly beta customers** today. Workflow-runner gap (A13) is the only one that will be visible to a paying enterprise customer in their first week. Plan: ship as "Workflows: Beta — full execution coming Q3".

---

## Bucket B — Customer onboarding

| | Item | Status | Blocker / next step |
|---|---|---|---|
| B1 | Self-serve sign-up | ❌ | no public sign-up form; tenant creation is super_admin-only today |
| B2 | Demo tenant a prospect can poke | ❌ | need a sandbox tenant with seed data + read-only credentials |
| B3 | Connect-AWS wizard with auto-generated External ID | ✅ | shipped in Wave 1 |
| B4 | IAM CloudFormation template auto-downloaded from wizard | 🟡 | trust template returned in API; UI doesn't expose it as a download |
| B5 | "First scan complete" customer email | ❌ | needs SES (A17) |
| B6 | Customer-facing API docs | 🟡 | Swagger at `/api/docs` exists, not branded |
| B7 | Postman / Insomnia collection | ❌ | export from Swagger; 30-min task |
| B8 | Onboarding video (≤ 3 min) | ❌ | shoot once we have a clean demo tenant |
| B9 | In-product checklist ("connect your first cloud" empty state) | ❌ | high impact, ~2-day frontend task |
| B10 | Support email autoresponder + Slack mirror | ❌ | needs SES + a #support channel |

**Verdict:** **B1 (self-serve sign-up) is the single biggest blocker** for a public ProductHunt-style launch. Without it, the announcement says "request a demo" and conversion is 5-10x lower. Ship it before any public posting.

---

## Bucket C — Go-to-market content

| | Item | Status | Owner if I ship a draft |
|---|---|---|---|
| C1 | Public README on the GitHub repo | 🟡 | dev-focused; needs investor / customer hook above the fold |
| C2 | CHANGELOG.md (public-facing, NOT just commit log) | ❌ | I'll draft |
| C3 | ROADMAP.md (next 90 days) | ❌ | I'll draft |
| C4 | Pricing page (Starter / Professional / Enterprise) | ❌ | I'll draft tiers; you set the numbers |
| C5 | Competitive positioning page (vs Vanta / Drata / Wiz / Lacework) | ❌ | I'll draft |
| C6 | Sales one-pager PDF-ready | ❌ | I'll draft |
| C7 | Demo script (10-min recorded walkthrough) | ❌ | I'll draft |
| C8 | Landing page hero + feature copy | ❌ | I'll draft |
| C9 | Case study / customer testimonial | ❌ | needs an actual paying customer first |
| C10 | Blog: "Why we built Secureline" | ❌ | founder-voice; you write, I edit |
| C11 | Announcement drafts: LinkedIn, HN Show, Twitter, ProductHunt | ❌ | I'll draft all four |

**Verdict:** content is the gap I can actually close on your behalf. Drafting ALL of C2-C8 + C11 in this session.

---

## Bucket D — Operations

| | Item | Status | Blocker / next step |
|---|---|---|---|
| D1 | Public status page (status.secureline.in) | ❌ | UptimeRobot + simple Vercel page; ~1h |
| D2 | CloudWatch alarms wired to PagerDuty / SNS | ✅ | 7 alarms, SNS to admin email |
| D3 | On-call runbook (top 5 incidents) | 🟡 | partial in docs/runbooks/ |
| D4 | Customer support inbox (support@secureline.in) | 🟡 | aliased; no autoresponder, no SLA |
| D5 | Public security page (vulnerabilities@…, responsible disclosure) | ❌ | I'll draft SECURITY.md |
| D6 | Privacy policy + Terms of service | 🟡 | static `/terms` and `/privacy` exist; need legal review |
| D7 | DPA template for enterprise prospects | ❌ | needs lawyer; not blocking launch |
| D8 | RDS Multi-AZ + 14-day backup retention | ❌ | blocked on AWS plan upgrade off Free Tier |
| D9 | Soak monitor: 5xx rate alarm < 0.1% over 24h before announce | ❌ | already have alarm; need to watch for 24h |
| D10 | Status badge on README ("Production: ● up") | ❌ | trivial, I'll add |

**Verdict:** D1 + D5 + D10 are quick wins I'll ship now. D7 + D8 wait on you (lawyer + AWS billing).

---

## The 7-day pre-launch plan (if you want to announce next week)

```
Day 1 (today)  ▸  Merge PR #14 (security fix), fix CI staging, draft launch content
Day 2          ▸  Build self-serve sign-up + sandbox tenant
Day 3          ▸  Workflow-runner v0.1 (notification + http_call only) so the
                  Workflows page isn't a logged stub
Day 4          ▸  Status page + SES domain verification + customer onboarding video
Day 5          ▸  Soak monitor: watch alarms for 48h, fix anything that pages
Day 6          ▸  Final polish: pricing page goes live, landing page copy goes up
Day 7          ▸  Announce on ProductHunt, HN Show, LinkedIn

Pause-the-launch triggers (any of these = postpone):
  • PR #14 not merged  → MFA login is exploitable; absolute blocker
  • 5xx rate > 0.1% in 24h soak window
  • Cross-tenant isolation E2E test going red
  • Any HIGH/CRITICAL CSPM finding on Secureline's OWN AWS account
```

---

## What I am doing on your behalf RIGHT NOW (this session)

```
✓ Auditing prod + local + Cursor work     done
✓ Generating CHANGELOG.md                  in progress
✓ Generating ROADMAP.md                    in progress
✓ Generating pricing-tiers.md              in progress
✓ Generating competitive-positioning.md   in progress
✓ Generating sales-one-pager.md            in progress
✓ Generating demo-script.md                in progress
✓ Generating announcement drafts           in progress
✓ Adding SECURITY.md                       in progress
✓ Drafting status-page approach            in progress
```

Everything lands in the working tree. **Zero production deploys** until you say "push it".
