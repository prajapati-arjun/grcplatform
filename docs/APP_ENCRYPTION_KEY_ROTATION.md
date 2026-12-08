# APP_ENCRYPTION_KEY Rotation Runbook

**Owner:** Security Engineering · **Status:** Draft · **Last updated:** 2026-05-19

Rotation playbook for the AES-256-GCM master key used by `CredentialVaultService`. Covers preparation, execution, verification, and the compromise-response variant (used if the current key is suspected leaked).

---

## What this key protects

| Table / column                             | Plaintext                                            | Count cmd                                              |
|--------------------------------------------|------------------------------------------------------|--------------------------------------------------------|
| `integration_credentials.encrypted_data`   | Tenant cloud creds (AWS / Azure / GCP / OCI / Oracle DB) | `SELECT COUNT(*) FROM integration_credentials WHERE deleted_at IS NULL;` |
| `users.mfa_secret` (JSON blob)             | Per-user base32 TOTP secret                          | `SELECT COUNT(*) FROM users WHERE mfa_enabled = true;`  |

If the key is leaked AND an attacker has read access to either of these tables, **every cloud credential and every MFA seed is compromised** — see "Compromise response" below.

---

## Why this is not a 1-hour task

`apps/api/src/common/services/credential-vault.service.ts:98-108` (`decrypt`) **ignores** `payload.keyVersion`. It derives one key at boot from a single `APP_ENCRYPTION_KEY` env var and uses it for every decrypt. Swapping the env var = every existing ciphertext fails GCM auth.

Rotation therefore requires three things in order:

1. **Code change** — add multi-version key dispatch.
2. **Re-encrypt** — migrate every row to the new key version.
3. **Cleanup** — only after every row is migrated, retire the old key.

---

## Phase 0 — Code change ✅ DONE (2026-05-20)

**Status:** shipped on branch `feat/wave-A-eod-2026-05-02`.

`apps/api/src/common/services/credential-vault.service.ts` now supports
up to 3 simultaneous key versions read from these env vars (extend the
`KEY_ENV_VARS` constant for v4+):

  - `APP_ENCRYPTION_KEY`     → keyVersion = 1
  - `APP_ENCRYPTION_KEY_V2`  → keyVersion = 2
  - `APP_ENCRYPTION_KEY_V3`  → keyVersion = 3

