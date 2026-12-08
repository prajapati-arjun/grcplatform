# Competitive Positioning — Draft

> Where we win, where we lose, and the one sentence to lead with on every
> sales call. Updated 2026-05-02.

---

## The wedge (one sentence)

**GRC and CSPM in one product, not two.**

Vanta + Wiz, stitched together by your team, costs $80k+ minimum and the
audit trail between them is whatever someone copy-pastes into a Google
Doc. We do both, with the audit trail tying them together automatically.

That is the only sentence on the pricing page. Everything below is the
proof behind it.

---

## The four competitors and how we beat each

### vs Vanta — "we cover the cloud they outsource"

**Vanta wins when:** you only need SOC 2 / ISO 27001 / HIPAA paperwork
and your cloud security is somebody else's problem (or already handled
by Wiz / Prisma / Lacework).

**We win when:** you are the buyer for *both* compliance evidence *and*
cloud-misconfig detection. Vanta delegates CSPM to a third-party
integration; we own it.

| | Vanta | Secureline |
|---|---|---|
| SOC 2 / ISO templates | ✓ | ✓ |
| Auto evidence collection from SaaS | ✓ (best in class) | partial Q3 2026 |
| Native CSPM | ✗ (resells / integrates) | ✓ |
| Audit trail joining a misconfig finding to a control failure | ✗ | ✓ |
| Multi-cloud | ✓ | ✓ |
| Starting price | $1.5k/yr | $TODO/yr |

**The pitch:** "Vanta is a great compliance binder. It is not a security
product. We are both, in the same record."

### vs Drata — "we are not a starter ladder"

**Drata wins when:** you are a 10-person seed-stage startup buying SOC 2
for the first time and you need a wizard that holds your hand through
each control.

**We win when:** you have outgrown the wizard. You have 5+ AWS accounts,
real engineers, and you want one product for the GRC manager *and* the
security engineer.

| | Drata | Secureline |
|---|---|---|
| Onboarding wizard for first SOC 2 | ✓ | ✓ basic |
| Multi-cloud CSPM | ✗ | ✓ |
| Workflow automation (custom triggers) | partial | ✓ full v1 |
| Multi-tenant for holding companies | ✗ | ✓ Enterprise |
| Continuous control monitoring (event-driven) | ✗ | ⚠ Q3 2026 |

**The pitch:** "Drata is great for your first SOC 2. We are great for
your fifth control framework, your second cloud, and your CISO who is
sick of writing the same evidence three times."

### vs Wiz — "we have the GRC half they don't"

**Wiz wins when:** you are a Fortune 500 with a dedicated cloud security
team and your CSPM budget is $250k+ a year.

**We win when:** you are a mid-market company that needs CSPM *and* a
compliance program but cannot afford to buy two products.

| | Wiz | Secureline |
|---|---|---|
| Cloud risk graph (lateral movement) | ✓ industry-leading | ⚠ basic |
| CNAPP (workload + identity + cloud) | ✓ | partial |
| GRC framework crosswalk | ✗ | ✓ |
| Audit + evidence + findings unified | ✗ | ✓ |
| Starting price | $30k+ | $TODO/yr |

**The pitch:** "Wiz finds the misconfig. We find it *and* tie it to the
SOC 2 control your auditor needs to see *and* generate the evidence.
Wiz is a security tool for security people. We are a security and
compliance platform for the team that owns both."

### vs Lacework — "the audit trail is built in"

**Lacework wins when:** you are a sophisticated security org that wants
behavioral anomaly detection on cloud logs and you have analysts to
triage alerts.

**We win when:** every alert needs to land in a workflow that creates a
finding, assigns a CAPA owner, and produces an audit trail. Lacework
gives you alerts; we give you alerts that automatically become the
defensible record your auditor will ask for.

---

## Who should NOT buy us

Be clear about this on sales calls. Do not sell into a bad fit.

