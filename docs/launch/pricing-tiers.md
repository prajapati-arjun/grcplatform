# Pricing — Draft

> Three tiers. Annual list price; monthly = +20%. Numbers are placeholders
> until you set them — every $ figure is **TODO** awaiting your call. The
> *structure* is locked: tier names, what's in / out, the upsell triggers.

---

## Starter — $TODO/month

For: small teams (≤ 25 users) running their first SOC 2 / ISO 27001.

**Includes:**
- 1 cloud account (AWS, Azure, GCP, OCI, or Oracle DB — pick one)
- 50 controls
- 1 framework (SOC 2 OR ISO 27001 OR PCI DSS — pick one)
- 5 GB evidence storage
- 30-day audit log retention
- In-product chat support, 1 business day response

**Hard limits enforced server-side:**
- 25 active users
- 10 custom roles
- 50 workflows
- 50 templates
- 10 generated reports / month

**Upgrade triggers:**
- Adding a 2nd cloud account → Professional
- Going past 25 users → Professional
- Need a framework not in your tier → Professional

---

## Professional — $TODO/month

For: scale-ups doing multi-framework compliance (≤ 100 users).

**Includes everything in Starter, plus:**
- 5 cloud accounts (any mix)
- Unlimited controls
- All shipped frameworks (SOC 2 + ISO 27001 + PCI DSS + HIPAA + NIST CSF)
- 100 GB evidence storage
- 1-year audit log retention
- SSO via Okta / Azure AD / Google Workspace / SAML 2.0
- API + webhooks (rate-limited at 1000 req/min)
- Priority email support, 4h business-hours response, named CSM at $TODO MRR
- Custom roles + permissions catalogue
- Workflow runner (full execution, not stubs)

**Hard limits:**
- 100 active users
- 100 GB storage
- 100 reports / month

**Upgrade triggers:**
- > 100 users → Enterprise
- Need MSA / DPA / on-prem-feeling isolation → Enterprise
- Need our SOC 2 Type 2 letter → Enterprise

---

## Enterprise — Custom (sales-led)

For: regulated industries, > 100 users, holding companies with N subsidiaries.

**Includes everything in Professional, plus:**
- Unlimited cloud accounts, users, storage
- Multi-tenant for holding companies (subsidiaries each get their own tenant + a roll-up dashboard)
- Continuous control monitoring (event-driven scans, not just 30-min cron)
- Custom frameworks (your industry-specific or in-house framework)
- White-label option (your logo, your domain) — coming Q4 2026
- DPA + MSA + custom contract terms
- Dedicated infrastructure tier (single-tenant DB on request)
- 24/7 PagerDuty escalation
- Quarterly business review with named TAM
- Our SOC 2 Type 2 attestation letter
- Custom integration development (e.g. your in-house ticketing system)

**Pricing model:** $TODO base + per-user + per-cloud-account + per-extra-framework. Volume discounts negotiated.

---

## What's free for everyone (forever)

These are NOT gated by tier:

- The platform itself for **1 user, 1 cloud account, 1 framework, 30 days** — true free trial, no credit card. Sandboxes auto-expire after 30 days unless converted.
- Open-source threat intelligence (CISA KEV, MITRE ATT&CK mappings).
- Public-internet-facing security best-practice content on docs.secureline.in.
- The CLI / Terraform module for provisioning the IAM read-only role we need.

---

## Why these tiers

The discriminators we picked, and why:

| Tier border | Why this is the cut |
|---|---|
| Starter → Professional: cloud accounts (1 → 5) | Multi-cloud is the moment a company stops being "small" — natural willingness-to-pay jump. |
| Professional → Enterprise: SSO, API rate, 1-year retention | Enterprise procurement always asks for these three. Drawing the line here lines up with budget approvals. |
| Hard cap on Starter users (25) | Below 25 users, tools like Drata / Vanta starter compete on price. We win on multi-cloud + workflows, but only if the price point is competitive. |

## Comparison vs market

```
                  Vanta       Drata      Wiz       Lacework   Secureline (us)
Starter price     $1.5k/yr    $1.5k/yr   $30k+     $50k+      $TODO/yr
1 cloud included  ✓           ✓          ✓          ✓          ✓
SOC 2 framework   ✓           ✓          —          —          ✓
CSPM (real-time)  ✗           ✗          ✓          ✓          ⚠ event-driven Q3
Workflows         partial     partial    ✗          ✗          ✓ (full v1 in 30 days)
Multi-cloud SaaS  ✗           ✗          ✓          ✓          ✓
GRC + CSPM unified ✗          ✗          ✗          ✗          ✓ ← our wedge
```

**Our wedge: GRC and CSPM in one product, not two.** Vanta + Wiz together costs $80k+ minimum and customers stitch evidence between them by hand. We do both, with the audit trail tying them together automatically. That's the only sentence that needs to be on the pricing page.

---

## Open questions (you decide)

1. Do we want a **monthly** option or annual-only? (Annual locks in revenue but slows top-of-funnel signup.)
2. Who is allowed to skip Starter and go straight to Professional via self-serve? (E.g. anyone with a `.gov` email, anyone who connects more than 1 cloud during trial?)
3. Where does the per-seat pricing kick in inside Professional? (Flat $X up to 50 seats, then $Y per seat above?)
4. Do we offer a **non-profit / open-source maintainer** discount? Cheap PR, real customers, gates against abuse?
5. Will we honour pricing for the **first 10 customers** as "founding-customer" lifetime locked-in rate?
