# Show HN Draft

> Hacker News rules: no fluff, no marketing-speak, no emoji, no caps,
> no "we are excited to announce". Lead with what it does, the
> non-obvious technical decision, and the link. Title under 80 chars.
> Updated 2026-05-02.

## Title (pick one)

- **A:** Show HN: Secureline – GRC and CSPM in one Postgres database (recommended)
- **B:** Show HN: Open audit trail from a misconfig to a SOC 2 control
- **C:** Show HN: We built the audit-glue layer between Vanta and Wiz

A is the strongest because it tells HN's audience the technical
decision (Postgres-native, single database) without being cute. B and
C are decent backups if A gets flagged for re-posting.

## Body

```
Hi HN — we just launched Secureline, a multi-tenant GRC platform with
built-in CSPM. https://grc.secureline.in

The motivation: when companies do compliance + cloud security, they
buy two products (Vanta + Wiz is the canonical pair) and stitch the
audit trail together by hand. The non-obvious part is that this is not
a UI integration problem — it is a data-model problem. A finding from
a CSPM scan is *the same data* as a piece of evidence for a control
test, but Vanta and Wiz model them as different objects in different
databases.

We built it as one model. A finding row IS an evidence row IS a
control-test artefact IS an audit walkthrough exhibit. One database,
one tenant_id, one immutable audit log on every state transition.

Technical bits some of you may find interesting:

- Multi-tenancy: Postgres FORCE ROW LEVEL SECURITY on every tenant
  table (43 of them). A connection-pool interceptor sets
  set_current_tenant(uuid) before each request runs. The CI runs a
  cross-tenant E2E that creates two tenants, tries to read across, and
  fails the build if any boundary leaks.
- API: NestJS + Prisma. We ship 51 models, ~25 modules, REST only.
  GraphQL is on the public "no" list — we will add it when 5 customers
  ask in writing.
- Workflow runner: state machine on top of BullMQ. Trigger types so
  far: approval / notification / task / http_call / wait. We log
  every state change to the immutable audit log so an external auditor
  can replay any workflow execution.
- Crosswalk: one control row maps to many requirement rows across
  many frameworks. SOC 2 CC6.1 covering ISO A.13.2.1 covering PCI
  DSS 1.3.4 is one control test, three exhibits, zero duplicate work.
- CSPM scan engine: 21+ AWS managed checks today, Azure Defender +
  GCP SCC ingestion, 30-min cron cadence, event-driven via AWS Config
  in Q3. We tag every finding with the AWS API call we made to
  detect it so it is reproducible by an auditor.
- Auth: TOTP MFA, AES-256-GCM-encrypted secret, 10 single-use
  bcrypt-hashed recovery codes, 2-step login with a 5-minute
  audience-pinned challenge token.

What I would love feedback on:

1. Is "GRC + CSPM in one DB" obviously the right architecture, or are
   we missing the reason Vanta + Wiz are separate?
2. We chose REST + Postman collection over GraphQL. Will that bite us
   when partners try to integrate?
3. The crosswalk model — is anyone doing this materially better?

Free trial: secureline.in/signup (1 cloud, 30 days, no card).
Repo: not open source for the platform; the IAM Terraform module is at
github.com/secureline-io/grc-terraform-iam.

Happy to answer technical questions in the thread.
```

## Posting timing

- Tuesday or Wednesday morning, 8am Pacific. (Avoid Monday — algo
  hates it. Avoid Friday — engagement dies into the weekend.)
- Do not ask for upvotes anywhere. Do not astroturf. The HN community
  has a long memory and a savage downvote-brigade for it.
- Submit from a long-standing HN account, not a launch-day throwaway.
  HN's flagging heuristics are tuned for that pattern.

## After posting

- Stay in the thread for 4 hours. Reply to every top-level comment.
  Do not argue, do not be defensive. If a comment is wrong, ask a
  question instead of correcting.
- If you get critical feedback ("you are a Vanta clone", "your
  multi-tenancy is broken because of X"), address it directly and
  technically. HN will respect that.
- Share the HN post on LinkedIn / Twitter only AFTER the post settles
  on the front page (or doesn't). Do not drive vote brigading.
- If the post hits front page, expect ~3-5x the demo signups for the
  next 24h. Make sure the sandbox-tenant provisioning queue has
  capacity.

## Likely top-level comments and how to handle them

| Predicted comment | Strong reply |
|---|---|
| "This is just Vanta with a CSPM module" | "Vanta delegates CSPM to a third-party integration. We own the scan engine end-to-end so the finding row IS the evidence row. The data model is the difference, not the feature checklist." |
| "Why not open source?" | "Two reasons: multi-tenant SaaS doesn't benefit from open-sourcing the way a CLI does, and we want to ship customer features faster than we can ship community features. The IAM Terraform module IS open source because that is where the customer assumes our trust." |
| "Postgres for everything? At what scale?" | "RLS works fine at 1M-row tenants on a t3.large RDS. Past that, we shard by tenant_id. We are not at that scale yet — when we are, we will write a postmortem." |
| "Your workflow runner is just BullMQ" | "Yes. We added the audit-log integration and the state machine on top. The 'innovation' is being honest that BullMQ is enough." |
| "What about FedRAMP / ITAR / sovereign cloud?" | "Not on the 12-month roadmap. If that is your hard requirement, we are not the right product." |

## Pause-the-launch triggers

If any of these go red within 1 hour of posting, edit the comment to
add a link to the status page and stay in the thread:

- Sign-up endpoint 5xx > 5%
- API 5xx > 1%
- Cross-tenant E2E going red in CI (very bad — we just claimed it
  blocks the deploy)
- Any HIGH/CRITICAL CSPM finding on Secureline's own AWS account
  (we just claimed we eat our own dog food)

## What HN-specific assets to have ready

- A "status of our own SOC 2 readiness" link in the thread, served
  from secureline.in/security
- The Terraform IAM module on a public GitHub repo (have it actually
  cloneable, not 404)
- A SECURITY.md with vulnerabilities@ contact (have it published)
- A roadmap with committed dates (we have ROADMAP.md)