- **Pre-revenue startups buying their first SOC 2.** Drata is cheaper
  and the hand-holding wizard is better tuned for that stage.
- **Fortune 500 with a 30-person cloud security team and a $250k+ CSPM
  budget.** Wiz / Prisma have richer graph + workload coverage.
- **Companies that only want compliance, no CSPM at all.** Vanta is
  fine; you do not need our second half.
- **Companies on prem.** We are cloud-only for the first 12 months.

---

## The two-question qualifier (use this on every cold call)

1. "How many cloud accounts (AWS + Azure + GCP) do you have today, and
   are you running CSPM on all of them?"
2. "Who in your org is responsible for both the SOC 2 evidence binder
   *and* the cloud-misconfig backlog — same person or different teams?"

If the answer is "5+ accounts" + "same person / same small team", they
are in our sweet spot. Anything else, qualify hard before discounting.

---

## The buyer-persona cheatsheet

| Persona | Pain | Our line |
|---|---|---|
| GRC Manager | "I have to chase 12 engineers for evidence every quarter" | "Auto-collected from your cloud — they don't have to upload anything" |
| CISO | "I'm paying for Vanta + Wiz separately and the data doesn't talk" | "One product. One audit trail. Half the spend." |
| Compliance Analyst | "I'm answering the same security questionnaire ten times" | "Crosswalk maps one control to N requirements — write once." |
| Cloud Security Eng | "Wiz alerts get lost in Slack and don't survive an audit" | "Each finding becomes a workflow + a CAPA + a record." |
| CFO | "We can't afford $80k for compliance + security tooling" | "$TODO/yr replaces both." |

---

## Objection handling (top 5)

1. **"Wiz is more sophisticated."**
   "It is, on the cloud-graph side. We're not pitching to replace Wiz at
   F500 scale — we're pitching to companies that don't have a Wiz
   budget and don't have a separate Drata budget either."

2. **"We already have Drata."**
   "Great. What does your cloud-misconfig dashboard look like? Where
   does the evidence for control CC6.1 come from when an EBS volume is
   public for 4 hours? In Drata, somebody screenshots it. With us it is
   already in the audit trail."

3. **"You are new — what is your SOC 2 status?"**
   "Type 1 attestation in Q3 2026. We are running our own platform on
   our own AWS — eating our own dog food. We can show you the
   findings dashboard for our own tenant on the demo call."

4. **"Multi-tenant means our data is mixed with another customer's."**
   "Postgres FORCE row-level security at the database layer plus
   tenant-id checks at the API layer plus an edge ACL. We have a
   cross-tenant-isolation E2E test that runs on every CI build and
   blocks the deploy if any boundary leaks."

5. **"Your roadmap shows continuous monitoring is Q3."**
   "Today we re-scan every 30 minutes. For mid-market that is
   acceptable. The Q3 work moves it to event-driven via AWS Config /
   EventBridge — minutes to seconds. If you need event-driven *now*, we
   are not the right product. Be honest."

---

## What to put in the LinkedIn ad

3 hooks, A/B/C test:

- **A**: "GRC + CSPM in one product. One audit trail. Half the spend."
- **B**: "Stop paying Vanta and Wiz separately."
- **C**: "Your auditor is going to ask where this misconfig came from.
  Tell them the answer was already in the record."

Picture: a screenshot of our control-detail page showing a
finding → control → evidence → workflow chain. That single screen is the
product story.

---

## How to keep this doc honest

Re-baseline this doc the first Monday of every month. Specifically:

- Pull every competitor's public pricing page → update the price column
- Read every G2 / Gartner review for the four competitors → update the
  "wins when" sentences if customers describe new pain
- Update our own roadmap status (the ⚠ markers) so the doc never lies
  about what we have shipped vs what we have promised

When sales loses a deal, the post-mortem entry goes here too — under
"Why we lost". Today: empty, because we have not lost a deal yet.
