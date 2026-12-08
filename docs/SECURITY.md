# Security Policy

Secureline GRC takes the security of our platform seriously. We treat
every reported vulnerability as a high-priority issue.

## Scope

The following targets are in scope for security research:

- `https://grc.secureline.in` (production frontend)
- `https://api.grc.secureline.in` (production API)
- `https://docs.secureline.in` (public documentation)
- The Secureline GRC Terraform module published at
  `terraform-modules/iam-readonly`
- The Secureline GRC CLI when downloaded from our official release
  channel

## Out of scope

- Customer tenants you do not own — testing requires written
  authorisation from the tenant administrator. Cross-tenant testing on
  another customer's account is unauthorised access and we will report
  it.
- Third-party SaaS we integrate with (Slack, Jira, AWS, Azure, GCP,
  OCI). Report those to their respective vendors.
- Denial-of-service / volumetric attacks. Do not run them.
- Social engineering of Secureline employees or customers.
- Physical attacks against our offices or data centres.
- Findings that require physical access to a victim's device.

## What to report

We are interested in:

- **Cross-tenant data exposure** (this is our highest-severity class)
- Authentication / authorisation bypass
- SQL / NoSQL / command injection
- SSRF, XSS, CSRF, XXE
- Authorisation gaps in our REST API
- Sensitive-data exposure in logs, error messages, or response bodies
- Cryptographic weaknesses (weak algorithms, IV reuse, key-management
  errors)
- Privilege-escalation paths inside a single tenant
- Security misconfigurations that materially weaken the platform

## What is not a vulnerability

- Missing security headers without a demonstrable exploit
- Self-XSS that requires the victim to paste an attacker payload
- "Best practice" hardening recommendations (e.g. "you should rotate
  this token every 30 days") — useful, but not a vulnerability
- Findings on third-party dependencies that are not exploitable in our
  configuration
- Information disclosure of public information (e.g. server software
  version)
- Rate-limit bypass that does not lead to authentication or
  authorisation impact
- Click-jacking on pages without sensitive actions

## How to report

Email **`vulnerabilities@secureline.in`** with:

- A description of the vulnerability
- Steps to reproduce
- The endpoint, request, and response involved
- The impact you believe it has
- Any proof-of-concept code or screenshots

For sensitive reports we accept PGP-encrypted email. Our PGP key is
published at `https://grc.secureline.in/.well-known/security.txt`.

## Our commitment

When you report responsibly:

- We acknowledge receipt within **2 business days**
- We provide a triage response within **5 business days**
- We commit to a remediation timeline based on severity:
  - **Critical:** 24 hours to mitigate, 7 days to fully patch
  - **High:** 7 days
  - **Medium:** 30 days
  - **Low:** 90 days
- We do not pursue legal action against researchers acting in good
  faith and in scope
- We credit you publicly in our security acknowledgements page (with
  your permission)

## Safe harbour

If you act in good faith — meaning you do not access another customer's
data, do not modify or delete data, do not run DoS, do not exfiltrate
data beyond what is needed to demonstrate the vulnerability, and you
report promptly — we will not pursue legal action and we will work with
you on coordinated disclosure.

We will not share your identity with law enforcement without your
consent except where compelled by valid legal process. If we are
compelled, we will tell you first unless legally barred from doing so.

## Disclosure process

1. You report → we acknowledge within 2 business days
2. We triage → we share severity and ETA within 5 business days
3. We patch → you verify the fix on a staging environment we provide
4. We co-ordinate disclosure → typically a CVE + a blog post on the
   secureline.in/blog with credit
5. Public disclosure: 90 days after fix ships in production, unless you
   request otherwise

If a critical vulnerability is being actively exploited, we will move
faster and may publish before the 90-day window. We will tell you
before we do.

## Bug bounty

We do not currently run a paid bug bounty program. We may launch one
in 2026 once we have established a baseline of researcher reports.
Until then, we offer:

- Public credit on the security acknowledgements page
- Secureline GRC swag (t-shirt + stickers) for the first valid report
  of any High or Critical severity finding
- Free Professional-tier license for 1 year for the first 10
  researchers to report a Medium-or-higher vulnerability

## Hall of fame

We thank the following researchers for responsibly disclosing
vulnerabilities. *(Empty until the first report.)*

---

## For internal team

This file is the public-facing version. The internal incident-response
runbook is at `docs/runbooks/incident-response.md`. The triage rota is
in `docs/runbooks/oncall.md`. The vulnerability tracking spreadsheet is
in our internal Notion (NOT public).

When a report comes in:

1. Acknowledge within 2 business days. Auto-responder is configured at
   `vulnerabilities@secureline.in`.
2. Open a private GitHub Security Advisory inside the internal repo.
3. Assign severity using CVSS 3.1.
4. Triage within 5 business days. Communicate ETA to the reporter.
5. Patch + ship via the standard release process.
6. Coordinate disclosure with the reporter.
7. Update the public hall-of-fame on `secureline.in/security/credits`.

---

*Last updated 2026-05-02. Owned by the founders. Reviewed quarterly.*
