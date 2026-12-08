/**
 * Secureline GRC Platform — Prisma Seed Script
 *
 * Populates the database with:
 *  - System roles (5)
 *  - Compliance frameworks (8) with requirements (438 total)
 *  - Demo tenant: Acme Corporation
 *  - Business units (4)
 *  - Demo users (6)
 *  - Sample controls (12) with requirement crosswalk mappings
 *  - Sample risks (6) with risk-control links
 *  - Sample audit + audit requests + findings
 *  - Sample evidence items
 *  - Sample exceptions (12, all types + all major statuses)
 *  - Sample vendors (3)
 *  - Activity log entries (10)
 *  - Templates: 8 policies + RFI/test-procedure/questionnaire/email starters (20)
 *  - Workflows (4)
 *
 * Run: pnpm --filter=api prisma:seed
 */

import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcrypt';
import { frameworksData, type FrameworkData } from './data/frameworks';

const prisma = new PrismaClient({
  log: ['warn', 'error'],
});

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
//
// Auth note (2026-04-24)
// ──────────────────────
// The seed writes bcrypt-hashed passwords to `users.password_hash` so
// the five demo accounts can log in against the real /auth/login
// endpoint in production. The password is shared across all seeded
// users — acceptable for a demo tenant, never for a real client.
// Real clients get provisioned via scripts/provision-tenant.ts which
// accepts the admin password as a CLI flag and hashes it at runtime.
//
// Keycloak federation is still the long-term plan — once the OIDC
// bridge lands, users with a non-null `external_id` keep logging in
// via the IdP and this local password path remains for break-glass
// + demo use only.

const DEFAULT_SEED_PASSWORD = 'Demo123!';
const BCRYPT_ROUNDS = 12;

