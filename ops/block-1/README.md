# Block 1 — Day-1 Access, Secrets Rotation, Production Hardening

> Status: **Drafts ready, cutover pending your go-ahead.**
> Owner: claude (drafted) → you (approve + execute cutover steps)
> Generated: 2026-04-23

---

## 0. TL;DR — What I did, what you do

| Step | Who | State | Artifact |
|------|-----|-------|----------|
| 1. Generate 4 fresh app secrets (48-byte base64) | claude | ✅ done | `~/.secureline-grc-secrets/rotate-<ts>.json` (0600) |
| 2. Draft scoped IAM policy (replace AdministratorAccess) | claude | ✅ done | [`iam-policy-grc-deploy-scoped.json`](./iam-policy-grc-deploy-scoped.json) |
| 3. Draft Vercel env update commands | claude | ✅ done | [`vercel-env-update.md`](./vercel-env-update.md) |
| 4. Draft Route 53 / ACM / CloudFront plan for `api.secureline.in` | claude | ✅ done | [`dns-api-subdomain.md`](./dns-api-subdomain.md) |
| 5. Draft GitHub PAT scopes + CI/CD workflow skeleton | claude | ✅ done | [`github-ci-cd.md`](./github-ci-cd.md) |
| 6. **Execute rotation** (Secrets Manager + ECS redeploy + Vercel env) | claude + you | ⏸️ awaiting your `go` | [`rotate-runbook.md`](./rotate-runbook.md) |
| 7. **Swap IAM** (AdministratorAccess → scoped policy) | you | ⏸️ awaiting you | [`iam-swap-runbook.md`](./iam-swap-runbook.md) |
| 8. Provision `api.secureline.in` (ACM cert + CF alt domain + CNAME) | claude + you | ⏸️ awaiting your DNS access | [`dns-api-subdomain.md`](./dns-api-subdomain.md) |

---

## 1. Current posture (what I found)

| Area | Current | Target (Block 1) | Gap |
|------|---------|------------------|-----|
| AWS root account | ACTIVE, has access keys (implied) | **Lock root, MFA only, no keys** | You must verify in IAM console |
| `grc-deploy` IAM user | `AdministratorAccess` (full admin) | Scoped: ECR + ECS + RDS + Secrets + S3 + CF + SES + ACM + R53 | Swap runbook drafted |
| AWS Secrets Manager `grc/prod/app` | 4 app secrets in use + DB/Redis URLs + empty SMTP | Rotate JWT/Refresh/Session/EncryptionKey | Rotation runbook drafted, awaiting `go` |
| Vercel env (frontend) | `JWT_SECRET` synced to API | Rotate in lockstep with API | Drafted, manual CLI/dashboard step |
| Route 53 hosted zone for `secureline.in` | ❌ not in this AWS account | Decide: import to AWS or keep external | Needs your decision |
| `api.secureline.in` | ❌ does not exist | CloudFront alt domain + ACM cert (us-east-1) | ACM request drafted |
| GitHub Actions CI/CD | ❌ no pipeline | Auto-build → ECR → ECS deploy on `main` | Workflow drafted |
| Backups | Default RDS 7-day | 35-day retention + manual snapshots before every release | `iam-swap-runbook.md` covers |
| Logs | CloudWatch `/ecs/grc-api` default retention | **30-day retention, encryption at rest** | Covered in runbook |

---

## 2. Read order

1. Read this file (you're here).
2. Read [`rotate-runbook.md`](./rotate-runbook.md) — understand impact (all users re-login).
3. Read [`iam-swap-runbook.md`](./iam-swap-runbook.md) — understand blast radius of policy change.
4. Read [`dns-api-subdomain.md`](./dns-api-subdomain.md) — confirm where `secureline.in` DNS lives today.
5. Read [`github-ci-cd.md`](./github-ci-cd.md) — approve the secrets list before PAT creation.
6. Reply `go rotate` / `go iam` / `go dns` / `go ci` — each is independent, I'll execute.

---

## 3. Blast-radius summary

| Runbook | If it goes wrong | Rollback time |
|---------|------------------|---------------|
| Rotate secrets | All users 401 until re-login; next ECS task fails health check if JWT mismatch | <5 min — restore `AWSPREVIOUS` version + force new ECS deploy |
| IAM swap | You can't deploy until policy fix | <2 min — re-attach AdministratorAccess as break-glass |
| DNS for `api.secureline.in` | Frontend keeps hitting CloudFront default domain (no regression) | N/A (additive) |
| GitHub CI wiring | First workflow run fails; subsequent pushes don't deploy automatically | N/A (manual deploy still works) |

All four are **additive or reversible**. None block existing production traffic.

---

## 4. What I will NOT do in Block 1 (explicit)

Deferred to later blocks:

- Rotate RDS master password (needs maintenance window + coordinated DB_PASSWORD update across ECS + any external tool) → Block 6
- Rotate Vercel team token / create new team-scoped token → Block 6
- Move DNS to Route 53 if currently at another registrar → Block 6 (additive, no urgency)
- Enable AWS GuardDuty / Security Hub / Config → Block 7 (cost + alert tuning)
- Set up WAF rules → Block 7 (needs traffic baseline first)
- Rotate the long-lived AWS access key on your laptop → Block 2 (after you confirm the scoped policy works)

---

## 5. Secrets file location + hygiene

The 4 rotated values live at:

```
~/.secureline-grc-secrets/rotate-20260423-091425.json   (0600, owner-only)
```

Do **not** commit this directory. It's outside the repo and chmod'd 600. After you paste the values into:
- AWS Secrets Manager (`grc/prod/app`)
- Vercel prod env (`JWT_SECRET`)
- Your password manager (all 4 + timestamp for audit trail)

… you can `shred -u` or `rm` the file — everything is stored authoritatively in Secrets Manager + Vercel + your password manager after rotation.
