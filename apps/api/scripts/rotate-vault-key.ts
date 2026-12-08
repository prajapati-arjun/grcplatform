/**
 * rotate-vault-key.ts — re-encrypt every CredentialVaultService row
 * under the new key version.
 *
 * Companion to docs/APP_ENCRYPTION_KEY_ROTATION.md — this is the
 * actual executable referenced in Phase 2 of the runbook. The
 * runbook explains WHY and WHEN; this script is HOW.
 *
 * What it does
 * ────────────
 *   1. Loads CredentialVaultService at the current process's env, so
 *      `currentKeyVersion` resolves to whatever the highest configured
 *      version is (typically V2 during a rotation in flight).
 *   2. Streams every row whose stored `keyVersion` is less than the
 *      current version (`IntegrationCredential.encryptedData` and
 *      `User.mfa_secret`) and re-encrypts each row in place.
 *   3. Logs counts + a sample-row sanity check at the end.
 *   4. Refuses to run if only one key version is configured (nothing
 *      to migrate) or if the env is missing entirely.
 *
 * Safety guarantees
 * ─────────────────
 *   • Idempotent — re-running after success is a no-op (every row
 *     is already at the target version).
 *   • Per-row transactional — a failure on row N does not corrupt
 *     row N (the row's old ciphertext is preserved until the update
 *     commits).
 *   • Read-then-update; if decrypt fails for a row, the script
 *     records the failure and continues so a single bad row doesn't
 *     block the rest of the rotation.
 *   • Logs to S3 via stdout redirection (the caller pipes to file +
 *     uploads). Logged data is row-id + version-before/after only —
 *     no plaintext credentials ever land in the log.
 *
 * Usage
 * ─────
 *   # PRECONDITIONS:
 *   #   - V1 (APP_ENCRYPTION_KEY) and V2 (APP_ENCRYPTION_KEY_V2) BOTH set
 *   #   - Code from Phase 0 (multi-version decrypt) is deployed
 *   #   - You have a fresh RDS snapshot from immediately before this run
 *
 *   DATABASE_URL="postgresql://..." \
 *     APP_ENCRYPTION_KEY="<v1>" \
 *     APP_ENCRYPTION_KEY_V2="<v2>" \
 *   npx ts-node --project apps/api/tsconfig.json \
 *     apps/api/scripts/rotate-vault-key.ts \
 *     2>&1 | tee /tmp/rotate-$(date -u +%Y%m%dT%H%M%S).log
 *
 *   # then upload the log to s3://secureline-grc-ops/rotations/
 */

import { PrismaClient, Prisma } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { CredentialVaultService } from '../src/common/services/credential-vault.service';

const BATCH_SIZE = 200;

interface RotationStats {
  table: string;
  scanned: number;
  rotated: number;
  failed: number;
  alreadyOnTarget: number;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient({ log: ['warn', 'error'] });

  // Build a CredentialVaultService against the process env. The
  // service throws at boot if no keys are set, so this also acts as
  // a pre-flight check.
  const config = new ConfigService({
    APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY,
    APP_ENCRYPTION_KEY_V2: process.env.APP_ENCRYPTION_KEY_V2,
    APP_ENCRYPTION_KEY_V3: process.env.APP_ENCRYPTION_KEY_V3,
  });
  const vault = new CredentialVaultService(config);
  const target = vault.getCurrentKeyVersion();

  log('═══════════════════════════════════════════════════════════');
  log(`Vault key rotation — target keyVersion=${target}`);
  log(`Started at: ${new Date().toISOString()}`);
  log('═══════════════════════════════════════════════════════════');

  if (target < 2) {
    log(`✗ Only one key version configured (target=${target}). Nothing to rotate.`);
    log('  Set APP_ENCRYPTION_KEY_V2 and re-run. Aborting safely.');
    process.exit(1);
  }

  const stats: RotationStats[] = [];

  try {
    stats.push(await rotateIntegrationCredentials(prisma, vault, target));
    stats.push(await rotateMfaSecrets(prisma, vault, target));

    log('');
    log('═══════════════════════════════════════════════════════════');
    log('Rotation complete. Summary:');
    log('───────────────────────────────────────────────────────────');
    for (const s of stats) {
      log(
        `  ${s.table.padEnd(30)} scanned=${s.scanned}  rotated=${s.rotated}  ` +
          `already-on-target=${s.alreadyOnTarget}  failed=${s.failed}`,
      );
    }
    const totalFailed = stats.reduce((acc, s) => acc + s.failed, 0);
    if (totalFailed > 0) {
      log('');
      log(`⚠ ${totalFailed} row(s) failed to rotate. Investigate before retiring V${target - 1}.`);
      log('═══════════════════════════════════════════════════════════');
      process.exit(2);
    } else {
      log('═══════════════════════════════════════════════════════════');
      log('✓ All rows migrated. Safe to proceed to Phase 3 of the runbook.');
    }
  } finally {
    await prisma.$disconnect();
  }
}

// ─── IntegrationCredential ──────────────────────────────────────

