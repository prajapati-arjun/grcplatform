/**
 * seed-sandbox.ts — public sandbox tenant for product demos
 *
 * Creates a separate "Secureline GRC Sandbox" tenant that prospects
 * can log into from the marketing site WITHOUT having to sign up.
 * Closes LAUNCH_CHECKLIST B2.
 *
 * What this tenant is for:
 *   • The "View live demo" CTA on the public homepage.
 *   • The ProductHunt / HN launch — prospects can poke around in 30s
 *     without committing an email.
 *   • Sales calls — open the URL, log in with the shared credentials,
 *     walk the buyer through the product without exposing real data.
 *
 * What it is NOT for:
 *   • Storing real data. The sandbox is wiped + rebuilt on every CI
 *     deploy via `npm run db:seed:sandbox`.
 *   • Cloud connector testing — no IntegrationCredential rows are
 *     seeded. (We never put real AWS keys behind a public login.)
 *
 * Security posture:
 *   • The user has EXECUTIVE_VIEWER role — read-only, no mutations,
 *     no settings access. The roles guard enforces this server-side
 *     so even a creative DevTools user can't escalate.
 *   • Tenant-level FORCE ROW LEVEL SECURITY isolates the sandbox
 *     from every paying customer. A sandbox visitor sees only
 *     sandbox data, full stop.
 *   • The password is intentionally public (it's literally printed at
 *     the end of this script). Treat the sandbox login as anonymous.
 *
 * Run:
 *   DATABASE_URL="postgresql://..." \
 *   npx ts-node --project apps/api/tsconfig.json \
 *     apps/api/scripts/seed-sandbox.ts
 */

import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

const SANDBOX_TENANT_SLUG = 'sandbox-demo';
const SANDBOX_TENANT_NAME = 'Secureline GRC — Sandbox';
const SANDBOX_USER_EMAIL = 'sandbox@secureline.in';
const SANDBOX_USER_PASSWORD = 'Sandbox2026!';
const SANDBOX_USER_ROLE_CODE = 'EXECUTIVE_VIEWER';
const BCRYPT_ROUNDS = 12;

