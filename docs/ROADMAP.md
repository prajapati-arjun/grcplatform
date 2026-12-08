# Secureline GRC — Public Roadmap

> What's coming next, in priority order. Public so prospects can see we're not vapor-ware.
> Updated 2026-05-02. Subject to change but **dates are committed targets**, not stretch goals.

---

## Now (May 2026) — Wave 2 (in development)

```
■ Workflow runner v1                 ETA  May 15, 2026
  Real execution of step types: approval / notification / task / http_call / wait.
  Today the Workflows page persists trigger → step DAGs but the runner only logs.
  After: a workflow that says "On finding.severity_high → notify Slack + create
  remediation task" actually fires those side effects.

■ MFA enrollment UI                  ETA  May 12, 2026
  Settings → Security panel with QR code + 10 recovery codes + verify flow.
  Backend (TOTP via otplib + AES-256-GCM secret + 2-step login) is already in
  prod since v14. Frontend wave 2.

■ Templates clone-into-X             ETA  May 19, 2026
  Click a template (policy / evidence-request / RFI / questionnaire) and clone
  it directly into the consumer module with variables interpolated.

■ Audits sampling + retest           ETA  May 22, 2026
  Deterministic-random / judgmental / stratified sample generation against any
  population (controls / evidence / users). Per-finding retest workflow.

■ Self-serve sign-up + sandbox       ETA  May 26, 2026
  Public sign-up at /signup → automatic tenant provisioning with seeded demo
  data so prospects can try the product without a sales call.
```

---

## Next (June 2026) — Wave 3

```
■ Workflow runner v2                 Q2 2026
  Approval chains (sequential + quorum), escalation ladders, SLA breach
  notifications, parallel branches.

■ Real email transport (AWS SES)     Q2 2026
  Replace the local stub with SES + SNS bounce / complaint handling +
  EmailSuppression table. Required for password-reset emails to actually send
  in prod.

■ OpenSearch-backed search           Q2 2026
  Cross-entity full-text search (controls + evidence + audits + findings +
  vendors + workflows + templates) backed by OpenSearch. Today the Search
  endpoint falls through to a Postgres ILIKE query — fine for ≤ 10k rows
  per tenant; we want < 200ms p95 at 1M.

■ Public API + Postman collection    Q2 2026
  Stable v1 API documented with Stoplight, exported as Postman, plus a /v1/
  Postman collection link in the README so partners can integrate in an hour.

■ Webhook outbound                   Q2 2026
  Customers register webhooks at the tenant level; we POST event payloads on
  every state transition (Finding.created, Audit.opened, etc.) with signed
  HMAC-SHA-256 headers.
```

---

## Soon (Q3 2026) — Wave 4

```
■ SAML / OIDC SSO                    Q3 2026
  Already wired for Keycloak federation; needs Okta / Azure AD / Google
  Workspace tested + a setup wizard so a customer admin can configure SSO
  without our help.

■ SOC 2 Type 1 readiness             Q3 2026
  We're 90% there architecturally (RLS, audit log, encryption, MFA). Wave 4
  is the audit logistics: vendor due-diligence pack, security questionnaire
  responses, customer SOC 2 Type 1 letter pulled from a Type 1 attestation
  we've already started.

■ Continuous control monitoring      Q3 2026
  Today's CSPM scan is point-in-time every 30 min. Wave 4 wires AWS Config /
  EventBridge events into the scan engine so a new misconfig becomes a
  finding within seconds, not minutes.

■ ISO 27001 framework + crosswalk    Q3 2026
  Already seeded (438 requirements). Wave 4 ships the crosswalk UI (one
  control covering N requirements across M frameworks) so a customer can see
  "this one EC2 hardening control covers 14 requirements across SOC 2 + ISO
  + PCI" instead of writing it three times.

■ Mobile responsive admin            Q3 2026
  Tables don't reflow well on phones. Real fix, not just narrower columns.
```

---

## Later (Q4 2026 +) — Wave 5

```
■ Compliance copilot (LLM)           Q4 2026
  "Draft a control narrative for AC-2 from this evidence" — anchored on
  Anthropic Claude with citations to the actual evidence rows.

■ Evidence collection bots           Q4 2026
  Pre-built integrations that auto-collect evidence on a schedule:
  GitHub repo settings → "MFA required on org" evidence row, every Monday.

■ Multi-AZ + 14-day backup retention Q4 2026
  Blocked on AWS billing upgrade off Free Tier (your call).

■ Mobile app (read-only, approvals)  Q4 2026
  React Native app for approving CAPAs / evidence reviews / audit responses
  on the go.

■ White-label                        Q4 2026 / 2027
  Service-provider mode: an MSP can resell Secureline to their N customers,
  branded as their own product, with multi-tenant tenancy.
```

---

## Not on the roadmap (deliberate)

These come up in customer conversations but we're saying NO for now:

- **On-prem deployment** — multi-tenant cloud only. Hard no for the first 12 months.
- **GraphQL API** — REST only. We'll add GraphQL when ≥ 5 customers ask in writing.
- **Custom risk-scoring algorithms** — we expose the standard inherent / residual model and let customers tune weights. Customer-authored algorithm uploads are a Q4-2027+ thing.
- **Workflow visual builder** — JSON-first authoring is fine for v1. Visual canvas costs ~3 months for marginal customer benefit; deferred.

---

## How to influence the roadmap

- **Customers**: open a ticket at support@secureline.in with "RFE" in the subject. We weight RFEs by paying-customer ARR + open count.
- **Public**: open a discussion on the GitHub repo. We close-with-comment within 5 business days.
- **Investors / advisors**: direct line to the founders.

We re-baseline this doc the first Monday of every month.
