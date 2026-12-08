# Status Page Approach — How to Ship status.secureline.in in 2 Hours

> Cheap, public, defensible-to-an-auditor uptime page. No vendor
> lock-in. Three layers; pick the one that matches your hour budget.
> Updated 2026-05-02.

## TL;DR — recommended stack

```
Probes:    UptimeRobot (free, 50 monitors, 5-min interval)
Page:      Vercel — Next.js project that consumes UptimeRobot's
           Public API and renders a branded status page
Domain:    status.secureline.in (Cloudflare CNAME → Vercel)
Cost:      $0 / month for the first 6 months,
           ~$7/mo when you exceed the free monitor cap
SLA:       5-min poll cadence; 99.9% probe uptime;
           no end-customer SLA published yet (deliberately)
```

## Why not Statuspage.io?

Atlassian Statuspage is the obvious choice and it costs $29/mo for the
basic plan. It is fine. We are not using it because:

1. Lock-in: their domain, their HTML, their incident format
2. Cost: $29 × 12 = $348/yr we don't need to spend pre-revenue
3. The Vercel approach takes 2 hours and is instantly on our domain

When we cross 100 customers or sign a contract that requires a
"published SLA on a vendor-managed status page", swap to Better Uptime
($30/mo) — it has multi-region probes and a real status page out of
the box, and the swap is half a day of work.

## Layer 1 — Probes (15 minutes)

UptimeRobot free tier: 50 monitors at 5-min interval. Enough for launch.

Set up:

| # | Monitor | Type | Expected | Notes |
|---|---|---|---|---|
| 1 | https://grc.secureline.in/health | HTTPS | 200 | Public health probe |
| 2 | https://api.grc.secureline.in/v1/health | HTTPS | 200 | API health probe |
| 3 | https://docs.secureline.in | HTTPS | 200 | Docs availability |
| 4 | RDS endpoint TCP probe | Port | TCP-OK | Optional, requires UptimeRobot agent in our VPC on a t3.nano |

Configure alerts:

- SMS + email to founders (3 retries, 1-min interval)
- Slack webhook to `#oncall-alerts`
- PagerDuty integration for HIGH (any of: `/health` 5xx, RDS down,
  90th-percentile latency > 2s for 5 min)

## Layer 2 — Public status page (45 minutes)

Two options:

### Option A — UptimeRobot's hosted page (10 minutes, free, ugly)

- Pros: zero engineering effort
- Cons: their branding, their domain, their layout. Looks like a side project
- Verdict: fine for the first month while we ship a real one

### Option B — Vercel-hosted Next.js status page (45 min, free, branded)

Single Next.js page that fetches the UptimeRobot Public API every 60
seconds (server-side, Vercel ISR) and renders:

- Top-level status pill (All systems operational / Degraded / Outage)
- 90-day uptime sparkline per service
- Active incidents (sourced from the UptimeRobot incident API)
- Recent incidents (last 30 days)
- Subscribe-to-updates form (forwards to a SendGrid contact list)

Sketch:

```ts
// app/page.tsx
export const revalidate = 60;

async function getStatus() {
  const res = await fetch('https://api.uptimerobot.com/v2/getMonitors', {
    method: 'POST',
    body: new URLSearchParams({
      api_key: process.env.UPTIMEROBOT_RO_KEY!,
      response_times: '1',
      response_times_average: '24',
      logs: '1',
      logs_limit: '50',
      custom_uptime_ratios: '1-7-30-90',
    }),
    next: { revalidate: 60 },
  });
  return res.json();
}

export default async function StatusPage() {
  const { monitors } = await getStatus();
  const overall = computeOverall(monitors);
  return (
    <main>
      <Hero status={overall} />
      <ServiceList monitors={monitors} />
      <IncidentTimeline monitors={monitors} />
      <SubscribeForm />
    </main>
  );
}
```

Deploy as a separate Vercel project (so it has its own deploy lifecycle
and stays up if the main app is being deployed). Add CNAME
`status.secureline.in → cname.vercel-dns.com`.

**Why a separate Vercel project, not a subroute of the main app:**
the status page must remain available when the main app is being
deployed or is down. Different Vercel project = different build, different
deploy, different cache.

## Layer 3 — Incident communication (30 minutes)

When something is on fire:

1. Mark the affected service as "Degraded" or "Outage" in UptimeRobot's
   incident UI (creates a public-page banner automatically)
2. Post in `#oncall-alerts` with the runbook link
3. DM the top 3 enterprise customers (manually, named accounts)
4. Post a tweet from the @secureline handle:
   "We are investigating reports of degraded performance on
   grc.secureline.in. Updates here every 30 min."
5. Update the status page banner every 30 minutes minimum until resolved
6. Post-mortem within 5 business days, published on the status page
   under "Recent incidents → Postmortem"

## What an auditor will ask for

When your SOC 2 / ISO auditor reviews availability controls:

- **Probe coverage list** (4 services, 5-min cadence) — have it ready
- **Last 90 days of uptime history** — UptimeRobot exports CSV
- **Documented incident response process** — link
  `docs/runbooks/incident-response.md`
- **Notification channels and SLAs** — document on the page itself
- **Post-mortems for any P1 / P2 incident in the audit period**

This is why we publish the page to a custom domain even though the
underlying probes are on a third-party free plan: the auditor wants to
see *secureline.in* on the URL bar, not *uptimerobot.com*.

## What NOT to do

- **Do not build a Statuspage clone from scratch.** It is a 6-week project
- **Do not build it as a feature inside the GRC product.** The status
  page must be on different infra so it is still up when the GRC
  product is down
- **Do not claim 99.99% SLA.** Do not claim any SLA you cannot honour.
  We will commit to 99.9% only after 90 days of soak data
- **Do not auto-publish post-mortems without review.** The post-mortem
  template requires a founder sign-off before publication

## Promotion

- Add a "All systems operational ●" badge to the bottom of every
  authenticated page in the GRC product. Links to status.secureline.in
- Add a status badge to the README.md
- On every customer-onboarding email, link to the status page
- Mention it in the demo (beat 10): "we publish a status page at
  status.secureline.in"

## Migration path

When we hit 100 customers or a real enterprise sale, swap UptimeRobot
for Better Uptime (~$30/mo):

- Multi-region probes (US-east, EU-west, ap-south-1)
- Real status page widget (no Vercel custom build needed)
- Public + private incident pages
- Slack / PagerDuty integration is one-click

Same custom domain, same Vercel front-end as a fallback. Half a day to
swap.

## Security notes

- The UptimeRobot read-only API key lives in Vercel env vars, not in
  source. Rotate every 90 days
- The page is public; no auth. Do not embed any tenant data, customer
  names, or internal hostnames in monitor names
- Subscribe-form recipients: store in a SendGrid list, not in our
  GRC database. Different blast radius. Privacy policy applies
- The status page Vercel project does NOT have access to our prod
  database, API, or any secret beyond the UptimeRobot RO key

## Who owns this

- **Build**: founders (one-off, 2 hours)
- **Operate**: oncall rota
- **Update on incident**: incident commander for that incident
- **Review monthly**: founder reviews the public-facing language
- **Auditor pull-throughs**: GRC manager has read-only access to the
  UptimeRobot dashboard for evidence collection

---

*Status page is the cheapest customer-trust signal we will ever build.
Two hours. Do it before launch, not after.*
