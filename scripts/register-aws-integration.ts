#!/usr/bin/env ts-node
/**
 * Register the AWS SecurelineGRCReadOnly role integration
 * into the GRC platform database.
 *
 * Credentials are encrypted with AES-256-GCM before storage.
 */

import * as crypto from 'crypto';

const ROLE_ARN = 'arn:aws:iam::312192174347:role/SecurelineGRCReadOnly';
const EXTERNAL_ID = 'secureline-grc-2026';
const ACCOUNT_ID = '312192174347';
const REGION = 'us-east-1';
const INTEGRATION_NAME = 'AWS Production';

function encrypt(plaintext: string, masterKey: string) {
  const key = crypto.scryptSync(masterKey, 'secureline-grc-vault', 32);
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return {
    encryptedData: encrypted,
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    keyVersion: 1,
  };
}

async function main() {
  const encryptionKey = process.env.APP_ENCRYPTION_KEY;
  if (!encryptionKey) {
    console.error('❌ Set APP_ENCRYPTION_KEY first: export APP_ENCRYPTION_KEY=$(openssl rand -base64 32)');
    process.exit(1);
  }

  // Encrypt the assume_role credentials
  const credentials = {
    type: 'assume_role',
    roleArn: ROLE_ARN,
    externalId: EXTERNAL_ID,
  };

  console.log('🔒 Encrypting AWS credentials...');
  const encrypted = encrypt(JSON.stringify(credentials), encryptionKey);
  console.log('✅ Encrypted.\n');

  try {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();

    // Find the tenant
    let tenant = await prisma.tenant.findFirst({ where: { slug: 'acme-corp' } });
    if (!tenant) tenant = await prisma.tenant.findFirst();
    if (!tenant) {
      console.error('❌ No tenant found. Run: npx prisma db seed');
      process.exit(1);
    }

    console.log(`📋 Tenant: ${tenant.name} (${tenant.id})`);

    // Create credential record
    const credential = await prisma.integrationCredential.create({
      data: {
        tenantId: tenant.id,
        provider: 'AWS',
        label: 'SecurelineGRCReadOnly - Assume Role',
        credentialType: 'assume_role',
        encryptedData: encrypted.encryptedData,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
      },
    });

    // Create integration record
    const integration = await prisma.integration.create({
      data: {
        tenantId: tenant.id,
        provider: 'AWS',
        name: INTEGRATION_NAME,
        description: `AWS account ${ACCOUNT_ID} (us-east-1) via SecurelineGRCReadOnly role`,
        status: 'CONNECTED',
        config: {
          accountId: ACCOUNT_ID,
          region: REGION,
          roleArn: ROLE_ARN,
        },
        credentialId: credential.id,
        enabledCapabilities: [
          'asset_discovery',
          'compliance_sync',
          'evidence_collection',
          'control_monitoring',
        ],
        syncScheduleCron: '0 */6 * * *',
      },
    });

    await prisma.$disconnect();

    console.log('');
    console.log('╔══════════════════════════════════════════════════════════╗');
    console.log('║  ✅ AWS Integration Registered Successfully!            ║');
    console.log('╠══════════════════════════════════════════════════════════╣');
    console.log(`║  Integration ID: ${integration.id}`);
    console.log(`║  Credential ID:  ${credential.id}`);
    console.log(`║  Account:        ${ACCOUNT_ID}`);
    console.log(`║  Region:         ${REGION}`);
    console.log(`║  Role ARN:       ${ROLE_ARN}`);
    console.log(`║  External ID:    ${EXTERNAL_ID}`);
    console.log(`║  Capabilities:   All 4 enabled`);
    console.log(`║  Sync Schedule:  Every 6 hours`);
    console.log('╠══════════════════════════════════════════════════════════╣');
    console.log('║  Open the GRC platform → Settings → Integrations       ║');
    console.log('║  to see your connected AWS account!                     ║');
    console.log('╚══════════════════════════════════════════════════════════╝');
    console.log('');

  } catch (err: any) {
    console.error(`❌ Error: ${err.message}`);
    console.log('\nEnsure PostgreSQL is running and migrations are applied:');
    console.log('  docker compose -f infrastructure/docker/docker-compose.yml up -d');
    console.log('  cd apps/api && npx prisma migrate dev');
  }
}

main();
