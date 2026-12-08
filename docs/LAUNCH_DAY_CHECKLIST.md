# Launch Day Checklist — What Only You Can Do

> Companion to `LAUNCH_CHECKLIST.md` (the platform-wide list, mostly
> code) and the Cowork handoff prompt. **Every code item in
> `LAUNCH_CHECKLIST.md` is shipped on branch
> `feat/wave-A-eod-2026-05-02`.** What's below is the residual
> human-only work — account creation, DNS access, lawyer review,
> production deploy approval.
>
> Platform domain: **`grc.secureline.in`** (this is the apex of the
> DNS zone the founder manages — every SES/DKIM/status record below
> goes under this name).
>
> Owner: Ashish · Last updated: 2026-05-20 · Status: 4 items pending

---

## How to use this doc

Each section is a self-contained mini-runbook:
- **What** — the goal in one line
- **Why it's not done yet** — what makes it human-only
- **Steps** — the exact actions
- **Verification** — how you know it landed
- **Estimated time** — realistic, assuming no surprises

Work through them in order. The dependencies are explicit; nothing
later depends on something earlier that you haven't done.

> hCaptcha was originally Item 1. It has been removed from the platform
> (2026-05-20) — the signup bot-defence model is now rate-limit + email
> verification + unique constraints. No human action needed.

---

## ☐ Item 1 — SES domain verification for `grc.secureline.in` (~1 hour incl. DNS propagation wait)

**What:** Move email from log-only mode to AWS SES so verification +
password-reset emails actually land in inboxes.

**Why it's not done yet:** Needs AWS console access AND DNS write
access for `grc.secureline.in`. SES domain verification can't be done
via API alone — DKIM record propagation must be observed by SES.

**Steps:**

1. **In AWS SES** (region `us-east-1` unless you specify otherwise):
   - SES console → "Verified identities" → "Create identity" → Domain
   - Domain: `grc.secureline.in`
   - Use **Easy DKIM** (let SES generate the keys).
   - Save.

2. **SES returns 3 CNAME records.** Add all 3 to the
   `grc.secureline.in` DNS zone. They look like:
   ```
   <token1>._domainkey.grc.secureline.in   CNAME   <token1>.dkim.amazonses.com
   <token2>._domainkey.grc.secureline.in   CNAME   <token2>.dkim.amazonses.com
   <token3>._domainkey.grc.secureline.in   CNAME   <token3>.dkim.amazonses.com
   ```
   The `<token1>`, `<token2>`, `<token3>` values are AWS-generated —
   they don't exist until you create the SES identity in step 1, and
   they're unique to your AWS account.

3. **Add the SPF record** (TXT) at the apex of the zone:
   ```
   grc.secureline.in   TXT   "v=spf1 include:amazonses.com ~all"
   ```

4. **Recommended — add DMARC** so receivers can verify our policy:
   ```
   _dmarc.grc.secureline.in   TXT   "v=DMARC1; p=none; rua=mailto:dmarc-reports@grc.secureline.in"
   ```
   `p=none` to start (report-only); promote to `p=quarantine` after a
   week of clean DKIM + SPF alignment.

5. **Wait for SES verification** — usually <5 min, occasionally up to
   72h depending on DNS TTL. Poll with:
   ```
   aws sesv2 get-email-identity --email-identity grc.secureline.in \
     | jq '.VerifiedForSendingStatus'
   ```
   Wait for `true`.

6. **Create an IAM user** with minimum SES permission:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": ["ses:SendEmail", "ses:SendRawEmail"],
       "Resource": "arn:aws:ses:us-east-1:<account-id>:identity/grc.secureline.in"
     }]
   }
   ```
   Generate an access key for this user.

7. **Set in prod env** (NOT committed):
   ```
   SES_AWS_KEY=<access key id>
   SES_AWS_SECRET=<secret access key>
   SES_REGION=us-east-1
   SES_FROM_ADDRESS=noreply@grc.secureline.in
   ```

8. **Move the SES account out of the sandbox** if you haven't already
   (SES console → "Account dashboard" → "Request production access"
   — a 24-hour AWS review, applies once per account).

**Verification:**

- API boot logs print `SES email transport initialised (region: us-east-1)`
  instead of `SMTP_HOST not configured` warning.
- Sign up at https://grc.secureline.in/signup with a real email you
  control. Verification email arrives within 30 seconds. Inspect the
  raw email headers — `dkim=pass d=grc.secureline.in` should appear.

---

## ☐ Item 2 — UptimeRobot account + monitors (~30 min)

**What:** Wire `status.grc.secureline.in` to a real uptime monitor.
The in-app status page already exists at `/status` and polls the
health endpoint every 30s — UptimeRobot adds the long-running
uptime history + alert routing.

**Why it's not done yet:** Account creation + DNS CNAME both require
a human.

**Steps:** See `docs/STATUS_PAGE.md` for the full step-by-step. TL;DR:

1. Sign up at https://uptimerobot.com (free tier is fine for launch).
2. Create 3 monitors:
   - `API health` → `https://api.grc.secureline.in/api/v1/health`,
     keyword `"status":"ok"`, 1-min interval
   - `Web landing` → `https://grc.secureline.in/login`, 5-min
   - `Status page` → `https://grc.secureline.in/status`, 5-min
3. Wire alert contacts: your phone (SMS), `ops@secureline.in`, Slack
   #ops channel.
4. Create the public status page (slug `SECURELINE_GRC`), upload logo,
   set custom domain `status.grc.secureline.in` → CNAME
   `stats.uptimerobot.com`.
5. Once the page is live, update the footer link in
   `apps/web/src/app/(auth)/status/page.tsx` (already references the
   slug; just verify it matches).

