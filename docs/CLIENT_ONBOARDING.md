# Client Onboarding Runbook

> How to onboard a new client onto the local Secureline GRC portal.
> ~5 minutes per client. Zero AWS, zero cost.

## Pre-flight (one-time setup)

Stack must be running:

```bash
./scripts/Launch\ GRC\ Local.command
```

You log in as super admin: `imashihsmathur@gmail.com` / `Admin@32111`.
Portal at `http://localhost:3000`.

## Step 1 — Create the client's tenant

**UI path:** Settings → Administration → Tenants → "Create Tenant" button

**API equivalent (faster for batch onboarding):**

```bash
TOKEN=$(curl -s -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"imashihsmathur@gmail.com","password":"Admin@32111"}' \
  | python3 -c "import json,sys;print(json.load(sys.stdin)['data']['tokens']['accessToken'])")

curl -X POST http://localhost:3001/api/v1/tenants \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Acme Demo Client",
    "slug": "acme-demo",
    "adminEmail": "client-admin@acme-demo.test"
  }'
```

**Body fields:**
- `name` (required) — display name shown in the portal
- `slug` (required) — URL-safe, lowercase alphanumeric + hyphens; must be globally unique
- `adminEmail` (optional) — informational only; doesn't create the user
- `website`, `logoUrl`, `settings` — all optional

**Response:** `{ id: "<uuid>", name, slug, status: "ACTIVE", ... }` — keep the `id`; you'll need it for step 2.

## Step 2 — Create the client admin user

**UI path:** Administration → Users → "Create User" button

**API:**

```bash
curl -X POST http://localhost:3001/api/v1/users \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "client-admin@acme-demo.test",
    "firstName": "Acme",
    "lastName": "Admin",
    "password": "TempStr0ng!Pass",
    "role": "GRC_ADMIN",
    "tenantId": "<tenant-id-from-step-1>"
  }'
```

**Password rules:** min 8 chars, must include upper + lower + digit + special (`@$!%*?&`).

**Available roles:**

| Role code | Permissions |
|---|---|
| `SUPER_ADMIN` | Cross-tenant; only platform owner needs this |
| `GRC_ADMIN` | Tenant admin — full GRC + integrations management |
| `COMPLIANCE_MANAGER` | Controls + evidence + reports (write); audits (read) |
| `AUDITOR` | Read-only access for internal/external audit review |
| `CONTROL_OWNER` | Owns assigned controls; runs tests, responds to findings |
| `READ_ONLY` | View only |

For a client onboarding, `GRC_ADMIN` is the typical choice.

## Step 3 — Send credentials to the client

Email or DM them:

```
Portal:    http://localhost:3000
           (or the public URL if deployed)
Email:     client-admin@acme-demo.test
Password:  TempStr0ng!Pass

Recommended: change password on first login at /settings/security
Recommended: enable MFA at /settings/security
```

## Step 4 — Client connects their first cloud account

Client logs in → **Settings → Integrations → Connect AWS**.

Wizard walks them through:

1. **Provider** — AWS / Azure / GCP / OCI
2. **Configuration** — name, AWS Account ID, primary region
3. **Credentials** — IAM Role (Assume Role) recommended OR Access Key
   - For Access Key path: must be **permanent `AKIA…` keys** with the `SecurityAudit` policy. STS `ASIA…` keys expire and break scanning.
4. **Test & Connect** — Secureline calls STS to verify; green → save

The auto-scan fires within 30 seconds of a successful test.

## Step 5 — Verify isolation

A quick sanity check that this client cannot see other clients' data:

```bash
# Client logs in
CLIENT_TOKEN=$(curl -s -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"client-admin@acme-demo.test","password":"TempStr0ng!Pass"}' \
  | python3 -c "import json,sys;print(json.load(sys.stdin)['data']['tokens']['accessToken'])")

# Should return only this client's tenant data — not other tenants'
curl -s -H "Authorization: Bearer $CLIENT_TOKEN" \
  http://localhost:3001/api/v1/integrations \
  | python3 -m json.tool
```

If the client sees integrations / findings / users from any other tenant, **stop and report** — that's a tenant-isolation bug. Otherwise, proceed.

## Step 6 — Watch the first scan

In your terminal:

```bash
docker logs -f grc-api-local | grep -E "CSPM scan enqueued|CSPM scan completed|finding"
```

A successful first scan looks like:

```
CSPM scan enqueued: <run-id> job=<n> mode=full
CSPM scan completed: <run-id> findings=<count>
```

Within 60 seconds the client's `/findings` page populates. Each finding auto-maps to the relevant SOC 2 / ISO / PCI / HIPAA / NIST controls.

