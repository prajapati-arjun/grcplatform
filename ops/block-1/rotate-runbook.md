# Runbook: Rotate App Secrets (JWT, Refresh, Session, EncryptionKey)

**Impact:** all active user sessions invalidated — every logged-in user must re-login.
**Duration:** ~8 minutes end-to-end.
**Rollback:** <5 min (restore `AWSPREVIOUS` secret version + force ECS redeploy).
**Prerequisites:** new values already generated at `~/.secureline-grc-secrets/rotate-20260423-091425.json`.

---

## Why rotate

1. Current secrets were generated during the Railway/Supabase exploration path and lived in `.env.production.local` files at different times → possible shoulder-surfing / git history leakage risk.
2. The JWT_SECRET-sync fix earlier today proved the current value is **known** to both Vercel env and AWS Secrets Manager — rotation closes the audit loop.
3. Convention: rotate all app-layer secrets at the moment a project transitions from "pre-prod tinkering" to "production-ready". That moment is now.

## What's NOT rotated this turn

- `DB_PASSWORD` / `DATABASE_URL` — RDS password change requires `rds:ModifyDBInstance` + connection drain + simultaneous env update. Done in Block 2 during a scheduled 10-min window.
- `REDIS_URL` — currently a placeholder (22 chars) in Secrets Manager. Addressed in Block 2 when we provision Upstash for real.
- `SMTP_*` — currently empty. Addressed in Block 2 when SES domain verification completes.

---

## Execution order (atomic)

### Step 1 — Snapshot current secret (safety net)

```bash
aws secretsmanager describe-secret \
  --secret-id grc/prod/app --region ap-south-1 \
  --query 'VersionIdsToStages' --output json
```

Confirm there is an `AWSCURRENT` and an `AWSPREVIOUS`. If only `AWSCURRENT`, create one:

```bash
aws secretsmanager get-secret-value \
  --secret-id grc/prod/app --region ap-south-1 \
  --query SecretString --output text > /tmp/current-secret.json
chmod 600 /tmp/current-secret.json
# this file is your break-glass copy; delete after cutover succeeds
```

### Step 2 — Merge new values into existing payload

```bash
# Read current
CURRENT=$(aws secretsmanager get-secret-value \
  --secret-id grc/prod/app --region ap-south-1 \
  --query SecretString --output text)

# Read new
NEW=$(cat ~/.secureline-grc-secrets/rotate-20260423-091425.json)

# Merge (keeps DB_PASSWORD, DATABASE_URL, REDIS_URL, SMTP_*; overwrites the 4 rotated keys)
MERGED=$(jq -n --argjson c "$CURRENT" --argjson n "$NEW" '
  $c + {
    JWT_SECRET:         $n.JWT_SECRET,
    JWT_REFRESH_SECRET: $n.JWT_REFRESH_SECRET,
    SESSION_SECRET:     $n.SESSION_SECRET,
    APP_ENCRYPTION_KEY: $n.APP_ENCRYPTION_KEY
  }')

# Push as a new version (automatically becomes AWSCURRENT, old version becomes AWSPREVIOUS)
aws secretsmanager put-secret-value \
  --secret-id grc/prod/app --region ap-south-1 \
  --secret-string "$MERGED" \
  --query 'VersionId' --output text
```

### Step 3 — Force ECS rolling deploy

The ECS task definition reads secrets via `valueFrom` → this is resolved **at task startup**, not cached. Forcing a new deployment → new tasks pull the new value.

```bash
aws ecs update-service \
  --cluster grc-prod-cluster \
  --service grc-api-svc \
  --force-new-deployment \
  --region ap-south-1 \
  --query 'service.deployments[].{status:status,rolloutState:rolloutState,td:taskDefinition}' \
  --output table
```

Watch the rollout:

```bash
for i in 1 2 3 4 5 6 7 8 9 10; do
  echo "=== poll $i ($(date +%H:%M:%S)) ==="
  aws ecs describe-services \
    --cluster grc-prod-cluster --services grc-api-svc \
    --region ap-south-1 \
    --query 'services[0].deployments[].{st:status,state:rolloutState,run:runningCount,des:desiredCount}' \
    --output table
  sleep 15
done
```

Done when only `PRIMARY / COMPLETED / 1/1` remains.

### Step 4 — Verify API health (JWT verifier wired with new key)

```bash
# Hit the ALB or CloudFront directly and check /health
curl -s https://d38nhq615bf9ap.cloudfront.net/api/v1/health | jq .
# Should return {"status":"ok","db":"ok","ts":"..."}
```

### Step 5 — Update Vercel env (edge middleware uses same JWT_SECRET)

See [`vercel-env-update.md`](./vercel-env-update.md) — but the one-liner (needs CLI login):

```bash
cd apps/web
echo "<paste NEW JWT_SECRET>" | vercel env add JWT_SECRET production
vercel --prod   # triggers redeploy with new env
```

**Until Vercel redeploy finishes, mismatch window exists:** tokens signed by new API fail edge verification (edge still has OLD secret). For a Hobby deployment, redeploy is ~90 seconds. Users hitting `/login` during this window will see auth errors and have to retry.

To minimize user impact, do this **between 2am–4am IST** or post an "expected 2-min auth blip" banner.

### Step 6 — Smoke-test end-to-end

1. Go to https://grc.secureline.in/login
2. Incognito / clear cookies (force fresh JWT)
3. Login with `admin@acme-corp.com`
4. Verify redirect to `/` (dashboard)
5. Open DevTools → Application → Cookies → confirm `grc_access_token` is present
6. Decode token at jwt.io (paste payload only) — confirm `iat` is **after** rotation timestamp

### Step 7 — Purge local secret file (optional)

After you've stored the 4 values in your password manager:

```bash
shred -u ~/.secureline-grc-secrets/rotate-20260423-091425.json
# or: rm ~/.secureline-grc-secrets/rotate-20260423-091425.json
```

---

## Rollback (if ECS tasks fail health check or users report 401 storms)

```bash
# 1. Restore previous secret version
aws secretsmanager update-secret-version-stage \
  --secret-id grc/prod/app --region ap-south-1 \
  --version-stage AWSCURRENT \
  --move-to-version-id $(aws secretsmanager describe-secret \
    --secret-id grc/prod/app --region ap-south-1 \
    --query 'VersionIdsToStages | to_entries[] | select(.value[0]=="AWSPREVIOUS") | .key' \
    --output text)

# 2. Force ECS redeploy
aws ecs update-service \
  --cluster grc-prod-cluster --service grc-api-svc \
  --force-new-deployment --region ap-south-1

# 3. Revert Vercel env
vercel env rm JWT_SECRET production -y
echo "<paste OLD JWT_SECRET from /tmp/current-secret.json>" | vercel env add JWT_SECRET production
vercel --prod
```

Total rollback time: **under 5 minutes**.

---

## Pre-flight checklist

Before typing `go rotate`:

- [ ] Current secret snapshotted to `/tmp/current-secret.json` (chmod 600)
- [ ] You have Vercel CLI logged in (`vercel whoami` returns your user)
- [ ] You know the current ECS cluster + service names (verify in `aws-discovery/` if unsure)
- [ ] You picked a low-traffic window (or don't care about ~2-min auth blip)
- [ ] You have a way to re-login after cutover (you know the seeded demo user email)

Reply **`go rotate`** to execute steps 1–4 + 6 (I'll pause before Step 5 Vercel since that requires your CLI session).