**Verification:**

- `https://status.grc.secureline.in` serves the UptimeRobot-branded page.
- Trigger a fake outage (stop the API container) — within 1 minute
  you get SMS + Slack alert.
- The in-app `/status` page also flips to "Degraded performance"
  within 30 seconds.

---

## ☐ Item 3 — Production encryption-key rotation (~2-4 hours incl. soak)

**What:** Rotate `APP_ENCRYPTION_KEY` so the value currently
committed in `.env` is no longer the operative production key.

**Why it's not done yet:** Phase 0 code is shipped (multi-version
key dispatch in `credential-vault.service.ts`). Phase 2 — the actual
rotation — requires prod deploy access AND coordination so customers
don't see a window where credentials can't be decrypted.

**Steps:** Full runbook at `docs/APP_ENCRYPTION_KEY_ROTATION.md`. The
execution tool is `apps/api/scripts/rotate-vault-key.ts` (run via
`npm run vault:rotate`). TL;DR:

1. **Take a fresh RDS snapshot** before doing anything.
2. **Generate the new key:** `openssl rand -base64 32`.
3. **Store both V1 and V2 in AWS Secrets Manager.** Update the prod
   task definition to read both env vars.
4. **Deploy.** New writes now use V2 automatically. Old V1 rows still
   decrypt because Phase 0 code dispatches on `keyVersion`.
5. **Run the rotation script** against the prod DB:
   ```
   DATABASE_URL="postgresql://prod..." \
     APP_ENCRYPTION_KEY="<v1>" \
     APP_ENCRYPTION_KEY_V2="<v2>" \
   npm --prefix apps/api run vault:rotate 2>&1 | tee /tmp/rotate.log
   ```
   Upload the log to `s3://secureline-grc-ops/rotations/`.
6. **Verify zero V1 rows remain:**
   ```sql
   SELECT COUNT(*) FROM integration_credentials WHERE key_version = 1;
   SELECT COUNT(*) FROM users WHERE mfa_secret->>'keyVersion' = '1';
   ```
   Both should return 0.
7. **Soak for 7 days** — watch for any vault-decrypt 5xx in
   CloudWatch.
8. **Retire V1** — remove `APP_ENCRYPTION_KEY` from prod env. Confirm
   the next API boot logs `1 key version loaded; writes use v2`.

**Verification:**

- Smoke-test post-rotation: log in as a real user with MFA enabled.
  TOTP code should still validate (proves `mfa_secret` re-encryption
  worked).
- Trigger a CSPM scan via the integrations page. Should run normally
  (proves `IntegrationCredential.encryptedData` re-encryption worked).
- The committed `.env` literal `hobPxveSX1sxorRoRgKJ4rk3vu4lLELpLXstyFKrEUo=`
  is no longer functional in prod. If you'd previously pushed this
  repo to a public remote, your incident-response checklist still
  applies (see runbook §"Compromise response").

---

## ☐ Item 4 — DPA legal review (~3-7 days depending on lawyer turnaround)

**What:** Get `docs/legal/DPA-template.md` reviewed by a qualified
data-protection lawyer, then finalised as `docs/legal/DPA-v1.0.md`
ready for enterprise customer signature.

**Why it's not done yet:** I can draft. I cannot give legal advice.

**Steps:**

1. Send `docs/legal/DPA-template.md` to your data-protection lawyer.
   The 5 open issues are listed at the bottom of the file — these
   are the questions to focus their review on.

2. Common asks from enterprise customers' procurement teams:
   - Liability cap (Section 13) — most push for an uncapped
     data-protection carveout.
   - Sub-processor notice period (Section 7(b)) — 30 days is
     standard; some EU customers want 60.
   - Breach notification timeline (Section 9) — 48h is tight; 72h
     matches the GDPR Art. 33 controller-to-authority window.
   - Audit rights (Section 10) — frequency + scope is negotiable.

3. Once lawyer signs off, save the finalised version as
   `docs/legal/DPA-v1.0.md`.

4. Update the Terms of Service to reference the DPA:
   - `apps/web/src/app/(auth)/terms/page.tsx`
   - Add a "Data Processing Agreement" section linking to the DPA.

5. Update the marketing site `grc.secureline.in/legal/dpa` to host
   the DPA publicly (or behind a "request a copy" form).

**Verification:**

- DPA-v1.0.md exists and is signed off by the lawyer.
- First enterprise prospect's procurement team signs the DPA without
  asking for material changes (or you incorporate their changes into
  a v1.1).

---

## Independent verification checklist

After items 1-4 are done, verify the platform is ready for public
launch by running through this 4-item smoke test:

```
☐ Open https://grc.secureline.in/signup in a private browser window
  → Form renders, slug-availability check works.
☐ Complete signup with a real email
  → Verification email arrives in inbox within 30 seconds (proves SES).
☐ Click the verification link
  → Auto-logs into the dashboard (proves /verify-email + auth flow).
☐ Open https://status.grc.secureline.in
  → Shows "All systems operational" with green dots (proves UptimeRobot).
☐ Send the DPA-v1.0.md to a friendly enterprise prospect
  → They sign without changes (proves legal review).
```

When all 5 pass, you are ready to announce.

## Pause-the-launch triggers

If any of these happen during the 48h pre-launch soak, postpone
the announcement:

- 5xx rate above 0.1% over a 24h window.
- Any HIGH/CRITICAL CSPM finding on Secureline's OWN AWS account.
- Cross-tenant isolation E2E test going red.
- Any item from this checklist still ☐ open.

(These are restated from `LAUNCH_CHECKLIST.md`'s "Pause-the-launch
triggers" — kept here so a launch-day operator doesn't need to
context-switch between two docs.)