/** Upsert-safe wrapper — silently skips duplicate key errors */
async function safeUpsert<T>(fn: () => Promise<T>, label: string): Promise<T | null> {
  try {
    return await fn();
  } catch (err: unknown) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      (err.code === 'P2002' || err.code === 'P2025')
    ) {
      console.warn(`  [skip] ${label} already exists`);
      return null;
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. ROLES
// ─────────────────────────────────────────────────────────────────────────────

async function seedRoles() {
  console.log('\n→ Seeding roles…');

  const roles = [
    {
      code: 'SUPER_ADMIN',
      name: 'Super Administrator',
      description: 'Full platform access — manages tenants, billing, and system configuration.',
      permissions: [
        'tenant:*',
        'user:*',
        'control:*',
        'framework:*',
        'risk:*',
        'audit:*',
        'finding:*',
        'evidence:*',
        'exception:*',
        'vendor:*',
        'report:*',
        'settings:*',
      ],
      is_system: true,
    },
    {
      code: 'GRC_ADMIN',
      name: 'GRC Administrator',
      description: 'Tenant-level GRC management — full access within an organisation.',
      permissions: [
        'user:read',
        'user:invite',
        'control:*',
        'framework:*',
        'risk:*',
        'audit:*',
        'finding:*',
        'evidence:*',
        'exception:*',
        'vendor:*',
        'report:*',
        'settings:read',
      ],
      is_system: true,
    },
    {
      code: 'AUDITOR',
      name: 'Auditor',
      description: 'Audit management — can view controls & evidence, create/manage audits and findings.',
      permissions: [
        'control:read',
        'framework:read',
        'risk:read',
        'audit:*',
        'finding:*',
        'evidence:read',
        'evidence:request',
        'report:read',
      ],
      is_system: true,
    },
    {
      code: 'CONTROL_OWNER',
      name: 'Control Owner',
      description: 'Manages assigned controls and uploads supporting evidence.',
      permissions: [
        'control:read',
        'control:update:own',
        'evidence:upload',
        'evidence:read:own',
        'finding:read:own',
        'risk:read',
        'report:read:own',
      ],
      is_system: true,
    },
    {
      code: 'EXECUTIVE_VIEWER',
      name: 'Executive Viewer',
      description: 'Read-only access to dashboards, summary reports, and risk posture.',
      permissions: [
        'dashboard:read',
        'report:read',
        'risk:read',
        'control:read:summary',
        'audit:read:summary',
      ],
      is_system: true,
    },
  ];

  for (const role of roles) {
    await safeUpsert(
      () =>
        prisma.role.upsert({
          where: { code: role.code },
          update: {},
          create: {
            code: role.code,
            name: role.name,
            description: role.description,
            permissions: role.permissions,
            is_system: role.is_system,
          },
        }),
      `Role ${role.code}`,
    );
  }

  console.log(`  ✓ ${roles.length} roles seeded`);
  return prisma.role.findMany();
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. FRAMEWORKS & REQUIREMENTS (8 frameworks, 438 requirements from data file)
// ─────────────────────────────────────────────────────────────────────────────

async function seedFrameworks() {
  console.log('\n→ Seeding 8 compliance frameworks with 438 requirements…');

  const frameworkRecords: Record<string, Awaited<ReturnType<typeof prisma.framework.upsert>>> = {};

  for (const fw of frameworksData) {
    const record = await prisma.framework.upsert({
      where: { code: fw.code },
      update: {
        name: fw.name,
        version: fw.version,
        description: fw.description,
        category: fw.category,
      },
      create: {
        code: fw.code,
        name: fw.name,
        version: fw.version,
        description: fw.description,
        category: fw.category,
        is_custom: false,
      },
    });
    frameworkRecords[fw.code] = record;

    // Seed requirements in batches for performance
    let sortOrder = 0;
    for (const req of fw.requirements) {
      sortOrder++;
      await prisma.requirement.upsert({
        where: { framework_id_code: { framework_id: record.id, code: req.code } },
        update: {
          title: req.title,
          description: req.description,
          domain: req.domain,
        },
        create: {
          framework_id: record.id,
          code: req.code,
          title: req.title,
          description: req.description,
          domain: req.domain,
          sort_order: sortOrder,
        },
      });
    }
    console.log(`  ✓ ${fw.requirements.length} requirements seeded for ${fw.name}`);
  }

  // Return backward-compatible references for downstream seed functions
  const iso27001 = frameworkRecords['ISO-27001-2022'];
  const soc2 = frameworkRecords['SOC2-TYPE2'];
  const nistCsf = frameworkRecords['NIST-CSF-2.0'];
  const cisV8 = frameworkRecords['CIS-CONTROLS-V8'];

  const totalReqs = frameworksData.reduce((sum, fw) => sum + fw.requirements.length, 0);
  console.log(`  ✓ Total: ${frameworksData.length} frameworks, ${totalReqs} requirements`);

  return {
    iso27001,
    soc2,
    nistCsf,
    cisV8,
    requirements: await prisma.requirement.findMany(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. DEMO TENANT & BUSINESS UNITS
// ─────────────────────────────────────────────────────────────────────────────

async function seedTenant() {
  console.log('\n→ Seeding demo tenant…');

  const tenant = await prisma.tenant.upsert({
    where: { slug: 'acme-corp' },
    update: {},
    create: {
      name: 'Acme Corporation',
      slug: 'acme-corp',
      domain: 'acme-corp.com',
      status: 'ACTIVE',
      settings: {
        mfa_required: true,
        session_timeout_minutes: 480,
        password_policy: {
          min_length: 12,
          require_uppercase: true,
          require_numbers: true,
          require_symbols: true,
        },
        notification_channels: ['email', 'in_app'],
        risk_matrix: {
          impact_labels: ['Negligible', 'Minor', 'Moderate', 'Major', 'Critical'],
          likelihood_labels: ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'],
        },
      },
    },
  });

  const businessUnitNames = [
    { name: 'Corporate IT', parent: null },
    { name: 'Engineering', parent: null },
    { name: 'Operations', parent: null },
    { name: 'Finance', parent: null },
  ];

  const businessUnits: Record<string, { id: string; tenant_id: string; name: string }> = {};
  for (const bu of businessUnitNames) {
    const created = await prisma.businessUnit.upsert({
      where: {
        id: (
          await prisma.businessUnit
            .findFirst({ where: { tenant_id: tenant.id, name: bu.name } })
            .then((r) => r ?? { id: '00000000-0000-0000-0000-000000000000' })
        ).id,
      },
      update: {},
      create: {
        tenant_id: tenant.id,
        name: bu.name,
      },
    });
    businessUnits[bu.name] = created;
  }

  console.log(`  ✓ Tenant: ${tenant.name} (${tenant.slug})`);
  console.log(`  ✓ ${Object.keys(businessUnits).length} business units created`);

  return { tenant, businessUnits };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3.5 TENANT ↔ FRAMEWORK ADOPTION
//
// Phase 4a.4 — without these rows the executive dashboard's
// `frameworkReadiness` panel renders empty, because the query in
// DashboardService filters Framework by `tenantFrameworks.some({
//   tenant_id, is_active: true })`. A framework "exists" globally but
// is only surfaced for a tenant that has explicitly adopted it — the
// same model the UI will eventually expose on the /settings/frameworks
// page. Seeding every built-in framework as adopted+active mirrors
// what a new customer would do during onboarding: opt in to the
// regimes they care about, leave the rest inactive.
//
// We don't gate on whether mappings exist: an adopted-but-empty
// framework is a valid state (the user just hasn't mapped controls
// yet), and the readiness calculation correctly returns 0 for it.
// ─────────────────────────────────────────────────────────────────────────────

async function seedTenantFrameworks(tenant: { id: string }) {
  console.log('\n→ Seeding tenant ↔ framework adoption…');

  const frameworks = await prisma.framework.findMany({
    select: { id: true, code: true, name: true },
  });

  let count = 0;
  for (const fw of frameworks) {
    await prisma.tenantFramework.upsert({
      where: {
        tenant_id_framework_id: {
          tenant_id: tenant.id,
          framework_id: fw.id,
        },
      },
      update: { is_active: true },
      create: {
        tenant_id: tenant.id,
        framework_id: fw.id,
        is_active: true,
      },
    });
    count++;
  }

  console.log(`  ✓ ${count} frameworks adopted by ${tenant.id.slice(0, 8)}…`);
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. DEMO USERS
// ─────────────────────────────────────────────────────────────────────────────

async function seedUsers(
  tenant: { id: string },
  roles: { code: string; id: string }[],
  businessUnits: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding demo users…');

  const roleMap = Object.fromEntries(roles.map((r) => [r.code, r.id]));

  const usersData = [
    {
      email: 'superadmin@acme-corp.com',
      first_name: 'Super',
      last_name: 'Admin',
      roleCode: 'SUPER_ADMIN',
      businessUnit: 'Corporate IT',
    },
    {
      email: 'admin@acme-corp.com',
      first_name: 'Alexandra',
      last_name: 'Chen',
      roleCode: 'GRC_ADMIN',
      businessUnit: 'Corporate IT',
    },
    {
      email: 'auditor@acme-corp.com',
      first_name: 'Marcus',
      last_name: 'Williams',
      roleCode: 'AUDITOR',
      businessUnit: 'Corporate IT',
    },
    {
      email: 'controlowner@acme-corp.com',
      first_name: 'Priya',
      last_name: 'Patel',
      roleCode: 'CONTROL_OWNER',
      businessUnit: 'Engineering',
    },
    {
      email: 'riskmanager@acme-corp.com',
      first_name: 'James',
      last_name: 'O\'Brien',
      roleCode: 'GRC_ADMIN',
      businessUnit: 'Corporate IT',
    },
    {
      email: 'executive@acme-corp.com',
      first_name: 'Sarah',
      last_name: 'Thompson',
      roleCode: 'EXECUTIVE_VIEWER',
      businessUnit: 'Finance',
    },
  ];

  const users: Record<string, { id: string; email: string }> = {};

  // Hash the shared demo password once — re-hashing on every upsert
  // would multiply seed time by 5x for no benefit.
  const passwordHash = await bcrypt.hash(DEFAULT_SEED_PASSWORD, BCRYPT_ROUNDS);

  for (const userData of usersData) {
    const user = await prisma.user.upsert({
      where: { email: userData.email },
      // Refresh the hash on re-seed so a rotated DEFAULT_SEED_PASSWORD
      // propagates without needing a schema reset.
      update: { password_hash: passwordHash },
      create: {
        external_id: `local-${userData.email}`,
        email: userData.email,
        password_hash: passwordHash,
        first_name: userData.first_name,
        last_name: userData.last_name,
        status: 'ACTIVE',
      },
    });

    // Create tenant membership
    const existingMembership = await prisma.userTenant.findFirst({
      where: { user_id: user.id, tenant_id: tenant.id },
    });

    if (!existingMembership) {
      await prisma.userTenant.create({
        data: {
          user_id: user.id,
          tenant_id: tenant.id,
          role_id: roleMap[userData.roleCode],
          business_unit_id: businessUnits[userData.businessUnit]?.id,
          is_default: true,
        },
      });
    }

    users[userData.email] = user;
  }

  console.log(
    `  ✓ ${usersData.length} users seeded with bcrypt hash of "${DEFAULT_SEED_PASSWORD}" ` +
      `(cost=${BCRYPT_ROUNDS}) — rotate before exposing to the internet beyond demo`,
  );
  return users;
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. SAMPLE CONTROLS
// ─────────────────────────────────────────────────────────────────────────────

async function seedControls(
  tenant: { id: string },
  users: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding sample controls…');

  const adminId = users['admin@acme-corp.com'].id;
  const controlOwnerId = users['controlowner@acme-corp.com'].id;

  // Create a single control objective for grouping
  const accessObjective = await prisma.controlObjective.upsert({
    where: {
      id: (
        await prisma.controlObjective
          .findFirst({ where: { tenant_id: tenant.id, title: 'Access & Identity Security' } })
          .then((r) => r ?? { id: '00000000-0000-0000-0000-000000000000' })
      ).id,
    },
    update: {},
    create: {
      tenant_id: tenant.id,
      title: 'Access & Identity Security',
      description: 'Ensure all user access is appropriately controlled, monitored, and reviewed.',
    },
  });

  const controlsData = [
    {
      code: 'AC-001',
      title: 'Multi-Factor Authentication',
      description:
        'All user accounts with access to production systems or sensitive data must use multi-factor authentication (MFA). MFA must be enforced via an authenticator app or hardware token. SMS OTP is not permitted for privileged accounts.',
      category: 'Access Control',
      automation_level: 'SEMI_AUTOMATED' as const,
      frequency: 'CONTINUOUS',
      status: 'ACTIVE' as const,
      health_score: 92.0,
      owner_id: controlOwnerId,
    },
    {
      code: 'AC-002',
      title: 'Privileged Access Management',
      description:
        'All privileged access (admin/root) must be managed through a Privileged Access Management (PAM) solution with just-in-time access provisioning, session recording, and automated credential rotation every 90 days.',
      category: 'Access Control',
      automation_level: 'SEMI_AUTOMATED' as const,
      frequency: 'CONTINUOUS',
      status: 'ACTIVE' as const,
      health_score: 78.5,
      owner_id: adminId,
    },
    {
      code: 'AC-003',
      title: 'Access Review Process',
      description:
        'Quarterly access reviews must be conducted for all production system accounts. Reviews must be completed by the system owner and approved by the CISO. Orphaned accounts must be disabled within 24 hours of identification.',
      category: 'Access Control',
      automation_level: 'MANUAL' as const,
      frequency: 'QUARTERLY',
      status: 'ACTIVE' as const,
      health_score: 85.0,
      owner_id: controlOwnerId,
    },
    {
      code: 'CM-001',
      title: 'Configuration Baseline Management',
      description:
        'All infrastructure components must be deployed using approved security baselines (CIS Benchmarks). Baseline compliance must be validated before deployment to production and monitored continuously via configuration management tools.',
      category: 'Configuration Management',
      automation_level: 'FULLY_AUTOMATED' as const,
      frequency: 'CONTINUOUS',
      status: 'ACTIVE' as const,
      health_score: 88.0,
      owner_id: controlOwnerId,
    },
    {
      code: 'CM-002',
      title: 'Change Management Process',
      description:
        'All changes to production systems must follow the change management process: RFC submission, peer review, change advisory board (CAB) approval for high-risk changes, and post-implementation review.',
      category: 'Configuration Management',
      automation_level: 'MANUAL' as const,
      frequency: 'PER_CHANGE',
      status: 'ACTIVE' as const,
      health_score: 72.0,
      owner_id: adminId,
    },
    {
      code: 'DR-001',
      title: 'Backup and Recovery',
      description:
        'All critical data must be backed up daily with offsite replication. RTO must be ≤ 4 hours and RPO ≤ 1 hour for critical systems. Backup restoration must be tested monthly for critical systems and quarterly for non-critical systems.',
      category: 'Business Continuity',
      automation_level: 'FULLY_AUTOMATED' as const,
      frequency: 'DAILY',
      status: 'ACTIVE' as const,
      health_score: 95.0,
      owner_id: controlOwnerId,
    },
    {
      code: 'IR-001',
      title: 'Incident Response Plan',
      description:
        'A documented Incident Response Plan (IRP) must be maintained and reviewed annually. The plan must include roles/responsibilities, escalation procedures, communication templates, and post-incident review requirements. Tabletop exercises must be conducted bi-annually.',
      category: 'Incident Response',
      automation_level: 'MANUAL' as const,
      frequency: 'ANNUAL',
      status: 'ACTIVE' as const,
      health_score: 80.0,
      owner_id: adminId,
    },
    {
      code: 'IR-002',
      title: 'Security Event Logging',
      description:
        'All security-relevant events must be logged to a centralised SIEM with a minimum 12-month retention period. Log integrity must be ensured through cryptographic signing. Critical alert rules must be reviewed and updated quarterly.',
      category: 'Incident Response',
      automation_level: 'FULLY_AUTOMATED' as const,
      frequency: 'CONTINUOUS',
      status: 'ACTIVE' as const,
      health_score: 90.0,
      owner_id: controlOwnerId,
    },
    {
      code: 'RM-001',
      title: 'Risk Assessment Process',
      description:
        'A comprehensive risk assessment must be conducted annually and when significant changes occur. Assessments must use the organisational risk matrix, include threat modelling, and produce a risk register with prioritised treatment plans.',
      category: 'Risk Management',
      automation_level: 'MANUAL' as const,
      frequency: 'ANNUAL',
      status: 'ACTIVE' as const,
      health_score: 82.0,
      owner_id: adminId,
    },
    {
      code: 'SA-001',
      title: 'Security Awareness Training',
      description:
        'All employees must complete security awareness training annually. New joiners must complete training within 30 days. Phishing simulations must be conducted quarterly with remedial training assigned to those who fail.',
      category: 'Security Awareness',
      automation_level: 'MANUAL' as const,
      frequency: 'ANNUAL',
      status: 'ACTIVE' as const,
      health_score: 75.0,
      owner_id: adminId,
    },
    {
      code: 'VM-001',
      title: 'Vulnerability Scanning',
      description:
        'All internal and internet-facing assets must be scanned for vulnerabilities weekly. Critical and high vulnerabilities must be remediated within 7 and 30 days respectively. Scan results must be reviewed and tracked in the vulnerability management platform.',
      category: 'Vulnerability Management',
      automation_level: 'FULLY_AUTOMATED' as const,
      frequency: 'WEEKLY',
      status: 'ACTIVE' as const,
      health_score: 87.0,
      owner_id: controlOwnerId,
    },
    {
      code: 'VM-002',
      title: 'Patch Management',
      description:
        'Security patches must be applied within defined SLAs: critical patches within 24 hours, high patches within 7 days, medium patches within 30 days. Emergency patches require change management approval within 2 hours.',
      category: 'Vulnerability Management',
      automation_level: 'SEMI_AUTOMATED' as const,
      frequency: 'MONTHLY',
      status: 'ACTIVE' as const,
      health_score: 68.0,
      owner_id: controlOwnerId,
    },
  ];

  const controls: Record<string, { id: string; code: string }> = {};

  for (const ctrl of controlsData) {
    const existing = await prisma.control.findFirst({
      where: { tenant_id: tenant.id, code: ctrl.code },
    });

    const control = existing
      ? existing
      : await prisma.control.create({
          data: {
            tenant_id: tenant.id,
            code: ctrl.code,
            title: ctrl.title,
            description: ctrl.description,
            category: ctrl.category,
            objective_id: ['AC-001', 'AC-002', 'AC-003'].includes(ctrl.code)
              ? accessObjective.id
              : undefined,
            owner_user_id: ctrl.owner_id,
            approver_user_id: adminId,
            automation_level: ctrl.automation_level,
            frequency: ctrl.frequency,
            status: ctrl.status,
            health_score: ctrl.health_score,
            last_tested_at: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000),
            next_test_due_at: new Date(Date.now() + Math.random() * 60 * 24 * 60 * 60 * 1000),
            created_by: adminId,
            updated_by: adminId,
          },
        });

    controls[ctrl.code] = control;
  }

  console.log(`  ✓ ${controlsData.length} controls seeded`);
  return controls;
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. REQUIREMENT MAPPINGS (CROSSWALK)
// ─────────────────────────────────────────────────────────────────────────────

async function seedRequirementMappings(
  tenant: { id: string },
  controls: Record<string, { id: string }>,
  requirements: { id: string; code: string; framework_id: string }[],
  users: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding requirement mappings (crosswalk)…');

  const adminId = users['admin@acme-corp.com'].id;
  const reqByCode = Object.fromEntries(requirements.map((r) => [r.code, r]));

  const mappings: Array<{ controlCode: string; reqCodes: string[]; strength: 'FULL' | 'PARTIAL' | 'INDIRECT' }> = [
    // AC-001: MFA
    {
      controlCode: 'AC-001',
      reqCodes: ['A.8.5', 'CC6.1', 'CC6.2', 'PR.AA-02', 'CIS-6'],
      strength: 'FULL',
    },
    // AC-002: PAM
    {
      controlCode: 'AC-002',
      reqCodes: ['A.8.2', 'CC6.3', 'PR.AA-01', 'CIS-5', 'CIS-6'],
      strength: 'FULL',
    },
    // AC-003: Access Review
    {
      controlCode: 'AC-003',
      reqCodes: ['A.8.3', 'CC6.3', 'PR.AA-01', 'CIS-6'],
      strength: 'FULL',
    },
    // CM-001: Config Baseline
    {
      controlCode: 'CM-001',
      reqCodes: ['A.8.9', 'CC8.1', 'PR.PS-01', 'CIS-4'],
      strength: 'FULL',
    },
    // CM-002: Change Management
    {
      controlCode: 'CM-002',
      reqCodes: ['A.8.9', 'CC8.1', 'PR.PS-01', 'CIS-4'],
      strength: 'FULL',
    },
    // DR-001: Backup & Recovery
    {
      controlCode: 'DR-001',
      reqCodes: ['A.5.1', 'CC5.1', 'RC.RP-01'],
      strength: 'FULL',
    },
    // IR-001: Incident Response Plan
    {
      controlCode: 'IR-001',
      reqCodes: ['A.5.1', 'CC4.1', 'RS.MA-01'],
      strength: 'FULL',
    },
    // IR-002: Security Event Logging
    {
      controlCode: 'IR-002',
      reqCodes: ['A.8.15', 'A.8.16', 'CC7.1', 'DE.CM-01', 'CIS-8'],
      strength: 'FULL',
    },
    // RM-001: Risk Assessment
    {
      controlCode: 'RM-001',
      reqCodes: ['A.5.1', 'CC3.1', 'ID.RA-01', 'GV.OC-01'],
      strength: 'FULL',
    },
    // SA-001: Security Awareness Training
    {
      controlCode: 'SA-001',
      reqCodes: ['A.6.1', 'CC1.1', 'PR.AA-01'],
      strength: 'FULL',
    },
    // VM-001: Vulnerability Scanning
    {
      controlCode: 'VM-001',
      reqCodes: ['A.8.16', 'CC4.1', 'ID.RA-01', 'DE.CM-01', 'CIS-7'],
      strength: 'FULL',
    },
    // VM-002: Patch Management
    {
      controlCode: 'VM-002',
      reqCodes: ['A.8.9', 'CC8.1', 'ID.RA-01', 'CIS-7'],
      strength: 'FULL',
    },
  ];

  let count = 0;
  for (const mapping of mappings) {
    const control = controls[mapping.controlCode];
    if (!control) continue;

    for (const reqCode of mapping.reqCodes) {
      const req = reqByCode[reqCode];
      if (!req) {
        console.warn(`    [warn] Requirement ${reqCode} not found — skipping`);
        continue;
      }

      const existing = await prisma.requirementMapping.findFirst({
        where: {
          tenant_id: tenant.id,
          requirement_id: req.id,
          control_id: control.id,
        },
      });

      if (!existing) {
        await prisma.requirementMapping.create({
          data: {
            tenant_id: tenant.id,
            requirement_id: req.id,
            control_id: control.id,
            mapping_strength: mapping.strength,
            rationale: `${mapping.controlCode} directly addresses ${reqCode} requirements.`,
            created_by: adminId,
          },
        });
        count++;
      }
    }
  }

  console.log(`  ✓ ${count} requirement mappings created`);
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. SAMPLE RISKS
// ─────────────────────────────────────────────────────────────────────────────

async function seedRisks(
  tenant: { id: string },
  users: Record<string, { id: string }>,
  businessUnits: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding sample risks…');

  const adminId = users['admin@acme-corp.com'].id;
  const riskManagerId = users['riskmanager@acme-corp.com'].id;

  const risksData = [
    {
      code: 'RSK-001',
      title: 'Unauthorized Access to Critical Systems',
      description:
        'Risk of unauthorised parties gaining access to critical production systems through compromised credentials, misconfigured access controls, or insider threat activity.',
      category: 'Information Security',
      inherent_impact: 5,
      inherent_likelihood: 4,
      residual_impact: 3,
      residual_likelihood: 2,
      treatment_plan:
        'Enforce MFA on all critical systems, implement PAM solution, conduct quarterly access reviews, and deploy UEBA monitoring.',
      treatment_status: 'IN_PROGRESS' as const,
      owner: adminId,
      business_unit: 'Corporate IT',
      status: 'OPEN' as const,
    },
    {
      code: 'RSK-002',
      title: 'Unpatched Vulnerabilities Exploited',
      description:
        'Risk that known vulnerabilities in systems or applications are exploited by threat actors before patches are applied, leading to system compromise or data breach.',
      category: 'Technical Security',
      inherent_impact: 4,
      inherent_likelihood: 4,
      residual_impact: 3,
      residual_likelihood: 2,
      treatment_plan:
        'Implement automated vulnerability scanning, enforce patch SLAs, deploy virtual patching for critical systems where immediate patching is not feasible.',
      treatment_status: 'IN_PROGRESS' as const,
      owner: riskManagerId,
      business_unit: 'Engineering',
      status: 'OPEN' as const,
    },
    {
      code: 'RSK-003',
      title: 'Inadequate Vendor Security Controls',
      description:
        'Risk that third-party vendors with access to organisational data or systems have insufficient security controls, leading to supply chain compromise or data exposure.',
      category: 'Third-Party Risk',
      inherent_impact: 4,
      inherent_likelihood: 3,
      residual_impact: 3,
      residual_likelihood: 2,
      treatment_plan:
        'Conduct annual vendor risk assessments, include security requirements in contracts, implement continuous vendor monitoring, and restrict vendor access to least privilege.',
      treatment_status: 'IN_PROGRESS' as const,
      owner: adminId,
      business_unit: 'Corporate IT',
      status: 'OPEN' as const,
    },
    {
      code: 'RSK-004',
      title: 'Data Breach from Insider Threat',
      description:
        'Risk of sensitive data exfiltration by malicious or negligent insiders who have legitimate access to organisational systems and data.',
      category: 'Insider Threat',
      inherent_impact: 5,
      inherent_likelihood: 3,
      residual_impact: 4,
      residual_likelihood: 2,
      treatment_plan:
        'Deploy DLP solutions, implement UEBA, enforce data classification policies, conduct background checks, and implement separation of duties for sensitive data.',
      treatment_status: 'NOT_STARTED' as const,
      owner: riskManagerId,
      business_unit: 'Corporate IT',
      status: 'OPEN' as const,
    },
    {
      code: 'RSK-005',
      title: 'Business Continuity Failure',
      description:
        'Risk that a significant disruption event (ransomware, natural disaster, infrastructure failure) results in prolonged system unavailability exceeding RTO/RPO targets.',
      category: 'Business Continuity',
      inherent_impact: 5,
      inherent_likelihood: 2,
      residual_impact: 3,
      residual_likelihood: 1,
      treatment_plan:
        'Maintain tested DR plan, ensure offsite backups, conduct annual BC exercises, implement redundant infrastructure, and maintain crisis communication procedures.',
      treatment_status: 'COMPLETED' as const,
      owner: adminId,
      business_unit: 'Operations',
      status: 'MITIGATED' as const,
    },
    {
      code: 'RSK-006',
      title: 'Non-Compliance with Regulatory Requirements',
      description:
        'Risk of regulatory penalties, reputational damage, or legal action due to failure to comply with applicable laws and regulations (GDPR, industry-specific standards).',
      category: 'Compliance',
      inherent_impact: 4,
      inherent_likelihood: 2,
      residual_impact: 2,
      residual_likelihood: 1,
      treatment_plan:
        'Maintain comprehensive compliance programme, conduct regular gap assessments, engage external counsel for regulatory changes, and implement continuous compliance monitoring.',
      treatment_status: 'IN_PROGRESS' as const,
      owner: riskManagerId,
      business_unit: 'Finance',
      status: 'OPEN' as const,
    },
  ];

  const risks: Record<string, { id: string; code: string }> = {};

  for (const riskData of risksData) {
    const existing = await prisma.risk.findFirst({
      where: { tenant_id: tenant.id, code: riskData.code },
    });

    const inherentScore = riskData.inherent_impact * riskData.inherent_likelihood;
    const residualScore = riskData.residual_impact * riskData.residual_likelihood;

    const risk = existing
      ? existing
      : await prisma.risk.create({
          data: {
            tenant_id: tenant.id,
            code: riskData.code,
            title: riskData.title,
            description: riskData.description,
            category: riskData.category,
            inherent_impact: riskData.inherent_impact,
            inherent_likelihood: riskData.inherent_likelihood,
            inherent_score: inherentScore,
            residual_impact: riskData.residual_impact,
            residual_likelihood: riskData.residual_likelihood,
            residual_score: residualScore,
            treatment_plan: riskData.treatment_plan,
            treatment_status: riskData.treatment_status,
            owner_user_id: riskData.owner,
            business_unit_id: businessUnits[riskData.business_unit]?.id,
            status: riskData.status,
            created_by: adminId,
            updated_by: adminId,
          },
        });

    risks[riskData.code] = risk;
  }

  console.log(`  ✓ ${risksData.length} risks seeded`);
  return risks;
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. RISK-CONTROL LINKS
// ─────────────────────────────────────────────────────────────────────────────

async function seedRiskControlLinks(
  tenant: { id: string },
  risks: Record<string, { id: string }>,
  controls: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding risk-control links…');

  const links = [
    // RSK-001: Unauthorized Access
    { riskCode: 'RSK-001', controlCode: 'AC-001', effectiveness: 'EFFECTIVE' as const },
    { riskCode: 'RSK-001', controlCode: 'AC-002', effectiveness: 'EFFECTIVE' as const },
    { riskCode: 'RSK-001', controlCode: 'AC-003', effectiveness: 'PARTIALLY_EFFECTIVE' as const },
    // RSK-002: Unpatched Vulnerabilities
    { riskCode: 'RSK-002', controlCode: 'VM-001', effectiveness: 'EFFECTIVE' as const },
    { riskCode: 'RSK-002', controlCode: 'VM-002', effectiveness: 'PARTIALLY_EFFECTIVE' as const },
    { riskCode: 'RSK-002', controlCode: 'CM-001', effectiveness: 'PARTIALLY_EFFECTIVE' as const },
    // RSK-003: Vendor Security
    { riskCode: 'RSK-003', controlCode: 'AC-003', effectiveness: 'PARTIALLY_EFFECTIVE' as const },
    // RSK-004: Insider Threat
    { riskCode: 'RSK-004', controlCode: 'AC-002', effectiveness: 'EFFECTIVE' as const },
    { riskCode: 'RSK-004', controlCode: 'AC-003', effectiveness: 'EFFECTIVE' as const },
    { riskCode: 'RSK-004', controlCode: 'IR-002', effectiveness: 'EFFECTIVE' as const },
    // RSK-005: Business Continuity
    { riskCode: 'RSK-005', controlCode: 'DR-001', effectiveness: 'EFFECTIVE' as const },
    { riskCode: 'RSK-005', controlCode: 'IR-001', effectiveness: 'EFFECTIVE' as const },
    // RSK-006: Compliance
    { riskCode: 'RSK-006', controlCode: 'RM-001', effectiveness: 'EFFECTIVE' as const },
    { riskCode: 'RSK-006', controlCode: 'SA-001', effectiveness: 'PARTIALLY_EFFECTIVE' as const },
  ];

  let count = 0;
  for (const link of links) {
    const risk = risks[link.riskCode];
    const control = controls[link.controlCode];
    if (!risk || !control) continue;

    const existing = await prisma.riskControlLink.findFirst({
      where: { tenant_id: tenant.id, risk_id: risk.id, control_id: control.id },
    });

    if (!existing) {
      await prisma.riskControlLink.create({
        data: {
          tenant_id: tenant.id,
          risk_id: risk.id,
          control_id: control.id,
          effectiveness: link.effectiveness,
        },
      });
      count++;
    }
  }

  console.log(`  ✓ ${count} risk-control links created`);
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. SAMPLE AUDIT
// ─────────────────────────────────────────────────────────────────────────────

async function seedAudit(
  tenant: { id: string },
  users: Record<string, { id: string }>,
  controls: Record<string, { id: string }>,
  frameworks: { soc2: { id: string } },
  businessUnits: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding sample audits…');

  const adminId = users['admin@acme-corp.com'].id;
  const auditorId = users['auditor@acme-corp.com'].id;
  const controlOwnerId = users['controlowner@acme-corp.com'].id;
  const riskManagerId = users['riskmanager@acme-corp.com'].id;

  // ─── AUD-001: IN_PROGRESS · INTERNAL · SOC 2 Type II ──────────────────────
  const existingAud001 = await prisma.audit.findFirst({
    where: { tenant_id: tenant.id, code: 'AUD-001' },
  });
  const aud001 =
    existingAud001 ??
    (await prisma.audit.create({
      data: {
        tenant_id: tenant.id,
        code: 'AUD-001',
        title: 'Q2 2026 SOC 2 Type II Readiness Assessment',
        // `audit_type` (NOT `type`) per schema. Enum: AuditType.
        audit_type: 'INTERNAL',
        status: 'IN_PROGRESS',
        // Scope/objectives live in `metadata` and a summary in
        // `description` because the schema does not carry dedicated
        // columns for them — keeps seed-vs-schema drift out of the
        // TypeScript surface.
        description:
          'SOC 2 Type II readiness assessment for the period January 1, 2026 – June 30, 2026. ' +
          'Targets Security, Availability, and Confidentiality trust services criteria.',
        metadata: {
          framework_code: 'soc2',
          scope:
            'This readiness assessment evaluates the design and operating effectiveness of controls relevant to the SOC 2 Trust Services Criteria (Security, Availability, Confidentiality) for the period January 1, 2026 – June 30, 2026.',
          objectives:
            'Identify control gaps, assess control design adequacy, validate evidence completeness, and provide recommendations prior to the external Type II audit.',
        },
        lead_auditor_id: auditorId,
        business_unit_id: businessUnits['Corporate IT'].id,
        start_date: new Date('2026-04-01'),
        end_date: new Date('2026-06-30'),
        created_by: adminId,
        updated_by: adminId,
      },
    }));

  // AUD-001 Requests — mix of statuses and priorities to exercise all UI states
  const aud001RequestsData = [
    {
      title: 'MFA Configuration Evidence',
      description:
        'Provide screenshots and configuration exports demonstrating MFA enforcement across all production systems.',
      control_id: controls['AC-001'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-04-15'),
      status: 'OPEN',
      priority: 'HIGH' as const,
    },
    {
      title: 'Access Review Records Q1 2026',
      description:
        'Provide completed access review sign-offs for Q1 2026, including evidence of deprovisioning actions taken.',
      control_id: controls['AC-003'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-04-20'),
      status: 'SUBMITTED',
      priority: 'HIGH' as const,
    },
    {
      title: 'Vulnerability Scan Reports',
      description:
        'Provide the last 3 monthly vulnerability scan reports and evidence of remediation for critical and high findings.',
      control_id: controls['VM-001'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-04-25'),
      status: 'ACCEPTED',
      priority: 'MEDIUM' as const,
    },
    {
      title: 'Change Management Records',
      description:
        'Provide sample change records from Q1 2026 demonstrating adherence to the change management process including approvals.',
      control_id: controls['CM-002'].id,
      assignee_id: adminId,
      due_date: new Date('2026-04-30'),
      status: 'OPEN',
      priority: 'MEDIUM' as const,
    },
    {
      title: 'Security Awareness Training Completion',
      description:
        'Provide training completion reports showing percentage of employees who completed annual security awareness training.',
      control_id: controls['SA-001'].id,
      assignee_id: adminId,
      due_date: new Date('2026-05-05'),
      status: 'OPEN',
      priority: 'LOW' as const,
    },
  ];

  // Explicit element type so an empty-array init does not collapse
  // to `never[]` — happens because ts-node runs with `strict` on,
  // and the create/findFirst return types don't line up until the
  // push happens. `Awaited<ReturnType<…>>` keeps us aligned with
  // whatever Prisma's actual row shape is.
  const aud001Requests: Array<Awaited<ReturnType<typeof prisma.auditRequest.create>>> = [];
  for (const reqData of aud001RequestsData) {
    const existing = await prisma.auditRequest.findFirst({
      where: { tenant_id: tenant.id, audit_id: aud001.id, title: reqData.title },
    });
    const req = existing
      ? existing
      : await prisma.auditRequest.create({
          data: {
            tenant_id: tenant.id,
            audit_id: aud001.id,
            title: reqData.title,
            description: reqData.description,
            control_id: reqData.control_id,
            assignee_id: reqData.assignee_id,
            due_date: reqData.due_date,
            status: reqData.status,
            priority: reqData.priority,
          },
        });
    aud001Requests.push(req);
  }

  // AUD-001 Findings — OPEN and IN_REMEDIATION to seed retest flow
  const aud001FindingsData = [
    {
      title: 'Incomplete MFA Enforcement — Legacy Admin Panel',
      description:
        'MFA is not enforced on the legacy administration panel (admin-legacy.acme-corp.internal). This panel has access to production database credentials and user management functions.',
      severity: 'HIGH' as const,
      status: 'OPEN' as const,
      root_cause:
        'The legacy administration panel was built prior to the MFA policy and has not been migrated to the identity provider. The migration was deprioritised due to resource constraints.',
      owner_user_id: controlOwnerId,
      control_id: controls['AC-001'].id,
      due_date: new Date('2026-05-15'),
      closed_at: null as Date | null,
    },
    {
      title: 'Patch SLA Breach — 3 Medium Severity Vulnerabilities',
      description:
        'Three medium-severity vulnerabilities on internal servers have exceeded the 30-day patch SLA (CVE-2025-11234, CVE-2025-10987, CVE-2025-10445). The oldest is 47 days overdue.',
      severity: 'MEDIUM' as const,
      status: 'IN_REMEDIATION' as const,
      root_cause:
        'Patching was delayed due to a system freeze during the Q1 business continuity exercise. Compensating controls (WAF rules) were applied but formal exceptions were not raised.',
      owner_user_id: controlOwnerId,
      control_id: controls['VM-002'].id,
      due_date: new Date('2026-05-01'),
      closed_at: null as Date | null,
    },
    {
      title: 'Access Review Process Documentation Gap',
      description:
        'The documented access review procedure does not include guidance for reviewing service accounts or shared credentials. The Q1 review did not include these account types.',
      severity: 'LOW' as const,
      status: 'OPEN' as const,
      root_cause:
        'The access review procedure was last updated in 2024 before the service account inventory was formalised. No one has been assigned responsibility for maintaining the procedure document.',
      owner_user_id: adminId,
      control_id: controls['AC-003'].id,
      due_date: new Date('2026-05-30'),
      closed_at: null as Date | null,
    },
  ];

  const aud001Findings: Array<Awaited<ReturnType<typeof prisma.finding.create>>> = [];
  for (const fd of aud001FindingsData) {
    const existing = await prisma.finding.findFirst({
      where: { tenant_id: tenant.id, title: fd.title },
    });
    const finding = existing
      ? existing
      : await prisma.finding.create({
          data: {
            tenant_id: tenant.id,
            audit_id: aud001.id,
            control_id: fd.control_id,
            title: fd.title,
            description: fd.description,
            severity: fd.severity,
            status: fd.status,
            root_cause: fd.root_cause,
            owner_user_id: fd.owner_user_id,
            due_date: fd.due_date,
            created_by: auditorId,
            updated_by: auditorId,
          },
        });
    aud001Findings.push(finding);
  }

  // AUD-001 Walkthroughs — two fieldwork sessions covering access and vuln mgmt
  for (const wt of [
    {
      title: 'Access Controls Walkthrough',
      conducted_at: new Date('2026-04-08'),
      participants: [
        { name: 'Priya Patel', role: 'Control Owner', email: 'controlowner@acme-corp.com' },
        { name: 'Alexandra Chen', role: 'GRC Admin', email: 'admin@acme-corp.com' },
      ],
      notes:
        'Reviewed MFA configuration, user provisioning/deprovisioning workflow, and access review process. Identified gap in legacy admin panel coverage. Evidence collection in progress.',
    },
    {
      title: 'Vulnerability Management Walkthrough',
      conducted_at: new Date('2026-04-12'),
      participants: [
        { name: 'Priya Patel', role: 'Control Owner', email: 'controlowner@acme-corp.com' },
      ],
      notes:
        'Reviewed scanning schedule, remediation tracking, and exception process. Found 3 medium CVEs breaching the 30-day patch SLA. Formal finding raised.',
    },
  ]) {
    const existing = await prisma.auditWalkthrough.findFirst({
      where: { tenant_id: tenant.id, audit_id: aud001.id, title: wt.title },
    });
    if (!existing) {
      await prisma.auditWalkthrough.create({
        data: {
          tenant_id: tenant.id,
          audit_id: aud001.id,
          title: wt.title,
          conducted_by_id: auditorId,
          conducted_at: wt.conducted_at,
          participants: wt.participants,
          notes: wt.notes,
        },
      });
    }
  }

  // AUD-001 Sample — control population for SOC 2 testing
  const existingSample001 = await prisma.auditSample.findFirst({
    where: { tenantId: tenant.id, auditId: aud001.id, entityType: 'CONTROL' },
  });
  if (!existingSample001) {
    await prisma.auditSample.create({
      data: {
        tenantId: tenant.id,
        auditId: aud001.id,
        populationSize: 12,
        sampleSize: 5,
        samplingMethod: 'RANDOM',
        entityType: 'CONTROL',
        seed: 'soc2-q2-2026-ctrl',
        samples: [
          { entityId: 'AC-001', label: 'Multi-Factor Authentication' },
          { entityId: 'AC-003', label: 'Periodic Access Review' },
          { entityId: 'VM-001', label: 'Vulnerability Scanning' },
          { entityId: 'CM-002', label: 'Change Approval Workflow' },
          { entityId: 'SA-001', label: 'Security Awareness Training' },
        ],
        notes: 'Random sample of 5 controls from 12-control population for SOC 2 readiness testing.',
        createdBy: auditorId,
      },
    });
  }

  // AUD-001 Retest — pending verification for the IN_REMEDIATION patch finding
  const aud001PatchFinding = aud001Findings[1];
  if (aud001PatchFinding) {
    const existing = await prisma.auditRetest.findFirst({
      where: { tenantId: tenant.id, auditId: aud001.id, findingId: aud001PatchFinding.id },
    });
    if (!existing) {
      await prisma.auditRetest.create({
        data: {
          tenantId: tenant.id,
          auditId: aud001.id,
          findingId: aud001PatchFinding.id,
          requestedBy: auditorId,
          assigneeUserId: controlOwnerId,
          reason:
            'Control owner reports all 3 CVEs have been patched. Retest required to verify patches are applied and no regression introduced.',
          status: 'pending',
        },
      });
    }
  }

  // ─── AUD-002: PLANNED · EXTERNAL · ISO 27001 ──────────────────────────────
  const existingAud002 = await prisma.audit.findFirst({
    where: { tenant_id: tenant.id, code: 'AUD-002' },
  });
  const aud002 =
    existingAud002 ??
    (await prisma.audit.create({
      data: {
        tenant_id: tenant.id,
        code: 'AUD-002',
        title: 'ISO 27001:2022 External Certification Audit',
        audit_type: 'EXTERNAL',
        status: 'PLANNED',
        description:
          'External ISO 27001:2022 certification audit by BSI Group. Covers all 93 Annex A controls across the information security management system scope.',
        metadata: {
          framework_code: 'iso27001',
          scope:
            'Information Security Management System (ISMS) covering corporate IT infrastructure, cloud environments (AWS, Azure), and the software development lifecycle for all products.',
          objectives:
            'Achieve ISO 27001:2022 certification. Audit will assess ISMS implementation, control effectiveness, and top management commitment against all applicable Annex A controls.',
          external_firm: 'BSI Group',
          certification_body: 'UKAS',
        },
        lead_auditor_id: auditorId,
        business_unit_id: businessUnits['Corporate IT'].id,
        start_date: new Date('2026-08-01'),
        end_date: new Date('2026-08-15'),
        created_by: adminId,
        updated_by: adminId,
      },
    }));

  // AUD-002 Requests — all OPEN, pre-engagement preparation with CRITICAL/HIGH priority
  for (const reqData of [
    {
      title: 'ISMS Scope Document and Statement of Applicability',
      description:
        'Provide the current ISMS scope document (ISO 27001 Clause 4.3) and the Statement of Applicability listing all 93 Annex A controls with applicability rationale and justifications for exclusions.',
      control_id: controls['IR-001'].id,
      assignee_id: adminId,
      due_date: new Date('2026-07-15'),
      status: 'OPEN',
      priority: 'CRITICAL' as const,
    },
    {
      title: 'Information Security Risk Assessment Report 2026',
      description:
        'Provide the completed annual ISRA report including risk methodology, full risk register with likelihood/impact ratings, treatment decisions, and residual risk acceptance sign-offs.',
      control_id: controls['RM-001'].id,
      assignee_id: riskManagerId,
      due_date: new Date('2026-07-20'),
      status: 'OPEN',
      priority: 'CRITICAL' as const,
    },
    {
      title: 'ISMS Management Review Minutes — H1 2026',
      description:
        'Provide minutes from the H1 2026 ISMS management review meeting demonstrating top management engagement, review of security objectives, and resource commitments.',
      control_id: undefined,
      assignee_id: adminId,
      due_date: new Date('2026-07-25'),
      status: 'OPEN',
      priority: 'HIGH' as const,
    },
  ]) {
    const existing = await prisma.auditRequest.findFirst({
      where: { tenant_id: tenant.id, audit_id: aud002.id, title: reqData.title },
    });
    if (!existing) {
      await prisma.auditRequest.create({
        data: {
          tenant_id: tenant.id,
          audit_id: aud002.id,
          title: reqData.title,
          description: reqData.description,
          control_id: reqData.control_id,
          assignee_id: reqData.assignee_id,
          due_date: reqData.due_date,
          status: reqData.status,
          priority: reqData.priority,
        },
      });
    }
  }

  // ─── AUD-003: FIELDWORK · REGULATORY · GDPR ───────────────────────────────
  const existingAud003 = await prisma.audit.findFirst({
    where: { tenant_id: tenant.id, code: 'AUD-003' },
  });
  const aud003 =
    existingAud003 ??
    (await prisma.audit.create({
      data: {
        tenant_id: tenant.id,
        code: 'AUD-003',
        title: 'GDPR Article 32 Technical Controls Audit',
        audit_type: 'REGULATORY',
        status: 'FIELDWORK',
        description:
          'Regulatory audit of technical and organisational measures under GDPR Article 32. Commissioned by the Data Protection Authority following a subject access request backlog incident in Q1 2026.',
        metadata: {
          framework_code: 'gdpr',
          scope:
            'Data processing systems handling EU personal data, including CRM, HR platform, marketing automation, and cloud storage. Covers pseudonymisation, encryption, confidentiality, integrity, availability, and resilience controls.',
          objectives:
            'Verify compliance with GDPR Article 32(1) technical measures. Identify deficiencies and agree a remediation timeline with the DPA.',
          regulatory_body: 'Data Protection Authority',
          incident_reference: 'INC-2026-Q1-0023',
        },
        lead_auditor_id: auditorId,
        business_unit_id: businessUnits['Engineering'].id,
        start_date: new Date('2026-05-15'),
        end_date: new Date('2026-07-15'),
        created_by: adminId,
        updated_by: adminId,
      },
    }));

  // AUD-003 Requests — ACCEPTED, SUBMITTED, OPEN, REJECTED to cover all statuses
  for (const reqData of [
    {
      title: 'Data Encryption Configuration Evidence',
      description:
        'Provide configuration exports and certificates demonstrating AES-256 encryption at rest and TLS 1.2+ in transit for all systems processing personal data.',
      control_id: controls['DR-001'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-05-30'),
      status: 'ACCEPTED',
      priority: 'CRITICAL' as const,
      notes: undefined as string | undefined,
    },
    {
      title: 'Data Breach Response Procedures',
      description:
        'Provide the current data breach notification procedure including 72-hour DPA notification SLA, internal escalation path, and evidence of the last tabletop exercise.',
      control_id: controls['IR-001'].id,
      assignee_id: adminId,
      due_date: new Date('2026-06-05'),
      status: 'SUBMITTED',
      priority: 'HIGH' as const,
      notes: undefined as string | undefined,
    },
    {
      title: 'Data Retention and Deletion Records',
      description:
        'Provide the data retention schedule, automated deletion logs for the past 6 months, and exception records where data was retained beyond the scheduled period.',
      control_id: controls['AC-002'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-06-10'),
      status: 'OPEN',
      priority: 'HIGH' as const,
      notes: undefined as string | undefined,
    },
    {
      title: 'Third-Party Data Processor Agreements',
      description:
        'Provide Data Processing Agreements (DPAs) for all third-party processors with access to EU personal data. Initial submission was rejected due to missing sub-processor schedule.',
      control_id: undefined,
      assignee_id: adminId,
      due_date: new Date('2026-06-15'),
      status: 'REJECTED',
      priority: 'MEDIUM' as const,
      notes: 'Rejected: DPAs submitted 2026-05-20 were missing the required sub-processor schedule for cloud storage vendors. Please resubmit with updated DPAs.',
    },
  ]) {
    const existing = await prisma.auditRequest.findFirst({
      where: { tenant_id: tenant.id, audit_id: aud003.id, title: reqData.title },
    });
    if (!existing) {
      await prisma.auditRequest.create({
        data: {
          tenant_id: tenant.id,
          audit_id: aud003.id,
          title: reqData.title,
          description: reqData.description,
          control_id: reqData.control_id,
          assignee_id: reqData.assignee_id,
          due_date: reqData.due_date,
          status: reqData.status,
          priority: reqData.priority,
          notes: reqData.notes,
        },
      });
    }
  }

  // AUD-003 Findings — OPEN (encryption gap) and IN_REMEDIATION (DPAs) for retest
  const aud003FindingsData = [
    {
      title: 'Personal Data Encrypted with Deprecated Algorithm (AES-128)',
      description:
        'HR platform database backups are encrypted using AES-128 rather than the required AES-256. Approximately 85,000 employee records are affected.',
      severity: 'HIGH' as const,
      status: 'OPEN' as const,
      root_cause:
        'Backup encryption configuration was not updated when the security policy was revised to mandate AES-256 in 2025. The change was missed during the policy roll-out review.',
      owner_user_id: controlOwnerId,
      control_id: controls['DR-001'].id,
      due_date: new Date('2026-06-30'),
      closed_at: null as Date | null,
    },
    {
      title: 'Sub-Processor Data Processing Agreements Not In Place',
      description:
        'Seven cloud sub-processors handling EU personal data (CDN, logging, analytics) do not have executed Data Processing Agreements, breaching GDPR Article 28.',
      severity: 'CRITICAL' as const,
      status: 'IN_REMEDIATION' as const,
      root_cause:
        'Sub-processors were onboarded through the vendor procurement process without GDPR Article 28 compliance gating. The legal team was not included in the vendor onboarding workflow.',
      owner_user_id: adminId,
      control_id: undefined,
      due_date: new Date('2026-06-20'),
      closed_at: null as Date | null,
    },
  ];

  const aud003Findings: Array<Awaited<ReturnType<typeof prisma.finding.create>>> = [];
  for (const fd of aud003FindingsData) {
    const existing = await prisma.finding.findFirst({
      where: { tenant_id: tenant.id, title: fd.title },
    });
    const finding = existing
      ? existing
      : await prisma.finding.create({
          data: {
            tenant_id: tenant.id,
            audit_id: aud003.id,
            control_id: fd.control_id,
            title: fd.title,
            description: fd.description,
            severity: fd.severity,
            status: fd.status,
            root_cause: fd.root_cause,
            owner_user_id: fd.owner_user_id,
            due_date: fd.due_date,
            created_by: auditorId,
            updated_by: auditorId,
          },
        });
    aud003Findings.push(finding);
  }

  // AUD-003 Walkthroughs — two fieldwork sessions (encryption + third-party)
  for (const wt of [
    {
      title: 'Encryption and Data Storage Controls Walkthrough',
      conducted_at: new Date('2026-05-20'),
      participants: [
        { name: 'Priya Patel', role: 'Control Owner', email: 'controlowner@acme-corp.com' },
        { name: 'Engineering Lead', role: 'Engineering Lead', email: 'engineering@acme-corp.com' },
      ],
      notes:
        'Reviewed database encryption configuration, TLS certificates, and backup procedures. Identified AES-128 usage in HR backup process — formal finding raised.',
    },
    {
      title: 'Third-Party Processor Compliance Walkthrough',
      conducted_at: new Date('2026-05-27'),
      participants: [
        { name: 'Alexandra Chen', role: 'GRC Admin', email: 'admin@acme-corp.com' },
        { name: 'Legal Counsel', role: 'Legal', email: 'legal@acme-corp.com' },
      ],
      notes:
        'Reviewed vendor contract management process and GDPR Article 28 DPA inventory. Found 7 sub-processors without executed DPAs. Finding raised; legal team coordinating execution.',
    },
  ]) {
    const existing = await prisma.auditWalkthrough.findFirst({
      where: { tenant_id: tenant.id, audit_id: aud003.id, title: wt.title },
    });
    if (!existing) {
      await prisma.auditWalkthrough.create({
        data: {
          tenant_id: tenant.id,
          audit_id: aud003.id,
          title: wt.title,
          conducted_by_id: auditorId,
          conducted_at: wt.conducted_at,
          participants: wt.participants,
          notes: wt.notes,
        },
      });
    }
  }

  // AUD-003 Sample — evidence population for GDPR Article 32 testing
  const existingSample003 = await prisma.auditSample.findFirst({
    where: { tenantId: tenant.id, auditId: aud003.id, entityType: 'EVIDENCE' },
  });
  if (!existingSample003) {
    await prisma.auditSample.create({
      data: {
        tenantId: tenant.id,
        auditId: aud003.id,
        populationSize: 248,
        sampleSize: 25,
        samplingMethod: 'RANDOM',
        entityType: 'EVIDENCE',
        seed: 'gdpr-art32-evidence-2026',
        samples: Array.from({ length: 25 }, (_, i) => ({
          entityId: `EVD-${String(i + 1).padStart(3, '0')}`,
          label: `Evidence item ${i + 1}`,
        })),
        notes: 'Random sample of 25 evidence items from 248-item personal data processing evidence population.',
        createdBy: auditorId,
      },
    });
  }

  // AUD-003 Retest — in_progress verification for the DPA finding
  const aud003DpaFinding = aud003Findings[1];
  if (aud003DpaFinding) {
    const existing = await prisma.auditRetest.findFirst({
      where: { tenantId: tenant.id, auditId: aud003.id, findingId: aud003DpaFinding.id },
    });
    if (!existing) {
      await prisma.auditRetest.create({
        data: {
          tenantId: tenant.id,
          auditId: aud003.id,
          findingId: aud003DpaFinding.id,
          requestedBy: auditorId,
          assigneeUserId: adminId,
          reason:
            'Legal team reports 6 of 7 sub-processor DPAs are executed. Retest to verify all 7 DPAs are in place and sub-processor schedules are complete.',
          status: 'in_progress',
        },
      });
    }
  }

  // ─── AUD-004: REVIEW · INTERNAL · IT General Controls ─────────────────────
  const existingAud004 = await prisma.audit.findFirst({
    where: { tenant_id: tenant.id, code: 'AUD-004' },
  });
  const aud004 =
    existingAud004 ??
    (await prisma.audit.create({
      data: {
        tenant_id: tenant.id,
        code: 'AUD-004',
        title: 'FY2025 Annual IT General Controls Review',
        audit_type: 'INTERNAL',
        status: 'REVIEW',
        description:
          'Annual internal review of IT General Controls (ITGCs) covering logical access, change management, computer operations, and data backup for the fiscal year ended December 31, 2025.',
        metadata: {
          framework_code: 'cis',
          scope:
            'All in-scope financial reporting systems including ERP, payroll, and reporting platforms. Covers logical access (user provisioning, access reviews, privileged access), change management, backup/recovery, and incident response.',
          objectives:
            'Provide internal audit opinion on the design and operating effectiveness of ITGCs. Support external auditor reliance and identify deficiencies for management remediation.',
        },
        lead_auditor_id: auditorId,
        business_unit_id: businessUnits['Finance'].id,
        start_date: new Date('2026-01-15'),
        end_date: new Date('2026-03-31'),
        created_by: adminId,
        updated_by: adminId,
      },
    }));

  // AUD-004 Requests — ACCEPTED and CLOSED (fieldwork complete, evidence gathered)
  for (const reqData of [
    {
      title: 'User Access Provisioning Logs — FY2025',
      description:
        'Provide the complete user provisioning/deprovisioning log for financial systems for FY2025, including approvals and timestamps for all joiners, movers, and leavers.',
      control_id: controls['AC-001'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-02-15'),
      status: 'ACCEPTED',
      priority: 'HIGH' as const,
    },
    {
      title: 'Privileged Access Review Documentation — FY2025',
      description:
        'Provide quarterly privileged access review sign-offs for FY2025, including evidence of deprovisioning for leavers and role changes.',
      control_id: controls['AC-003'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-02-20'),
      status: 'ACCEPTED',
      priority: 'HIGH' as const,
    },
    {
      title: 'Change Management Approval Records — FY2025',
      description:
        'Provide a population of all production changes in FY2025 with approval evidence, test results, and post-implementation review records.',
      control_id: controls['CM-001'].id,
      assignee_id: adminId,
      due_date: new Date('2026-02-28'),
      status: 'CLOSED',
      priority: 'MEDIUM' as const,
    },
    {
      title: 'Backup Testing and Restoration Evidence — FY2025',
      description:
        'Provide backup test results for all in-scope systems for FY2025, including restoration test outcomes, RTO/RPO measurements, and any exceptions.',
      control_id: controls['DR-001'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-03-05'),
      status: 'CLOSED',
      priority: 'MEDIUM' as const,
    },
  ]) {
    const existing = await prisma.auditRequest.findFirst({
      where: { tenant_id: tenant.id, audit_id: aud004.id, title: reqData.title },
    });
    if (!existing) {
      await prisma.auditRequest.create({
        data: {
          tenant_id: tenant.id,
          audit_id: aud004.id,
          title: reqData.title,
          description: reqData.description,
          control_id: reqData.control_id,
          assignee_id: reqData.assignee_id,
          due_date: reqData.due_date,
          status: reqData.status,
          priority: reqData.priority,
        },
      });
    }
  }

  // AUD-004 Findings — IN_REMEDIATION, RESOLVED, ACCEPTED (range of closure states)
  const aud004FindingsData = [
    {
      title: 'Terminated Employee Accounts Not Disabled Within SLA',
      description:
        'Testing found 4 of 25 sampled terminated employees retained active ERP accounts for 8–14 days beyond the required 24-hour deprovisioning SLA.',
      severity: 'HIGH' as const,
      status: 'IN_REMEDIATION' as const,
      root_cause:
        'The HR-to-IT offboarding notification relies on manual email. Delays occurred during peak holiday periods when the helpdesk was understaffed.',
      owner_user_id: controlOwnerId,
      control_id: controls['AC-001'].id,
      due_date: new Date('2026-04-30'),
      closed_at: null as Date | null,
    },
    {
      title: 'Change Records Missing Post-Implementation Review Sign-Off',
      description:
        '6 of 40 sampled production change records were missing post-implementation review sign-offs, representing a 15% control deviation rate.',
      severity: 'MEDIUM' as const,
      status: 'RESOLVED' as const,
      root_cause:
        'Post-implementation review was an informal step not enforced in the change management tool. The control relied on manual completion which was inconsistently applied.',
      owner_user_id: adminId,
      control_id: controls['CM-001'].id,
      due_date: new Date('2026-03-31'),
      closed_at: null as Date | null,
    },
    {
      title: 'Payroll System Backup Restoration Test Not Completed in Q4 2025',
      description:
        'Backup restoration test was not completed for the payroll system in Q4 2025. Backups are automated, but the untested restore represents an unverified recovery capability.',
      severity: 'LOW' as const,
      status: 'ACCEPTED' as const,
      root_cause:
        'The Q4 restoration test was postponed due to a production incident during the scheduled window and was not rescheduled before year end.',
      owner_user_id: controlOwnerId,
      control_id: controls['DR-001'].id,
      due_date: new Date('2026-06-30'),
      closed_at: null as Date | null,
    },
  ];

  const aud004Findings: Array<Awaited<ReturnType<typeof prisma.finding.create>>> = [];
  for (const fd of aud004FindingsData) {
    const existing = await prisma.finding.findFirst({
      where: { tenant_id: tenant.id, title: fd.title },
    });
    const finding = existing
      ? existing
      : await prisma.finding.create({
          data: {
            tenant_id: tenant.id,
            audit_id: aud004.id,
            control_id: fd.control_id,
            title: fd.title,
            description: fd.description,
            severity: fd.severity,
            status: fd.status,
            root_cause: fd.root_cause,
            owner_user_id: fd.owner_user_id,
            due_date: fd.due_date,
            created_by: auditorId,
            updated_by: auditorId,
          },
        });
    aud004Findings.push(finding);
  }

  // AUD-004 Walkthrough — logical access controls session
  const existingWt004 = await prisma.auditWalkthrough.findFirst({
    where: { tenant_id: tenant.id, audit_id: aud004.id, title: 'ITGC Logical Access Controls Walkthrough' },
  });
  if (!existingWt004) {
    await prisma.auditWalkthrough.create({
      data: {
        tenant_id: tenant.id,
        audit_id: aud004.id,
        title: 'ITGC Logical Access Controls Walkthrough',
        conducted_by_id: auditorId,
        conducted_at: new Date('2026-01-28'),
        participants: [
          { name: 'Priya Patel', role: 'Control Owner', email: 'controlowner@acme-corp.com' },
          { name: 'Alexandra Chen', role: 'GRC Admin', email: 'admin@acme-corp.com' },
          { name: 'HR Director', role: 'HR Director', email: 'hr@acme-corp.com' },
        ],
        notes:
          'Walkthrough of user provisioning/deprovisioning process, access review cycle, and privileged access management. Identified manual dependency in HR notification as a risk. Testing confirmed 4 SLA breaches.',
      },
    });
  }

  // AUD-004 Retests — one passed (change records), one failed (terminated accounts)
  const aud004ResolvedFinding = aud004Findings[1]; // Change Records — RESOLVED
  if (aud004ResolvedFinding) {
    const existing = await prisma.auditRetest.findFirst({
      where: { tenantId: tenant.id, auditId: aud004.id, findingId: aud004ResolvedFinding.id },
    });
    if (!existing) {
      await prisma.auditRetest.create({
        data: {
          tenantId: tenant.id,
          auditId: aud004.id,
          findingId: aud004ResolvedFinding.id,
          requestedBy: auditorId,
          assigneeUserId: adminId,
          reason:
            'Management implemented a mandatory post-implementation review step in the change management tool. Retest to verify the control is now operating effectively.',
          status: 'passed',
          completedAt: new Date('2026-04-15'),
          result: {
            outcome: 'PASS',
            notes:
              'Re-tested 15 change records from the post-remediation period. All 15 had post-implementation review sign-offs in the tool. Control operating effectively.',
            controlHealth: 100,
          },
        },
      });
    }
  }

  const aud004InRemFinding = aud004Findings[0]; // Terminated accounts — IN_REMEDIATION
  if (aud004InRemFinding) {
    const existing = await prisma.auditRetest.findFirst({
      where: { tenantId: tenant.id, auditId: aud004.id, findingId: aud004InRemFinding.id },
    });
    if (!existing) {
      await prisma.auditRetest.create({
        data: {
          tenantId: tenant.id,
          auditId: aud004.id,
          findingId: aud004InRemFinding.id,
          requestedBy: auditorId,
          assigneeUserId: controlOwnerId,
          reason:
            'IT team claims to have automated the HR-to-IT notification via an HRIS integration. Retest to verify the automation is working and the 24-hour SLA is being met.',
          status: 'failed',
          completedAt: new Date('2026-05-01'),
          result: {
            outcome: 'FAIL',
            notes:
              'Re-tested 10 terminations post-remediation. 2 accounts still exceeded the 24-hour SLA (28 h and 31 h). HRIS integration has a known delay for part-time worker terminations. Finding remains open pending additional remediation.',
            controlHealth: 80,
          },
        },
      });
    }
  }

  // ─── AUD-005: COMPLETED · SELF_ASSESSMENT · NIST CSF ─────────────────────
  const existingAud005 = await prisma.audit.findFirst({
    where: { tenant_id: tenant.id, code: 'AUD-005' },
  });
  const aud005 =
    existingAud005 ??
    (await prisma.audit.create({
      data: {
        tenant_id: tenant.id,
        code: 'AUD-005',
        title: 'NIST CSF 2.0 Maturity Self-Assessment — H1 2026',
        audit_type: 'SELF_ASSESSMENT',
        status: 'COMPLETED',
        description:
          'Semi-annual self-assessment against NIST Cybersecurity Framework 2.0 measuring maturity across all six functions: Govern, Identify, Protect, Detect, Respond, Recover.',
        metadata: {
          framework_code: 'nist_csf',
          scope:
            'Enterprise-wide assessment across all six NIST CSF 2.0 functions. Includes all business units and covers corporate IT, engineering, and operations environments.',
          objectives:
            'Establish the current maturity baseline, identify improvement opportunities, and track progress versus the H2 2025 self-assessment.',
          maturity_target: 3.5,
          prior_assessment: 'H2 2025',
        },
        lead_auditor_id: auditorId,
        business_unit_id: businessUnits['Operations'].id,
        start_date: new Date('2026-03-01'),
        end_date: new Date('2026-04-30'),
        created_by: adminId,
        updated_by: adminId,
      },
    }));

  // AUD-005 Requests — all CLOSED (completed audit)
  for (const reqData of [
    {
      title: 'Incident Response Playbook and Tabletop Exercise Report',
      description:
        'Provide the current incident response playbook and most recent tabletop exercise report to score the NIST CSF Respond function maturity.',
      control_id: controls['IR-002'].id,
      assignee_id: adminId,
      due_date: new Date('2026-03-15'),
      status: 'CLOSED',
      priority: 'MEDIUM' as const,
    },
    {
      title: 'Asset Inventory and Classification Report',
      description:
        'Provide the enterprise asset inventory with classification labels to score the NIST CSF Identify function.',
      control_id: controls['AC-002'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-03-20'),
      status: 'CLOSED',
      priority: 'MEDIUM' as const,
    },
    {
      title: 'Vulnerability Management Metrics Dashboard Export',
      description:
        'Provide a snapshot of the vulnerability management dashboard for H1 2026 including open findings by severity, mean time to remediate, and SLA breach rate.',
      control_id: controls['VM-001'].id,
      assignee_id: controlOwnerId,
      due_date: new Date('2026-04-01'),
      status: 'CLOSED',
      priority: 'LOW' as const,
    },
  ]) {
    const existing = await prisma.auditRequest.findFirst({
      where: { tenant_id: tenant.id, audit_id: aud005.id, title: reqData.title },
    });
    if (!existing) {
      await prisma.auditRequest.create({
        data: {
          tenant_id: tenant.id,
          audit_id: aud005.id,
          title: reqData.title,
          description: reqData.description,
          control_id: reqData.control_id,
          assignee_id: reqData.assignee_id,
          due_date: reqData.due_date,
          status: reqData.status,
          priority: reqData.priority,
        },
      });
    }
  }

  // AUD-005 Findings — RESOLVED (asset inventory) and CLOSED (supply chain)
  const aud005FindingsData = [
    {
      title: 'Asset Inventory Missing 23% of Cloud Assets',
      description:
        'Self-assessment revealed the enterprise asset inventory does not include shadow IT and cloud assets discovered via network scanning. Estimated 23% of cloud workloads are untracked.',
      severity: 'MEDIUM' as const,
      status: 'RESOLVED' as const,
      root_cause:
        'Cloud asset discovery was not integrated into the CMDB onboarding workflow. Teams could provision cloud resources without updating the inventory.',
      owner_user_id: controlOwnerId,
      control_id: controls['AC-002'].id,
      due_date: new Date('2026-05-31'),
      closed_at: null as Date | null,
    },
    {
      title: 'No Formal Supply Chain Risk Management Process',
      description:
        'NIST CSF 2.0 Govern function assessment found no documented supply chain risk management programme. Third-party software components are not tracked for vulnerabilities.',
      severity: 'MEDIUM' as const,
      status: 'CLOSED' as const,
      root_cause:
        'Supply chain risk management was not prioritised in the prior risk programme. NIST CSF 2.0 explicitly added this as a Govern function requirement.',
      owner_user_id: riskManagerId,
      control_id: controls['RM-001'].id,
      due_date: new Date('2026-06-30'),
      closed_at: new Date('2026-05-15'),
    },
  ];

  const aud005Findings: Array<Awaited<ReturnType<typeof prisma.finding.create>>> = [];
  for (const fd of aud005FindingsData) {
    const existing = await prisma.finding.findFirst({
      where: { tenant_id: tenant.id, title: fd.title },
    });
    const finding = existing
      ? existing
      : await prisma.finding.create({
          data: {
            tenant_id: tenant.id,
            audit_id: aud005.id,
            control_id: fd.control_id,
            title: fd.title,
            description: fd.description,
            severity: fd.severity,
            status: fd.status,
            root_cause: fd.root_cause,
            owner_user_id: fd.owner_user_id,
            due_date: fd.due_date,
            closed_at: fd.closed_at ?? undefined,
            created_by: auditorId,
            updated_by: auditorId,
          },
        });
    aud005Findings.push(finding);
  }

  // AUD-005 Walkthrough — NIST CSF Govern & Identify functions session
  const existingWt005 = await prisma.auditWalkthrough.findFirst({
    where: { tenant_id: tenant.id, audit_id: aud005.id, title: 'NIST CSF Govern and Identify Functions Walkthrough' },
  });
  if (!existingWt005) {
    await prisma.auditWalkthrough.create({
      data: {
        tenant_id: tenant.id,
        audit_id: aud005.id,
        title: 'NIST CSF Govern and Identify Functions Walkthrough',
        conducted_by_id: auditorId,
        conducted_at: new Date('2026-03-10'),
        participants: [
          { name: 'Alexandra Chen', role: 'GRC Admin', email: 'admin@acme-corp.com' },
          { name: 'James Wilson', role: 'Risk Manager', email: 'riskmanager@acme-corp.com' },
          { name: 'Priya Patel', role: 'Control Owner', email: 'controlowner@acme-corp.com' },
        ],
        notes:
          'Kickoff walkthrough for NIST CSF 2.0 self-assessment covering Govern and Identify functions. Identified asset inventory gap and absence of supply chain risk programme. Both items raised as findings.',
      },
    });
  }

  // AUD-005 Retest — passed verification for the RESOLVED asset inventory finding
  const aud005AssetFinding = aud005Findings[0];
  if (aud005AssetFinding) {
    const existing = await prisma.auditRetest.findFirst({
      where: { tenantId: tenant.id, auditId: aud005.id, findingId: aud005AssetFinding.id },
    });
    if (!existing) {
      await prisma.auditRetest.create({
        data: {
          tenantId: tenant.id,
          auditId: aud005.id,
          findingId: aud005AssetFinding.id,
          requestedBy: auditorId,
          assigneeUserId: controlOwnerId,
          reason:
            'Engineering team has integrated cloud asset discovery with the CMDB. Retest to verify coverage and completeness of the asset inventory.',
          status: 'passed',
          completedAt: new Date('2026-05-20'),
          result: {
            outcome: 'PASS',
            notes:
              'Verified asset inventory now includes cloud workload discovery via AWS Config and Azure Resource Graph integrations. Sample of 20 cloud assets confirmed present in CMDB. Finding resolved.',
            coverageImprovement: '77% → 97%',
            controlHealth: 97,
          },
        },
      });
    }
  }

  console.log(
    '  ✓ 5 audits seeded (PLANNED/IN_PROGRESS/FIELDWORK/REVIEW/COMPLETED) with ' +
      '19 requests, 10 findings, 6 walkthroughs, 2 samples, and 5 retests',
  );
  return aud001;
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. SAMPLE EVIDENCE ITEMS
// ─────────────────────────────────────────────────────────────────────────────

async function seedEvidence(
  tenant: { id: string },
  users: Record<string, { id: string }>,
  controls: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding sample evidence items…');

  const controlOwnerId = users['controlowner@acme-corp.com'].id;
  const adminId = users['admin@acme-corp.com'].id;
  const auditorId = users['auditor@acme-corp.com'].id;

  const evidenceData = [
    {
      name: 'MFA Configuration Screenshot — Okta Dashboard',
      description: 'Screenshot of Okta MFA policy configuration showing enforcement for all production applications.',
      source_type: 'MANUAL_UPLOAD' as const,
      object_key: 'evidence/acme-corp/2026/04/mfa-config-okta-screenshot.png',
      mime_type: 'image/png',
      file_size: BigInt(284672),
      hash_sha256: 'a3f8b2c1d4e5f6789012345678901234abcdef0123456789abcdef0123456789',
      classification: 'CONFIDENTIAL' as const,
      review_status: 'APPROVED' as const,
      uploaded_by_id: controlOwnerId,
      reviewed_by_id: auditorId,
      reviewed_at: new Date('2026-04-05'),
      valid_from: new Date('2026-01-01'),
      valid_until: new Date('2026-12-31'),
      control_code: 'AC-001',
    },
    {
      name: 'Access Review Report Q1 2026',
      description:
        'Quarterly access review completion report for all production systems, signed off by system owners and CISO.',
      source_type: 'MANUAL_UPLOAD' as const,
      object_key: 'evidence/acme-corp/2026/04/access-review-q1-2026.pdf',
      mime_type: 'application/pdf',
      file_size: BigInt(1048576),
      hash_sha256: 'b4e9c3d5f6a7890123456789012345cdabef1234567890abcdef1234567890ab',
      classification: 'CONFIDENTIAL' as const,
      review_status: 'APPROVED' as const,
      uploaded_by_id: controlOwnerId,
      reviewed_by_id: auditorId,
      reviewed_at: new Date('2026-04-10'),
      valid_from: new Date('2026-01-01'),
      valid_until: new Date('2026-03-31'),
      control_code: 'AC-003',
    },
    {
      name: 'Vulnerability Scan Report — March 2026',
      description:
        'Full vulnerability scan report generated by Tenable.io covering all internet-facing and internal production assets.',
      source_type: 'AUTOMATED_SCAN' as const,
      object_key: 'evidence/acme-corp/2026/03/vuln-scan-march-2026.pdf',
      mime_type: 'application/pdf',
      file_size: BigInt(3145728),
      hash_sha256: 'c5fa4e6g7b8901234567890123456deabef2345678901abcdef2345678901bc',
      classification: 'CONFIDENTIAL' as const,
      review_status: 'APPROVED' as const,
      uploaded_by_id: controlOwnerId,
      reviewed_by_id: adminId,
      reviewed_at: new Date('2026-04-02'),
      valid_from: new Date('2026-03-01'),
      valid_until: new Date('2026-03-31'),
      control_code: 'VM-001',
    },
    {
      name: 'Incident Response Playbook v2.3',
      description:
        'Approved incident response playbook covering security incident classification, escalation procedures, and communication templates.',
      source_type: 'MANUAL_UPLOAD' as const,
      object_key: 'evidence/acme-corp/2026/01/ir-playbook-v2.3.pdf',
      mime_type: 'application/pdf',
      file_size: BigInt(524288),
      hash_sha256: 'd6gb5f7h8c9012345678901234567efabcf3456789012abcdef3456789012cd',
      classification: 'INTERNAL' as const,
      review_status: 'APPROVED' as const,
      uploaded_by_id: adminId,
      reviewed_by_id: auditorId,
      reviewed_at: new Date('2026-01-15'),
      valid_from: new Date('2026-01-01'),
      valid_until: new Date('2026-12-31'),
      control_code: 'IR-001',
    },
    {
      name: 'Security Awareness Training Completion Report Q1 2026',
      description:
        'Training completion records from the LMS showing 94% employee completion rate for the annual security awareness training programme.',
      source_type: 'MANUAL_UPLOAD' as const,
      object_key: 'evidence/acme-corp/2026/04/sat-completion-q1-2026.xlsx',
      mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      file_size: BigInt(204800),
      hash_sha256: 'e7hc6g8i9d0123456789012345678fgabde4567890123abcdef4567890123de',
      classification: 'INTERNAL' as const,
      review_status: 'PENDING' as const,
      uploaded_by_id: adminId,
      reviewed_by_id: undefined,
      reviewed_at: undefined,
      valid_from: new Date('2026-01-01'),
      valid_until: new Date('2026-12-31'),
      control_code: 'SA-001',
    },
  ];

  let count = 0;
  for (const ev of evidenceData) {
    const existing = await prisma.evidenceItem.findFirst({
      where: { tenant_id: tenant.id, object_key: ev.object_key },
    });

    if (!existing) {
      const evidenceItem = await prisma.evidenceItem.create({
        data: {
          tenant_id: tenant.id,
          name: ev.name,
          description: ev.description,
          source_type: ev.source_type,
          object_key: ev.object_key,
          mime_type: ev.mime_type,
          file_size: ev.file_size,
          hash_sha256: ev.hash_sha256,
          classification: ev.classification,
          review_status: ev.review_status,
          uploaded_by_id: ev.uploaded_by_id,
          reviewed_by_id: ev.reviewed_by_id,
          reviewed_at: ev.reviewed_at,
          valid_from: ev.valid_from,
          valid_until: ev.valid_until,
        },
      });

      // Link to control
      const control = controls[ev.control_code];
      if (control) {
        await prisma.evidenceLink.create({
          data: {
            tenant_id: tenant.id,
            evidence_item_id: evidenceItem.id,
            entity_type: 'control',
            entity_id: control.id,
            purpose: 'Control operating effectiveness evidence',
            created_by: ev.uploaded_by_id,
          },
        });
      }
      count++;
    }
  }

  console.log(`  ✓ ${count} evidence items seeded`);
}

// ─────────────────────────────────────────────────────────────────────────────
// 11. SAMPLE EXCEPTIONS
// Covers all 12 exception types, all major statuses, and varied metadata
// (riskLevel, priority, department, tags, etc.) so every UI filter/metric
// has meaningful data to display.
// ─────────────────────────────────────────────────────────────────────────────

async function seedExceptions(
  tenant: { id: string },
  users: Record<string, { id: string }>,
  controls: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding sample exceptions…');

  const adminId       = users['admin@acme-corp.com'].id;
  const riskMgrId     = users['riskmanager@acme-corp.com'].id;
  const controlOwner  = users['controlowner@acme-corp.com'].id;
  const auditorId     = users['auditor@acme-corp.com'].id;

  const now = Date.now();
  const days = (n: number) => new Date(now + n * 24 * 60 * 60 * 1000);

  type ExcStatus =
    | 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'PENDING_APPROVAL'
    | 'APPROVED' | 'REJECTED' | 'ACTIVE' | 'EXPIRED'
    | 'RENEWAL_REQUESTED' | 'CLOSED' | 'REVOKED' | 'ARCHIVED';

  const exceptionsData: Array<{
    title: string;
    description: string;
    exception_type: 'POLICY' | 'CONTROL' | 'REGULATORY' | 'TECHNICAL' | 'COMPLIANCE'
      | 'RISK_ACCEPTANCE' | 'AUDIT_FINDING' | 'VENDOR' | 'TEMPORARY_WAIVER'
      | 'SECURITY' | 'OPERATIONAL' | 'CUSTOM';
    control_code?: string;
    justification: string;
    compensating_control?: string;
    risk_impact?: string;
    rejection_reason?: string;
    closure_reason?: string;
    status: ExcStatus;
    requested_by: string;
    approved_by?: string;
    approved_at?: Date;
    valid_from: Date;
    valid_until: Date;
    renewal_date?: Date;
    archived_at?: Date;
    metadata: Record<string, unknown>;
  }> = [
    // ── 1. TECHNICAL | APPROVED (expiring soon) ──────────────────────────────
    {
      title: 'MFA Exception — Legacy ERP System',
      description:
        'The legacy ERP system (SAP version 4.7) does not support modern MFA integration. An exception is requested while the system modernisation project (Project Phoenix) is underway.',
      exception_type: 'TECHNICAL',
      control_code: 'AC-001',
      justification:
        'SAP 4.7 does not support SAML 2.0 or OIDC integration required for MFA enforcement. Project Phoenix is scheduled for completion in Q4 2026. This exception is required to maintain business operations during the migration.',
      compensating_control:
        'IP allowlisting restricts ERP access to corporate network only. All ERP user accounts are reviewed monthly. Privileged ERP access requires manager approval per session. Audit logging is enabled for all ERP transactions.',
      risk_impact:
        'MEDIUM: Elevated risk of credential-based attacks against ERP accounts, mitigated by IP restrictions and enhanced monitoring.',
      status: 'APPROVED',
      requested_by: adminId,
      approved_by: riskMgrId,
      approved_at: new Date('2026-02-15'),
      valid_from: new Date('2026-02-15'),
      valid_until: days(28), // expiring in 28 days — tests near-expiry UI
      metadata: {
        riskLevel: 'MEDIUM',
        priority: 'HIGH',
        department: 'Engineering',
        businessUnit: 'Corporate IT',
        tags: ['legacy-system', 'mfa', 'erp'],
        likelihood: 3,
        impact: 4,
      },
    },

    // ── 2. CONTROL | APPROVED ────────────────────────────────────────────────
    {
      title: 'Vendor Assessment Deferral — CloudHost Pro Annual Review',
      description:
        'The annual vendor security assessment for CloudHost Pro has been deferred by 60 days due to resource constraints and a scheduled platform migration to AWS GovCloud.',
      exception_type: 'CONTROL',
      control_code: 'VM-001',
      justification:
        'CloudHost Pro is undergoing a major platform migration. The assessment has been deferred until migration completes so it reflects the final production environment. The vendor has provided SOC 2 Type II and ISO 27001 certificates valid through December 2026.',
      compensating_control:
        'Vendor has provided current SOC 2 Type II report (period ending September 2025). ISO 27001:2022 certificate is valid through December 2026. Continuous monitoring via Bitsight shows no material change to vendor risk rating.',
      risk_impact:
        'LOW: Temporary internal assessment gap. Third-party certifications provide reasonable assurance of vendor security posture.',
      status: 'APPROVED',
      requested_by: adminId,
      approved_by: riskMgrId,
      approved_at: new Date('2026-03-01'),
      valid_from: new Date('2026-03-01'),
      valid_until: days(60),
      metadata: {
        riskLevel: 'LOW',
        priority: 'MEDIUM',
        department: 'Corporate IT',
        businessUnit: 'Corporate IT',
        tags: ['vendor', 'assessment', 'deferred'],
        likelihood: 2,
        impact: 2,
      },
    },

    // ── 3. POLICY | DRAFT ────────────────────────────────────────────────────
    {
      title: 'Security Policy Annual Review Deferral — 30-Day Extension',
      description:
        'Request to defer the mandatory annual review of the Information Security Policy by 30 days due to the CISO being on medical leave and no qualified delegate available.',
      exception_type: 'POLICY',
      justification:
        'The Information Security Policy is due for annual review by 30 June 2026 per IS-POL-001 §4.2. The CISO is on medical leave and the designated deputy does not hold the required sign-off authority. A 30-day extension allows time for interim authority assignment.',
      compensating_control:
        'Current policy remains in effect and enforceable. All control owners have confirmed no operational deviations. A temporary review committee has been formed to cover urgent policy queries.',
      risk_impact:
        'LOW: No immediate policy gap — existing policy is current. Minimal regulatory exposure given the short deferral window.',
      status: 'DRAFT',
      requested_by: controlOwner,
      valid_from: new Date('2026-06-01'),
      valid_until: days(90),
      metadata: {
        riskLevel: 'LOW',
        priority: 'LOW',
        department: 'Corporate IT',
        businessUnit: 'Corporate IT',
        tags: ['policy', 'review', 'deferral'],
      },
    },

    // ── 4. REGULATORY | SUBMITTED ────────────────────────────────────────────
    {
      title: 'GDPR Article 17 Data Retention Override — Customer Analytics Archive',
      description:
        'Request to retain anonymised customer analytics data for 7 years instead of the standard 3-year retention period to support longitudinal product research under legitimate interest.',
      exception_type: 'REGULATORY',
      justification:
        'Article 17 GDPR allows extended retention for archiving purposes in the public interest or scientific/historical research (Recital 65). The analytics data has been pseudonymised per Article 4(5) and the DPA has confirmed this constitutes a legitimate interest. Retention beyond 3 years is required for statistically valid cohort analysis.',
      compensating_control:
        'Data is pseudonymised and stored in an isolated analytics vault with no re-identification path. Access is restricted to two Data Science leads. Quarterly data minimisation reviews are in place. A DPIA covering the extended retention period has been completed and filed with the DPO.',
      risk_impact:
        'MEDIUM: Potential regulatory exposure if GDPR interpretation evolves. Mitigated by pseudonymisation and DPA pre-consultation.',
      status: 'SUBMITTED',
      requested_by: riskMgrId,
      valid_from: new Date('2026-06-15'),
      valid_until: days(365 * 7),
      metadata: {
        riskLevel: 'MEDIUM',
        priority: 'HIGH',
        department: 'Engineering',
        businessUnit: 'Engineering',
        tags: ['gdpr', 'data-retention', 'analytics'],
        likelihood: 2,
        impact: 4,
      },
    },

    // ── 5. COMPLIANCE | UNDER_REVIEW ─────────────────────────────────────────
    {
      title: 'SOC 2 Evidence Collection Delay — Q1 2026 Audit Period',
      description:
        'Evidence for three SOC 2 CC6.1 controls (access provisioning, de-provisioning, and quarterly review) was not collected within the 5-day window specified in the audit procedures. A 15-day retrospective collection period is requested.',
      exception_type: 'COMPLIANCE',
      control_code: 'AC-003',
      justification:
        'Evidence collection fell behind schedule due to the simultaneous migration of the ITSM platform from Jira Service Management to ServiceNow. The underlying controls operated effectively during the period — the gap is in documentation, not control execution. Retrospective evidence has been sourced and is ready for auditor review.',
      compensating_control:
        'System-generated audit logs from both the legacy and new ITSM platforms have been cross-referenced and verified. The external auditor has been informed and has provisionally agreed to accept retrospective evidence subject to this exception being approved.',
      risk_impact:
        'MEDIUM: Risk of qualified opinion on CC6.1 if exception is not approved. Low risk of actual control failure — logs confirm controls operated as designed.',
      status: 'UNDER_REVIEW',
      requested_by: adminId,
      valid_from: new Date('2026-04-01'),
      valid_until: days(45),
      metadata: {
        riskLevel: 'MEDIUM',
        priority: 'HIGH',
        department: 'Corporate IT',
        businessUnit: 'Corporate IT',
        tags: ['soc2', 'evidence', 'audit'],
        likelihood: 3,
        impact: 3,
        reviewerId: auditorId,
      },
    },

    // ── 6. SECURITY | REJECTED ───────────────────────────────────────────────
    {
      title: 'Firewall Rule Exception — Direct DB Access from Dev Laptop',
      description:
        'Request to open TCP/5432 from a developer\'s laptop IP directly to the production PostgreSQL cluster for debugging a critical customer data issue.',
      exception_type: 'SECURITY',
      control_code: 'CM-001',
      justification:
        'A critical data corruption bug is blocking a tier-1 customer. The developer needs direct database access to diagnose and fix the corruption without the latency of going through the read replica or application API layer.',
      compensating_control: 'Developer is a trusted senior engineer with background check. Session would be monitored.',
      risk_impact:
        'CRITICAL: Direct production database access from a laptop bypasses all network segmentation, DLP controls, and audit trail requirements. Exposure window is undefined.',
      rejection_reason:
        'This request was rejected as it violates the network segmentation policy (NS-POL-003) and would create an unacceptable CRITICAL risk exposure. The correct remediation path is to use the bastion host with session recording enabled. The control owner should raise a separate change request for bastion access.',
      status: 'REJECTED',
      requested_by: controlOwner,
      approved_by: adminId,
      approved_at: new Date('2026-05-10'),
      valid_from: new Date('2026-05-10'),
      valid_until: new Date('2026-05-10'),
      metadata: {
        riskLevel: 'CRITICAL',
        priority: 'CRITICAL',
        department: 'Engineering',
        businessUnit: 'Engineering',
        tags: ['network', 'database', 'firewall'],
        likelihood: 4,
        impact: 5,
      },
    },

    // ── 7. OPERATIONAL | ACTIVE ──────────────────────────────────────────────
    {
      title: 'Emergency Production Deployment — Outside Standard Change Window',
      description:
        'Emergency deployment of patch v2.14.3 to production outside the standard Tuesday/Thursday 22:00–02:00 UTC change window to remediate a P1 security vulnerability (CVE-2026-4421) actively being exploited in the wild.',
      exception_type: 'OPERATIONAL',
      control_code: 'CM-002',
      justification:
        'CVE-2026-4421 (CVSS 9.8 — Critical) in the underlying HTTP framework is being actively exploited. Delaying patching to the next scheduled change window (48 hours) would leave production systems exposed during a known exploit campaign. The emergency change process under CM-002 §7.3 permits out-of-window deployments for P0/P1 security incidents with CISO approval.',
      compensating_control:
        'WAF rules were updated within 2 hours of CVE disclosure to block known exploit patterns. Deployment followed the emergency change runbook with rollback plan approved by the Change Advisory Board chair. Post-implementation review completed within 24 hours.',
      risk_impact:
        'HIGH: Expedited change introduces deployment risk but substantially lower than leaving a CVSS 9.8 vulnerability unpatched during an active exploit campaign.',
      status: 'ACTIVE',
      requested_by: controlOwner,
      approved_by: adminId,
      approved_at: new Date('2026-05-20'),
      valid_from: new Date('2026-05-20'),
      valid_until: days(14),
      metadata: {
        riskLevel: 'HIGH',
        priority: 'CRITICAL',
        department: 'Engineering',
        businessUnit: 'Engineering',
        tags: ['emergency', 'deployment', 'cve', 'change-management'],
        likelihood: 3,
        impact: 4,
      },
    },

    // ── 8. VENDOR | EXPIRED ──────────────────────────────────────────────────
    {
      title: 'Third-Party Penetration Test Scope Limitation — DataSync Solutions',
      description:
        'DataSync Solutions requested a scope limitation on the annual penetration test, excluding their legacy data normalisation pipeline from the test scope for Q4 2025.',
      exception_type: 'VENDOR',
      control_code: 'VM-001',
      justification:
        'DataSync notified us that their legacy pipeline is being decommissioned in Q1 2026 and the cost of preparing it for penetration testing (estimated 3 weeks of engineering time) exceeds the risk mitigation value given the short remaining lifecycle. Q4 2024 pentest results for this component were clean.',
      compensating_control:
        'Vendor provided a self-assessment questionnaire covering the excluded pipeline. Network egress monitoring was enhanced to detect anomalous data flows from the legacy pipeline. Decommission was completed 2026-03-15 — component no longer exists.',
      risk_impact:
        'LOW (at time of approval): Limited attack surface and short remaining lifecycle. Risk is now moot as the component has been decommissioned.',
      status: 'EXPIRED',
      requested_by: riskMgrId,
      approved_by: riskMgrId,
      approved_at: new Date('2025-10-01'),
      valid_from: new Date('2025-10-01'),
      valid_until: new Date('2026-03-31'), // past date — expired
      metadata: {
        riskLevel: 'LOW',
        priority: 'LOW',
        department: 'Corporate IT',
        businessUnit: 'Corporate IT',
        tags: ['pentest', 'vendor', 'scope-limitation'],
        likelihood: 1,
        impact: 2,
      },
    },

    // ── 9. AUDIT_FINDING | RENEWAL_REQUESTED ────────────────────────────────
    {
      title: 'Audit Finding Remediation Timeline Extension — AC-003 Service Account Gap',
      description:
        'Extension request for AUD-001 Finding F-003 (Access Review Process Documentation Gap). Original remediation deadline was 30 May 2026. A 60-day extension is needed due to dependency on the ITSM migration project.',
      exception_type: 'AUDIT_FINDING',
      control_code: 'AC-003',
      justification:
        'The updated access review procedure requires integration with the new ServiceNow ITSM platform to automate service account discovery. The ServiceNow project is not scheduled to complete until 15 July 2026. Proceeding with a manual procedure now would require a second update in 8 weeks, creating unnecessary documentation churn.',
      compensating_control:
        'Monthly manual service account inventory reviews have been implemented as an interim measure. The auditor has been informed and has not raised an objection to the extension pending formal approval.',
      risk_impact:
        'LOW: The underlying control gap (undocumented service accounts in access reviews) is being manually mitigated in the interim period.',
      status: 'RENEWAL_REQUESTED',
      requested_by: adminId,
      approved_by: riskMgrId,
      approved_at: new Date('2026-04-01'),
      valid_from: new Date('2026-04-01'),
      valid_until: days(10), // near-expiry to trigger renewal UI
      renewal_date: days(70),
      metadata: {
        riskLevel: 'LOW',
        priority: 'MEDIUM',
        department: 'Corporate IT',
        businessUnit: 'Corporate IT',
        tags: ['audit-finding', 'remediation', 'timeline'],
        likelihood: 1,
        impact: 2,
        renewalHistory: [
          {
            requestedAt: new Date('2026-06-18').toISOString(),
            requestedById: adminId,
            justification: 'ITSM migration delayed by 3 weeks — original extension still insufficient.',
          },
        ],
      },
    },

    // ── 10. TEMPORARY_WAIVER | CLOSED ────────────────────────────────────────
    {
      title: 'Temporary Encryption Downgrade — Legacy Batch Job TLS 1.1',
      description:
        'Temporary waiver to permit TLS 1.1 connections between the legacy batch processing job and an upstream government data feed that had not yet upgraded its TLS stack.',
      exception_type: 'TEMPORARY_WAIVER',
      control_code: 'IR-002',
      justification:
        'The government agency operating the upstream data feed confirmed they would complete the TLS 1.2 upgrade by Q1 2026. Disabling the feed entirely would halt mandatory regulatory reporting. The waiver was scoped to this single feed endpoint, with all other TLS 1.1 connections already disabled.',
      compensating_control:
        'Connection is restricted to the government agency IP range via allowlist. Data transferred over the connection is encrypted at the application layer (AES-256) in addition to TLS. Feed ingestion is monitored for anomalies.',
      risk_impact:
        'MEDIUM at time of approval. Government agency completed TLS 1.2 upgrade on 2026-03-10. Risk is eliminated.',
      closure_reason:
        'Government agency (ATO) completed their TLS 1.2 upgrade on 2026-03-10. The legacy batch job was reconfigured to enforce TLS 1.2 minimum on 2026-03-12. This exception is no longer required and is being closed.',
      status: 'CLOSED',
      requested_by: controlOwner,
      approved_by: adminId,
      approved_at: new Date('2025-12-01'),
      valid_from: new Date('2025-12-01'),
      valid_until: new Date('2026-03-31'),
      metadata: {
        riskLevel: 'MEDIUM',
        priority: 'MEDIUM',
        department: 'Engineering',
        businessUnit: 'Engineering',
        tags: ['tls', 'encryption', 'batch', 'government'],
        likelihood: 2,
        impact: 3,
        closedById: adminId,
        closedAt: new Date('2026-03-15').toISOString(),
        closureReason: 'Government agency TLS 1.2 upgrade completed 2026-03-10.',
        previousStatus: 'APPROVED',
      },
    },

    // ── 11. RISK_ACCEPTANCE | REVOKED ────────────────────────────────────────
    {
      title: 'Risk Acceptance — Legacy Payment Gateway PCI DSS SAQ-A Scope Inclusion',
      description:
        'Formal risk acceptance for the inclusion of the legacy payment gateway in the PCI DSS cardholder data environment (CDE) scope without full SAQ-D compliance. The gateway was grandfathered under SAQ-A based on a legacy interpretation that has since been challenged.',
      exception_type: 'RISK_ACCEPTANCE',
      control_code: 'CM-001',
      justification:
        'The legacy payment gateway was classified as SAQ-A eligible based on a 2023 QSA opinion. Completing full SAQ-D compliance would require a 6-month remediation project. The business risk of halting payment processing was judged greater than the compliance risk at the time of approval.',
      compensating_control:
        'Tokenisation layer intercepts all card data before it reaches the legacy gateway. WAF rules protect the gateway endpoint. Annual QSA review confirmed no card data stored or processed directly by the gateway component.',
      risk_impact:
        'HIGH: Potential PCI DSS non-compliance finding and associated fines if the SAQ-A classification is challenged by the card schemes.',
      status: 'REVOKED',
      requested_by: riskMgrId,
      approved_by: adminId,
      approved_at: new Date('2025-09-01'),
      valid_from: new Date('2025-09-01'),
      valid_until: days(180),
      metadata: {
        riskLevel: 'HIGH',
        priority: 'HIGH',
        department: 'Finance',
        businessUnit: 'Finance',
        tags: ['pci-dss', 'payment', 'risk-acceptance'],
        likelihood: 3,
        impact: 4,
        revokedById: adminId,
        revokedAt: new Date('2026-06-01').toISOString(),
        revocationReason:
          'Card scheme QSA issued a formal challenge to the SAQ-A classification on 2026-05-28. Risk acceptance is no longer tenable — full SAQ-D remediation project has been initiated (PRJ-2026-PCI-001). This exception is revoked with immediate effect.',
        previousStatus: 'APPROVED',
      },
    },

    // ── 12. CUSTOM | ARCHIVED ────────────────────────────────────────────────
    {
      title: 'Development Environment Data Classification Exemption',
      description:
        'Exemption from the data classification policy requirement to label all data assets within 30 days. Development and sandbox environments were excluded from the initial classification sprint.',
      exception_type: 'CUSTOM',
      justification:
        'The data classification project was scoped to production and staging environments in Phase 1. Development environments contain only synthetic test data and are isolated from the corporate network. Including them in Phase 1 would have extended the project timeline by 8 weeks for minimal risk reduction.',
      compensating_control:
        'Development environments are isolated on a separate VLAN. Access is restricted to engineers with active employment contracts. No real customer data is permitted in development environments per policy DE-POL-002.',
      risk_impact:
        'LOW: Development environments contain only synthetic data. Regulatory risk is negligible.',
      status: 'ARCHIVED',
      requested_by: controlOwner,
      approved_by: riskMgrId,
      approved_at: new Date('2025-11-01'),
      valid_from: new Date('2025-11-01'),
      valid_until: new Date('2026-04-30'),
      archived_at: new Date('2026-05-10'),
      metadata: {
        riskLevel: 'LOW',
        priority: 'LOW',
        department: 'Engineering',
        businessUnit: 'Engineering',
        tags: ['data-classification', 'development', 'exemption'],
        likelihood: 1,
        impact: 1,
        previousStatus: 'APPROVED',
      },
    },
  ];

  let count = 0;
  for (const excData of exceptionsData) {
    const existing = await prisma.exception.findFirst({
      where: { tenant_id: tenant.id, title: excData.title },
    });

    if (!existing) {
      await prisma.exception.create({
        data: {
          tenant_id: tenant.id,
          title: excData.title,
          description: excData.description,
          exception_type: excData.exception_type,
          control_id: excData.control_code ? controls[excData.control_code]?.id : undefined,
          justification: excData.justification,
          compensating_control: excData.compensating_control,
          risk_impact: excData.risk_impact,
          rejection_reason: excData.rejection_reason,
          closure_reason: excData.closure_reason,
          status: excData.status,
          requested_by_id: excData.requested_by,
          approved_by_id: excData.approved_by,
          approved_at: excData.approved_at,
          valid_from: excData.valid_from,
          valid_until: excData.valid_until,
          renewal_date: excData.renewal_date,
          archived_at: excData.archived_at,
          metadata: excData.metadata as any,
        },
      });
      count++;
    }
  }

  console.log(`  ✓ ${count} exceptions seeded (${exceptionsData.length} total, skipped duplicates)`);
}

// ─────────────────────────────────────────────────────────────────────────────
// 12. SAMPLE VENDORS
// ─────────────────────────────────────────────────────────────────────────────

async function seedVendors(
  tenant: { id: string },
  users: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding sample vendors…');

  const adminId = users['admin@acme-corp.com'].id;
  const riskManagerId = users['riskmanager@acme-corp.com'].id;

  const vendorsData = [
    {
      name: 'CloudHost Pro',
      description: 'Primary cloud infrastructure provider offering IaaS and managed Kubernetes services.',
      category: 'Cloud Infrastructure',
      tier: 'TIER_1' as const,
      status: 'ACTIVE' as const,
      primary_contact_name: 'David Kim',
      primary_contact_email: 'david.kim@cloudhost.pro',
      website: 'https://cloudhost.pro',
      contract_ref: 'CONTRACT-2024-CHP-001',
    },
    {
      name: 'DataSync Solutions',
      description: 'Data integration and ETL platform used for processing customer analytics data.',
      category: 'Data Processing',
      tier: 'TIER_2' as const,
      status: 'ACTIVE' as const,
      primary_contact_name: 'Emma Rodriguez',
      primary_contact_email: 'emma.rodriguez@datasync.io',
      website: 'https://datasync.io',
      contract_ref: 'CONTRACT-2025-DSS-002',
    },
    {
      name: 'SecureLog Inc',
      description: 'Managed SIEM and log management service provider.',
      category: 'Security Services',
      tier: 'TIER_3' as const,
      status: 'ACTIVE' as const,
      primary_contact_name: 'Robert Chen',
      primary_contact_email: 'r.chen@securelog.com',
      website: 'https://securelog.com',
      contract_ref: 'CONTRACT-2025-SLI-003',
    },
  ];

  const vendors: Record<string, { id: string }> = {};
  let count = 0;

  for (const vendorData of vendorsData) {
    const existing = await prisma.vendor.findFirst({
      where: { tenant_id: tenant.id, name: vendorData.name },
    });

    const vendor = existing
      ? existing
      : await prisma.vendor.create({
          data: {
            tenant_id: tenant.id,
            ...vendorData,
            created_by: adminId,
            updated_by: adminId,
          },
        });

    vendors[vendorData.name] = vendor;
    if (!existing) count++;

    // Create an assessment for each vendor
    const existingAssessment = await prisma.vendorAssessment.findFirst({
      where: { tenant_id: tenant.id, vendor_id: vendor.id },
    });

    if (!existingAssessment) {
      const riskLevels: Record<string, 'HIGH' | 'MEDIUM' | 'LOW'> = {
        'CloudHost Pro': 'HIGH',
        'DataSync Solutions': 'MEDIUM',
        'SecureLog Inc': 'LOW',
      };

      await prisma.vendorAssessment.create({
        data: {
          tenant_id: tenant.id,
          vendor_id: vendor.id,
          title: `${vendorData.name} Annual Security Assessment 2025`,
          assessment_type: 'ANNUAL_SECURITY_REVIEW',
          status: 'COMPLETED',
          assessor_id: riskManagerId,
          assessed_at: new Date('2025-11-15'),
          risk_level: riskLevels[vendorData.name] ?? 'MEDIUM',
          score: vendorData.tier === 'TIER_1' ? 87.5 : vendorData.tier === 'TIER_2' ? 78.0 : 91.0,
          notes: `Annual assessment completed. Vendor maintains ${vendorData.tier === 'TIER_1' ? 'SOC 2 Type II and ISO 27001' : vendorData.tier === 'TIER_2' ? 'SOC 2 Type II' : 'ISO 27001'} certification.`,
          due_date: new Date('2026-11-15'),
        },
      });
    }
  }

  console.log(`  ✓ ${count} vendors seeded with assessments`);
  return vendors;
}

// ─────────────────────────────────────────────────────────────────────────────
// 13. INTEGRATIONS (cloud/SaaS connectors)
// ─────────────────────────────────────────────────────────────────────────────

async function seedIntegrations(
  tenant: { id: string },
  users: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding cloud integrations…');

  const adminId = users['admin@acme-corp.com'].id;

  // Integration model uses camelCase (tenantId / createdBy / …) because the
  // cloud-connector subsystem was designed with a mixed schema convention.
  // Don't try to normalise this to snake_case here — Prisma will reject it.
  const integrationsData: Array<{
    provider: 'AWS' | 'AZURE' | 'GCP' | 'ORACLE_CLOUD' | 'ORACLE_DATABASE';
    name: string;
    description: string;
    status: 'CONNECTED' | 'PENDING_SETUP' | 'ERROR' | 'DISCONNECTED' | 'SYNCING';
    config: Record<string, unknown>;
    enabledCapabilities: string[];
    lastSyncStatus?: 'COMPLETED' | 'FAILED' | 'RUNNING' | 'PENDING' | 'CANCELLED';
  }> = [
    {
      provider: 'AWS',
      name: 'AWS — Production Account',
      description: 'Primary AWS production account. Used to automatically collect AWS Config rule snapshots as GRC evidence.',
      status: 'CONNECTED',
      config: {
        accountId: '111122223333',
        regions: ['us-east-1', 'us-west-2'],
        roleArn: 'arn:aws:iam::111122223333:role/SecurelineGRCReadOnly',
      },
      enabledCapabilities: ['EVIDENCE_COLLECTION'],
      lastSyncStatus: 'COMPLETED',
    },
    {
      provider: 'AZURE',
      name: 'Azure — Corporate Tenant',
      description: 'Azure subscription hosting internal productivity workloads and the data-science sandbox.',
      status: 'CONNECTED',
      config: {
        tenantId: 'acme-corp-azure-tenant',
        subscriptionIds: ['sub-aaaa-1111'],
      },
      enabledCapabilities: ['EVIDENCE_COLLECTION'],
      lastSyncStatus: 'COMPLETED',
    },
    {
      provider: 'GCP',
      name: 'GCP — Analytics Project',
      description: 'Google Cloud project running the analytics pipeline (BigQuery, Dataflow, GCS).',
      status: 'PENDING_SETUP',
      config: {
        projectId: 'acme-analytics-prod',
      },
      enabledCapabilities: ['EVIDENCE_COLLECTION'],
    },
  ];

  let count = 0;

  for (const data of integrationsData) {
    const existing = await (prisma as any).integration.findFirst({
      where: { tenantId: tenant.id, provider: data.provider, name: data.name },
    });

    if (existing) continue;

    await (prisma as any).integration.create({
      data: {
        tenantId: tenant.id,
        provider: data.provider,
        name: data.name,
        description: data.description,
        status: data.status,
        config: data.config,
        enabledCapabilities: data.enabledCapabilities,
        lastSyncAt: data.status === 'CONNECTED' ? new Date('2026-04-10') : null,
        lastSyncStatus: data.lastSyncStatus ?? null,
        createdBy: adminId,
      },
    });
    count++;
  }

  console.log(`  ✓ ${count} integrations seeded`);
}

// ─────────────────────────────────────────────────────────────────────────────
// 14. ACTIVITY LOG
// ─────────────────────────────────────────────────────────────────────────────

async function seedActivityLog(
  tenant: { id: string },
  users: Record<string, { id: string }>,
  controls: Record<string, { id: string }>,
  risks: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding activity log entries…');

  const adminId = users['admin@acme-corp.com'].id;
  const auditorId = users['auditor@acme-corp.com'].id;
  const controlOwnerId = users['controlowner@acme-corp.com'].id;
  const riskManagerId = users['riskmanager@acme-corp.com'].id;

  const activityEntries = [
    {
      actor_id: adminId,
      actor_email: 'admin@acme-corp.com',
      action: 'control.created',
      entity_type: 'control',
      entity_id: controls['AC-001'].id,
      entity_name: 'AC-001: Multi-Factor Authentication',
      after: { code: 'AC-001', status: 'ACTIVE' },
      ip_address: '203.0.113.45',
      user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      request_id: 'req_01HZABC123DEF456GHI789JKL',
      timestamp: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
    },
    {
      actor_id: adminId,
      actor_email: 'admin@acme-corp.com',
      action: 'risk.created',
      entity_type: 'risk',
      entity_id: risks['RSK-001'].id,
      entity_name: 'RSK-001: Unauthorized Access to Critical Systems',
      after: { code: 'RSK-001', status: 'OPEN', inherentScore: 20 },
      ip_address: '203.0.113.45',
      user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      request_id: 'req_01HZBCD234EFG567HIJ890KLM',
      timestamp: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000),
    },
    {
      actor_id: controlOwnerId,
      actor_email: 'controlowner@acme-corp.com',
      action: 'evidence.uploaded',
      entity_type: 'evidence',
      entity_id: controls['AC-001'].id,
      entity_name: 'MFA Configuration Screenshot — Okta Dashboard',
      after: { name: 'mfa-config-okta-screenshot.png', status: 'PENDING_REVIEW' },
      ip_address: '198.51.100.22',
      user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      request_id: 'req_01HZCDE345FGH678IJK901LMN',
      timestamp: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
    },
    {
      actor_id: auditorId,
      actor_email: 'auditor@acme-corp.com',
      action: 'audit.started',
      entity_type: 'audit',
      entity_id: controls['AC-001'].id,
      entity_name: 'AUD-001: Q2 2026 SOC 2 Readiness Assessment',
      after: { code: 'AUD-001', status: 'IN_PROGRESS' },
      ip_address: '192.0.2.100',
      user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      request_id: 'req_01HZDEF456GHI789JKL012MNO',
      timestamp: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
    },
    {
      actor_id: auditorId,
      actor_email: 'auditor@acme-corp.com',
      action: 'finding.created',
      entity_type: 'finding',
      entity_id: controls['AC-001'].id,
      entity_name: 'Incomplete MFA Enforcement — Legacy Admin Panel',
      after: { severity: 'HIGH', status: 'OPEN' },
      ip_address: '192.0.2.100',
      user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      request_id: 'req_01HZEFG567HIJ890KLM123NOP',
      timestamp: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
    },
    {
      actor_id: riskManagerId,
      actor_email: 'riskmanager@acme-corp.com',
      action: 'risk.updated',
      entity_type: 'risk',
      entity_id: risks['RSK-002'].id,
      entity_name: 'RSK-002: Unpatched Vulnerabilities Exploited',
      before: { treatment_status: 'NOT_STARTED' },
      after: { treatment_status: 'IN_PROGRESS' },
      ip_address: '10.0.1.55',
      user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      request_id: 'req_01HZFGH678IJK901LMN234OPQ',
      timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    },
    {
      actor_id: controlOwnerId,
      actor_email: 'controlowner@acme-corp.com',
      action: 'control.test_completed',
      entity_type: 'control',
      entity_id: controls['VM-001'].id,
      entity_name: 'VM-001: Vulnerability Scanning',
      after: { testResult: 'PASSED', testedAt: new Date().toISOString() },
      ip_address: '198.51.100.22',
      user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      request_id: 'req_01HZGHI789JKL012MNO345PQR',
      timestamp: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
    },
    {
      actor_id: adminId,
      actor_email: 'admin@acme-corp.com',
      action: 'exception.approved',
      entity_type: 'exception',
      entity_id: controls['AC-001'].id,
      entity_name: 'MFA Exception — Legacy ERP System',
      before: { status: 'UNDER_REVIEW' },
      after: { status: 'APPROVED' },
      ip_address: '203.0.113.45',
      user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      request_id: 'req_01HZHIJ890KLM123NOP456QRS',
      timestamp: new Date(Date.now() - 18 * 60 * 60 * 1000),
    },
    {
      actor_id: auditorId,
      actor_email: 'auditor@acme-corp.com',
      action: 'evidence.reviewed',
      entity_type: 'evidence',
      entity_id: controls['AC-003'].id,
      entity_name: 'Access Review Report Q1 2026',
      before: { review_status: 'PENDING' },
      after: { review_status: 'APPROVED', review_notes: 'Evidence is complete and sufficient.' },
      ip_address: '192.0.2.100',
      user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      request_id: 'req_01HZIJK901LMN234OPQ567RST',
      timestamp: new Date(Date.now() - 12 * 60 * 60 * 1000),
    },
    {
      actor_id: riskManagerId,
      actor_email: 'riskmanager@acme-corp.com',
      action: 'vendor.assessment_completed',
      entity_type: 'vendor',
      entity_id: risks['RSK-003'].id,
      entity_name: 'CloudHost Pro — Annual Assessment',
      after: { status: 'COMPLETED', score: 87.5, risk_level: 'HIGH' },
      ip_address: '10.0.1.55',
      user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      request_id: 'req_01HZJKL012MNO345PQR678STU',
      timestamp: new Date(Date.now() - 6 * 60 * 60 * 1000),
    },
  ];

  let count = 0;
  for (const entry of activityEntries) {
    // Some entries in `activityEntries` omit the optional `metadata`
    // field. Destructuring the property directly confuses TypeScript's
    // union narrowing across the heterogeneous array, so extract it
    // via a widened read and pull the rest positionally.
    const { before, after, ...rest } = entry;
    const metadata = (entry as { metadata?: Prisma.InputJsonValue }).metadata;
    await prisma.activityLog.create({
      data: {
        tenant_id: tenant.id,
        ...rest,
        before: before as Prisma.InputJsonValue,
        after: after as Prisma.InputJsonValue,
        metadata: (metadata as Prisma.InputJsonValue) ?? {},
      },
    });
    count++;
  }

  console.log(`  ✓ ${count} activity log entries created`);
}

// ─────────────────────────────────────────────────────────────────────────────
// 15. TEMPLATES — policies, evidence/audit RFI boilerplate, control test
//     procedures, finding response language, a vendor questionnaire, and
//     notification emails. Templates is the model the Policies page reads
//     (category='policy') and the Admin → Templates page reads (all
//     categories) — neither page had any rows before this, so they
//     rendered as empty states despite being fully wired to the API.
// ─────────────────────────────────────────────────────────────────────────────

interface TemplateSeed {
  name: string;
  category: string;
  description: string;
  content: Record<string, unknown>;
  variables?: string[];
  tags?: string[];
}

async function seedTemplates(tenant: { id: string }, users: Record<string, { id: string }>) {
  console.log('\n→ Seeding templates (policies, RFIs, test procedures, questionnaire, emails)…');

  const adminId = users['admin@acme-corp.com'].id;

  const templatesData: TemplateSeed[] = [
    // ── Policies ──────────────────────────────────────────────────────
    {
      name: 'Information Security Policy',
      category: 'policy',
      description: 'Top-level ISMS policy establishing the framework for protecting confidentiality, integrity, and availability of information assets.',
      tags: ['iso27001', 'soc2', 'security'],
      variables: ['companyName', 'effectiveDate'],
      content: {
        body:
          '# Information Security Policy\n\n' +
          '**Owner:** Chief Information Security Officer\n' +
          '**Effective Date:** {{effectiveDate}}\n' +
          '**Review Cycle:** Annual\n\n' +
          '## 1. Purpose\n' +
          'This policy establishes {{companyName}}\'s framework for protecting the confidentiality, integrity, and availability of information assets against unauthorized access, disclosure, alteration, and destruction.\n\n' +
          '## 2. Scope\n' +
          'Applies to all employees, contractors, and third parties who access {{companyName}} systems, networks, or data, regardless of location or device.\n\n' +
          '## 3. Policy Statements\n' +
          '- Information security is a shared responsibility; all personnel must complete annual security awareness training.\n' +
          '- Access to information assets is granted on a least-privilege, need-to-know basis and reviewed quarterly.\n' +
          '- Production systems must be hardened against approved security baselines (CIS Benchmarks) before deployment.\n' +
          '- Security incidents must be reported immediately to the Security Operations team.\n' +
          '- Cryptographic controls (encryption at rest and in transit) must be applied to all Confidential and Restricted data.\n' +
          '- Exceptions require documented business justification, a compensating control, and CISO approval.\n\n' +
          '## 4. Roles & Responsibilities\n' +
          '| Role | Responsibility |\n|---|---|\n' +
          '| CISO | Owns this policy; approves exceptions; reports security posture to the board. |\n' +
          '| IT/Security Team | Implements technical controls; monitors for violations. |\n' +
          '| Managers | Ensure direct reports complete required training and follow policy. |\n' +
          '| All Personnel | Comply with this policy and report suspected violations. |\n\n' +
          '## 5. Enforcement\n' +
          'Violations may result in disciplinary action up to and including termination of employment or contract.\n\n' +
          '## 6. Related Documents\n' +
          'Acceptable Use Policy, Access Control Policy, Data Classification Policy, Incident Response Policy.',
      },
    },
    {
      name: 'Acceptable Use Policy',
      category: 'policy',
      description: 'Defines acceptable and prohibited use of company-owned systems, networks, and devices.',
      tags: ['aup', 'soc2'],
      variables: ['companyName', 'effectiveDate'],
      content: {
        body:
          '# Acceptable Use Policy\n\n' +
          '**Effective Date:** {{effectiveDate}}\n\n' +
          '## 1. Purpose\n' +
          'This policy defines acceptable use of {{companyName}} information systems, networks, and devices to protect employees, partners, and the company from illegal or damaging actions.\n\n' +
          '## 2. General Use\n' +
          '- Company systems are provided for business purposes; incidental personal use is permitted if it does not interfere with job performance or violate other policies.\n' +
          '- Users must not attempt to access data, accounts, or systems they are not authorized to use.\n' +
          '- Users are responsible for the security of their credentials and must not share passwords or authentication tokens.\n\n' +
          '## 3. Prohibited Activities\n' +
          '- Installing unauthorized software or disabling security agents (EDR, MDM) on company devices.\n' +
          '- Transmitting confidential or restricted data over unencrypted channels or to personal accounts.\n' +
          '- Using company systems to harass, defame, or infringe on the rights of others.\n' +
          '- Connecting unapproved removable media or personal devices to production networks.\n\n' +
          '## 4. Monitoring\n' +
          '{{companyName}} reserves the right to monitor and log activity on company systems for security and compliance purposes, consistent with applicable law.\n\n' +
          '## 5. Enforcement\n' +
          'Violations may result in disciplinary action up to and including termination, and may be reported to law enforcement where applicable.',
      },
    },
    {
      name: 'Access Control Policy',
      category: 'policy',
      description: 'Governs how access to systems and data is requested, approved, provisioned, reviewed, and revoked.',
      tags: ['access-control', 'iso27001'],
      variables: ['companyName', 'effectiveDate'],
      content: {
        body:
          '# Access Control Policy\n\n' +
          '**Effective Date:** {{effectiveDate}}\n\n' +
          '## 1. Purpose\n' +
          'Establishes the rules for granting, reviewing, and revoking access to {{companyName}} systems and data based on least privilege and need-to-know.\n\n' +
          '## 2. Access Provisioning\n' +
          '- Access requests must be approved by the resource owner and, for privileged access, by the CISO or delegate.\n' +
          '- Access is granted based on documented role-based profiles wherever practical.\n' +
          '- New hire access is provisioned only after background screening and onboarding are complete.\n\n' +
          '## 3. Authentication\n' +
          '- Multi-factor authentication (MFA) is required for all access to production systems and sensitive data.\n' +
          '- Privileged accounts must not use SMS-based one-time passcodes.\n\n' +
          '## 4. Periodic Review\n' +
          '- Access to production systems is reviewed quarterly by system owners; orphaned accounts are disabled within 24 hours of identification.\n' +
          '- Privileged access is reviewed monthly.\n\n' +
          '## 5. Deprovisioning\n' +
          'Access must be revoked within 24 hours of termination or role change that no longer requires it. HR-initiated termination triggers an automated deprovisioning workflow.\n\n' +
          '## 6. Exceptions\n' +
          'Any deviation requires a documented exception with compensating controls, approved by the CISO.',
      },
    },
    {
      name: 'Data Classification Policy',
      category: 'policy',
      description: 'Defines data sensitivity tiers and the handling requirements for each.',
      tags: ['data-classification', 'privacy'],
      variables: ['companyName', 'effectiveDate'],
      content: {
        body:
          '# Data Classification Policy\n\n' +
          '**Effective Date:** {{effectiveDate}}\n\n' +
          '## 1. Purpose\n' +
          'Establishes a consistent scheme for classifying {{companyName}} data so handling, storage, and transmission controls match the sensitivity of the information.\n\n' +
          '## 2. Classification Tiers\n' +
          '| Tier | Examples | Handling |\n|---|---|---|\n' +
          '| Public | Marketing materials, published docs | No restriction |\n' +
          '| Internal | Internal memos, org charts | Employees/contractors only |\n' +
          '| Confidential | Customer contracts, financials | Need-to-know; encrypt in transit |\n' +
          '| Restricted | PII, credentials, security findings | Encrypt at rest and in transit; access logged and reviewed |\n\n' +
          '## 3. Labelling\n' +
          'Documents and datasets must carry a classification label in the header/footer or metadata. Systems storing Restricted data must be inventoried in the asset register.\n\n' +
          '## 4. Handling Requirements\n' +
          '- Confidential and Restricted data must not be stored on personal devices or unapproved cloud services.\n' +
          '- Restricted data requires encryption at rest (AES-256 or equivalent) and in transit (TLS 1.2+).\n' +
          '- Disposal of Confidential/Restricted data (physical or digital) must use approved secure-destruction methods.\n\n' +
          '## 5. Ownership\n' +
          'Each dataset has a designated data owner accountable for its classification and access decisions.',
      },
    },
    {
      name: 'Incident Response Policy',
      category: 'policy',
      description: 'Defines roles, escalation procedures, and communication requirements for security incidents.',
      tags: ['incident-response', 'soc2'],
      variables: ['companyName', 'effectiveDate'],
      content: {
        body:
          '# Incident Response Policy\n\n' +
          '**Effective Date:** {{effectiveDate}}\n\n' +
          '## 1. Purpose\n' +
          'Defines how {{companyName}} detects, responds to, and recovers from information security incidents to minimize impact and restore normal operations.\n\n' +
          '## 2. Incident Classification\n' +
          '| Severity | Definition | Initial Response SLA |\n|---|---|---|\n' +
          '| Critical | Active breach, data exfiltration, or full outage | 15 minutes |\n' +
          '| High | Confirmed compromise contained to a system | 1 hour |\n' +
          '| Medium | Suspicious activity requiring investigation | 4 hours |\n' +
          '| Low | Policy violation with no data exposure | 1 business day |\n\n' +
          '## 3. Response Process\n' +
          '1. Detect & report (any employee may report via the security hotline or #security-incidents channel).\n' +
          '2. Triage & classify severity within the SLA above.\n' +
          '3. Contain — isolate affected systems/accounts.\n' +
          '4. Eradicate — remove the root cause.\n' +
          '5. Recover — restore service from known-good state.\n' +
          '6. Post-incident review within 5 business days; lessons feed back into controls.\n\n' +
          '## 4. Communication\n' +
          'The Incident Commander is the single point of contact for status updates. Customer or regulatory notification follows the legal/compliance escalation path and applicable breach notification laws.\n\n' +
          '## 5. Testing\n' +
          'Tabletop exercises are conducted at least twice per year.',
      },
    },
    {
      name: 'Business Continuity & Disaster Recovery Policy',
      category: 'policy',
      description: 'Sets recovery objectives and planning requirements to maintain operations through a disruption.',
      tags: ['business-continuity', 'disaster-recovery'],
      variables: ['companyName', 'effectiveDate', 'rtoHours', 'rpoHours'],
      content: {
        body:
          '# Business Continuity & Disaster Recovery Policy\n\n' +
          '**Effective Date:** {{effectiveDate}}\n\n' +
          '## 1. Purpose\n' +
          'Ensures {{companyName}} can continue critical operations and recover systems within defined objectives following a disruptive event.\n\n' +
          '## 2. Recovery Objectives\n' +
          '- Recovery Time Objective (RTO) for critical systems: {{rtoHours}} hours.\n' +
          '- Recovery Point Objective (RPO) for critical systems: {{rpoHours}} hour(s).\n\n' +
          '## 3. Requirements\n' +
          '- Critical data is backed up daily with offsite/cross-region replication.\n' +
          '- Backup restoration is tested monthly for critical systems and quarterly for non-critical systems.\n' +
          '- A Business Continuity Plan (BCP) is maintained, covering alternate work locations, communication trees, and vendor failover.\n' +
          '- A Disaster Recovery Plan (DRP) is maintained for each critical system, including runbooks and named owners.\n\n' +
          '## 4. Testing\n' +
          'A full DR exercise is conducted at least annually; results and remediation items are documented and tracked to closure.\n\n' +
          '## 5. Activation\n' +
          'The BCP/DRP may be activated by the Incident Commander or executive leadership. All activations are logged and reviewed post-event.',
      },
    },
    {
      name: 'Vendor Management Policy',
      category: 'policy',
      description: 'Governs third-party risk assessment, contracting requirements, and ongoing vendor monitoring.',
      tags: ['vendor-risk', 'third-party'],
      variables: ['companyName', 'effectiveDate'],
      content: {
        body:
          '# Vendor Management Policy\n\n' +
          '**Effective Date:** {{effectiveDate}}\n\n' +
          '## 1. Purpose\n' +
          'Defines the controls {{companyName}} applies to identify, assess, and monitor security and compliance risk introduced by third-party vendors.\n\n' +
          '## 2. Tiering\n' +
          '- Tier 1: Vendors with access to production data or systems — full security assessment + annual reassessment.\n' +
          '- Tier 2: Vendors with limited data access — streamlined questionnaire + reassessment every 2 years.\n' +
          '- Tier 3: Vendors with no data access — self-attestation only.\n\n' +
          '## 3. Onboarding Requirements\n' +
          '- Security questionnaire (SIG Lite or equivalent) completed before contract signature for Tier 1/2 vendors.\n' +
          '- Review of vendor certifications (SOC 2, ISO 27001) where applicable.\n' +
          '- Data Processing Agreement executed for vendors handling personal data.\n\n' +
          '## 4. Ongoing Monitoring\n' +
          '- Tier 1 vendors are reassessed annually and monitored continuously via security ratings (e.g., BitSight).\n' +
          '- Material changes (breach, ownership change, certification lapse) trigger an ad-hoc reassessment.\n\n' +
          '## 5. Offboarding\n' +
          'Vendor access and data are revoked/returned/destroyed within 30 days of contract termination, with confirmation retained as evidence.',
      },
    },
    {
      name: 'Password Policy',
      category: 'policy',
      description: 'Minimum password and credential management requirements across all systems.',
      tags: ['password', 'access-control'],
      variables: ['companyName', 'minLength'],
      content: {
        body:
          '# Password Policy\n\n' +
          '## 1. Purpose\n' +
          'Defines minimum credential strength and handling requirements to reduce the risk of account compromise at {{companyName}}.\n\n' +
          '## 2. Requirements\n' +
          '- Minimum length: {{minLength}} characters for standard accounts; 16 characters for privileged/admin accounts.\n' +
          '- Passwords must not be reused across the last 10 generations.\n' +
          '- Multi-factor authentication is required in addition to a password for all production and email account access.\n' +
          '- Default/vendor passwords must be changed before a system is placed into production.\n\n' +
          '## 3. Storage & Transmission\n' +
          '- Passwords must never be stored in plaintext or transmitted over unencrypted channels.\n' +
          '- A company-approved password manager is provided for all employees and must be used for shared/service credentials.\n\n' +
          '## 4. Compromise Response\n' +
          'Suspected credential compromise must be reported immediately; affected credentials are rotated and the account session is invalidated.',
      },
    },

    // ── Evidence requests ────────────────────────────────────────────
    {
      name: 'MFA Configuration Evidence Request',
      category: 'evidence_request',
      description: 'Standard ask for evidence demonstrating MFA enforcement across production systems.',
      tags: ['mfa', 'evidence', 'access-control'],
      content: {
        body:
          'Please provide the following evidence demonstrating multi-factor authentication enforcement:\n\n' +
          '1. Screenshot or export of the MFA policy configuration from the identity provider (e.g., Okta, Azure AD) showing scope and enforcement.\n' +
          '2. A report or query result showing the percentage of active accounts with MFA enrolled, broken out by privileged vs. standard accounts.\n' +
          '3. Confirmation that SMS-based one-time passcodes are disabled for privileged accounts.\n\n' +
          'Label uploaded files as: mfa-config-[system]-[YYYY-MM].[ext]. Evidence must be dated within the last 90 days.',
      },
    },
    {
      name: 'Quarterly Access Review Evidence Request',
      category: 'evidence_request',
      description: 'Ask for completed access review sign-off and deprovisioning evidence for the quarter.',
      tags: ['access-review', 'evidence'],
      content: {
        body:
          'Please provide the following for the current quarter\'s access review:\n\n' +
          '1. The completed access review report listing all in-scope accounts and the reviewer decision (retain/revoke) for each.\n' +
          '2. Sign-off from the system owner and CISO (or delegate) confirming the review was completed.\n' +
          '3. Evidence that any accounts marked for revocation were deprovisioned within 24 hours (ticket reference or system log export).\n\n' +
          'If no accounts required revocation, state this explicitly in the report rather than omitting the section.',
      },
    },

    // ── Control test procedures ──────────────────────────────────────
    {
      name: 'Logical Access Review Test Procedure',
      category: 'control_test_procedure',
      description: 'Test steps and expected results for verifying the operating effectiveness of periodic access reviews.',
      tags: ['test-procedure', 'access-control'],
      content: {
        body:
          '## Objective\n' +
          'Verify that periodic access reviews are performed, documented, and that revocation decisions are acted upon within SLA.\n\n' +
          '## Test Steps\n' +
          '1. Obtain the population of in-scope systems and the most recent access review report for each.\n' +
          '2. Select a sample of accounts (see sampling procedure) and confirm each appears in the review with a documented decision.\n' +
          '3. For accounts marked for revocation, trace to the deprovisioning ticket/log and confirm action was taken within 24 hours.\n' +
          '4. Confirm the report carries sign-off from the system owner and CISO/delegate.\n\n' +
          '## Expected Result\n' +
          'All sampled accounts have a documented review decision; all revocations were actioned within SLA; sign-off is present and dated within the review period.\n\n' +
          '## Exceptions\n' +
          'Document any sampled account missing from the review, any late revocation, or missing sign-off as a finding with severity based on data sensitivity of the affected system.',
      },
    },
    {
      name: 'Vulnerability Scan Review Test Procedure',
      category: 'control_test_procedure',
      description: 'Test steps for verifying vulnerability scanning cadence and remediation SLA adherence.',
      tags: ['test-procedure', 'vulnerability-management'],
      content: {
        body:
          '## Objective\n' +
          'Verify that vulnerability scans run at the required cadence and that findings are remediated within SLA.\n\n' +
          '## Test Steps\n' +
          '1. Obtain the scan schedule configuration and the last 3 scan reports for in-scope assets.\n' +
          '2. Confirm scans ran on schedule (weekly for internet-facing, monthly for internal) with no unexplained gaps.\n' +
          '3. Select a sample of Critical and High findings; trace remediation date against the 7-day (Critical) / 30-day (High) SLA.\n' +
          '4. For any SLA breach, confirm a documented exception or compensating control exists.\n\n' +
          '## Expected Result\n' +
          'Scans ran on the required cadence; sampled findings were remediated within SLA or covered by an approved exception.\n\n' +
          '## Exceptions\n' +
          'Document any missed scan window or unremediated/unexcepted SLA breach as a finding.',
      },
    },

    // ── Audit requests (RFI bundles) ─────────────────────────────────
    {
      name: 'SOC 2 Type II Standard RFI Bundle',
      category: 'audit_request',
      description: 'Pre-canned request-for-information bundle auditors send to control owners ahead of SOC 2 fieldwork.',
      tags: ['soc2', 'rfi'],
      content: {
        body:
          'Standard SOC 2 Type II fieldwork request. Please provide for the audit period:\n\n' +
          '1. Organization chart and list of personnel with security responsibilities.\n' +
          '2. Current information security policy set, with evidence of annual review/approval.\n' +
          '3. Access review evidence for all in-scope systems for each quarter in the period.\n' +
          '4. Change management records for a sample of production changes.\n' +
          '5. Vulnerability scan and penetration test reports for the period, with remediation evidence.\n' +
          '6. Incident log for the period, including any incidents meeting the breach notification threshold.\n' +
          '7. Vendor risk assessments for Tier 1 vendors active during the period.\n\n' +
          'Responses are due per the assigned due date on each individual request. Use the evidence library upload, not email attachments.',
      },
    },
    {
      name: 'ISO 27001 Surveillance Audit RFI',
      category: 'audit_request',
      description: 'Request bundle for an ISO/IEC 27001:2022 annual surveillance audit.',
      tags: ['iso27001', 'rfi'],
      content: {
        body:
          'ISO/IEC 27001:2022 surveillance audit request. Please provide:\n\n' +
          '1. Statement of Applicability (SoA), updated for any control changes since the last audit.\n' +
          '2. Internal audit results and management review minutes since the last surveillance visit.\n' +
          '3. Risk assessment and treatment plan, including any new/closed risks.\n' +
          '4. Evidence of corrective actions closed since the last audit (nonconformities and observations).\n' +
          '5. Records of security awareness training completion for the period.\n\n' +
          'Please confirm scope boundary has not changed; flag any change in certified scope, locations, or legal entity.',
      },
    },

    // ── Finding response (CAPA) boilerplate ──────────────────────────
    {
      name: 'CAPA Response Template',
      category: 'finding_response',
      description: 'Corrective and preventive action boilerplate — root cause, immediate action, long-term fix, retest plan.',
      tags: ['capa', 'finding'],
      content: {
        body:
          '## Finding Summary\n' +
          '[Restate the finding and its severity.]\n\n' +
          '## Root Cause\n' +
          '[What allowed this to occur — process gap, tooling gap, or human error? Avoid stopping at the symptom.]\n\n' +
          '## Immediate Action (Containment)\n' +
          '[What was done right away to limit exposure, if anything.]\n\n' +
          '## Corrective Action (Permanent Fix)\n' +
          '[The change that prevents recurrence — control, process, or tooling change. Include owner and target date.]\n\n' +
          '## Preventive Action\n' +
          '[Broader changes, if any, to prevent similar issues elsewhere — e.g., extending the fix to other systems.]\n\n' +
          '## Retest Plan\n' +
          '[How and when the fix will be verified — re-run the control test, request fresh evidence, etc.]',
      },
    },
    {
      name: 'Root Cause Analysis (5 Whys) Template',
      category: 'finding_response',
      description: 'Structured 5 Whys worksheet for finding root-cause analysis.',
      tags: ['rca', 'finding'],
      content: {
        body:
          '## Problem Statement\n' +
          '[One sentence describing the observed issue.]\n\n' +
          '## 5 Whys\n' +
          '1. Why did this happen? — \n' +
          '2. Why did that happen? — \n' +
          '3. Why did that happen? — \n' +
          '4. Why did that happen? — \n' +
          '5. Why did that happen? — \n\n' +
          '## Root Cause\n' +
          '[The systemic cause identified at the end of the chain.]\n\n' +
          '## Corrective Action\n' +
          '[The fix that addresses the root cause, not just the symptom.]',
      },
    },

    // ── Vendor questionnaire ──────────────────────────────────────────
    {
      name: 'Vendor Security Questionnaire — SIG Lite Starter',
      category: 'questionnaire',
      description: 'Streamlined third-party risk questionnaire covering the essential security domains, ready to clone onto a vendor.',
      tags: ['vendor', 'sig-lite'],
      content: {
        questions: [
          { category: 'Access Control', questionText: 'Do you enforce multi-factor authentication (MFA) for all user accounts?', questionType: 'YES_NO', required: true, sortOrder: 1 },
          { category: 'Access Control', questionText: 'Do you perform periodic access reviews at least quarterly?', questionType: 'YES_NO', required: true, sortOrder: 2 },
          { category: 'Asset Management', questionText: 'Do you maintain an up-to-date inventory of all IT assets that process our data?', questionType: 'YES_NO', required: true, sortOrder: 3 },
          { category: 'Business Continuity', questionText: 'Do you have a documented and annually tested Business Continuity Plan?', questionType: 'YES_NO', required: true, sortOrder: 4 },
          { category: 'Compliance', questionText: 'Which current security certifications do you hold?', questionType: 'MULTI_CHOICE', required: true, sortOrder: 5, options: ['SOC 2 Type II', 'ISO 27001', 'PCI DSS', 'None'] },
          { category: 'Encryption', questionText: 'Is data encrypted at rest using AES-256 or equivalent?', questionType: 'YES_NO', required: true, sortOrder: 6 },
          { category: 'Incident Management', questionText: 'Describe your security incident notification timeline and process for notifying customers.', questionType: 'TEXT', required: true, sortOrder: 7 },
          { category: 'Data Privacy', questionText: 'Rate your maturity in handling data subject access requests (DSARs).', questionType: 'RATING', required: false, sortOrder: 8 },
          { category: 'Vulnerability Management', questionText: 'How frequently are internet-facing assets scanned for vulnerabilities?', questionType: 'TEXT', required: true, sortOrder: 9 },
          { category: 'Compliance', questionText: 'Attach your most recent SOC 2 report or equivalent certification.', questionType: 'FILE_UPLOAD', required: false, sortOrder: 10 },
        ],
      },
    },

    // ── Notification emails ───────────────────────────────────────────
    {
      name: 'Evidence Request Reminder Email',
      category: 'email',
      description: 'Reminder sent to a control owner with an upcoming or overdue evidence request.',
      tags: ['email', 'reminder'],
      variables: ['recipientName', 'requestTitle', 'dueDate'],
      content: {
        subject: 'Reminder: evidence due for "{{requestTitle}}"',
        body:
          'Hi {{recipientName}},\n\n' +
          'This is a reminder that the evidence request "{{requestTitle}}" is due on {{dueDate}}. ' +
          'Please upload the requested evidence to the evidence library before the due date so the audit timeline stays on track.\n\n' +
          'If you have questions about what is being asked for, reply to this email or comment on the request directly.\n\n' +
          'Thanks,\nGRC Team',
      },
    },
    {
      name: 'Finding Assigned Notification Email',
      category: 'email',
      description: 'Sent to a finding owner when a new finding is assigned to them.',
      tags: ['email', 'finding'],
      variables: ['recipientName', 'findingTitle', 'severity', 'dueDate'],
      content: {
        subject: '[{{severity}}] New finding assigned: {{findingTitle}}',
        body:
          'Hi {{recipientName}},\n\n' +
          'A new {{severity}} severity finding has been assigned to you: "{{findingTitle}}".\n\n' +
          'Remediation is due by {{dueDate}}. Please review the finding details and submit a corrective action plan (CAPA) ' +
          'as soon as possible.\n\n' +
          'Thanks,\nGRC Team',
      },
    },

    // ── General ─────────────────────────────────────────────────────
    {
      name: 'New Employee Security Onboarding Checklist',
      category: 'general',
      description: 'Checklist for security-related onboarding tasks for new hires.',
      tags: ['onboarding', 'checklist'],
      content: {
        body:
          'New Employee Security Onboarding Checklist:\n\n' +
          '- [ ] Background check completed and on file.\n' +
          '- [ ] Acceptable Use Policy and Information Security Policy acknowledged.\n' +
          '- [ ] Accounts provisioned per least-privilege role profile.\n' +
          '- [ ] MFA enrolled on all required accounts.\n' +
          '- [ ] Company device issued with EDR/MDM agent installed and verified.\n' +
          '- [ ] Security awareness training completed within 30 days of start date.\n' +
          '- [ ] Manager confirms access matches job role (no excess privileges).',
      },
    },
  ];

  let count = 0;
  for (const t of templatesData) {
    const existing = await prisma.template.findFirst({
      where: { tenantId: tenant.id, name: t.name, category: t.category },
    });
    if (existing) continue;

    await prisma.template.create({
      data: {
        tenantId: tenant.id,
        name: t.name,
        category: t.category,
        description: t.description,
        content: t.content as Prisma.InputJsonValue,
        variables: (t.variables ?? []) as Prisma.InputJsonValue,
        tags: (t.tags ?? []) as Prisma.InputJsonValue,
        isActive: true,
        createdBy: adminId,
      },
    });
    count++;
  }

  const policyCount = templatesData.filter((t) => t.category === 'policy').length;
  console.log(`  ✓ ${count} templates seeded (${policyCount} policies + ${templatesData.length - policyCount} other categories)`);
}

// ─────────────────────────────────────────────────────────────────────────────
// 16. WORKFLOWS — automation rules wired to real trigger events so the
//     Admin → Workflows page (and the workflow runner) have something to
//     show/execute beyond an empty state.
// ─────────────────────────────────────────────────────────────────────────────

interface WorkflowStepSeed {
  id: string;
  type: string;
  label?: string;
  config: Record<string, unknown>;
}

interface WorkflowSeed {
  name: string;
  description: string;
  trigger: string;
  steps: WorkflowStepSeed[];
}

async function seedWorkflows(tenant: { id: string }, users: Record<string, { id: string }>) {
  console.log('\n→ Seeding workflows…');

  const adminId = users['admin@acme-corp.com'].id;

  const workflowsData: WorkflowSeed[] = [
    {
      name: 'Critical Finding → Notify GRC Admin',
      description: 'Emails the GRC admin and opens a CAPA task the moment a HIGH or CRITICAL finding is created.',
      trigger: 'finding.severity_high_or_critical',
      steps: [
        {
          id: 'step-1',
          type: 'notification',
          label: 'Email GRC admin',
          config: { channel: 'email', recipientRoleCode: 'GRC_ADMIN', title: 'High/critical finding created', body: 'A high or critical severity finding was just created and needs immediate triage.' },
        },
        {
          id: 'step-2',
          type: 'task',
          label: 'Open CAPA task',
          config: { title: 'Triage critical finding', assigneeRoleCode: 'GRC_ADMIN', dueInDays: 2 },
        },
      ],
    },
    {
      name: 'Evidence Expiring → Remind Owner',
      description: 'In-app reminder to the control owner when evidence is within its freshness window.',
      trigger: 'evidence.expiring_soon',
      steps: [
        {
          id: 'step-1',
          type: 'notification',
          label: 'Notify control owner',
          config: { channel: 'in_app', recipientRoleCode: 'CONTROL_OWNER', title: 'Evidence expiring soon', body: 'Evidence supporting one of your controls is expiring soon. Please refresh it before it lapses.' },
        },
      ],
    },
    {
      name: 'Control Test Failed → Escalate + Approve Remediation',
      description: 'Notifies the admin on a failed control test and opens an approval gate for the remediation plan.',
      trigger: 'control.test_failed',
      steps: [
        {
          id: 'step-1',
          type: 'notification',
          label: 'Notify GRC admin',
          config: { channel: 'email', recipientRoleCode: 'GRC_ADMIN', title: 'Control test failed', body: 'A control test just failed. Review the result and confirm a remediation plan.' },
        },
        {
          id: 'step-2',
          type: 'approval',
          label: 'Approve remediation plan',
          config: { approverRoleCode: 'GRC_ADMIN', autoApproveAfterDays: 5, message: 'Remediation plan for failed control test' },
        },
      ],
    },
    {
      name: 'New Audit Opened → Kickoff Notification',
      description: 'Emails the lead auditor a kickoff notification when a new audit moves into planning.',
      trigger: 'audit.opened',
      steps: [
        {
          id: 'step-1',
          type: 'notification',
          label: 'Email auditor',
          config: { channel: 'email', recipientRoleCode: 'AUDITOR', title: 'New audit opened', body: 'A new audit has moved into planning. Please review scope and begin scheduling fieldwork.' },
        },
      ],
    },
  ];

  let count = 0;
  for (const wf of workflowsData) {
    const existing = await prisma.workflow.findFirst({
      where: { tenantId: tenant.id, name: wf.name },
    });
    if (existing) continue;

    await prisma.workflow.create({
      data: {
        tenantId: tenant.id,
        name: wf.name,
        description: wf.description,
        trigger: wf.trigger,
        steps: wf.steps as unknown as Prisma.InputJsonValue,
        isActive: true,
        createdBy: adminId,
      },
    });
    count++;
  }

  console.log(`  ✓ ${count} workflows seeded`);
}

// ─────────────────────────────────────────────────────────────────────────────
// 17. SAMPLE ASSETS — all 12 asset types, ~3 assets per type
// ─────────────────────────────────────────────────────────────────────────────

async function seedAssets(
  tenant: { id: string },
  users: Record<string, { id: string }>,
  businessUnits: Record<string, { id: string }>,
  controls: Record<string, { id: string }>,
  risks: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding sample assets (all 12 types)…');

  const adminId = users['admin@acme-corp.com'].id;
  const controlOwnerId = users['controlowner@acme-corp.com'].id;
  const riskManagerId = users['riskmanager@acme-corp.com'].id;
  const itBuId = businessUnits['Corporate IT']?.id;
  const engBuId = businessUnits['Engineering']?.id;

  type AssetSeed = Parameters<typeof prisma.asset.create>[0]['data'];

  const assetsData: AssetSeed[] = [
    // ── COMPUTE_INSTANCE ─────────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'i-0a1b2c3d4e5f60001',
      resource_name: 'prod-web-01',
      asset_type: 'COMPUTE_INSTANCE',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Primary production web server hosting the public-facing API and frontend.',
      cloud_provider: 'AWS',
      hostname: 'prod-web-01.acme-corp.internal',
      ip_address: '10.0.1.10',
      operating_system: 'Amazon Linux 2',
      os_version: '5.10.219-208.866.amzn2.x86_64',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: true,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'HIGH',
      availability_level: 'CRITICAL',
      criticality_score: 11,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['production', 'web', 'critical'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'i-0a1b2c3d4e5f60002',
      resource_name: 'prod-web-02',
      asset_type: 'COMPUTE_INSTANCE',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Secondary production web server (active-active failover pair with prod-web-01).',
      cloud_provider: 'AWS',
      hostname: 'prod-web-02.acme-corp.internal',
      ip_address: '10.0.1.11',
      operating_system: 'Amazon Linux 2',
      os_version: '5.10.219-208.866.amzn2.x86_64',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: true,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'HIGH',
      availability_level: 'CRITICAL',
      criticality_score: 11,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['production', 'web', 'critical'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'i-0a1b2c3d4e5f60003',
      resource_name: 'prod-db-01',
      asset_type: 'COMPUTE_INSTANCE',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Production primary database server. Hosts the PostgreSQL 15 cluster.',
      cloud_provider: 'AWS',
      hostname: 'prod-db-01.acme-corp.internal',
      ip_address: '10.0.2.10',
      operating_system: 'Amazon Linux 2',
      os_version: '5.10.219-208.866.amzn2.x86_64',
      database_name: 'grc_production',
      environment: 'PRODUCTION',
      classification: 'RESTRICTED',
      is_critical_data: true,
      is_monitoring_enabled: true,
      confidentiality_level: 'CRITICAL',
      integrity_level: 'CRITICAL',
      availability_level: 'HIGH',
      criticality_score: 12,
      owner_user_id: controlOwnerId,
      business_unit_id: itBuId,
      tags: ['production', 'database', 'critical'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'i-0a1b2c3d4e5f60004',
      resource_name: 'dev-bastion-01',
      asset_type: 'COMPUTE_INSTANCE',
      asset_status: 'ACTIVE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Bastion host for developer SSH access to the engineering VPC. MFA-protected.',
      cloud_provider: 'AWS',
      hostname: 'bastion.acme-corp.internal',
      ip_address: '54.210.100.25',
      operating_system: 'Ubuntu Server',
      os_version: '22.04.4 LTS',
      environment: 'PRODUCTION',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'MEDIUM',
      integrity_level: 'HIGH',
      availability_level: 'MEDIUM',
      criticality_score: 7,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['bastion', 'ssh', 'access'],
      created_by: adminId,
      updated_by: adminId,
    },

    // ── CONTAINER_PLATFORM ───────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'eks-cluster-prod-001',
      resource_name: 'eks-prod-cluster',
      asset_type: 'CONTAINER_PLATFORM',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Production EKS cluster running all microservices. 3 node groups, auto-scaling 3–15 nodes.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: true,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'HIGH',
      availability_level: 'CRITICAL',
      criticality_score: 11,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['kubernetes', 'production', 'eks'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'ecr-acme-prod-registry',
      resource_name: 'acme-prod-container-registry',
      asset_type: 'CONTAINER_PLATFORM',
      asset_status: 'ACTIVE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Amazon ECR private registry storing all production container images. Image scanning enabled.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'MEDIUM',
      integrity_level: 'HIGH',
      availability_level: 'HIGH',
      criticality_score: 8,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['ecr', 'containers', 'registry'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'eks-cluster-staging-001',
      resource_name: 'eks-staging-cluster',
      asset_type: 'CONTAINER_PLATFORM',
      asset_status: 'ACTIVE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Staging EKS cluster used for pre-production validation. Mirrors production configuration.',
      cloud_provider: 'AWS',
      environment: 'UAT',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'MEDIUM',
      integrity_level: 'MEDIUM',
      availability_level: 'MEDIUM',
      criticality_score: 6,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['kubernetes', 'staging', 'eks'],
      created_by: adminId,
      updated_by: adminId,
    },

    // ── STORAGE_DATABASE ─────────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'arn:aws:s3:::acme-prod-customer-data',
      resource_name: 'acme-prod-customer-data',
      asset_type: 'STORAGE_DATABASE',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'S3 bucket storing customer PII and transaction data. SSE-KMS encryption, versioning enabled, public access blocked.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'RESTRICTED',
      is_critical_data: true,
      is_monitoring_enabled: true,
      confidentiality_level: 'CRITICAL',
      integrity_level: 'HIGH',
      availability_level: 'HIGH',
      criticality_score: 11,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['s3', 'pii', 'restricted', 'encrypted'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'arn:aws:rds:us-east-1:111122223333:db:acme-postgres-prod',
      resource_name: 'acme-postgres-prod',
      asset_type: 'STORAGE_DATABASE',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Primary production PostgreSQL 15 RDS instance. Multi-AZ, automated backups 35 days, storage encrypted.',
      cloud_provider: 'AWS',
      database_name: 'grc_production',
      environment: 'PRODUCTION',
      classification: 'RESTRICTED',
      is_critical_data: true,
      is_monitoring_enabled: true,
      confidentiality_level: 'CRITICAL',
      integrity_level: 'CRITICAL',
      availability_level: 'HIGH',
      criticality_score: 12,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['rds', 'postgresql', 'production', 'critical'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'arn:aws:s3:::acme-audit-logs-archive',
      resource_name: 'acme-audit-logs-archive',
      asset_type: 'STORAGE_DATABASE',
      asset_status: 'ACTIVE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'S3 Glacier archive bucket for long-term audit log retention (7 years). Object lock enabled for immutability.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'CRITICAL',
      availability_level: 'MEDIUM',
      criticality_score: 9,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['s3', 'glacier', 'audit', 'compliance'],
      created_by: adminId,
      updated_by: adminId,
    },

    // ── VIRTUAL_NETWORK ──────────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'vpc-0a1b2c3d4e5f60001',
      resource_name: 'vpc-prod-001',
      asset_type: 'VIRTUAL_NETWORK',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Production VPC. CIDR 10.0.0.0/16. Contains public, private, and data subnets with NACLs and Security Groups enforced.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'MEDIUM',
      integrity_level: 'HIGH',
      availability_level: 'CRITICAL',
      criticality_score: 9,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['vpc', 'networking', 'production'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'vpc-0a1b2c3d4e5f60002',
      resource_name: 'vpc-dev-001',
      asset_type: 'VIRTUAL_NETWORK',
      asset_status: 'ACTIVE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Development and staging VPC. CIDR 10.1.0.0/16. Peered with prod VPC via Transit Gateway (restricted routes).',
      cloud_provider: 'AWS',
      environment: 'DEVELOPMENT',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'LOW',
      integrity_level: 'MEDIUM',
      availability_level: 'MEDIUM',
      criticality_score: 4,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['vpc', 'networking', 'development'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'tgw-0a1b2c3d4e5f60001',
      resource_name: 'transit-gateway-prod',
      asset_type: 'VIRTUAL_NETWORK',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'AWS Transit Gateway connecting production, dev, and data VPCs with centralized routing and inspection.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'MEDIUM',
      integrity_level: 'HIGH',
      availability_level: 'CRITICAL',
      criticality_score: 9,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['transit-gateway', 'networking'],
      created_by: adminId,
      updated_by: adminId,
    },

    // ── SERVERLESS_FUNCTION ──────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'arn:aws:lambda:us-east-1:111122223333:function:fn-auth-token-validator',
      resource_name: 'fn-auth-token-validator',
      asset_type: 'SERVERLESS_FUNCTION',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Lambda function validating JWT tokens at the API Gateway authorizer layer. Invoked on every authenticated API request.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'CRITICAL',
      availability_level: 'CRITICAL',
      criticality_score: 11,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['lambda', 'auth', 'critical'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'arn:aws:lambda:us-east-1:111122223333:function:fn-invoice-processor',
      resource_name: 'fn-invoice-processor',
      asset_type: 'SERVERLESS_FUNCTION',
      asset_status: 'ACTIVE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Lambda function processing payment invoices and posting to the accounting system. Handles PII and payment data.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'RESTRICTED',
      is_critical_data: true,
      is_monitoring_enabled: true,
      confidentiality_level: 'CRITICAL',
      integrity_level: 'HIGH',
      availability_level: 'HIGH',
      criticality_score: 11,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['lambda', 'payments', 'pii'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'arn:aws:lambda:us-east-1:111122223333:function:fn-scheduled-report-generator',
      resource_name: 'fn-scheduled-report-generator',
      asset_type: 'SERVERLESS_FUNCTION',
      asset_status: 'ACTIVE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'Lambda function generating weekly compliance and risk summary reports. Triggered by EventBridge schedule.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'MEDIUM',
      integrity_level: 'MEDIUM',
      availability_level: 'LOW',
      criticality_score: 5,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['lambda', 'reporting', 'scheduled'],
      created_by: adminId,
      updated_by: adminId,
    },

    // ── MONITORING_LOGGING ───────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'cloudwatch-prod-log-group-api',
      resource_name: 'CloudWatch — Production API Logs',
      asset_type: 'MONITORING_LOGGING',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'AWS CloudWatch log groups aggregating API, application, and infrastructure logs. 90-day retention with S3 archive.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'CRITICAL',
      availability_level: 'MEDIUM',
      criticality_score: 9,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['cloudwatch', 'logging', 'monitoring'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'datadog-acme-prod-org',
      resource_name: 'Datadog — Production Monitoring',
      asset_type: 'MONITORING_LOGGING',
      asset_status: 'IN_SERVICE',
      source: 'Datadog',
      description: 'Datadog APM and infrastructure monitoring. Collects metrics, traces, and logs from all production services.',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'HIGH',
      availability_level: 'HIGH',
      criticality_score: 9,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['datadog', 'apm', 'monitoring'],
      vendor_name: 'Datadog Inc.',
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'securelog-siem-acme-corp',
      resource_name: 'SecureLog SIEM',
      asset_type: 'MONITORING_LOGGING',
      asset_status: 'IN_SERVICE',
      source: 'SecureLog Inc',
      description: 'Managed SIEM service aggregating security events from all infrastructure. 12-month log retention with integrity signing.',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'CRITICAL',
      availability_level: 'HIGH',
      criticality_score: 10,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['siem', 'security', 'logging', 'compliance'],
      vendor_name: 'SecureLog Inc.',
      created_by: adminId,
      updated_by: adminId,
    },

    // ── KEY_MANAGEMENT ───────────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'arn:aws:kms:us-east-1:111122223333:key/mrk-00001',
      resource_name: 'kms-prod-data-encryption-key',
      asset_type: 'KEY_MANAGEMENT',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'AWS KMS customer-managed key for encrypting all production data at rest (RDS, S3, EBS). Annual automatic rotation enabled.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'RESTRICTED',
      is_critical_data: true,
      is_monitoring_enabled: true,
      confidentiality_level: 'CRITICAL',
      integrity_level: 'CRITICAL',
      availability_level: 'HIGH',
      criticality_score: 12,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['kms', 'encryption', 'critical'],
      renewal_date: new Date('2027-01-01'),
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'cert-wildcard-acme-corp-2026',
      resource_name: '*.acme-corp.com Wildcard TLS Certificate',
      asset_type: 'KEY_MANAGEMENT',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      region: 'us-east-1',
      description: 'ACM wildcard TLS certificate for *.acme-corp.com. Covers all subdomains. Auto-renewal via ACM.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'RESTRICTED',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'CRITICAL',
      integrity_level: 'CRITICAL',
      availability_level: 'HIGH',
      criticality_score: 11,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['tls', 'certificate', 'acm'],
      renewal_date: new Date('2027-06-15'),
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'okta-code-signing-key-2026',
      resource_name: 'Code Signing Key — CI/CD Pipeline',
      asset_type: 'KEY_MANAGEMENT',
      asset_status: 'ACTIVE',
      source: 'GitHub Actions',
      description: 'GPG code-signing key used by the CI/CD pipeline to sign release artifacts. Stored in GitHub Actions secrets.',
      environment: 'PRODUCTION',
      classification: 'RESTRICTED',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'CRITICAL',
      availability_level: 'MEDIUM',
      criticality_score: 9,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['code-signing', 'gpg', 'ci-cd'],
      renewal_date: new Date('2027-01-01'),
      created_by: adminId,
      updated_by: adminId,
    },

    // ── MOBILE_DEVICE ────────────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'DNKF7C8XQR',
      resource_name: 'iPhone 15 Pro — Alexandra Chen',
      asset_type: 'MOBILE_DEVICE',
      asset_status: 'IN_SERVICE',
      source: 'WatchDog MDM',
      description: 'Corporate iPhone issued to GRC Administrator. MDM-enrolled, encrypted, remote wipe capable.',
      resource_type: 'Smartphone',
      serial_number: 'DNKF7C8XQR',
      operating_system: 'iOS',
      os_version: '17.4.1',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'MEDIUM',
      availability_level: 'MEDIUM',
      criticality_score: 7,
      owner_user_id: adminId,
      assigned_employee_id: adminId,
      account_identity_type: 'ASSIGN_EMPLOYEE',
      business_unit_id: itBuId,
      tags: ['iphone', 'mdm', 'mobile'],
      vendor_name: 'Apple Inc.',
      acquisition_date: new Date('2024-03-15'),
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'C02ZM1EXMD6R',
      resource_name: 'MacBook Pro 16" — Priya Patel',
      asset_type: 'MOBILE_DEVICE',
      asset_status: 'IN_SERVICE',
      source: 'WatchDog MDM',
      description: 'Corporate MacBook Pro issued to Control Owner. FileVault encrypted, SentinelOne EDR installed.',
      resource_type: 'Laptop',
      serial_number: 'C02ZM1EXMD6R',
      operating_system: 'macOS',
      os_version: 'Sonoma 14.4.1',
      hostname: 'priya-macbook.acme-corp.internal',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'HIGH',
      availability_level: 'MEDIUM',
      criticality_score: 8,
      owner_user_id: controlOwnerId,
      assigned_employee_id: controlOwnerId,
      account_identity_type: 'ASSIGN_EMPLOYEE',
      business_unit_id: engBuId,
      tags: ['macbook', 'laptop', 'mdm', 'edr'],
      vendor_name: 'Apple Inc.',
      acquisition_date: new Date('2023-09-01'),
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'SFB3K9TRWX',
      resource_name: 'Android Tablet — Conference Room A',
      asset_type: 'MOBILE_DEVICE',
      asset_status: 'ACTIVE',
      source: 'WatchDog MDM',
      description: 'Shared Android tablet for conference room A used for presenting dashboards. No PII access; kiosk mode enforced.',
      resource_type: 'Tablet',
      serial_number: 'SFB3K9TRWX',
      operating_system: 'Android',
      os_version: '14.0',
      environment: 'PRODUCTION',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'LOW',
      integrity_level: 'LOW',
      availability_level: 'LOW',
      criticality_score: 3,
      owner_user_id: adminId,
      account_identity_type: 'NON_PERSONNEL',
      business_unit_id: itBuId,
      tags: ['android', 'tablet', 'shared'],
      vendor_name: 'Samsung',
      acquisition_date: new Date('2023-01-10'),
      created_by: adminId,
      updated_by: adminId,
    },

    // ── IDENTITY_USER ────────────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'iam-user-svc-api-prod',
      resource_name: 'svc-api-prod',
      asset_type: 'IDENTITY_USER',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      description: 'AWS IAM service account for the production API. Least-privilege policy. No console access; programmatic only.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      account_identity_type: 'NON_PERSONNEL',
      confidentiality_level: 'HIGH',
      integrity_level: 'HIGH',
      availability_level: 'HIGH',
      criticality_score: 9,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['iam', 'service-account', 'production'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'iam-user-svc-ci-deploy',
      resource_name: 'svc-ci-deploy',
      asset_type: 'IDENTITY_USER',
      asset_status: 'ACTIVE',
      source: 'AWS',
      description: 'AWS IAM service account for CI/CD pipeline deployments. Write access to ECR and S3 deployment bucket only.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      account_identity_type: 'NON_PERSONNEL',
      confidentiality_level: 'HIGH',
      integrity_level: 'CRITICAL',
      availability_level: 'MEDIUM',
      criticality_score: 9,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['iam', 'ci-cd', 'deploy'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'okta-user-admin-svc-account',
      resource_name: 'svc-okta-scim-provisioner',
      asset_type: 'IDENTITY_USER',
      asset_status: 'IN_SERVICE',
      source: 'Okta',
      description: 'Okta SCIM provisioning service account used to synchronize user accounts between Okta and downstream SaaS applications.',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      account_identity_type: 'NON_PERSONNEL',
      confidentiality_level: 'HIGH',
      integrity_level: 'HIGH',
      availability_level: 'HIGH',
      criticality_score: 9,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['okta', 'scim', 'provisioning'],
      vendor_name: 'Okta Inc.',
      created_by: adminId,
      updated_by: adminId,
    },

    // ── IDENTITY_ROLE ────────────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'iam-role-eks-node-prod',
      resource_name: 'eks-node-instance-role-prod',
      asset_type: 'IDENTITY_ROLE',
      asset_status: 'IN_SERVICE',
      source: 'AWS',
      description: 'IAM role attached to EKS worker nodes. Grants ECR pull, CloudWatch Logs, and SSM Session Manager permissions.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      account_identity_type: 'NON_PERSONNEL',
      confidentiality_level: 'MEDIUM',
      integrity_level: 'HIGH',
      availability_level: 'HIGH',
      criticality_score: 8,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['iam-role', 'eks', 'production'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'iam-role-readonly-cross-account',
      resource_name: 'SecurelineGRCReadOnly',
      asset_type: 'IDENTITY_ROLE',
      asset_status: 'ACTIVE',
      source: 'AWS',
      description: 'Cross-account read-only IAM role assumed by the GRC platform for AWS Config and CloudTrail evidence collection.',
      cloud_provider: 'AWS',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      account_identity_type: 'NON_PERSONNEL',
      confidentiality_level: 'HIGH',
      integrity_level: 'HIGH',
      availability_level: 'MEDIUM',
      criticality_score: 8,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['iam-role', 'cross-account', 'grc'],
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'okta-role-admin-super',
      resource_name: 'Okta Super Admin Role',
      asset_type: 'IDENTITY_ROLE',
      asset_status: 'IN_SERVICE',
      source: 'Okta',
      description: 'Okta Super Admin role. Assigned to 2 users only (break-glass accounts). Requires MFA hardware token.',
      environment: 'PRODUCTION',
      classification: 'RESTRICTED',
      is_critical_data: false,
      is_monitoring_enabled: true,
      account_identity_type: 'NON_PERSONNEL',
      confidentiality_level: 'CRITICAL',
      integrity_level: 'CRITICAL',
      availability_level: 'HIGH',
      criticality_score: 12,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['okta', 'admin', 'privileged'],
      vendor_name: 'Okta Inc.',
      created_by: adminId,
      updated_by: adminId,
    },

    // ── IDENTITY_GROUP ───────────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'okta-group-engineering',
      resource_name: 'Engineering — All Developers',
      asset_type: 'IDENTITY_GROUP',
      asset_status: 'ACTIVE',
      source: 'Okta',
      description: 'Okta group for all engineering staff. Grants access to GitHub, Jira, DataDog, and the staging environment.',
      environment: 'PRODUCTION',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      account_identity_type: 'NON_PERSONNEL',
      confidentiality_level: 'LOW',
      integrity_level: 'MEDIUM',
      availability_level: 'MEDIUM',
      criticality_score: 4,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['okta', 'group', 'engineering'],
      vendor_name: 'Okta Inc.',
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'okta-group-prod-deploy',
      resource_name: 'Production Deployment Approvers',
      asset_type: 'IDENTITY_GROUP',
      asset_status: 'ACTIVE',
      source: 'Okta',
      description: 'Privileged Okta group for staff authorised to approve and trigger production deployments. Quarterly access review required.',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      account_identity_type: 'NON_PERSONNEL',
      confidentiality_level: 'HIGH',
      integrity_level: 'CRITICAL',
      availability_level: 'HIGH',
      criticality_score: 10,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['okta', 'group', 'privileged', 'deploy'],
      vendor_name: 'Okta Inc.',
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'okta-group-grc-team',
      resource_name: 'GRC & Security Team',
      asset_type: 'IDENTITY_GROUP',
      asset_status: 'ACTIVE',
      source: 'Okta',
      description: 'Okta group for the GRC and Security teams. Grants read access to all compliance evidence and the SIEM dashboard.',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      account_identity_type: 'NON_PERSONNEL',
      confidentiality_level: 'HIGH',
      integrity_level: 'MEDIUM',
      availability_level: 'MEDIUM',
      criticality_score: 7,
      owner_user_id: adminId,
      business_unit_id: itBuId,
      tags: ['okta', 'group', 'grc', 'security'],
      vendor_name: 'Okta Inc.',
      created_by: adminId,
      updated_by: adminId,
    },

    // ── CODE_REPO ────────────────────────────────────────────────────────────
    {
      tenant_id: tenant.id,
      resource_id: 'github-acme/grc-platform',
      resource_name: 'acme/grc-platform',
      asset_type: 'CODE_REPO',
      asset_status: 'IN_SERVICE',
      source: 'GitHub',
      description: 'Main GRC platform monorepo. Contains the NestJS API, Next.js frontend, and Prisma schema. Branch protection and required reviews enforced.',
      link: 'https://github.com/acme-corp/grc-platform',
      environment: 'PRODUCTION',
      classification: 'CONFIDENTIAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'HIGH',
      integrity_level: 'CRITICAL',
      availability_level: 'HIGH',
      criticality_score: 10,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['github', 'monorepo', 'production'],
      vendor_name: 'GitHub',
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'github-acme/infra-terraform',
      resource_name: 'acme/infra-terraform',
      asset_type: 'CODE_REPO',
      asset_status: 'IN_SERVICE',
      source: 'GitHub',
      description: 'Infrastructure-as-Code repository managing all AWS resources via Terraform. State stored in S3 with DynamoDB locking.',
      link: 'https://github.com/acme-corp/infra-terraform',
      environment: 'PRODUCTION',
      classification: 'RESTRICTED',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'CRITICAL',
      integrity_level: 'CRITICAL',
      availability_level: 'HIGH',
      criticality_score: 11,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['github', 'terraform', 'iac', 'critical'],
      vendor_name: 'GitHub',
      created_by: adminId,
      updated_by: adminId,
    },
    {
      tenant_id: tenant.id,
      resource_id: 'github-acme/mobile-app',
      resource_name: 'acme/mobile-app',
      asset_type: 'CODE_REPO',
      asset_status: 'ACTIVE',
      source: 'GitHub',
      description: 'React Native mobile application for iOS and Android. Contains no PII or secrets — all credentials fetched at runtime from Secrets Manager.',
      link: 'https://github.com/acme-corp/mobile-app',
      environment: 'PRODUCTION',
      classification: 'INTERNAL',
      is_critical_data: false,
      is_monitoring_enabled: true,
      confidentiality_level: 'MEDIUM',
      integrity_level: 'HIGH',
      availability_level: 'MEDIUM',
      criticality_score: 7,
      owner_user_id: controlOwnerId,
      business_unit_id: engBuId,
      tags: ['github', 'mobile', 'react-native'],
      vendor_name: 'GitHub',
      created_by: adminId,
      updated_by: adminId,
    },
  ];

  let created = 0;
  let skipped = 0;
  const seededAssets: { id: string; resource_name: string; asset_type: string }[] = [];

  for (const assetData of assetsData) {
    const existing = await prisma.asset.findFirst({
      where: {
        tenant_id: tenant.id,
        asset_type: assetData.asset_type,
        resource_id: assetData.resource_id as string,
      },
    });

    if (existing) {
      skipped++;
      seededAssets.push(existing);
      continue;
    }

    const asset = await prisma.asset.create({ data: assetData });
    seededAssets.push(asset);
    created++;
  }

  console.log(`  ✓ ${created} assets created, ${skipped} already existed`);

  // ── Asset-Control links ──────────────────────────────────────────────────
  // Wire critical assets to relevant controls for richer cross-module data.
  const assetByName = Object.fromEntries(seededAssets.map((a) => [a.resource_name, a]));
  const assetControlLinks: Array<{ assetName: string; controlCode: string }> = [
    { assetName: 'prod-web-01', controlCode: 'VM-001' },
    { assetName: 'prod-web-01', controlCode: 'CM-001' },
    { assetName: 'prod-web-02', controlCode: 'VM-001' },
    { assetName: 'prod-db-01', controlCode: 'DR-001' },
    { assetName: 'prod-db-01', controlCode: 'VM-002' },
    { assetName: 'acme-prod-customer-data', controlCode: 'DR-001' },
    { assetName: 'acme-prod-customer-data', controlCode: 'AC-001' },
    { assetName: 'kms-prod-data-encryption-key', controlCode: 'AC-002' },
    { assetName: 'svc-api-prod', controlCode: 'AC-002' },
    { assetName: 'svc-ci-deploy', controlCode: 'CM-002' },
    { assetName: 'eks-prod-cluster', controlCode: 'CM-001' },
    { assetName: 'SecureLog SIEM', controlCode: 'IR-002' },
  ];

  let acLinksCreated = 0;
  for (const link of assetControlLinks) {
    const asset = assetByName[link.assetName];
    const control = controls[link.controlCode];
    if (!asset || !control) continue;

    const existing = await prisma.assetControl.findFirst({
      where: { asset_id: asset.id, control_id: control.id },
    });
    if (existing) continue;

    await prisma.assetControl.create({
      data: {
        tenant_id: tenant.id,
        asset_id: asset.id,
        control_id: control.id,
        linked_by: adminId,
      },
    });
    acLinksCreated++;
  }

  // ── Asset-Risk links ─────────────────────────────────────────────────────
  const assetRiskLinks: Array<{ assetName: string; riskCode: string }> = [
    { assetName: 'prod-web-01', riskCode: 'RSK-001' },
    { assetName: 'prod-web-02', riskCode: 'RSK-001' },
    { assetName: 'prod-db-01', riskCode: 'RSK-001' },
    { assetName: 'prod-db-01', riskCode: 'RSK-002' },
    { assetName: 'acme-prod-customer-data', riskCode: 'RSK-004' },
    { assetName: 'acme-postgres-prod', riskCode: 'RSK-004' },
    { assetName: 'eks-prod-cluster', riskCode: 'RSK-002' },
    { assetName: 'kms-prod-data-encryption-key', riskCode: 'RSK-001' },
    { assetName: 'acme/infra-terraform', riskCode: 'RSK-001' },
  ];

  let arLinksCreated = 0;
  for (const link of assetRiskLinks) {
    const asset = assetByName[link.assetName];
    const risk = risks[link.riskCode];
    if (!asset || !risk) continue;

    const existing = await prisma.assetRisk.findFirst({
      where: { asset_id: asset.id, risk_id: risk.id },
    });
    if (existing) continue;

    await prisma.assetRisk.create({
      data: {
        tenant_id: tenant.id,
        asset_id: asset.id,
        risk_id: risk.id,
        linked_by: adminId,
      },
    });
    arLinksCreated++;
  }

  const policyTemplates = await prisma.template.findMany({
    where: {
      tenantId: tenant.id,
      category: 'policy',
      name: {
        in: [
          'Information Security Policy',
          'Acceptable Use Policy',
          'Access Control Policy',
          'Data Classification Policy',
          'Incident Response Policy',
          'Vendor Risk Management Policy',
        ],
      },
    },
    select: { id: true, name: true },
  });
  const policyByName = Object.fromEntries(policyTemplates.map((p) => [p.name, p]));
  const assetPolicyLinks: Array<{ assetName: string; policyName: string }> = [
    { assetName: 'acme-prod-customer-data', policyName: 'Data Classification Policy' },
    { assetName: 'acme-postgres-prod', policyName: 'Data Classification Policy' },
    { assetName: 'kms-prod-data-encryption-key', policyName: 'Information Security Policy' },
    { assetName: 'Okta Super Admin Role', policyName: 'Access Control Policy' },
    { assetName: 'Production Deployment Approvers', policyName: 'Access Control Policy' },
    { assetName: 'SecureLog SIEM', policyName: 'Incident Response Policy' },
    { assetName: 'Datadog — Production Monitoring', policyName: 'Vendor Risk Management Policy' },
    { assetName: 'MacBook Pro 16" — Priya Patel', policyName: 'Acceptable Use Policy' },
    { assetName: 'acme/infra-terraform', policyName: 'Information Security Policy' },
  ];

  let apLinksCreated = 0;
  for (const link of assetPolicyLinks) {
    const asset = assetByName[link.assetName];
    const policy = policyByName[link.policyName];
    if (!asset || !policy) continue;

    const existing = await prisma.assetPolicy.findFirst({
      where: { asset_id: asset.id, policy_id: policy.id },
    });
    if (existing) continue;

    await prisma.assetPolicy.create({
      data: {
        tenant_id: tenant.id,
        asset_id: asset.id,
        policy_id: policy.id,
        linked_by: adminId,
      },
    });
    apLinksCreated++;
  }

  const assetRelationships: Array<{
    fromAssetName: string;
    toAssetName: string;
    relationshipType: Prisma.AssetRelationshipUncheckedCreateInput['relationship_type'];
    description: string;
  }> = [
    {
      fromAssetName: 'prod-web-01',
      toAssetName: 'eks-prod-cluster',
      relationshipType: 'HOSTED_ON',
      description: 'Production web workload is scheduled on the EKS production cluster.',
    },
    {
      fromAssetName: 'prod-web-02',
      toAssetName: 'eks-prod-cluster',
      relationshipType: 'HOSTED_ON',
      description: 'Secondary production web workload is scheduled on the EKS production cluster.',
    },
    {
      fromAssetName: 'eks-prod-cluster',
      toAssetName: 'vpc-prod-001',
      relationshipType: 'DEPENDS_ON',
      description: 'EKS control plane and worker nodes rely on the production VPC network boundary.',
    },
    {
      fromAssetName: 'acme-postgres-prod',
      toAssetName: 'kms-prod-data-encryption-key',
      relationshipType: 'USES',
      description: 'RDS storage encryption uses the production customer-managed KMS key.',
    },
    {
      fromAssetName: 'acme-prod-customer-data',
      toAssetName: 'kms-prod-data-encryption-key',
      relationshipType: 'USES',
      description: 'S3 customer data bucket uses the production customer-managed KMS key.',
    },
    {
      fromAssetName: 'SecureLog SIEM',
      toAssetName: 'CloudWatch Logs — Production',
      relationshipType: 'DEPENDS_ON',
      description: 'SIEM ingestion depends on CloudWatch log streams for infrastructure events.',
    },
    {
      fromAssetName: 'svc-ci-deploy',
      toAssetName: 'acme-prod-container-registry',
      relationshipType: 'USES',
      description: 'Deployment service account pushes signed production images to ECR.',
    },
    {
      fromAssetName: 'SecurelineGRCReadOnly',
      toAssetName: 'acme/infra-terraform',
      relationshipType: 'MANAGED_BY',
      description: 'Cross-account read-only role is defined and managed through Terraform.',
    },
  ];

  let relationshipsCreated = 0;
  for (const link of assetRelationships) {
    const fromAsset = assetByName[link.fromAssetName];
    const toAsset = assetByName[link.toAssetName];
    if (!fromAsset || !toAsset) continue;

    await prisma.assetRelationship.upsert({
      where: {
        from_asset_id_to_asset_id_relationship_type: {
          from_asset_id: fromAsset.id,
          to_asset_id: toAsset.id,
          relationship_type: link.relationshipType,
        },
      },
      update: { description: link.description },
      create: {
        tenant_id: tenant.id,
        from_asset_id: fromAsset.id,
        to_asset_id: toAsset.id,
        relationship_type: link.relationshipType,
        description: link.description,
        created_by: adminId,
      },
    });
    relationshipsCreated++;
  }

  const auditLogSeeds: Array<{
    assetName: string;
    action: string;
    fieldName?: string;
    oldValue?: string;
    newValue?: string;
    actorId: string;
    actorEmail: string;
  }> = [
    {
      assetName: 'acme-prod-customer-data',
      action: 'updated',
      fieldName: 'classification',
      oldValue: 'CONFIDENTIAL',
      newValue: 'RESTRICTED',
      actorId: riskManagerId,
      actorEmail: 'riskmanager@acme-corp.com',
    },
    {
      assetName: 'kms-prod-data-encryption-key',
      action: 'updated',
      fieldName: 'criticality_score',
      oldValue: '10',
      newValue: '12',
      actorId: adminId,
      actorEmail: 'admin@acme-corp.com',
    },
    {
      assetName: 'Okta Super Admin Role',
      action: 'updated',
      fieldName: 'next_review_date',
      newValue: '2026-09-30',
      actorId: adminId,
      actorEmail: 'admin@acme-corp.com',
    },
    {
      assetName: 'SecureLog SIEM',
      action: 'risk_linked',
      fieldName: 'risk_id',
      newValue: risks['RSK-002']?.id,
      actorId: riskManagerId,
      actorEmail: 'riskmanager@acme-corp.com',
    },
  ];

  let auditLogsCreated = 0;
  for (const log of auditLogSeeds) {
    const asset = assetByName[log.assetName];
    if (!asset || !log.newValue) continue;

    const existing = await prisma.assetAuditLog.findFirst({
      where: {
        tenant_id: tenant.id,
        asset_id: asset.id,
        action: log.action,
        field_name: log.fieldName ?? null,
        new_value: log.newValue,
      },
    });
    if (existing) continue;

    await prisma.assetAuditLog.create({
      data: {
        tenant_id: tenant.id,
        asset_id: asset.id,
        action: log.action,
        field_name: log.fieldName,
        old_value: log.oldValue,
        new_value: log.newValue,
        actor_id: log.actorId,
        actor_email: log.actorEmail,
        ip_address: '10.0.0.25',
      },
    });
    auditLogsCreated++;
  }

  console.log(
    `  ✓ ${acLinksCreated} asset-control links, ${arLinksCreated} asset-risk links, ${apLinksCreated} asset-policy links created`,
  );
  console.log(`  ✓ ${relationshipsCreated} asset relationships upserted, ${auditLogsCreated} audit log entries created`);
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// 19. IAM DEPARTMENTS
// ─────────────────────────────────────────────────────────────────────────────

async function seedDepartments(
  tenant: { id: string },
  users: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding IAM departments…');

  const adminId   = users['admin@acme-corp.com'].id;
  const auditorId = users['auditor@acme-corp.com'].id;
  const riskMgrId = users['riskmanager@acme-corp.com'].id;

  // Top-level departments
  const deptDefs: {
    code: string;
    name: string;
    description: string;
    costCenter: string;
    headUserId?: string;
    children?: { code: string; name: string; description: string; costCenter: string; headUserId?: string }[];
  }[] = [
    {
      code: 'GRC',
      name: 'Governance, Risk & Compliance',
      description: 'Owns the GRC programme, risk register, control framework, and regulatory compliance.',
      costCenter: 'CC-GRC-001',
      headUserId: adminId,
      children: [
        {
          code: 'GRC-RISK',
          name: 'Risk Management',
          description: 'Manages the enterprise risk register, risk assessments, and risk treatment plans.',
          costCenter: 'CC-GRC-002',
          headUserId: riskMgrId,
        },
        {
          code: 'GRC-AUDIT',
          name: 'Internal Audit',
          description: 'Plans and executes internal audits, control testing, and audit findings management.',
          costCenter: 'CC-GRC-003',
          headUserId: auditorId,
        },
        {
          code: 'GRC-COMPLIANCE',
          name: 'Compliance & Regulatory Affairs',
          description: 'Monitors regulatory changes (SOC 2, ISO 27001, GDPR, HIPAA) and manages exceptions.',
          costCenter: 'CC-GRC-004',
        },
        {
          code: 'GRC-POLICY',
          name: 'Policy & Standards',
          description: 'Authors, reviews, and maintains the information security policy library.',
          costCenter: 'CC-GRC-005',
        },
      ],
    },
    {
      code: 'INFOSEC',
      name: 'Information Security',
      description: 'Responsible for the confidentiality, integrity, and availability of information assets.',
      costCenter: 'CC-SEC-001',
      children: [
        {
          code: 'INFOSEC-SOC',
          name: 'Security Operations (SOC)',
          description: 'Monitors threats, manages incidents, and operates SIEM/EDR tooling.',
          costCenter: 'CC-SEC-002',
        },
        {
          code: 'INFOSEC-ARCH',
          name: 'Security Architecture',
          description: 'Designs secure systems, reviews architecture decisions, and owns the threat model library.',
          costCenter: 'CC-SEC-003',
        },
        {
          code: 'INFOSEC-IAM',
          name: 'Identity & Access Management',
          description: 'Manages IAM tooling, access provisioning, access reviews, and privilege management.',
          costCenter: 'CC-SEC-004',
        },
        {
          code: 'INFOSEC-VULN',
          name: 'Vulnerability Management',
          description: 'Runs vulnerability scans, coordinates patching, and tracks remediation SLAs.',
          costCenter: 'CC-SEC-005',
        },
      ],
    },
    {
      code: 'LEGAL',
      name: 'Legal & Privacy',
      description: 'Handles contracts, data privacy obligations (GDPR, CCPA), and regulatory filings.',
      costCenter: 'CC-LEG-001',
      children: [
        {
          code: 'LEGAL-PRIVACY',
          name: 'Data Privacy',
          description: 'Manages DPIAs, data subject requests, privacy notices, and DPA agreements.',
          costCenter: 'CC-LEG-002',
        },
        {
          code: 'LEGAL-CONTRACT',
          name: 'Contract Management',
          description: 'Reviews and stores vendor contracts, NDAs, and customer agreements.',
          costCenter: 'CC-LEG-003',
        },
      ],
    },
    {
      code: 'IT',
      name: 'Information Technology',
      description: 'Operates infrastructure, platforms, and end-user computing services.',
      costCenter: 'CC-IT-001',
      children: [
        {
          code: 'IT-INFRA',
          name: 'Infrastructure & Cloud',
          description: 'Manages servers, cloud accounts (AWS/Azure/GCP), networking, and DR.',
          costCenter: 'CC-IT-002',
        },
        {
          code: 'IT-OPS',
          name: 'IT Operations',
          description: 'Handles service desk, endpoint management, change management, and asset inventory.',
          costCenter: 'CC-IT-003',
        },
        {
          code: 'IT-DEV',
          name: 'Software Engineering',
          description: 'Develops and maintains internal and customer-facing applications.',
          costCenter: 'CC-IT-004',
        },
        {
          code: 'IT-DATA',
          name: 'Data & Analytics',
          description: 'Owns the data warehouse, BI tooling, and data governance processes.',
          costCenter: 'CC-IT-005',
        },
      ],
    },
    {
      code: 'HR',
      name: 'Human Resources',
      description: 'Manages the employee lifecycle, onboarding/offboarding, and workforce policies.',
      costCenter: 'CC-HR-001',
      children: [
        {
          code: 'HR-TALENT',
          name: 'Talent Acquisition',
          description: 'Recruits and screens candidates; coordinates background checks.',
          costCenter: 'CC-HR-002',
        },
        {
          code: 'HR-OPS',
          name: 'HR Operations',
          description: 'Manages payroll, benefits, background vetting, and employee records.',
          costCenter: 'CC-HR-003',
        },
        {
          code: 'HR-TRAINING',
          name: 'Learning & Development',
          description: 'Delivers security awareness training, compliance training, and onboarding programmes.',
          costCenter: 'CC-HR-004',
        },
      ],
    },
    {
      code: 'FINANCE',
      name: 'Finance & Accounting',
      description: 'Manages financial reporting, budgeting, procurement, and financial controls.',
      costCenter: 'CC-FIN-001',
      children: [
        {
          code: 'FINANCE-PROC',
          name: 'Procurement',
          description: 'Manages vendor onboarding, purchase orders, and third-party spend.',
          costCenter: 'CC-FIN-002',
        },
        {
          code: 'FINANCE-CTRL',
          name: 'Financial Controls',
          description: 'Owns SOX controls, financial statement review, and fraud prevention.',
          costCenter: 'CC-FIN-003',
        },
      ],
    },
    {
      code: 'EXEC',
      name: 'Executive Leadership',
      description: 'C-suite and board-level stakeholders who own risk appetite and strategic direction.',
      costCenter: 'CC-EXEC-001',
      children: [
        {
          code: 'EXEC-BOD',
          name: 'Board & Audit Committee',
          description: 'Board members and audit committee members who receive GRC reporting.',
          costCenter: 'CC-EXEC-002',
        },
      ],
    },
    {
      code: 'TPRM',
      name: 'Third-Party Risk Management',
      description: 'Manages vendor risk assessments, due diligence, and ongoing third-party monitoring.',
      costCenter: 'CC-TPRM-001',
    },
    {
      code: 'BCP',
      name: 'Business Continuity & Resilience',
      description: 'Owns BCP/DR plans, crisis management, and resilience testing programmes.',
      costCenter: 'CC-BCP-001',
    },
    {
      code: 'PHYS-SEC',
      name: 'Physical Security',
      description: 'Controls facility access, CCTV, visitor management, and clean-desk enforcement.',
      costCenter: 'CC-PHYS-001',
    },
  ];

  let created = 0;
  let skipped = 0;

  for (const def of deptDefs) {
    // Upsert the parent
    const existing = await prisma.department.findUnique({
      where: { tenant_id_code: { tenant_id: tenant.id, code: def.code } },
    });

    let parent: { id: string };
    if (existing) {
      parent = existing;
      skipped++;
    } else {
      parent = await prisma.department.create({
        data: {
          tenant_id:    tenant.id,
          name:         def.name,
          code:         def.code,
          description:  def.description,
          cost_center:  def.costCenter,
          head_user_id: def.headUserId ?? null,
          is_active:    true,
        },
      });
      created++;
    }

    // Upsert children
    for (const child of def.children ?? []) {
      const existingChild = await prisma.department.findUnique({
        where: { tenant_id_code: { tenant_id: tenant.id, code: child.code } },
      });
      if (existingChild) {
        skipped++;
        continue;
      }
      await prisma.department.create({
        data: {
          tenant_id:    tenant.id,
          parent_id:    parent.id,
          name:         child.name,
          code:         child.code,
          description:  child.description,
          cost_center:  child.costCenter,
          head_user_id: child.headUserId ?? null,
          is_active:    true,
        },
      });
      created++;
    }
  }

  console.log(`  ✓ ${created} departments created, ${skipped} already existed`);
}

async function main() {
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║   Secureline GRC Platform — Database Seed Script     ║');
  console.log('╚══════════════════════════════════════════════════════╝');
  console.log(`  Environment: ${process.env.NODE_ENV ?? 'development'}`);
  console.log(`  Database:    ${(process.env.DATABASE_URL ?? '').replace(/:\/\/.*@/, '://***@')}`);

  // Step 1: Roles
  const roles = await seedRoles();

  // Step 2: Frameworks
  const { iso27001, soc2, nistCsf, cisV8, requirements } = await seedFrameworks();

  // Step 3: Tenant & Business Units
  const { tenant, businessUnits } = await seedTenant();

  // Step 3.5: Tenant ↔ Framework adoption (required for dashboard
  // frameworkReadiness — see seedTenantFrameworks() rationale above).
  await seedTenantFrameworks(tenant);

  // Step 4: Users
  const users = await seedUsers(tenant, roles, businessUnits);

  // Step 5: Controls
  const controls = await seedControls(tenant, users);

  // Step 6: Requirement Mappings
  await seedRequirementMappings(tenant, controls, requirements, users);

  // Step 7: Risks
  const risks = await seedRisks(tenant, users, businessUnits);

  // Step 8: Risk-Control Links
  await seedRiskControlLinks(tenant, risks, controls);

  // Step 9: Audit
  await seedAudit(tenant, users, controls, { soc2 }, businessUnits);

  // Step 10: Evidence
  await seedEvidence(tenant, users, controls);

  // Step 11: Assets (all 12 asset types + control/risk links)
  await seedAssets(tenant, users, businessUnits, controls, risks);

  // Step 12: Exceptions
  await seedExceptions(tenant, users, controls);

  // Step 13: Vendors
  await seedVendors(tenant, users);

  // Step 14: Integrations (cloud connectors)
  await seedIntegrations(tenant, users);

  // Step 15: Activity Log
  await seedActivityLog(tenant, users, controls, risks);

  // Step 16: Templates (policies, RFIs, test procedures, questionnaire, emails)
  await seedTemplates(tenant, users);

  // Step 17: Workflows
  await seedWorkflows(tenant, users);

  // Step 18: Control Testing (plans, executions, evidence, findings, review logs)
  await seedControlTesting(tenant, users, controls);

  // Step 19: IAM Departments
  await seedDepartments(tenant, users);

  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║   Seed completed successfully!                        ║');
  console.log('╠══════════════════════════════════════════════════════╣');
  console.log('║  Demo Login Credentials                               ║');
  console.log('║  ─────────────────────────────────────────────────── ║');
  console.log(`║  superadmin@acme-corp.com  ${DEFAULT_SEED_PASSWORD}  SUPER_ADMIN ║`);
  console.log(`║  admin@acme-corp.com       ${DEFAULT_SEED_PASSWORD}  GRC_ADMIN  ║`);
  console.log(`║  auditor@acme-corp.com     ${DEFAULT_SEED_PASSWORD}  AUDITOR    ║`);
  console.log(`║  controlowner@acme-corp.com ${DEFAULT_SEED_PASSWORD} CTRL_OWNER ║`);
  console.log(`║  riskmanager@acme-corp.com ${DEFAULT_SEED_PASSWORD}  GRC_ADMIN  ║`);
  console.log(`║  executive@acme-corp.com   ${DEFAULT_SEED_PASSWORD}  EXEC_VIEW  ║`);
  console.log('╚══════════════════════════════════════════════════════╝\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// 18. CONTROL TESTING (plans, executions, evidence, findings, review logs)
// ─────────────────────────────────────────────────────────────────────────────

async function seedControlTesting(
  tenant: { id: string },
  users: Record<string, { id: string }>,
  controls: Record<string, { id: string }>,
) {
  console.log('\n→ Seeding control testing…');

  const adminId        = users['admin@acme-corp.com'].id;
  const controlOwnerId = users['controlowner@acme-corp.com'].id;
  const auditorId      = users['auditor@acme-corp.com'].id;
  const riskMgrId      = users['riskmanager@acme-corp.com'].id;

  // ── Test Plans ────────────────────────────────────────────────────────────

  const plansData = [
    {
      plan_code: 'TCP-0001',
      name: 'MFA Enforcement — Design Effectiveness Test',
      description: 'Validates that MFA is correctly designed and configured across all production systems per AC-001.',
      control_id: controls['AC-001'].id,
      plan_type: 'DESIGN_EFFECTIVENESS',
      frequency: 'QUARTERLY',
      status: 'ACTIVE',
      objective: 'Confirm MFA is enforced for all privileged and non-privileged accounts accessing production systems.',
      scope: 'All production SaaS applications and AWS console access managed via Okta.',
      preconditions: 'Okta admin access required. List of in-scope applications must be current.',
      expected_result: 'All sampled accounts show MFA enrollment and enforcement is active.',
      pass_criteria: '100% of sampled users have MFA enrolled and no MFA-bypass policies exist.',
      fail_criteria: 'Any user without MFA, or any bypass policy found.',
      acceptance_threshold: 100,
      sampling_method: 'RANDOM',
      population_size: 150,
      sample_size: 25,
      tester_id: controlOwnerId,
      reviewer_id: auditorId,
      approver_id: adminId,
      planned_start: new Date('2026-04-01'),
      planned_end: new Date('2026-04-15'),
      sla_days: 14,
      metadata: { department: 'IT Security', businessUnit: 'Corporate IT', tags: ['mfa', 'access-control', 'quarterly'] },
    },
    {
      plan_code: 'TCP-0002',
      name: 'Access Review Process — Operational Effectiveness Test',
      description: 'Tests the operating effectiveness of the quarterly access review process for production systems.',
      control_id: controls['AC-003'].id,
      plan_type: 'OPERATIONAL_EFFECTIVENESS',
      frequency: 'QUARTERLY',
      status: 'ACTIVE',
      objective: 'Verify the access review process operates as documented and removes inappropriate access within SLA.',
      scope: 'Q1 2026 access review cycle for all production systems.',
      preconditions: 'Q1 access review must be complete. Provisioning logs must be available.',
      expected_result: 'All identified access removals were completed within the 5-business-day SLA.',
      pass_criteria: '≥95% of required deprovisioning actions completed within SLA.',
      fail_criteria: '<95% completion within SLA, or evidence of ghost accounts remaining active.',
      acceptance_threshold: 95,
      sampling_method: 'STATISTICAL',
      population_size: 312,
      sample_size: 40,
      tester_id: auditorId,
      reviewer_id: adminId,
      approver_id: riskMgrId,
      planned_start: new Date('2026-04-10'),
      planned_end: new Date('2026-04-30'),
      sla_days: 20,
      metadata: { department: 'IT Security', businessUnit: 'Corporate IT', tags: ['access-review', 'iam', 'quarterly'] },
    },
    {
      plan_code: 'TCP-0003',
      name: 'Vulnerability Scanning — Continuous Monitoring Test',
      description: 'Validates that the vulnerability scanning tool runs on schedule and findings are triaged within SLA.',
      control_id: controls['VM-001'].id,
      plan_type: 'CONTINUOUS_MONITORING',
      frequency: 'MONTHLY',
      status: 'ACTIVE',
      objective: 'Ensure vulnerability scans complete successfully and findings are triaged within defined SLAs.',
      scope: 'All production hosts in scope for PCI DSS (42 systems).',
      preconditions: 'Scan history export from vulnerability management tool required.',
      expected_result: 'Monthly scan completion rate ≥99%, CRITICAL findings addressed within 7 days.',
      pass_criteria: 'All 3 most recent months show >99% scan coverage and no overdue CRITICAL findings.',
      fail_criteria: 'Any scan coverage <99% or any CRITICAL finding open beyond SLA.',
      acceptance_threshold: 99,
      sampling_method: 'FULL_POPULATION',
      population_size: 42,
      sample_size: 42,
      tester_id: controlOwnerId,
      reviewer_id: auditorId,
      approver_id: adminId,
      planned_start: new Date('2026-05-01'),
      planned_end: new Date('2026-05-15'),
      sla_days: 14,
      metadata: { department: 'IT Security', businessUnit: 'Engineering', tags: ['vuln-scan', 'pci', 'monthly'] },
    },
    {
      plan_code: 'TCP-0004',
      name: 'Backup and Recovery — Re-performance Test',
      description: 'Re-performs a backup restoration to validate the DR control is operating effectively.',
      control_id: controls['DR-001'].id,
      plan_type: 'RE_PERFORMANCE',
      frequency: 'SEMI_ANNUAL',
      status: 'ACTIVE',
      objective: 'Demonstrate that production database backups can be restored within RTO/RPO objectives.',
      scope: 'Primary PostgreSQL production cluster. RTO: 4 hours, RPO: 1 hour.',
      preconditions: 'Dedicated DR test environment must be provisioned. DBA must be available.',
      expected_result: 'Successful restoration of latest backup within RTO. Data loss < 1 hour (RPO).',
      pass_criteria: 'Restoration completed in <4 hours with data complete to within 1 hour of snapshot time.',
      fail_criteria: 'Restoration exceeds RTO, data loss exceeds RPO, or restoration fails entirely.',
      acceptance_threshold: 100,
      sampling_method: 'FULL_POPULATION',
      population_size: 1,
      sample_size: 1,
      tester_id: adminId,
      reviewer_id: auditorId,
      approver_id: riskMgrId,
      planned_start: new Date('2026-06-01'),
      planned_end: new Date('2026-06-10'),
      sla_days: 10,
      metadata: { department: 'Engineering', businessUnit: 'Engineering', tags: ['backup', 'disaster-recovery', 'semi-annual'] },
    },
    {
      plan_code: 'TCP-0005',
      name: 'Patch Management SLA Compliance — Observation Test',
      description: 'Observes and validates that security patches are applied within defined SLA windows.',
      control_id: controls['VM-002'].id,
      plan_type: 'OBSERVATION',
      frequency: 'QUARTERLY',
      status: 'DRAFT',
      objective: 'Confirm patch management process meets SLA: CRITICAL patches within 48h, HIGH within 14 days.',
      scope: 'Q2 2026 patch cycle for all production and staging systems.',
      preconditions: 'Patch management dashboard access. System owner contact list.',
      expected_result: 'All CRITICAL patches applied within 48h, all HIGH patches within 14 days.',
      pass_criteria: '100% of CRITICAL and ≥95% of HIGH patches within SLA.',
      fail_criteria: 'Any CRITICAL patch beyond 48h, or >5% of HIGH patches beyond 14 days.',
      acceptance_threshold: 95,
      sampling_method: 'RISK_BASED',
      population_size: 200,
      sample_size: 30,
      tester_id: auditorId,
      reviewer_id: riskMgrId,
      approver_id: adminId,
      planned_start: new Date('2026-07-01'),
      planned_end: new Date('2026-07-20'),
      sla_days: 20,
      metadata: { department: 'IT Security', businessUnit: 'Corporate IT', tags: ['patching', 'sla', 'quarterly'] },
    },
  ];

  const planMap: Record<string, { id: string }> = {};
  for (const pd of plansData) {
    const existing = await prisma.controlTestPlan.findFirst({
      where: { tenant_id: tenant.id, plan_code: pd.plan_code },
    });
    const plan = existing ?? await prisma.controlTestPlan.create({
      data: {
        tenant_id: tenant.id,
        plan_code: pd.plan_code,
        name: pd.name,
        description: pd.description,
        control_id: pd.control_id,
        plan_type: pd.plan_type,
        frequency: pd.frequency,
        status: pd.status,
        objective: pd.objective,
        scope: pd.scope,
        preconditions: pd.preconditions,
        expected_result: pd.expected_result,
        pass_criteria: pd.pass_criteria,
        fail_criteria: pd.fail_criteria,
        acceptance_threshold: pd.acceptance_threshold,
        sampling_method: pd.sampling_method,
        population_size: pd.population_size,
        sample_size: pd.sample_size,
        tester_id: pd.tester_id,
        reviewer_id: pd.reviewer_id,
        approver_id: pd.approver_id,
        planned_start: pd.planned_start,
        planned_end: pd.planned_end,
        sla_days: pd.sla_days,
        metadata: pd.metadata,
        created_by: adminId,
        updated_by: adminId,
      },
    });
    planMap[pd.plan_code] = { id: plan.id };
  }

  // ── Test Executions ───────────────────────────────────────────────────────

  const executionsData = [
    // TCE-0001: CLOSED / PASS (from TCP-0001)
    {
      execution_code: 'TCE-0001',
      plan_id: planMap['TCP-0001'].id,
      control_id: controls['AC-001'].id,
      plan_type: 'DESIGN_EFFECTIVENESS',
      status: 'CLOSED',
      result: 'PASS',
      observation: 'Reviewed 25 randomly selected user accounts. All 25 had MFA enrolled in Okta. No MFA bypass policies found. Confirmed push notification enforcement for privileged accounts.',
      root_cause: null,
      recommendations: 'Consider enabling phishing-resistant MFA (FIDO2/passkey) for all privileged accounts in the next review cycle.',
      design_effectiveness: 'FULLY_EFFECTIVE',
      operational_effectiveness: 'FULLY_EFFECTIVE',
      overall_score: 'EXCELLENT',
      effectiveness_pct: 95,
      tester_id: controlOwnerId,
      reviewer_id: auditorId,
      approver_id: adminId,
      sampling_method: 'RANDOM',
      population_size: 150,
      sample_size: 25,
      planned_start: new Date('2026-04-01'),
      planned_end: new Date('2026-04-15'),
      actual_start: new Date('2026-04-02'),
      actual_end: new Date('2026-04-12'),
      submitted_at: new Date('2026-04-12T09:00:00Z'),
      reviewed_at: new Date('2026-04-13T14:00:00Z'),
      approved_at: new Date('2026-04-14T10:00:00Z'),
      metadata: { department: 'IT Security', tags: ['mfa', 'q2-2026'] },
    },
    // TCE-0002: CLOSED / FAIL (from TCP-0002) — triggers finding auto-creation
    {
      execution_code: 'TCE-0002',
      plan_id: planMap['TCP-0002'].id,
      control_id: controls['AC-003'].id,
      plan_type: 'OPERATIONAL_EFFECTIVENESS',
      status: 'CLOSED',
      result: 'FAIL',
      observation: 'Tested 40 access review actions from the Q1 2026 cycle. Found 6 accounts that remained active for 8–12 business days after the review identified them for removal. Only 85% of removals met the 5-day SLA.',
      root_cause: 'The deprovisioning workflow relies on a manual ticket to the IT Help Desk. Tickets were lost in the backlog during an unusually high-volume period in Q1.',
      recommendations: '1. Automate deprovisioning via Okta SCIM rather than manual Help Desk tickets. 2. Add a daily SLA breach alert to the IT Help Desk dashboard.',
      design_effectiveness: 'PARTIALLY_EFFECTIVE',
      operational_effectiveness: 'INEFFECTIVE',
      overall_score: 'POOR',
      effectiveness_pct: 45,
      tester_id: auditorId,
      reviewer_id: adminId,
      approver_id: riskMgrId,
      sampling_method: 'STATISTICAL',
      population_size: 312,
      sample_size: 40,
      planned_start: new Date('2026-04-10'),
      planned_end: new Date('2026-04-30'),
      actual_start: new Date('2026-04-11'),
      actual_end: new Date('2026-04-25'),
      submitted_at: new Date('2026-04-25T16:00:00Z'),
      reviewed_at: new Date('2026-04-27T11:00:00Z'),
      approved_at: new Date('2026-04-28T09:00:00Z'),
      metadata: { department: 'IT Security', tags: ['access-review', 'q2-2026'] },
    },
    // TCE-0003: PENDING_REVIEW (from TCP-0003)
    {
      execution_code: 'TCE-0003',
      plan_id: planMap['TCP-0003'].id,
      control_id: controls['VM-001'].id,
      plan_type: 'CONTINUOUS_MONITORING',
      status: 'PENDING_REVIEW',
      result: 'PASS',
      observation: 'Reviewed scan logs for March, April, and May 2026. All three months showed 100% scan coverage. No CRITICAL findings exceeded the 7-day SLA. Two HIGH findings from April were remediated within 12 days (vs 14-day SLA).',
      root_cause: null,
      recommendations: null,
      design_effectiveness: 'FULLY_EFFECTIVE',
      operational_effectiveness: 'FULLY_EFFECTIVE',
      overall_score: 'EXCELLENT',
      effectiveness_pct: 92,
      tester_id: controlOwnerId,
      reviewer_id: auditorId,
      approver_id: adminId,
      sampling_method: 'FULL_POPULATION',
      population_size: 42,
      sample_size: 42,
      planned_start: new Date('2026-05-01'),
      planned_end: new Date('2026-05-15'),
      actual_start: new Date('2026-05-02'),
      actual_end: new Date('2026-05-14'),
      submitted_at: new Date('2026-05-14T15:30:00Z'),
      reviewed_at: null,
      approved_at: null,
      metadata: { department: 'IT Security', tags: ['vuln-scan', 'may-2026'] },
    },
    // TCE-0004: IN_PROGRESS (from TCP-0004)
    {
      execution_code: 'TCE-0004',
      plan_id: planMap['TCP-0004'].id,
      control_id: controls['DR-001'].id,
      plan_type: 'RE_PERFORMANCE',
      status: 'IN_PROGRESS',
      result: null,
      observation: null,
      root_cause: null,
      recommendations: null,
      design_effectiveness: null,
      operational_effectiveness: null,
      overall_score: null,
      effectiveness_pct: null,
      tester_id: adminId,
      reviewer_id: auditorId,
      approver_id: riskMgrId,
      sampling_method: 'FULL_POPULATION',
      population_size: 1,
      sample_size: 1,
      planned_start: new Date('2026-06-01'),
      planned_end: new Date('2026-06-10'),
      actual_start: new Date('2026-06-02'),
      actual_end: null,
      submitted_at: null,
      reviewed_at: null,
      approved_at: null,
      metadata: { department: 'Engineering', tags: ['backup-restore', 'dr-test'] },
    },
    // TCE-0005: APPROVED / PARTIALLY_EFFECTIVE (retest of TCE-0002)
    {
      execution_code: 'TCE-0005',
      plan_id: planMap['TCP-0002'].id,
      control_id: controls['AC-003'].id,
      plan_type: 'OPERATIONAL_EFFECTIVENESS',
      status: 'APPROVED',
      result: 'PARTIALLY_EFFECTIVE',
      observation: 'Retest of access review deprovisioning SLA. Of 30 sampled actions, 28 (93%) were completed within the 5-day SLA — improved from 85% in TCE-0002. Two accounts still exceeded SLA by 1 and 2 days respectively. SCIM automation partially deployed.',
      root_cause: 'Okta SCIM automation now covers 90% of applications but 3 legacy apps still require manual tickets. The two SLA breaches were from these legacy apps.',
      recommendations: 'Complete SCIM integration for remaining 3 legacy applications by Q3 2026. Add automated SLA escalation alerts.',
      design_effectiveness: 'LARGELY_EFFECTIVE',
      operational_effectiveness: 'PARTIALLY_EFFECTIVE',
      overall_score: 'FAIR',
      effectiveness_pct: 70,
      tester_id: auditorId,
      reviewer_id: adminId,
      approver_id: riskMgrId,
      sampling_method: 'STATISTICAL',
      population_size: 290,
      sample_size: 30,
      is_retest: true,
      retest_reason: 'TCE-0002 failed with 85% SLA compliance. Remediation (partial SCIM automation) completed. Retest to verify improvement.',
      planned_start: new Date('2026-05-20'),
      planned_end: new Date('2026-06-05'),
      actual_start: new Date('2026-05-21'),
      actual_end: new Date('2026-06-03'),
      submitted_at: new Date('2026-06-03T10:00:00Z'),
      reviewed_at: new Date('2026-06-05T14:00:00Z'),
      approved_at: new Date('2026-06-06T09:00:00Z'),
      metadata: { department: 'IT Security', tags: ['access-review', 'retest', 'q2-2026'] },
    },
    // TCE-0006: PLANNED (from TCP-0001 — next quarter)
    {
      execution_code: 'TCE-0006',
      plan_id: planMap['TCP-0001'].id,
      control_id: controls['AC-001'].id,
      plan_type: 'DESIGN_EFFECTIVENESS',
      status: 'PLANNED',
      result: null,
      observation: null,
      root_cause: null,
      recommendations: null,
      design_effectiveness: null,
      operational_effectiveness: null,
      overall_score: null,
      effectiveness_pct: null,
      tester_id: controlOwnerId,
      reviewer_id: auditorId,
      approver_id: adminId,
      sampling_method: 'RANDOM',
      population_size: 160,
      sample_size: 25,
      planned_start: new Date('2026-07-01'),
      planned_end: new Date('2026-07-15'),
      actual_start: null,
      actual_end: null,
      submitted_at: null,
      reviewed_at: null,
      approved_at: null,
      metadata: { department: 'IT Security', tags: ['mfa', 'q3-2026'] },
    },
  ];

  const execMap: Record<string, { id: string }> = {};
  for (const ed of executionsData) {
    const existing = await prisma.controlTestExecution.findFirst({
      where: { tenant_id: tenant.id, execution_code: ed.execution_code },
    });
    const exec = existing ?? await prisma.controlTestExecution.create({
      data: {
        tenant_id: tenant.id,
        execution_code: ed.execution_code,
        plan_id: ed.plan_id ?? null,
        control_id: ed.control_id,
        plan_type: ed.plan_type,
        status: ed.status,
        result: ed.result ?? null,
        observation: ed.observation ?? null,
        root_cause: ed.root_cause ?? null,
        recommendations: ed.recommendations ?? null,
        design_effectiveness: ed.design_effectiveness ?? null,
        operational_effectiveness: ed.operational_effectiveness ?? null,
        overall_score: ed.overall_score ?? null,
        effectiveness_pct: ed.effectiveness_pct ?? null,
        tester_id: ed.tester_id,
        reviewer_id: ed.reviewer_id,
        approver_id: ed.approver_id,
        sampling_method: ed.sampling_method ?? null,
        population_size: ed.population_size ?? null,
        sample_size: ed.sample_size ?? null,
        is_retest: (ed as { is_retest?: boolean }).is_retest ?? false,
        retest_reason: (ed as { retest_reason?: string }).retest_reason ?? null,
        planned_start: ed.planned_start ?? null,
        planned_end: ed.planned_end ?? null,
        actual_start: ed.actual_start ?? null,
        actual_end: ed.actual_end ?? null,
        submitted_at: ed.submitted_at ?? null,
        reviewed_at: ed.reviewed_at ?? null,
        approved_at: ed.approved_at ?? null,
        metadata: ed.metadata,
        created_by: adminId,
        updated_by: adminId,
      },
    });
    execMap[ed.execution_code] = { id: exec.id };
  }

  // Link TCE-0005 as a retest of TCE-0002
  await prisma.controlTestExecution.update({
    where: { id: execMap['TCE-0005'].id },
    data: { original_execution_id: execMap['TCE-0002'].id },
  });

  // ── Test Evidence ─────────────────────────────────────────────────────────

  const evidenceData = [
    {
      execution_code: 'TCE-0001',
      file_name: 'Okta-MFA-Policy-Screenshot-Apr2026.png',
      file_type: 'image/png',
      file_size_bytes: 312450,
      storage_key: 'control-testing/TCE-0001/okta-mfa-policy-screenshot-apr2026.png',
      evidence_type: 'SCREENSHOT',
      description: 'Screenshot of Okta MFA policy configuration showing push notification enforcement.',
      uploaded_by_id: controlOwnerId,
    },
    {
      execution_code: 'TCE-0001',
      file_name: 'MFA-Sample-User-Report-25-Users.xlsx',
      file_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      file_size_bytes: 52480,
      storage_key: 'control-testing/TCE-0001/mfa-sample-user-report-25-users.xlsx',
      evidence_type: 'REPORT',
      description: 'Export from Okta showing MFA enrollment status for 25 sampled users.',
      uploaded_by_id: controlOwnerId,
    },
    {
      execution_code: 'TCE-0002',
      file_name: 'Q1-Access-Review-Deprovisioning-Log.csv',
      file_type: 'text/csv',
      file_size_bytes: 89600,
      storage_key: 'control-testing/TCE-0002/q1-access-review-deprovisioning-log.csv',
      evidence_type: 'SYSTEM_LOG',
      description: 'Help Desk ticket log for Q1 deprovisioning actions. Shows ticket creation dates vs. completion dates.',
      uploaded_by_id: auditorId,
    },
    {
      execution_code: 'TCE-0002',
      file_name: 'SLA-Breach-Analysis-Q1-2026.pdf',
      file_type: 'application/pdf',
      file_size_bytes: 245760,
      storage_key: 'control-testing/TCE-0002/sla-breach-analysis-q1-2026.pdf',
      evidence_type: 'REPORT',
      description: 'Analysis document showing 6 accounts that breached the 5-day deprovisioning SLA.',
      uploaded_by_id: auditorId,
    },
    {
      execution_code: 'TCE-0003',
      file_name: 'VulnScan-Coverage-Mar-May-2026.pdf',
      file_type: 'application/pdf',
      file_size_bytes: 189440,
      storage_key: 'control-testing/TCE-0003/vulnscan-coverage-mar-may-2026.pdf',
      evidence_type: 'REPORT',
      description: 'Vulnerability scanner coverage report for March, April, and May 2026.',
      uploaded_by_id: controlOwnerId,
    },
    {
      execution_code: 'TCE-0005',
      file_name: 'Retest-SCIM-Integration-Evidence.pdf',
      file_type: 'application/pdf',
      file_size_bytes: 198400,
      storage_key: 'control-testing/TCE-0005/retest-scim-integration-evidence.pdf',
      evidence_type: 'DOCUMENT',
      description: 'Evidence of SCIM integration deployment covering 90% of applications.',
      uploaded_by_id: auditorId,
    },
  ];

  for (const ev of evidenceData) {
    const execId = execMap[ev.execution_code]?.id;
    if (!execId) continue;
    const existing = await prisma.controlTestEvidence.findFirst({
      where: { execution_id: execId, file_name: ev.file_name },
    });
    if (!existing) {
      await prisma.controlTestEvidence.create({
        data: {
          tenant_id: tenant.id,
          execution_id: execId,
          file_name: ev.file_name,
          file_type: ev.file_type,
          file_size_bytes: ev.file_size_bytes,
          storage_key: ev.storage_key,
          evidence_type: ev.evidence_type,
          description: ev.description,
          uploaded_by_id: ev.uploaded_by_id,
        },
      });
    }
  }

  // ── Test Findings (for FAIL/PARTIALLY_EFFECTIVE executions) ───────────────

  const findingsData = [
    {
      execution_code: 'TCE-0002',
      title: 'Access Deprovisioning SLA Breach — 6 Accounts (Q1 2026)',
      description: '6 of 40 sampled accounts (15%) remained active for 8–12 business days after the quarterly access review identified them for removal, exceeding the 5-day SLA.',
      severity: 'HIGH' as const,
      status: 'OPEN' as const,
      root_cause: 'The deprovisioning workflow relies on manual Help Desk tickets. Tickets were deprioritised during a high-volume period, causing SLA breaches.',
      recommendation: 'Automate deprovisioning via Okta SCIM integration to eliminate manual ticket dependency.',
      owner_id: controlOwnerId,
      due_date: new Date('2026-07-31'),
    },
    {
      execution_code: 'TCE-0005',
      title: 'Residual SLA Gaps — 3 Legacy Applications Without SCIM',
      description: '2 of 30 retest samples (7%) still breached the 5-day SLA, both from 3 legacy applications not yet covered by SCIM automation.',
      severity: 'MEDIUM' as const,
      status: 'IN_REMEDIATION' as const,
      root_cause: '3 legacy applications cannot be integrated with Okta SCIM due to API limitations. Manual deprovisioning is still required for these systems.',
      recommendation: 'Migrate the 3 legacy applications to SCIM-compatible alternatives or implement a dedicated SLA alerting mechanism for manual deprovisioning tasks.',
      owner_id: controlOwnerId,
      due_date: new Date('2026-09-30'),
    },
  ];

  for (const fd of findingsData) {
    const execId = execMap[fd.execution_code]?.id;
    const execRecord = executionsData.find(e => e.execution_code === fd.execution_code);
    if (!execId || !execRecord) continue;
    const existing = await prisma.controlTestFinding.findFirst({
      where: { execution_id: execId, title: fd.title },
    });
    if (!existing) {
      await prisma.controlTestFinding.create({
        data: {
          tenant_id: tenant.id,
          execution_id: execId,
          control_id: execRecord.control_id,
          title: fd.title,
          description: fd.description,
          severity: fd.severity,
          status: fd.status,
          root_cause: fd.root_cause,
          recommendation: fd.recommendation,
          owner_id: fd.owner_id,
          due_date: fd.due_date,
        },
      });
    }
  }

  // ── Review Logs (immutable audit trail) ──────────────────────────────────

  const logsData: Array<{
    execution_code: string;
    action: string;
    actor_id: string;
    comments: string | null;
    previous_status: string | null;
    new_status: string | null;
    created_at: Date;
  }> = [
    // TCE-0001 lifecycle
    { execution_code: 'TCE-0001', action: 'CREATED',   actor_id: adminId,        comments: null,                                        previous_status: null,            new_status: 'PLANNED',        created_at: new Date('2026-04-01T08:00:00Z') },
    { execution_code: 'TCE-0001', action: 'STARTED',   actor_id: controlOwnerId, comments: 'Starting Q2 MFA effectiveness test.',         previous_status: 'PLANNED',       new_status: 'IN_PROGRESS',    created_at: new Date('2026-04-02T09:15:00Z') },
    { execution_code: 'TCE-0001', action: 'SUBMITTED',  actor_id: controlOwnerId, comments: 'All 25 samples reviewed. Control is passing.', previous_status: 'IN_PROGRESS',   new_status: 'PENDING_REVIEW', created_at: new Date('2026-04-12T09:00:00Z') },
    { execution_code: 'TCE-0001', action: 'APPROVED',  actor_id: auditorId,      comments: 'Results consistent with prior period. PASS confirmed.', previous_status: 'PENDING_REVIEW', new_status: 'APPROVED', created_at: new Date('2026-04-13T14:00:00Z') },
    { execution_code: 'TCE-0001', action: 'CLOSED',    actor_id: adminId,        comments: null,                                        previous_status: 'APPROVED',      new_status: 'CLOSED',         created_at: new Date('2026-04-14T10:00:00Z') },
    // TCE-0002 lifecycle
    { execution_code: 'TCE-0002', action: 'CREATED',   actor_id: adminId,        comments: null,                                        previous_status: null,            new_status: 'PLANNED',        created_at: new Date('2026-04-10T08:00:00Z') },
    { execution_code: 'TCE-0002', action: 'STARTED',   actor_id: auditorId,      comments: 'Starting Q1 access review deprovisioning test.', previous_status: 'PLANNED',    new_status: 'IN_PROGRESS',    created_at: new Date('2026-04-11T10:00:00Z') },
    { execution_code: 'TCE-0002', action: 'SUBMITTED',  actor_id: auditorId,      comments: 'Found SLA breaches. Recommend SCIM automation.', previous_status: 'IN_PROGRESS', new_status: 'PENDING_REVIEW', created_at: new Date('2026-04-25T16:00:00Z') },
    { execution_code: 'TCE-0002', action: 'APPROVED',  actor_id: adminId,        comments: 'Confirmed FAIL. Finding raised. Remediation plan required.', previous_status: 'PENDING_REVIEW', new_status: 'APPROVED', created_at: new Date('2026-04-27T11:00:00Z') },
    { execution_code: 'TCE-0002', action: 'CLOSED',    actor_id: riskMgrId,      comments: 'Closed. Retest scheduled after SCIM partial deployment.', previous_status: 'APPROVED', new_status: 'CLOSED', created_at: new Date('2026-04-28T09:00:00Z') },
    // TCE-0003 lifecycle
    { execution_code: 'TCE-0003', action: 'CREATED',   actor_id: adminId,        comments: null,                                        previous_status: null,            new_status: 'PLANNED',        created_at: new Date('2026-05-01T08:00:00Z') },
    { execution_code: 'TCE-0003', action: 'STARTED',   actor_id: controlOwnerId, comments: null,                                        previous_status: 'PLANNED',       new_status: 'IN_PROGRESS',    created_at: new Date('2026-05-02T09:00:00Z') },
    { execution_code: 'TCE-0003', action: 'SUBMITTED',  actor_id: controlOwnerId, comments: 'All 3 months pass 100% scan coverage. No CRITICAL overdue.',  previous_status: 'IN_PROGRESS', new_status: 'PENDING_REVIEW', created_at: new Date('2026-05-14T15:30:00Z') },
  ];

  for (const log of logsData) {
    const execId = execMap[log.execution_code]?.id;
    if (!execId) continue;
    const existing = await prisma.controlTestReviewLog.findFirst({
      where: { execution_id: execId, action: log.action, created_at: log.created_at },
    });
    if (!existing) {
      await prisma.controlTestReviewLog.create({
        data: {
          tenant_id: tenant.id,
          execution_id: execId,
          action: log.action,
          actor_id: log.actor_id,
          comments: log.comments,
          previous_status: log.previous_status,
          new_status: log.new_status,
          created_at: log.created_at,
        },
      });
    }
  }

  console.log(
    `  ✓ Control testing seeded: ${plansData.length} plans, ${executionsData.length} executions, ` +
    `${evidenceData.length} evidence items, ${findingsData.length} findings, ${logsData.length} review log entries`,
  );
}

main()
  .catch((err) => {
    console.error('\n[SEED ERROR]', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