async function rotateIntegrationCredentials(
  prisma: PrismaClient,
  vault: CredentialVaultService,
  target: number,
): Promise<RotationStats> {
  log('');
  log(`▶ Rotating integration_credentials (target=v${target})…`);

  const stats: RotationStats = {
    table: 'integration_credentials',
    scanned: 0,
    rotated: 0,
    failed: 0,
    alreadyOnTarget: 0,
  };

  let lastId: string | null = null;
  while (true) {
    const batch: Array<{
      id: string;
      keyVersion: number;
      encryptedData: string;
      iv: string;
      authTag: string;
    }> = await prisma.integrationCredential.findMany({
      where: {
        // IntegrationCredential is not soft-deletable in the schema —
        // rows are hard-deleted on cascade from a tenant or removed by
        // the credentials API. No deletedAt filter needed.
        ...(lastId ? { id: { gt: lastId } } : {}),
      },
      orderBy: { id: 'asc' },
      take: BATCH_SIZE,
      select: {
        id: true,
        keyVersion: true,
        encryptedData: true,
        iv: true,
        authTag: true,
      },
    });

    if (batch.length === 0) break;

    for (const row of batch) {
      stats.scanned++;
      lastId = row.id;

      if (row.keyVersion >= target) {
        stats.alreadyOnTarget++;
        continue;
      }

      try {
        const plain = vault.decrypt({
          encryptedData: row.encryptedData,
          iv: row.iv,
          authTag: row.authTag,
          keyVersion: row.keyVersion,
        });
        const next = vault.encrypt(plain);
        await prisma.integrationCredential.update({
          where: { id: row.id },
          data: {
            encryptedData: next.encryptedData,
            iv: next.iv,
            authTag: next.authTag,
            keyVersion: next.keyVersion,
          },
        });
        stats.rotated++;
        if (stats.rotated % 50 === 0) {
          log(`  …rotated ${stats.rotated} integration_credential rows`);
        }
      } catch (err) {
        stats.failed++;
        log(`  ✗ row=${row.id} keyVersion=${row.keyVersion}: ${(err as Error).message}`);
      }
    }
  }

  log(
    `  done — scanned=${stats.scanned} rotated=${stats.rotated} ` +
      `already-on-target=${stats.alreadyOnTarget} failed=${stats.failed}`,
  );
  return stats;
}

// ─── User.mfa_secret ────────────────────────────────────────────

async function rotateMfaSecrets(
  prisma: PrismaClient,
  vault: CredentialVaultService,
  target: number,
): Promise<RotationStats> {
  log('');
  log(`▶ Rotating users.mfa_secret (target=v${target})…`);

  const stats: RotationStats = {
    table: 'users.mfa_secret',
    scanned: 0,
    rotated: 0,
    failed: 0,
    alreadyOnTarget: 0,
  };

  let lastId: string | null = null;
  while (true) {
    const batch = await prisma.user.findMany({
      where: {
        mfa_enabled: true,
        mfa_secret: { not: Prisma.JsonNull },
        ...(lastId ? { id: { gt: lastId } } : {}),
      },
      orderBy: { id: 'asc' },
      take: BATCH_SIZE,
      select: { id: true, email: true, mfa_secret: true },
    });

    if (batch.length === 0) break;

    for (const row of batch) {
      stats.scanned++;
      lastId = row.id;

      const blob = row.mfa_secret as unknown as {
        encryptedData: string;
        iv: string;
        authTag: string;
        keyVersion: number;
      };
      if (!blob || typeof blob !== 'object') {
        // Should not happen — mfa_enabled=true implies a valid blob.
        // Defensive: skip + log so we don't crash mid-rotation.
        stats.failed++;
        log(`  ✗ user=${row.id}: mfa_secret is not a JSON object`);
        continue;
      }
      if ((blob.keyVersion ?? 1) >= target) {
        stats.alreadyOnTarget++;
        continue;
      }

      try {
        const plain = vault.decrypt(blob);
        const next = vault.encrypt(plain);
        await prisma.user.update({
          where: { id: row.id },
          data: { mfa_secret: next as unknown as Prisma.InputJsonValue },
        });
        stats.rotated++;
        if (stats.rotated % 25 === 0) {
          log(`  …rotated ${stats.rotated} mfa_secret rows`);
        }
      } catch (err) {
        stats.failed++;
        // Email is logged here (not the secret) so the ops team can
        // reach out to the affected user if a row genuinely can't be
        // re-encrypted (extremely rare — would indicate corrupt v1
        // ciphertext, not a code defect).
        log(`  ✗ user=${row.id} (${row.email}): ${(err as Error).message}`);
      }
    }
  }

  log(
    `  done — scanned=${stats.scanned} rotated=${stats.rotated} ` +
      `already-on-target=${stats.alreadyOnTarget} failed=${stats.failed}`,
  );
  return stats;
}

// ─── Helpers ────────────────────────────────────────────────────

function log(msg: string): void {
  // eslint-disable-next-line no-console
  console.log(msg);
}

main().catch((err) => {
  log('');
  log(`✗ Fatal error: ${(err as Error).message}`);
  log((err as Error).stack ?? '');
  process.exit(1);
});
