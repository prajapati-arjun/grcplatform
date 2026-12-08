/**
 * provision-tenant.ts — Secureline GRC Platform
 *
 * Atomically provisions a new paying-client Tenant + first GRC_ADMIN User +
 * UserTenant membership in a single Prisma transaction. If anything fails the
 * DB is left untouched — no orphan rows, no partial state.
 *
 * Why this exists: the full SMTP invite flow (magic-link / email verification)
 * is parked until post-launch. This script bridges the gap so ops can spin up
 * a real client in < 60 s and hand credentials over 1Password / Signal.
 *
 * Usage (run from repo root or inside the ECS task — set DATABASE_URL first):
 *   DATABASE_URL="postgresql://..." \
 *   npx ts-node --project apps/api/tsconfig.json apps/api/scripts/provision-tenant.ts \
 *     --tenant-name "Acme Industries" \
 *     --tenant-slug "acme-industries" \
 *     --admin-email "founder@acme.com" \
 *     --admin-first "Alice" \
 *     --admin-last  "Chen" \
 *     --admin-password "TempPass123!"
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

// ─────────────────────────────────────────────────────────────────────────────
// Argument parsing (no extra deps — raw process.argv)
// ─────────────────────────────────────────────────────────────────────────────

interface Args {
  tenantName: string;
  tenantSlug: string;
  adminEmail: string;
  adminFirst: string;
  adminLast: string;
  adminPassword: string;
  plan: string;
  region: string;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);

  function flag(name: string): string | undefined {
    const idx = argv.indexOf(name);
    if (idx === -1) return undefined;
    return argv[idx + 1];
  }

  const required: Record<string, string> = {
    '--tenant-name': 'tenantName',
    '--tenant-slug': 'tenantSlug',
    '--admin-email': 'adminEmail',
    '--admin-first': 'adminFirst',
    '--admin-last':  'adminLast',
    '--admin-password': 'adminPassword',
  };

  const missing: string[] = [];
  const result: Partial<Args> = {};

  for (const [flag_name, key] of Object.entries(required)) {
    const val = flag(flag_name);
    if (!val) {
      missing.push(flag_name);
    } else {
      (result as Record<string, string>)[key] = val;
    }
  }

  if (missing.length > 0) {
    console.error(`✗ Missing required flags: ${missing.join(', ')}`);
    console.error(`
Usage:
  npx ts-node scripts/provision-tenant.ts \\
    --tenant-name  "Acme Industries"    \\
    --tenant-slug  "acme-industries"    \\
    --admin-email  "founder@acme.com"   \\
    --admin-first  "Alice"              \\
    --admin-last   "Chen"               \\
    --admin-password "TempPass123!"     \\
    [--plan professional]               \\
    [--region us-east-1]
`);
    process.exit(1);
  }

  result.plan   = flag('--plan')   ?? 'professional';
  result.region = flag('--region') ?? 'us-east-1';

  return result as Args;
}

// ─────────────────────────────────────────────────────────────────────────────
// Validation helpers
// ─────────────────────────────────────────────────────────────────────────────

function validateSlug(slug: string): void {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    console.error(`✗ --tenant-slug must be lowercase alphanumeric with hyphens only (e.g. "acme-industries").`);
    process.exit(1);
  }
}

function validateEmail(email: string): void {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error(`✗ --admin-email "${email}" does not look like a valid email address.`);
    process.exit(1);
  }
}

function validatePassword(password: string): void {
  if (password.length < 8) {
    console.error(`✗ --admin-password must be at least 8 characters.`);
    process.exit(1);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Main provisioning logic
// ─────────────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = parseArgs();

  // Normalise
  args.adminEmail = args.adminEmail.toLowerCase().trim();
  args.tenantSlug = args.tenantSlug.toLowerCase().trim();

  // Local validation before hitting the DB
  validateSlug(args.tenantSlug);
  validateEmail(args.adminEmail);
  validatePassword(args.adminPassword);

  const prisma = new PrismaClient({
    log: [], // keep output clean; errors surface via catch
  });

  try {
    const result = await prisma.$transaction(async (tx) => {

      // ── Step 1: Uniqueness pre-flight ────────────────────────────────────

      const existingTenant = await tx.tenant.findUnique({
        where: { slug: args.tenantSlug },
        select: { id: true },
      });
      if (existingTenant) {
        throw new Error(
          `Tenant slug "${args.tenantSlug}" is already taken (tenant id: ${existingTenant.id}). ` +
          `Choose a different --tenant-slug.`,
        );
      }

      const existingUser = await tx.user.findUnique({
        where: { email: args.adminEmail },
        select: { id: true },
      });
      if (existingUser) {
        throw new Error(
          `Email "${args.adminEmail}" is already registered (user id: ${existingUser.id}). ` +
          `This user exists globally — use a different --admin-email or invite them via the UI instead.`,
        );
      }

      // ── Step 2: Create Tenant ────────────────────────────────────────────

      const tenant = await tx.tenant.create({
        data: {
          name:     args.tenantName,
          slug:     args.tenantSlug,
          status:   'ACTIVE',
          settings: {
            plan:   args.plan,
            region: args.region,
          },
        },
        select: { id: true, name: true, slug: true },
      });

      // ── Step 3: Resolve system GRC_ADMIN role ────────────────────────────

      const grcAdminRole = await tx.role.findFirst({
        where: {
          code:      'GRC_ADMIN',
          tenant_id: null,
          is_system: true,
        },
        select: { id: true, code: true },
      });

      if (!grcAdminRole) {
        throw new Error(
          `System role GRC_ADMIN not found. Run \`npm run db:seed\` first — ` +
          `the GRC_ADMIN system role must be present before provisioning tenants.`,
        );
      }

      // ── Step 4: Hash password + create User ─────────────────────────────

      const passwordHash = await bcrypt.hash(args.adminPassword, 12);

      const user = await tx.user.create({
        data: {
          email:         args.adminEmail,
          first_name:    args.adminFirst,
          last_name:     args.adminLast,
          password_hash: passwordHash,
          status:        'ACTIVE',
          // Keycloak subject placeholder — overwritten when the user first
          // authenticates through the IdP. Must be unique; mirrors seed.ts.
          external_id:   `local-${args.adminEmail}`,
        },
        select: { id: true, email: true },
      });

      // ── Step 5: Create UserTenant membership ─────────────────────────────

      const membership = await tx.userTenant.create({
        data: {
          user_id:    user.id,
          tenant_id:  tenant.id,
          role_id:    grcAdminRole.id,
          is_default: true,
        },
        select: { id: true },
      });

      return { tenant, user, membership, roleCode: grcAdminRole.code };
    });

    // ── Success output ───────────────────────────────────────────────────────

    const LINE = '─'.repeat(56);

    console.log('');
    console.log(`✓ Tenant created: ${result.tenant.id}`);
    console.log(`  Name:  ${result.tenant.name}`);
    console.log(`  Slug:  ${result.tenant.slug}`);
    console.log(`  Plan:  ${args.plan}`);
    console.log('');
    console.log(`✓ Admin user created: ${result.user.id}`);
    console.log(`  Email: ${result.user.email}`);
    console.log(`  Role:  ${result.roleCode}`);
    console.log('');
    console.log(LINE);
    console.log('Share these credentials with the client (via 1Password,');
    console.log('Signal, or equivalent — NEVER email/Slack/SMS):');
    console.log(LINE);
    console.log(`Login URL:  https://grc.secureline.in`);
    console.log(`Email:      ${result.user.email}`);
    console.log(`Password:   ${args.adminPassword}   <- have them change on first login`);
    console.log(LINE);
    console.log('');

    process.exit(0);

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('');
    console.error(`✗ Provisioning failed: ${message}`);
    console.error('');
    process.exit(1);

  } finally {
    await prisma.$disconnect();
  }
}

main();