async function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  Seeding Secureline GRC public sandbox tenant');
  console.log('═══════════════════════════════════════════════════════════\n');

  // 1. Resolve the system viewer role. Seed.ts must have already run.
  const viewerRole = await prisma.role.findFirst({
    where: { code: SANDBOX_USER_ROLE_CODE, is_system: true },
  });
  if (!viewerRole) {
    throw new Error(
      `Role ${SANDBOX_USER_ROLE_CODE} missing. Run "npm run prisma:seed" first.`,
    );
  }

  // 2. Wipe + recreate the sandbox tenant. Atomic — if any step fails,
  //    nothing is left in a half-formed state.
  await prisma.$transaction(async (tx) => {
    const existing = await tx.tenant.findUnique({
      where: { slug: SANDBOX_TENANT_SLUG },
    });

    if (existing) {
      console.log(`  ✓ Existing sandbox tenant found (${existing.id}) — rebuilding`);
      // Cascade delete via FK rules. The Tenant model has onDelete:
      // Cascade on most relations; for the few that don't we delete
      // explicitly.
      await tx.activityLog.deleteMany({ where: { tenant_id: existing.id } });
      await tx.evidenceLink.deleteMany({ where: { tenant_id: existing.id } });
      await tx.evidenceItem.deleteMany({ where: { tenant_id: existing.id } });
      await tx.finding.deleteMany({ where: { tenant_id: existing.id } });
      await tx.auditRequest.deleteMany({ where: { tenant_id: existing.id } });
      await tx.audit.deleteMany({ where: { tenant_id: existing.id } });
      await tx.riskControlLink.deleteMany({ where: { tenant_id: existing.id } });
      await tx.risk.deleteMany({ where: { tenant_id: existing.id } });
      await tx.control.deleteMany({ where: { tenant_id: existing.id } });
      await tx.vendor.deleteMany({ where: { tenant_id: existing.id } });
      await tx.userTenant.deleteMany({ where: { tenant_id: existing.id } });
      // The sandbox user is per-tenant — delete it too so the sandbox
      // never accumulates stray local users between rebuilds.
      await tx.user.deleteMany({ where: { email: SANDBOX_USER_EMAIL } });
      await tx.tenant.delete({ where: { id: existing.id } });
    }

    const tenant = await tx.tenant.create({
      data: {
        name: SANDBOX_TENANT_NAME,
        slug: SANDBOX_TENANT_SLUG,
        status: 'ACTIVE',
        settings: {
          signupSource: 'sandbox',
          sandbox: true,
          // The frontend reads this to render the "READ-ONLY DEMO" banner.
          readOnly: true,
        },
      },
    });
    console.log(`  ✓ Tenant created: ${tenant.slug} (${tenant.id})`);

    const passwordHash = await bcrypt.hash(SANDBOX_USER_PASSWORD, BCRYPT_ROUNDS);
    const user = await tx.user.create({
      data: {
        external_id: `local-sandbox-${randomUUID()}`,
        email: SANDBOX_USER_EMAIL,
        password_hash: passwordHash,
        first_name: 'Demo',
        last_name: 'Visitor',
        status: 'ACTIVE',
      },
    });

    await tx.userTenant.create({
      data: {
        user_id: user.id,
        tenant_id: tenant.id,
        role_id: viewerRole.id,
        is_default: true,
      },
    });
    console.log(`  ✓ User created: ${user.email} (role=${SANDBOX_USER_ROLE_CODE})`);

    // 3. Seed a small but cohesive dataset — enough to make the
    //    Controls / Risks / Audits / Findings pages feel populated
    //    without overwhelming a prospect on first click.

    const controls = await Promise.all(
      [
        { code: 'AC-001', title: 'Multi-Factor Authentication', category: 'Access Control', status: 'ACTIVE' },
        { code: 'AC-002', title: 'Privileged Access Review', category: 'Access Control', status: 'ACTIVE' },
        { code: 'CR-001', title: 'Encryption at Rest', category: 'Cryptography', status: 'ACTIVE' },
        { code: 'CR-002', title: 'TLS 1.2+ for All Transit', category: 'Cryptography', status: 'ACTIVE' },
        { code: 'BC-001', title: 'Quarterly Disaster Recovery Drill', category: 'Business Continuity', status: 'UNDER_REVIEW' },
        { code: 'VM-001', title: 'Critical Vendor Risk Review', category: 'Vendor Management', status: 'DRAFT' },
      ].map((c) =>
        tx.control.create({
          data: {
            tenant_id: tenant.id,
            code: c.code,
            title: c.title,
            description: `Sandbox demo: ${c.title}. Read-only — this row is recreated on every deploy.`,
            category: c.category,
            owner_user_id: user.id,
            approver_user_id: user.id,
            frequency: 'QUARTERLY',
            status: c.status as 'DRAFT' | 'ACTIVE' | 'UNDER_REVIEW',
            health_score: new Prisma.Decimal(c.status === 'ACTIVE' ? 92 : 71),
            created_by: user.id,
            updated_by: user.id,
          },
        }),
      ),
    );
    console.log(`  ✓ ${controls.length} controls seeded`);

    const risks = await Promise.all(
      [
        { code: 'R-001', title: 'Insider threat — privileged credentials', category: 'Information Security' },
        { code: 'R-002', title: 'Critical vendor outage cascading to customer SLAs', category: 'Vendor Management' },
        { code: 'R-003', title: 'Inadequate encryption key rotation', category: 'Cryptography' },
        { code: 'R-004', title: 'DDoS attack on the public API tier', category: 'Availability' },
      ].map((r) =>
        tx.risk.create({
          data: {
            tenant_id: tenant.id,
            code: r.code,
            title: r.title,
            description: `Sandbox demo risk: ${r.title}.`,
            category: r.category,
            inherent_impact: 4,
            inherent_likelihood: 3,
            inherent_score: new Prisma.Decimal(12),
            residual_impact: 2,
            residual_likelihood: 2,
            residual_score: new Prisma.Decimal(4),
            owner_user_id: user.id,
            created_by: user.id,
            updated_by: user.id,
          },
        }),
      ),
    );
    console.log(`  ✓ ${risks.length} risks seeded`);

    const audit = await tx.audit.create({
      data: {
        tenant_id: tenant.id,
        code: 'AUD-DEMO-001',
        title: 'Q2 2026 SOC 2 Type II Readiness',
        description: 'Sandbox demo audit. Read-only.',
        audit_type: 'EXTERNAL',
        status: 'IN_PROGRESS',
        start_date: new Date('2026-04-01'),
        end_date: new Date('2026-06-30'),
        lead_auditor_id: user.id,
        created_by: user.id,
        updated_by: user.id,
      },
    });
    console.log(`  ✓ 1 audit seeded: ${audit.code}`);

    await Promise.all(
      [
        { title: 'MFA not enforced for legacy SSH bastion', severity: 'HIGH', status: 'OPEN' },
        { title: 'Quarterly access reviews 3 weeks overdue', severity: 'MEDIUM', status: 'IN_REMEDIATION' },
        { title: 'Encryption key rotation last performed > 1 year ago', severity: 'CRITICAL', status: 'OPEN' },
        { title: 'Vendor questionnaire for AcmeSec not returned', severity: 'LOW', status: 'OPEN' },
      ].map((f) =>
        tx.finding.create({
          data: {
            tenant_id: tenant.id,
            audit_id: audit.id,
            control_id: controls[0].id,
            title: f.title,
            description: `Sandbox demo finding: ${f.title}.`,
            severity: f.severity as 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW',
            status: f.status as 'OPEN' | 'IN_REMEDIATION' | 'RESOLVED' | 'CLOSED',
            owner_user_id: user.id,
            root_cause: 'Demo data — root cause analysis would land here.',
            created_by: user.id,
            updated_by: user.id,
          },
        }),
      ),
    );
    console.log('  ✓ 4 findings seeded');

    await Promise.all(
      [
        { name: 'AcmeSec Inc.', category: 'SaaS Vendor', tier: 'TIER_1' },
        { name: 'CloudOps Co.', category: 'Cloud Provider', tier: 'TIER_1' },
        { name: 'PaymentCo', category: 'Payment Processor', tier: 'TIER_2' },
      ].map((v) =>
        tx.vendor.create({
          data: {
            tenant_id: tenant.id,
            name: v.name,
            description: `Sandbox demo vendor: ${v.name}.`,
            category: v.category,
            tier: v.tier as 'TIER_1' | 'TIER_2' | 'TIER_3',
            status: 'ACTIVE',
            created_by: user.id,
            updated_by: user.id,
          },
        }),
      ),
    );
    console.log('  ✓ 3 vendors seeded');

    return tenant;
  });

  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('  Sandbox tenant ready.');
  console.log('───────────────────────────────────────────────────────────');
  console.log(`  Login URL :  https://grc.secureline.in/login`);
  console.log(`  Email     :  ${SANDBOX_USER_EMAIL}`);
  console.log(`  Password  :  ${SANDBOX_USER_PASSWORD}`);
  console.log(`  Role      :  ${SANDBOX_USER_ROLE_CODE} (read-only)`);
  console.log(`  Tenant    :  ${SANDBOX_TENANT_NAME} [${SANDBOX_TENANT_SLUG}]`);
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  ⚠  These credentials are PUBLIC by design. The sandbox is');
  console.log('     wiped + rebuilt on every CI deploy. Do not store any');
  console.log('     real data in this tenant.');
  console.log('═══════════════════════════════════════════════════════════');
}

main()
  .catch((err) => {
    console.error('\n✗ Sandbox seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