## Common errors + fixes

| Symptom | Cause | Fix |
|---|---|---|
| `POST /v1/tenants → 400 BAD_REQUEST` | Extra field (e.g. `plan`) in body | Use only `name`, `slug`, `adminEmail`, `website`, `logoUrl`, `settings` |
| `POST /v1/users → 400 BAD_REQUEST` | Password fails regex (no upper / lower / digit / special) | Min 8 chars + upper + lower + digit + `@$!%*?&` |
| `POST /v1/users → 409 CONFLICT` | Email already registered | Use a different email; emails are globally unique |
| Client logs in but sees no menu items | Role lacks permissions | Check user's role in DB; `GRC_ADMIN` gets full access |
| AWS test fails: `roleArn must be a valid AWS IAM ARN` | Pasted account ARN not role ARN | Role ARN format: `arn:aws:iam::ACCOUNT:role/RoleName` |
| AWS test fails with STS keys | `ASIA…` keys expire fast | Use permanent `AKIA…` keys OR IAM Role (AssumeRole) flow |
| Scan completes with 0 findings | Customer's account has no misconfigs (good for them) | Verify in AWS console, or use LocalStack with a public-bucket fixture for demo |

## Tear down a client (rare — usually you keep history)

```bash
# Soft-delete the user (sets status=INACTIVE)
curl -X DELETE http://localhost:3001/api/v1/users/<user-id> \
  -H "Authorization: Bearer $TOKEN"

# Soft-delete the tenant (preserves data; can be restored)
curl -X DELETE http://localhost:3001/api/v1/tenants/<tenant-id> \
  -H "Authorization: Bearer $TOKEN"
```

Hard-delete is intentionally not exposed via API — DB rows survive in case
of audit obligations or legal hold. To purge, write a one-off SQL script.

## Batch onboarding — a script

If you have N clients to onboard at once, save this as `onboard.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail
TOKEN=$(curl -s -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"imashihsmathur@gmail.com","password":"Admin@32111"}' \
  | python3 -c "import json,sys;print(json.load(sys.stdin)['data']['tokens']['accessToken'])")

# Read clients.csv: name,slug,admin_email,admin_first,admin_last,password
while IFS=, read -r NAME SLUG EMAIL FIRST LAST PASS; do
  echo "→ Onboarding $NAME ($SLUG)..."
  TENANT_ID=$(curl -s -X POST http://localhost:3001/api/v1/tenants \
    -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d "{\"name\":\"$NAME\",\"slug\":\"$SLUG\",\"adminEmail\":\"$EMAIL\"}" \
    | python3 -c "import json,sys;print(json.load(sys.stdin)['data']['id'])")
  curl -s -X POST http://localhost:3001/api/v1/users \
    -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d "{\"email\":\"$EMAIL\",\"firstName\":\"$FIRST\",\"lastName\":\"$LAST\",\"password\":\"$PASS\",\"role\":\"GRC_ADMIN\",\"tenantId\":\"$TENANT_ID\"}" \
    >/dev/null
  echo "  ✓ $EMAIL → $TENANT_ID"
done < clients.csv
```

## What's already wired (tested 2026-05-05)

- ✅ Tenant create / list / update / soft-delete
- ✅ User create / list / update / soft-delete (with bcrypt)
- ✅ Role assignment via `UserTenant` membership
- ✅ Password validation (min 8 + complexity)
- ✅ Tenant isolation via Postgres FORCE RLS — verified: a client sees only their tenant's integrations/findings/users
- ✅ Cross-tenant data leak protection — `SUPER_ADMIN` can list all tenants; tenant admins see only their own
- ✅ AWS / Azure / GCP / OCI / Oracle DB integration wizard
- ✅ Auto-scan on connect + 30-min schedule + 1-min realtime (T8 opt-in)
- ✅ Findings → controls auto-mapping
- ✅ Workflow runner v1 (T1) — fires on `finding.severity_high_or_critical`
- ✅ Email notifications (log-only locally; SES if `SES_AWS_KEY` set)
- ✅ Compliance score generator (T7)
- ✅ Risk rater (T6)
- ✅ Audit sampling + retest (T3)

## What to ship before public launch (deferred)

- Self-serve sign-up at `/signup` — currently admin-driven only
- Password reset email flow (right now: admins reset via `PATCH /users/:id`)
- Email-based user invitation flow (`POST /users/invite` is stubbed)
- MFA enforcement for SUPER_ADMIN
- Audit log export endpoint
- Status page at status.secureline.in