Behaviour:
  - `encrypt()` always writes under the highest configured version
  - `decrypt()` dispatches on `payload.keyVersion` (default = 1 for
    pre-refactor rows that didn't carry the field)
  - Boot fails fast if no key is configured
  - Decrypting a row whose version's key has been retired throws a
    clear error naming the missing env var (no silent fallback)

Test coverage: `credential-vault.service.spec.ts` — 13 tests covering
single-version mode (backward compat), rotation in-flight, post-retire
behaviour, legacy payloads without `keyVersion`, and tamper resistance
(GCM auth-tag + ciphertext bit-flip).

Reference implementation (kept here in case anyone needs to see the
shape of the change in a future rotation):

```ts
private readonly keys: Map<number, Buffer>;
private readonly currentKeyVersion: number;

constructor(private readonly configService: ConfigService) {
  const v1 = this.configService.get<string>('APP_ENCRYPTION_KEY');
  const v2 = this.configService.get<string>('APP_ENCRYPTION_KEY_V2');

  this.keys = new Map();
  if (v1) this.keys.set(1, scryptSync(v1, 'secureline-grc-vault', 32));
  if (v2) this.keys.set(2, scryptSync(v2, 'secureline-grc-vault', 32));

  this.currentKeyVersion = Math.max(...this.keys.keys());
  if (!Number.isFinite(this.currentKeyVersion)) {
    throw new Error('At least one of APP_ENCRYPTION_KEY / APP_ENCRYPTION_KEY_V2 must be set');
  }
}

private keyFor(version: number): Buffer {
  const k = this.keys.get(version);
  if (!k) throw new Error(`No key available for keyVersion=${version} (rotation incomplete?)`);
  return k;
}

encrypt(credentials: ConnectorCredentials): EncryptedPayload {
  const iv = randomBytes(16);
  const cipher = createCipheriv(this.algorithm, this.keyFor(this.currentKeyVersion), iv);
  // ... unchanged
  return { encryptedData: encrypted, iv: iv.toString('hex'), authTag: authTag.toString('hex'), keyVersion: this.currentKeyVersion };
}

decrypt(payload: EncryptedPayload): ConnectorCredentials {
  const decipher = createDecipheriv(this.algorithm, this.keyFor(payload.keyVersion ?? 1), iv);
  // ... unchanged
}
```

Add a unit test that round-trips under v1, switches `currentKeyVersion` to 2, and confirms the v1 ciphertext still decrypts.

Deploy and bake **at least 24h before** moving to Phase 1. This change is backwards-compatible (v2 env var is optional).

---

## Phase 1 — Prep (no traffic impact)

1. **Generate the new key:**
   ```bash
   openssl rand -base64 32
   # => RANDOM_BASE64_KEY
   ```
2. **Store in AWS Secrets Manager** (or SSM Parameter Store, whichever your prod uses):
   ```bash
   aws secretsmanager create-secret \
     --name secureline/grc/app-encryption-key-v2 \
     --secret-string "RANDOM_BASE64_KEY" \
     --kms-key-id alias/secureline-grc
   ```
3. **Wire `APP_ENCRYPTION_KEY_V2` into the API task definition** (ECS task / k8s secret / etc.) — read it from Secrets Manager at boot. Do NOT put it in any `.env` committed to git.
4. **Remove `APP_ENCRYPTION_KEY` from `.env`** (the committed copy at `/Users/secureline/Desktop/GRC_Scratch/NEWGRC/.env:48`). Add a `git update-index --skip-worktree .env` reminder if local dev still needs a value, or generate a separate dev-only key.
5. **Add a pre-commit guard** so this never recurs:
   ```bash
   # .git/hooks/pre-commit (or via husky)
   if git diff --cached -U0 -- .env .env.example | grep -E '^\+APP_ENCRYPTION_KEY=[A-Za-z0-9+/=]{20,}'; then
     echo "Refusing to commit a literal APP_ENCRYPTION_KEY value. Use Secrets Manager."
     exit 1
   fi
   ```
6. **Deploy** — v2 key is now loaded in prod but `currentKeyVersion` is still 1 (because `Math.max(1,2)=2`, you'll be writing v2 — see step 7).

> ⚠ Once v2 is the higher number, **all new writes** encrypt under v2 automatically. That's intentional — it limits the volume of v1 rows that still need migrating.

7. **Verify** the v2 key is loaded by hitting a non-sensitive endpoint that exercises the vault (e.g. create a throwaway integration in a staging tenant; confirm the new row has `keyVersion = 2` in DB).

---

## Phase 2 — Re-encrypt existing rows (offline migration, ~minutes for <100k rows)

Write a one-shot script at `apps/api/scripts/rotate-vault-key.ts`:

```ts
// pseudocode — run via `npx ts-node` after Phase 1 deploy is stable
import { PrismaClient } from '@prisma/client';
import { CredentialVaultService } from '../src/common/services/credential-vault.service';

const prisma = new PrismaClient();
const vault = /* ... resolved via Nest standalone app to pick up ConfigService */;

async function migrateIntegrationCredentials() {
  const stale = await prisma.integrationCredential.findMany({ where: { keyVersion: 1, deletedAt: null } });
  for (const row of stale) {
    const plain = vault.decrypt({
      encryptedData: row.encryptedData,
      iv: row.iv,
      authTag: row.authTag,
      keyVersion: row.keyVersion,
    });
    const next = vault.encrypt(plain); // writes under currentKeyVersion=2
    await prisma.integrationCredential.update({
      where: { id: row.id },
      data: {
        encryptedData: next.encryptedData,
        iv: next.iv,
        authTag: next.authTag,
        keyVersion: next.keyVersion,
      },
    });
  }
}

async function migrateMfaSecrets() {
  const users = await prisma.user.findMany({
    where: { mfa_enabled: true, mfa_secret: { not: null } },
    select: { id: true, mfa_secret: true },
  });
  for (const u of users) {
    const blob = u.mfa_secret as any;
    if (blob.keyVersion === 2) continue;
    const plain = vault.decrypt(blob);
    const next = vault.encrypt(plain);
    await prisma.user.update({ where: { id: u.id }, data: { mfa_secret: next as any } });
  }
}
```

Run order:
1. Take a **fresh RDS snapshot** before starting.
2. Run the script against staging. Confirm row counts before/after match (no data lost).
3. Pick 3 random tenants and log a customer in / trigger a CSPM scan — confirm cloud auth still works and TOTP still validates.
4. Run against prod. Lock with a feature flag or a single-runner advisory lock so it can't run twice concurrently.

Log every migrated row id (CSV) to S3 with 90-day retention — proof of work for SOC 2 audit later.

---

## Phase 3 — Verify clean state (24h soak)

```sql
-- Should both return 0:
SELECT COUNT(*) FROM integration_credentials WHERE key_version = 1 AND deleted_at IS NULL;
SELECT COUNT(*) FROM users WHERE mfa_enabled = true AND mfa_secret->>'keyVersion' = '1';
```

If either is non-zero, identify the rows, re-run the migration just for them, and investigate why they were missed (most likely: a row was written under v1 between Phase 1 deploy and Phase 2 start — should not happen if Phase 1 set v2 as the max).

Watch CloudWatch for 24h:
- Spike in 5xx on `POST /v1/integrations/:id/test-connection` (vault decrypt failures)
- Spike in failed MFA logins
- Any `keyVersion=1` rows reappearing (means the script didn't update `currentKeyVersion` correctly)

---

## Phase 4 — Retire the old key

After 7-day soak with no anomalies:

1. Remove `APP_ENCRYPTION_KEY` from prod env / Secrets Manager → restart API → confirm `keys.size === 1` and `currentKeyVersion === 2`.
2. Schedule the v1 Secrets Manager entry for deletion (`aws secretsmanager delete-secret --recovery-window-in-days 30`).
3. Remove the v1 code branch in `credential-vault.service.ts` in the next release (or leave it for the next rotation — your call).

---

## Compromise response (use this variant if `APP_ENCRYPTION_KEY` is known leaked)

The literal current key `hobPxveSX1sxorRoRgKJ4rk3vu4lLELpLXstyFKrEUo=` is in `.env` at the repo root. **If this repo has ever been pushed to a public remote, treat the key as compromised right now.** Run:

```bash
git log --all --full-history -- .env | head -5      # any history?
git remote -v                                        # any remote URL?
```

If history exists AND a remote is reachable from outside, escalate immediately:

1. **Phase 0 + 1 + 2 above, on the fast track** (skip the 24h bake — do it in one go, accept the risk).
2. **Force-rotate every cloud credential** stored under v1, at the customer side:
   - For each IntegrationCredential: notify the tenant_admin, mark the integration `status = SUSPENDED` until they re-store credentials. Do not auto-disable scans — that hides the breach.
   - For AWS assume-role integrations: regenerate the External ID (server-side) and require the customer to update their trust policy.
3. **Force MFA re-enrollment for every user with `mfa_enabled = true`**:
   - Set `mfa_enabled = false`, `mfa_secret = null`, `mfa_recovery_codes = null` for affected users.
   - Email them with the re-enrollment link.
4. **Purge git history of the key**:
   ```bash
   git filter-repo --replace-text <(echo 'hobPxveSX1sxorRoRgKJ4rk3vu4lLELpLXstyFKrEUo=***REMOVED***')
   # then force-push to all remotes
   ```
5. **File the incident** in your IR tracker. SOC 2 §CC7.4 wants a written record.
6. **Notify customers** per your breach-disclosure policy (typically within 72h for material incidents). Even if you can't prove exploitation, key exposure is reportable.

---

## Acceptance criteria for "done"

- [ ] `decrypt()` dispatches on `payload.keyVersion`; unit test covers v1 + v2 round-trip
- [ ] `APP_ENCRYPTION_KEY_V2` provisioned in Secrets Manager and loaded at API boot
- [ ] `APP_ENCRYPTION_KEY` literal removed from committed `.env`
- [ ] Pre-commit guard rejects re-introduction
- [ ] Migration script executed; `key_version = 1` row count is 0 across both tables
- [ ] 24h soak passes with no vault-related 5xx or MFA-fail spikes
- [ ] v1 key removed from Secrets Manager
- [ ] Runbook above marked "Last executed: YYYY-MM-DD" and the next rotation scheduled (90 days)

---

## Why scrypt-with-fixed-salt is fine here (FYI)

`scryptSync(masterKey, 'secureline-grc-vault', 32)` derives the 32-byte AES key deterministically from the master. The fixed salt is **not** a password-hashing weakness — it's a domain-separation tag, equivalent to HKDF info. The master key is already random 32-byte material, so we don't need a unique salt per encryption. Don't change this during rotation.
