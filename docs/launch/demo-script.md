# 10-Minute Demo Script

> For a recorded walkthrough or a live sales call. Times are budgets,
> not requirements — adjust to the room. Total: 10:00 of speaking +
> screen time. Updated 2026-05-02.

---

## Setup (do this BEFORE you hit record)

- Sign in as `demo@secureline.in` on a clean tenant pre-seeded with:
  - 1 connected AWS account ("Acme-Production")
  - 12 active controls across SOC 2 + ISO + PCI
  - 4 open findings (1 critical, 1 high, 2 medium)
  - 2 in-flight audits (SOC 2 Type 1 + ISO 27001 Stage 2)
  - 1 active workflow ("Critical finding → Slack + CAPA")
- Resolution: 1920x1080. Hide bookmarks bar. Theme: light mode for
  recording (better contrast).
- Have the AWS Console open in a second tab — not visible — in case the
  prospect asks "show me where you found this in AWS".
- Mute Slack and email. Disable notifications system-wide.
- Test the recording 30 seconds before the real take. Audio is the #1
  failure mode.

---

## Beat 1 — Cold open (0:00 - 0:30)

**You say:** "Most companies pay for Vanta to handle their SOC 2
evidence and they pay Wiz or Lacework to handle their cloud misconfigs.
The problem isn't that those products are bad. The problem is the
audit trail between them lives in a Slack channel.

I'm going to show you what a single platform looks like when it owns
both halves."

**On screen:** Login page, click Sign In (Demo123! pre-filled).

---

## Beat 2 — Dashboard, the one-glance health check (0:30 - 1:30)

**You say:** "This is the GRC manager's morning. They open the
platform and within 5 seconds they can see:

- Compliance score across the frameworks they care about
- Open findings, by severity, that need a remediation owner
- Audit calendar — what is due this week, this month
- Cloud-misconfig trend, this week vs last"

**On screen:** Dashboard. Hover the "12 open findings" counter, hover
the audit calendar.

**You say:** "There is nothing on this screen that came from a manual
upload. All of it is sourced from the connected systems."

---

## Beat 3 — Connect a cloud (1:30 - 3:00)

**You say:** "Let me show you what 'connected' looks like, because this
is where most of our competitors are weakest.

I will add a second AWS account. Customer-side, this is a 4-step
wizard."

**On screen:**
1. Settings → Integrations → Connect AWS
2. Wizard step 1: Account name, role ARN
3. Wizard step 2: External ID auto-generated, copy the IAM trust JSON
4. Wizard step 3: paste the role ARN
5. Wizard step 4: Test Connection → green check → Save

**You say:** "Notice three things:

1. The External ID is auto-generated per integration. The customer
   never reuses it across accounts — that is an MITRE ATT&CK T1199
   prevention.
2. The IAM trust template is right there in the wizard. Their cloud
   engineer pastes it into CloudFormation and they are done.
3. Test Connection is not theatre — it does an STS assume-role *and* a
   read-only API call against IAM. If permissions are wrong, the
   wizard tells them which one."

---

## Beat 4 — The first scan (3:00 - 4:00)

**You say:** "The moment I save that integration, the platform
auto-enqueues a baseline scan. I do not have to click 'Run Scan'."

**On screen:** Scan history shows new scan in progress → completed.
Click into scan results.

**You say:** "21 managed AWS checks ran here — IAM, EBS encryption,
S3 bucket policy, CloudTrail, GuardDuty enablement, on and on. We are
adding more every release. The detail view tells you not just *what*
failed but the AWS API call we made to detect it. Auditors love that."

---

## Beat 5 — Finding → Control → Evidence (4:00 - 5:30)

**You say:** "This is the part that no other product does in one
record."

