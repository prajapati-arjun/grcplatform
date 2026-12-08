# Runbook: Swap `grc-deploy` from AdministratorAccess → Scoped Policy

**Impact:** restricts `grc-deploy` to only what's needed for GRC deploys. Blocks accidental blast radius (no org/billing/IAM-user writes).
**Duration:** ~3 minutes.
**Rollback:** re-attach `AdministratorAccess` (<30 seconds).
**Prerequisites:** root account (or another IAM user with IAM admin) can log in to AWS console as break-glass.

---

## Why

Current state:
```
User: grc-deploy
Policy: AdministratorAccess (full root-equivalent)
Access keys: 1 active
```

This is fine for bootstrapping but is overprovisioned for production. If the key ever leaks, attacker gets full account. Scoped policy limits damage to the GRC workload.

## Safer-than-necessary procedure

We add the scoped policy **first**, **keep** AdministratorAccess attached, test, then remove AdministratorAccess.

### Step 1 — Create managed policy

```bash
cd /Users/secureline/Desktop/GRC_Scratch/NEWGRC

aws iam create-policy \
  --policy-name GRCDeployScoped \
  --policy-document file://ops/block-1/iam-policy-grc-deploy-scoped.json \
  --description "Scoped permissions for GRC deploys (ECR+ECS+RDS+Secrets+S3+CF+ACM+R53+SES+CW)" \
  --query 'Policy.Arn' --output text
# save the ARN:
# arn:aws:iam::312192174347:policy/GRCDeployScoped
```

### Step 2 — Attach to `grc-deploy` (alongside Admin)

```bash
POLICY_ARN=arn:aws:iam::312192174347:policy/GRCDeployScoped
aws iam attach-user-policy \
  --user-name grc-deploy \
  --policy-arn $POLICY_ARN

# verify
aws iam list-attached-user-policies --user-name grc-deploy
# expect: AdministratorAccess + GRCDeployScoped
```

### Step 3 — Break-glass: ensure root MFA + at least one backup path

Before removing AdministratorAccess, verify root is reachable as break-glass:

```bash
# check root has MFA enabled
aws iam get-account-summary --query 'SummaryMap.AccountMFAEnabled'
# expect: 1
```

If not enabled, enable root MFA NOW at https://console.aws.amazon.com/iam/home#/security_credentials (hardware key recommended). Do NOT proceed without this.

### Step 4 — Dry-run the scoped policy for 24 hours (optional but recommended)

Leave both policies attached and do your normal deploys for a day. Check CloudTrail for any AccessDenied events — if scoped policy is missing something, you'll see it.

```bash
# last 24h AccessDenied events for grc-deploy
aws logs filter-log-events \
  --log-group-name /aws/cloudtrail \
  --start-time $(( $(date +%s) - 86400 ))000 \
  --filter-pattern "{ $.userIdentity.userName = \"grc-deploy\" && $.errorCode = \"*AccessDenied*\" }" \
  --region ap-south-1 \
  --max-items 50 \
  --query 'events[].message' --output text | jq -r .eventName 2>/dev/null | sort | uniq -c | sort -rn
```

If you see any denies during normal deploy flow, extend the scoped policy and re-attach. Repeat until clean.

### Step 5 — Detach AdministratorAccess

When confident:

```bash
aws iam detach-user-policy \
  --user-name grc-deploy \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess

# confirm
aws iam list-attached-user-policies --user-name grc-deploy
# expect: only GRCDeployScoped
```

### Step 6 — Smoke-test the full deploy flow

```bash
# 1. Secrets Manager (should work)
aws secretsmanager describe-secret --secret-id grc/prod/app --region ap-south-1

# 2. ECS describe (should work)
aws ecs describe-services --cluster grc-prod-cluster --services grc-api-svc --region ap-south-1 --query 'services[0].status'

# 3. ECR list images (should work)
aws ecr describe-images --repository-name grc-api --region ap-south-1 --query 'imageDetails | length(@)'

# 4. IAM user create (should FAIL — this is the point of scoping)
aws iam create-user --user-name test-should-fail 2>&1 | grep -q "AccessDenied" && echo "✓ scoped policy correctly denies IAM writes"

# 5. Billing read (should FAIL)
aws ce get-cost-and-usage --time-period Start=2026-04-01,End=2026-04-23 --granularity MONTHLY --metrics UnblendedCost 2>&1 | grep -q "AccessDenied" && echo "✓ scoped policy correctly denies billing"
```

---

## Create a separate CI IAM user (`grc-ci`) — recommended

CI actions should be attributable, not commingled with your personal deploys.

```bash
aws iam create-user --user-name grc-ci --tags Key=Purpose,Value=GitHubActions Key=Project,Value=GRC

aws iam attach-user-policy \
  --user-name grc-ci \
  --policy-arn arn:aws:iam::312192174347:policy/GRCDeployScoped

aws iam create-access-key --user-name grc-ci --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text
# copy both — ONE-TIME display
# paste into GitHub repo secrets (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY)
```

---

## Rollback

If anything breaks after Step 5:

```bash
aws iam attach-user-policy \
  --user-name grc-deploy \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
# deploys work again in <30 sec
```

Then fix the scoped policy, re-attach, test, and re-detach Admin.

---

## What I need from you

Reply **`go iam`** to execute Steps 1–2 (create + attach scoped policy, keep Admin for safety). I will NOT detach Admin in the same turn — that's always your manual call after a 24-hour dry-run.
