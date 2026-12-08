/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * apps/api/scripts/local-bootstrap.js
 *
 * Minimum seed for the local Docker stack: creates one tenant, six
 * system roles (matching the prod seed), and the demo admin user
 * `admin@acme-corp.com` with bcrypt-hashed password `Demo123!`.
 *
 * Why a separate JS script (not the existing prisma/seed.ts)?
 *   The production seed uses ts-node + tsconfig-paths + the workspace
 *   tsconfig.base.json which lives at the monorepo root. The runner
 *   container only has apps/api/. Rather than mount the whole monorepo
 *   into the container or reinstall ts-node + workspace tsconfigs at
 *   runtime, this plain-JS bootstrap uses the already-installed
 *   Prisma client + bcrypt (both runtime deps) to write just enough
 *   rows for the user to log in and exercise the platform.
 *
 * Idempotent — `upsert` everywhere; safe to re-run on every boot.
 *
 * To extend (more demo data — frameworks, controls, evidence, etc.):
 *   keep using `upsert` here, OR run the full ts-node-based seed
 *   manually after `docker compose exec api`.
 */

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

const TENANT_SLUG = 'acme-corp';
const TENANT_NAME = 'Acme Corporation';
const ADMIN_EMAIL = 'admin@acme-corp.com';
const ADMIN_FIRST_NAME = 'Alexandra';
const ADMIN_LAST_NAME = 'Chen';
const ADMIN_PASSWORD = 'Demo123!';
const BCRYPT_ROUNDS = 12;

const SYSTEM_ROLES = [
  {
    code: 'SUPER_ADMIN',
    name: 'Super Administrator',
    description: 'Platform-wide administrator with full access across every tenant.',
    permissions: ['*'],
  },
  {
    code: 'GRC_ADMIN',
    name: 'GRC Administrator',
    description: 'Tenant-scoped administrator responsible for the full GRC program.',
    permissions: ['*'],
  },
  {
    code: 'COMPLIANCE_MANAGER',
    name: 'Compliance Manager',
    description: 'Owns the compliance calendar, framework mappings, and evidence approvals.',
    permissions: [
      'controls.read',
      'controls.write',
      'evidence.read',
      'evidence.review',
      'reports.read',
      'reports.generate',
    ],
  },
  {
    code: 'AUDITOR',
    name: 'Auditor',
    description: 'Read-only access for internal and external audit review.',
    permissions: [
      'controls.read',
      'evidence.read',
      'audits.read',
      'findings.read',
      'reports.read',
    ],
  },
  {
    code: 'CONTROL_OWNER',
    name: 'Control Owner',
    description: 'Owns assigned controls, runs tests, and responds to findings.',
    permissions: [
      'controls.read',
      'controls.test',
      'evidence.upload',
      'findings.read',
    ],
  },
  {
    code: 'EXECUTIVE_VIEWER',
    name: 'Executive Viewer',
    description: 'Dashboard-only read access for executives and observers.',
    permissions: ['compliance.read', 'reports.read'],
  },
];

async function main() {
  console.log('[local-bootstrap] starting...');

  // 1. Tenant — upsert by slug.
  const tenant = await prisma.tenant.upsert({
    where: { slug: TENANT_SLUG },
    update: {},
    create: {
      name: TENANT_NAME,
      slug: TENANT_SLUG,
      status: 'ACTIVE',
      settings: {
        plan: 'enterprise',
        timezone: 'UTC',
        date_format: 'MMM D, YYYY',
      },
    },
  });
  console.log(`[local-bootstrap] tenant ok  slug=${tenant.slug}  id=${tenant.id}`);

  // 2. System roles — upsert by code (system roles have tenant_id NULL).
  //    The Role model's unique key is `code` alone, so this naturally
  //    keeps existing rows + just refreshes name/description/perms.
  const roles = {};
  for (const r of SYSTEM_ROLES) {
    const role = await prisma.role.upsert({
      where: { code: r.code },
      update: {
        name: r.name,
        description: r.description,
        permissions: r.permissions,
      },
      create: {
        tenant_id: null,
        code: r.code,
        name: r.name,
        description: r.description,
        permissions: r.permissions,
        is_system: true,
      },
    });
    roles[r.code] = role;
  }
  console.log(`[local-bootstrap] roles ok  count=${Object.keys(roles).length}`);

  // 3. Admin user. external_id is required and unique — local accounts
  //    use the convention `local-<email>` (matches the production seed
  //    so the user looks identical to a prod-seeded admin).
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, BCRYPT_ROUNDS);
  const adminUser = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    update: {
      password_hash: passwordHash,
      first_name: ADMIN_FIRST_NAME,
      last_name: ADMIN_LAST_NAME,
      status: 'ACTIVE',
    },
    create: {
      external_id: `local-${ADMIN_EMAIL}`,
      email: ADMIN_EMAIL,
      first_name: ADMIN_FIRST_NAME,
      last_name: ADMIN_LAST_NAME,
      password_hash: passwordHash,
      status: 'ACTIVE',
    },
  });
  console.log(`[local-bootstrap] admin user ok  email=${adminUser.email}  id=${adminUser.id}`);

  // 4. Membership — link admin → Acme tenant with GRC_ADMIN role.
  //    UserTenant unique key is (user_id, tenant_id). We can't use
  //    upsert directly without that compound being declared @@unique,
  //    so check + create.
  const grcAdminRole = roles['GRC_ADMIN'];
  const existingMembership = await prisma.userTenant.findFirst({
    where: { user_id: adminUser.id, tenant_id: tenant.id },
  });
  if (!existingMembership) {
    await prisma.userTenant.create({
      data: {
        user_id: adminUser.id,
        tenant_id: tenant.id,
        role_id: grcAdminRole.id,
        is_default: true,
      },
    });
    console.log('[local-bootstrap] membership created (GRC_ADMIN @ Acme)');
  } else {
    // Refresh role + default flag in case someone changed it.
    await prisma.userTenant.update({
      where: { id: existingMembership.id },
      data: { role_id: grcAdminRole.id, is_default: true },
    });
    console.log('[local-bootstrap] membership refreshed');
  }

  console.log('');
  console.log('================================================================');
  console.log(' Local stack is ready to use.');
  console.log('   URL:       http://localhost:3000');
  console.log(`   Email:     ${ADMIN_EMAIL}`);
  console.log(`   Password:  ${ADMIN_PASSWORD}`);
  console.log('   Role:      GRC_ADMIN');
  console.log('================================================================');
  console.log('');
}

main()
  .catch((err) => {
    console.error('[local-bootstrap] FAILED:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
