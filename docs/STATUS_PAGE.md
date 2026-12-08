# Public Status Page

**Owner:** Founders · **Status:** Code shipped — UptimeRobot account
not yet configured · **Last updated:** 2026-05-20

The public-facing status page at `status.grc.secureline.in` (or
`/status` on the main app domain until DNS is split) is the
single source of truth for "is Secureline GRC up?". Two
independent layers feed it:

1. **Live health probe (already wired)** — the page polls
   `/api/v1/health` every 30 seconds and renders a colored dot per
   component. Catches outages faster than UptimeRobot's 1-min minimum
   poll interval. No setup required; works the moment the API is reachable.

2. **UptimeRobot uptime history (needs setup)** — long-running uptime
   percentages, incident timeline, and SMS/Slack alert routing. Requires
   a UptimeRobot account.

## Live probe layer (already shipping)

Path: `apps/web/src/app/(auth)/status/page.tsx`
Source data: `GET /api/v1/health` (apps/api/src/modules/health/health.controller.ts)
Whitelisted in: `apps/web/src/middleware.ts` PUBLIC_PATHS

Nothing to configure. The page is reachable at:

- `https://grc.secureline.in/status` (deployed)
- `http://localhost:3000/status` (local dev)

## UptimeRobot setup (founder TODO)

### Step 1 — Create the account

1. Go to https://uptimerobot.com and sign up.
2. Use `ops@secureline.in` (or your shared ops inbox) so the account
   survives a founder rotation.
3. Free tier covers the first 50 monitors with 5-minute checks.
   Upgrade to Pro ($7/mo) if you want 1-minute checks or SMS alerts.

### Step 2 — Create monitors

Create one HTTP(S) keyword monitor per critical surface:

| Monitor name | URL | Interval | Keyword |
|---|---|---|---|
| API health | `https://api.grc.secureline.in/api/v1/health` | 1 min | `"status":"ok"` |
| Web landing | `https://grc.secureline.in/login` | 5 min | `Welcome back` |
| Status page itself | `https://grc.secureline.in/status` | 5 min | (none, just 200) |

For each, set:

- **Alert contacts:** your phone (SMS), your email, the #ops Slack
  channel (UptimeRobot has a native Slack integration — paste the
  webhook URL from `secureline.slack.com → Apps → Incoming Webhooks`).
- **Maintenance windows:** any scheduled deploy windows you want
  excluded from uptime math.

### Step 3 — Public status page on UptimeRobot

1. UptimeRobot dashboard → **Status Pages** → **New status page**.
2. Slug: `SECURELINE_GRC` — this becomes `stats.uptimerobot.com/SECURELINE_GRC`.
3. Branding: upload the Secureline logo. Use `#4f46e5` as the accent.
4. Components: pick the monitors created in Step 2.
5. Set the **custom domain** to `status.grc.secureline.in`. UptimeRobot
   gives you a CNAME target; add it to your DNS:
   ```
   status.grc.secureline.in   CNAME   stats.uptimerobot.com
   ```
6. Wait for HTTPS to provision (~10 min).

### Step 4 — Wire the in-app status page to UptimeRobot

Once `status.grc.secureline.in` resolves, update the footer link inside
`apps/web/src/app/(auth)/status/page.tsx`:

```tsx
href="https://stats.uptimerobot.com/SECURELINE_GRC"
```

The link is already present — just confirm the slug matches.

Optionally, the in-app page can also consume UptimeRobot's public
JSON feed to display the rolling 90-day uptime number instead of just
the live probe. Endpoint shape:

```
GET https://stats.uptimerobot.com/api/getMonitorList/SECURELINE_GRC?_=<ts>
```

When you wire that, replace the "No incidents reported in the last
90 days" placeholder in `status/page.tsx` with the feed's incident
list.

### Step 5 — Update README + LAUNCH_CHECKLIST

- README badge: change the `status: monitored` badge to link to
  `stats.uptimerobot.com/SECURELINE_GRC` once the public page is live.
- `LAUNCH_CHECKLIST.md` D1: mark ✅ once Steps 1-4 are complete.

## When an incident happens

The status page is purely informational — it doesn't drive incident
response. The flow during an incident:

1. UptimeRobot alerts fire (SMS + Slack).
2. On-call engineer opens an incident in the IR tracker (Notion
   doc per `docs/runbooks/incident-response.md`).
3. On-call manually updates `stats.uptimerobot.com/SECURELINE_GRC` →
   "Add incident" → write a 1-line user-facing description.
4. The in-app `/status` page picks up the API outage automatically
   via the health probe.
5. Post-incident, update the UptimeRobot incident with the RCA and
   timeline. Add a 3-paragraph public summary to
   `grc.secureline.in/blog/incidents/YYYY-MM-DD`.

## What is intentionally NOT on the status page

- Per-tenant data (different tenants on different shards, etc.) —
  privacy, plus operational complexity for zero customer value.
- Performance metrics (p99 latency, etc.) — those live in CloudWatch
  / Grafana, not on a public page where competitors would screenshot
  bad days.
- Anything that requires authentication — by design, status.grc.secureline.in
  must work pre-login and from networks where the cookie auth flow
  may be broken (the case where customers most need it).

## Cost note

Free tier UptimeRobot is sufficient for the launch. Upgrade to Pro
($7/mo) before any enterprise contract — Pro unlocks the
multi-region check + SMS alerts that enterprise security teams ask
about during procurement.
