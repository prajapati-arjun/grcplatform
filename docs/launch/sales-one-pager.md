# Sales One-Pager — Secureline GRC

> PDF-ready when laid out at A4 / Letter. Designer input needed for the
> hero band, the comparison table styling, and the proof-band icons.
> Copy is locked. Updated 2026-05-02.

---

## TOP BAND (hero)

# Secureline GRC

### The unified GRC + CSPM platform.
### One audit trail. Half the spend.

---

## THREE-COLUMN VALUE PROPS

| Auto-collect cloud evidence | Crosswalk frameworks | Workflow that holds up to audit |
|---|---|---|
| Connect AWS / Azure / GCP / OCI / Oracle DB in 5 minutes. We scan every 30 min and tie each misconfig to the control it breaks. | Map one control to N requirements across SOC 2, ISO 27001, PCI DSS, HIPAA, NIST CSF. Write the evidence once. | Approval chains, escalations, immutable audit log on every state change. Your external auditor sees the chain, not a spreadsheet. |

---

## TARGET CUSTOMER

You are a good fit if you have:

- **5 - 100 cloud accounts** across AWS / Azure / GCP / OCI
- **2+ compliance frameworks** (SOC 2 + ISO + PCI is typical)
- **One small team** owning *both* compliance and cloud security
- An auditor coming in the next 12 months

You are not a fit if you have a 30-person cloud security team and a
six-figure Wiz contract — they are better at graph-based CNAPP than we
are. We compete on price and integration, not on graph depth.

---

## PROOF

- Postgres FORCE row-level security on every tenant table — tested in CI on every commit
- TOTP MFA backend live since v14, recovery codes, AES-256-GCM encrypted secret
- 21+ AWS managed CSPM checks, 30-min scan cadence, event-driven Q3 2026
- 6 framework templates seeded (438 requirements)
- Public roadmap with committed dates, not vapor-ware

---

## PRICING SNAPSHOT

```
Starter      $TODO/mo   1 cloud, 1 framework, ≤25 users
Professional $TODO/mo   5 clouds, all frameworks, ≤100 users, SSO + API
Enterprise   Custom     Unlimited, multi-tenant, dedicated infra
```

Free trial: 1 cloud, 30 days, no credit card. Convert any time without
losing your data.

---

## THE WEDGE — 4 COMPETITORS, ONE LINE EACH

| Competitor | Where they win | Where we win |
|---|---|---|
| Vanta | Auto evidence collection from SaaS | They outsource CSPM. We own it. |
| Drata | First-time SOC 2 wizard | Multi-cloud, multi-framework, multi-tenant |
| Wiz | F500 cloud risk graph | The compliance half they don't have |
| Lacework | Behavioral cloud anomaly | The audit trail that ties alert to control |

---

## CTA

```
Demo:  secureline.in/demo
Email: founders@secureline.in
Trial: secureline.in/signup
```

---

*Founded in Mumbai, 2025. Serving customers in India, US, EMEA. SOC 2
Type 1 attestation Q3 2026. Status page: status.secureline.in.*

---

## DESIGNER NOTES (do not include in final PDF)

- Hero band: dark navy background, white text. Same accent color as the
  product UI primary (`#0066ff` or whatever the design system locks in).
- Three-column value props: equal-width cards with a 1-line icon at the
  top of each. Use line-art SVGs, not stock photos.
- Comparison table: light grey rows alternating with white. Bold the
  "Where we win" column.
- Proof band: 5 bullets in two rows. Use the small green check icon
  from the dashboard.
- Pricing snapshot: render in a monospace font for the actual prices
  (so "$TODO" is visibly a placeholder). Strikethrough is fine if we
  want to emphasise a launch discount later.
- Footer: 9pt, light grey, 1-line italic. Status-page URL is mandatory.
- Page count: target 1 page at A4. If it spills, drop the PROOF section
  to a 2-row icon strip. Don't drop the PRICING section.