**On screen:**
1. Click a HIGH finding ("S3 bucket: secureline-public has read-all
   access").
2. Show the finding detail: AWS resource, AWS account, severity, status.
3. Scroll to "Linked controls" — show the 3 controls this misconfig
   violates: SOC 2 CC6.1, ISO A.13.2.1, PCI DSS 1.3.4.
4. Click into one control (CC6.1). Show that the finding is now an
   evidence row attached to that control.

**You say:** "If I am preparing for SOC 2 next month, I do not have to
hunt for the evidence that this control was, or wasn't, working. The
finding itself is the evidence — date-stamped, AWS-API-sourced,
auditor-defensible."

---

## Beat 6 — Remediation workflow (5:30 - 6:30)

**On screen:**
1. From the finding, click "Create CAPA".
2. Workflow auto-populates: assignee = control owner, due date =
   severity SLA (HIGH = 14 days).
3. Approval chain pre-set ("Security Lead → CISO").

**You say:** "I did not write any of this workflow on this call —
it is a template that fired automatically because the finding was
HIGH on a production account. Change the severity, change the cloud
account, you get different workflows. The whole thing is configurable,
but the defaults work out of the box."

---

## Beat 7 — Crosswalk (6:30 - 7:30)

**On screen:** Compliance → Frameworks → ISO 27001 → click control
A.12.4.1 → show the requirement detail with linked SOC 2 + PCI
controls highlighted.

**You say:** "This is the productivity multiplier. One control covers
14 requirements across 3 frameworks. The customer writes the evidence
once. The first time their auditor sees this, they ask 'why don't all
your competitors do this?'"

---

## Beat 8 — Audit (7:30 - 8:30)

**On screen:**
1. Audits → SOC 2 Type 1 (in flight).
2. Show the audit-request list, sample selection, and one in-flight
   walkthrough.
3. Click the auditor view — read-only, scoped to the audit only.

**You say:** "When your external auditor logs in, they see only what
you want them to see. No customer-list leakage, no other-tenant data,
no scrolling through 800 findings that are not in their scope. The
sample selection here is deterministic-random — they can re-run it
and get the same sample, which means the audit is reproducible."

---

## Beat 9 — Reports (8:30 - 9:30)

**On screen:** Reports → AUDIT_SUMMARY → Generate → download PDF.

**You say:** "30-second report generation. PDF, XLSX, CSV. The PDF has
a real cover page, executive KPIs, detail sections, an appendix. Not
a CSV dump pretending to be a report."

---

## Beat 10 — Close (9:30 - 10:00)

**You say:** "That is the loop. A misconfig becomes a finding, a
finding becomes evidence, evidence becomes a control test, a control
test becomes an audit walkthrough, and the auditor signs the report.
All of that, in one record, with one audit trail.

Two questions for you:

1. Does this look like something your team would use day-to-day?
2. What would your auditor say if you handed them this report
   instead of a Google Drive folder?

Whatever you answer — I would love to set you up with a sandbox tenant
this afternoon. No card. 30 days. Try it on one of your AWS accounts."

**On screen:** Close on the dashboard with the demo data.

---

## Things to NEVER say in the demo

- "We are better than Wiz." (We are not, on graph depth. Do not lie.)
- "AI-powered." (We have ML models for risk scoring; we do not have
  generative AI in v15. Q4 2026.)
- "Bank-grade security." (Means nothing.)
- "Best in class." (Marketing-speak. Be specific.)
- Any specific customer name we do not have written permission to share.

## Things to be ready to handle

- **"Show me your SOC 2 letter."** Reply: "Type 1 in Q3 2026. We have a
  vendor due-diligence pack covering RLS, encryption, audit log, MFA —
  I will email it after the call."
- **"What if your prod goes down?"** Reply: "CloudWatch alarms wired to
  PagerDuty, multi-AZ Q4 2026. We publish a status page at
  status.secureline.in."
- **"Can I get a DPA?"** Reply: "Yes for Enterprise. Standard MSA + DPA
  template — I will send today."
- **"What about HIPAA / GLBA / FedRAMP?"** Reply: "HIPAA: shipped.
  GLBA: crosswalk on request. FedRAMP: not on the 12-month roadmap;
  if that is your hard requirement we are honest about that."

---

## Common detours and how to recover

| Detour | Recovery line | Time cost |
|---|---|---|
| Prospect logs into the wrong tab | "While that loads — let me show you the multi-tenant isolation page" | 15s |
| Internet hiccup, scan won't run | "I'll show you the cached results from this morning's scan" | 30s |
| Browser cache shows stale data | Hard refresh (Cmd-Shift-R) and continue | 5s |
| Prospect asks a roadmap question mid-flow | "Bookmark that — I'll cover it in beat 10" — and DO cover it | 0s |

---

## After the call

- Send the recording within 30 minutes
- Send the SOC 2 type 1 readiness pack (one PDF in /docs/sales-collateral/)
- Schedule the trial-tenant provisioning for the next business day
- Log the call in the CRM with: top 3 objections, asks, decision
  timeline, ICP fit score (1-5)
