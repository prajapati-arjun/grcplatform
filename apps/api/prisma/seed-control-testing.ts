/**
 * Standalone seed for the Control Testing module.
 * Run: ts-node --project tsconfig.json -r tsconfig-paths/register prisma/seed-control-testing.ts
 *
 * Idempotent — skips records that already exist.
 * Looks up tenant/users/controls from the live DB by their known identifiers.
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

async function main() {
  console.log('\n═══ Control Testing Seed ═══\n');

  // ── Resolve existing IDs ──────────────────────────────────────

  const tenant = await prisma.tenant.findFirst({
    where: { slug: 'acme-corp' },
    select: { id: true },
  });
  if (!tenant) {
    throw new Error('Tenant "acme-corp" not found. Run the main seed first.');
  }

  const userRows = await prisma.user.findMany({
    where: {
      email: {
        in: [
          'admin@acme-corp.com',
          'controlowner@acme-corp.com',
          'auditor@acme-corp.com',
          'riskmanager@acme-corp.com',
        ],
      },
    },
    select: { id: true, email: true },
  });

  const users: Record<string, string> = {};
  for (const u of userRows) users[u.email] = u.id;

  const missing = ['admin@acme-corp.com', 'controlowner@acme-corp.com', 'auditor@acme-corp.com', 'riskmanager@acme-corp.com']
    .filter((e) => !users[e]);
  if (missing.length) throw new Error(`Users not found: ${missing.join(', ')}. Run the main seed first.`);

  const controlRows = await prisma.control.findMany({
    where: {
      tenant_id: tenant.id,
      deleted_at: null,
      code: { in: ['AC-001', 'AC-003', 'VM-001', 'VM-002', 'DR-001'] },
    },
    select: { id: true, code: true },
  });

  const controls: Record<string, string> = {};
  for (const c of controlRows) controls[c.code] = c.id;

  console.log(`✓ Tenant: ${tenant.id}`);
  console.log(`✓ Users resolved: ${Object.keys(users).length}`);
  console.log(`✓ Controls resolved: ${Object.keys(controls).join(', ')}`);

  const adminId        = users['admin@acme-corp.com'];
  const controlOwnerId = users['controlowner@acme-corp.com'];
  const auditorId      = users['auditor@acme-corp.com'];
  const riskMgrId      = users['riskmanager@acme-corp.com'];

  // ── Test Plans ────────────────────────────────────────────────

  console.log('\n→ Seeding test plans…');

  const plansData = [
    {
      plan_code: 'TCP-0001',
      name: 'MFA Enforcement — Design Effectiveness Test',
      description: 'Validates that MFA is correctly designed and configured across all production systems per AC-001.',
      control_code: 'AC-001',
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
      control_code: 'AC-003',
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
      control_code: 'VM-001',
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
      control_code: 'DR-001',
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
      control_code: 'VM-002',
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

  const planMap: Record<string, string> = {};
  let plansCreated = 0;
  for (const pd of plansData) {
    const controlId = controls[pd.control_code];
    if (!controlId) { console.warn(`  [skip] Control ${pd.control_code} not found`); continue; }

    const existing = await prisma.controlTestPlan.findFirst({
      where: { tenant_id: tenant.id, plan_code: pd.plan_code },
      select: { id: true },
    });

    const plan = existing ?? await prisma.controlTestPlan.create({
      data: {
        tenant_id: tenant.id,
        plan_code: pd.plan_code,
        name: pd.name,
        description: pd.description,
        control_id: controlId,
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

    planMap[pd.plan_code] = plan.id;
    if (!existing) plansCreated++;
    else console.log(`  [skip] Plan ${pd.plan_code} already exists`);
  }
  console.log(`  ✓ ${plansCreated} plans created (${plansData.length - plansCreated} already existed)`);

  // ── Test Executions ───────────────────────────────────────────

  console.log('\n→ Seeding test executions…');

  const executionsData = [
    {
      execution_code: 'TCE-0001',
      plan_code: 'TCP-0001',
      control_code: 'AC-001',
      plan_type: 'DESIGN_EFFECTIVENESS',
      status: 'CLOSED',
      result: 'PASS',
      observation: 'Reviewed 25 randomly selected user accounts. All 25 had MFA enrolled in Okta. No MFA bypass policies found. Confirmed push notification enforcement for privileged accounts.',
      root_cause: null as string | null,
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
      is_retest: false,
      retest_reason: null as string | null,
      original_execution_code: null as string | null,
      planned_start: new Date('2026-04-01'),
      planned_end: new Date('2026-04-15'),
      actual_start: new Date('2026-04-02'),
      actual_end: new Date('2026-04-12'),
      submitted_at: new Date('2026-04-12T09:00:00Z'),
      reviewed_at: new Date('2026-04-13T14:00:00Z'),
      approved_at: new Date('2026-04-14T10:00:00Z'),
      metadata: { department: 'IT Security', tags: ['mfa', 'q2-2026'] },
    },
    {
      execution_code: 'TCE-0002',
      plan_code: 'TCP-0002',
      control_code: 'AC-003',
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
      is_retest: false,
      retest_reason: null as string | null,
      original_execution_code: null as string | null,
      planned_start: new Date('2026-04-10'),
      planned_end: new Date('2026-04-30'),
      actual_start: new Date('2026-04-11'),
      actual_end: new Date('2026-04-25'),
      submitted_at: new Date('2026-04-25T16:00:00Z'),
      reviewed_at: new Date('2026-04-27T11:00:00Z'),
      approved_at: new Date('2026-04-28T09:00:00Z'),
      metadata: { department: 'IT Security', tags: ['access-review', 'q2-2026'] },
    },
    {
      execution_code: 'TCE-0003',
      plan_code: 'TCP-0003',
      control_code: 'VM-001',
      plan_type: 'CONTINUOUS_MONITORING',
      status: 'PENDING_REVIEW',
      result: 'PASS',
      observation: 'Reviewed scan logs for March, April, and May 2026. All three months showed 100% scan coverage. No CRITICAL findings exceeded the 7-day SLA. Two HIGH findings from April were remediated within 12 days (vs 14-day SLA).',
      root_cause: null as string | null,
      recommendations: null as string | null,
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
      is_retest: false,
      retest_reason: null as string | null,
      original_execution_code: null as string | null,
      planned_start: new Date('2026-05-01'),
      planned_end: new Date('2026-05-15'),
      actual_start: new Date('2026-05-02'),
      actual_end: new Date('2026-05-14'),
      submitted_at: new Date('2026-05-14T15:30:00Z'),
      reviewed_at: null as Date | null,
      approved_at: null as Date | null,
      metadata: { department: 'IT Security', tags: ['vuln-scan', 'may-2026'] },
    },
    {
      execution_code: 'TCE-0004',
      plan_code: 'TCP-0004',
      control_code: 'DR-001',
      plan_type: 'RE_PERFORMANCE',
      status: 'IN_PROGRESS',
      result: null as string | null,
      observation: null as string | null,
      root_cause: null as string | null,
      recommendations: null as string | null,
      design_effectiveness: null as string | null,
      operational_effectiveness: null as string | null,
      overall_score: null as string | null,
      effectiveness_pct: null as number | null,
      tester_id: adminId,
      reviewer_id: auditorId,
      approver_id: riskMgrId,
      sampling_method: 'FULL_POPULATION',
      population_size: 1,
      sample_size: 1,
      is_retest: false,
      retest_reason: null as string | null,
      original_execution_code: null as string | null,
      planned_start: new Date('2026-06-01'),
      planned_end: new Date('2026-06-10'),
      actual_start: new Date('2026-06-02'),
      actual_end: null as Date | null,
      submitted_at: null as Date | null,
      reviewed_at: null as Date | null,
      approved_at: null as Date | null,
      metadata: { department: 'Engineering', tags: ['backup-restore', 'dr-test'] },
    },
    {
      execution_code: 'TCE-0005',
      plan_code: 'TCP-0002',
      control_code: 'AC-003',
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
      original_execution_code: 'TCE-0002',
      planned_start: new Date('2026-05-20'),
      planned_end: new Date('2026-06-05'),
      actual_start: new Date('2026-05-21'),
      actual_end: new Date('2026-06-03'),
      submitted_at: new Date('2026-06-03T10:00:00Z'),
      reviewed_at: new Date('2026-06-05T14:00:00Z'),
      approved_at: new Date('2026-06-06T09:00:00Z'),
      metadata: { department: 'IT Security', tags: ['access-review', 'retest', 'q2-2026'] },
    },
    {
      execution_code: 'TCE-0006',
      plan_code: 'TCP-0001',
      control_code: 'AC-001',
      plan_type: 'DESIGN_EFFECTIVENESS',
      status: 'PLANNED',
      result: null as string | null,
      observation: null as string | null,
      root_cause: null as string | null,
      recommendations: null as string | null,
      design_effectiveness: null as string | null,
      operational_effectiveness: null as string | null,
      overall_score: null as string | null,
      effectiveness_pct: null as number | null,
      tester_id: controlOwnerId,
      reviewer_id: auditorId,
      approver_id: adminId,
      sampling_method: 'RANDOM',
      population_size: 160,
      sample_size: 25,
      is_retest: false,
      retest_reason: null as string | null,
      original_execution_code: null as string | null,
      planned_start: new Date('2026-07-01'),
      planned_end: new Date('2026-07-15'),
      actual_start: null as Date | null,
      actual_end: null as Date | null,
      submitted_at: null as Date | null,
      reviewed_at: null as Date | null,
      approved_at: null as Date | null,
      metadata: { department: 'IT Security', tags: ['mfa', 'q3-2026'] },
    },
  ];

  const execMap: Record<string, string> = {};
  let execsCreated = 0;
  for (const ed of executionsData) {
    const controlId = controls[ed.control_code];
    const planId = planMap[ed.plan_code];
    if (!controlId) { console.warn(`  [skip] Control ${ed.control_code} not found`); continue; }

    const existing = await prisma.controlTestExecution.findFirst({
      where: { tenant_id: tenant.id, execution_code: ed.execution_code },
      select: { id: true },
    });

    const exec = existing ?? await prisma.controlTestExecution.create({
      data: {
        tenant_id: tenant.id,
        execution_code: ed.execution_code,
        plan_id: planId ?? null,
        control_id: controlId,
        plan_type: ed.plan_type,
        status: ed.status,
        result: ed.result,
        observation: ed.observation,
        root_cause: ed.root_cause,
        recommendations: ed.recommendations,
        design_effectiveness: ed.design_effectiveness,
        operational_effectiveness: ed.operational_effectiveness,
        overall_score: ed.overall_score,
        effectiveness_pct: ed.effectiveness_pct,
        tester_id: ed.tester_id,
        reviewer_id: ed.reviewer_id,
        approver_id: ed.approver_id,
        sampling_method: ed.sampling_method,
        population_size: ed.population_size,
        sample_size: ed.sample_size,
        is_retest: ed.is_retest,
        retest_reason: ed.retest_reason,
        planned_start: ed.planned_start,
        planned_end: ed.planned_end,
        actual_start: ed.actual_start,
        actual_end: ed.actual_end,
        submitted_at: ed.submitted_at,
        reviewed_at: ed.reviewed_at,
        approved_at: ed.approved_at,
        metadata: ed.metadata,
        created_by: adminId,
        updated_by: adminId,
      },
    });

    execMap[ed.execution_code] = exec.id;
    if (!existing) execsCreated++;
    else console.log(`  [skip] Execution ${ed.execution_code} already exists`);
  }
  console.log(`  ✓ ${execsCreated} executions created`);

  // Link TCE-0005 as retest of TCE-0002
  if (execMap['TCE-0005'] && execMap['TCE-0002']) {
    await prisma.controlTestExecution.update({
      where: { id: execMap['TCE-0005'] },
      data: { original_execution_id: execMap['TCE-0002'] },
    });
    console.log('  ✓ Retest chain linked: TCE-0005 → TCE-0002');
  }

  // ── Test Evidence ─────────────────────────────────────────────

  console.log('\n→ Seeding test evidence…');

  const evidenceData = [
    { execution_code: 'TCE-0001', file_name: 'Okta-MFA-Policy-Screenshot-Apr2026.png', file_type: 'image/png', file_size_bytes: 312450, storage_key: 'control-testing/TCE-0001/okta-mfa-policy-screenshot-apr2026.png', evidence_type: 'SCREENSHOT', description: 'Screenshot of Okta MFA policy configuration showing push notification enforcement.', uploaded_by_id: controlOwnerId },
    { execution_code: 'TCE-0001', file_name: 'MFA-Sample-User-Report-25-Users.xlsx', file_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', file_size_bytes: 52480, storage_key: 'control-testing/TCE-0001/mfa-sample-user-report-25-users.xlsx', evidence_type: 'REPORT', description: 'Export from Okta showing MFA enrollment status for 25 sampled users.', uploaded_by_id: controlOwnerId },
    { execution_code: 'TCE-0002', file_name: 'Q1-Access-Review-Deprovisioning-Log.csv', file_type: 'text/csv', file_size_bytes: 89600, storage_key: 'control-testing/TCE-0002/q1-access-review-deprovisioning-log.csv', evidence_type: 'SYSTEM_LOG', description: 'Help Desk ticket log for Q1 deprovisioning actions. Shows ticket creation dates vs. completion dates.', uploaded_by_id: auditorId },
    { execution_code: 'TCE-0002', file_name: 'SLA-Breach-Analysis-Q1-2026.pdf', file_type: 'application/pdf', file_size_bytes: 245760, storage_key: 'control-testing/TCE-0002/sla-breach-analysis-q1-2026.pdf', evidence_type: 'REPORT', description: 'Analysis document showing 6 accounts that breached the 5-day deprovisioning SLA.', uploaded_by_id: auditorId },
    { execution_code: 'TCE-0003', file_name: 'VulnScan-Coverage-Mar-May-2026.pdf', file_type: 'application/pdf', file_size_bytes: 189440, storage_key: 'control-testing/TCE-0003/vulnscan-coverage-mar-may-2026.pdf', evidence_type: 'REPORT', description: 'Vulnerability scanner coverage report for March, April, and May 2026.', uploaded_by_id: controlOwnerId },
    { execution_code: 'TCE-0005', file_name: 'Retest-SCIM-Integration-Evidence.pdf', file_type: 'application/pdf', file_size_bytes: 198400, storage_key: 'control-testing/TCE-0005/retest-scim-integration-evidence.pdf', evidence_type: 'DOCUMENT', description: 'Evidence of SCIM integration deployment covering 90% of applications.', uploaded_by_id: auditorId },
  ];

  let evidenceCreated = 0;
  for (const ev of evidenceData) {
    const execId = execMap[ev.execution_code];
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
          created_by: ev.uploaded_by_id,
        },
      });
      evidenceCreated++;
    }
  }
  console.log(`  ✓ ${evidenceCreated} evidence items created`);

  // ── Test Findings ─────────────────────────────────────────────

  console.log('\n→ Seeding test findings…');

  const findingsData = [
    {
      execution_code: 'TCE-0002',
      control_code: 'AC-003',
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
      control_code: 'AC-003',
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

  let findingsCreated = 0;
  for (const fd of findingsData) {
    const execId = execMap[fd.execution_code];
    const controlId = controls[fd.control_code];
    if (!execId || !controlId) continue;
    const existing = await prisma.controlTestFinding.findFirst({
      where: { execution_id: execId, title: fd.title },
    });
    if (!existing) {
      await prisma.controlTestFinding.create({
        data: {
          tenant_id: tenant.id,
          execution_id: execId,
          control_id: controlId,
          title: fd.title,
          description: fd.description,
          severity: fd.severity,
          status: fd.status,
          root_cause: fd.root_cause,
          recommendation: fd.recommendation,
          owner_id: fd.owner_id,
          due_date: fd.due_date,
          created_by: adminId,
          updated_by: adminId,
        },
      });
      findingsCreated++;
    }
  }
  console.log(`  ✓ ${findingsCreated} findings created`);

  // ── Review Logs ───────────────────────────────────────────────

  console.log('\n→ Seeding review logs…');

  const logsData = [
    // TCE-0001 lifecycle
    { execution_code: 'TCE-0001', action: 'CREATED',   actor_id: adminId,        comments: null,                                              previous_status: null,            new_status: 'PLANNED',        created_at: new Date('2026-04-01T08:00:00Z') },
    { execution_code: 'TCE-0001', action: 'STARTED',   actor_id: controlOwnerId, comments: 'Starting Q2 MFA effectiveness test.',              previous_status: 'PLANNED',       new_status: 'IN_PROGRESS',    created_at: new Date('2026-04-02T09:15:00Z') },
    { execution_code: 'TCE-0001', action: 'SUBMITTED',  actor_id: controlOwnerId, comments: 'All 25 samples reviewed. Control is passing.',     previous_status: 'IN_PROGRESS',   new_status: 'PENDING_REVIEW', created_at: new Date('2026-04-12T09:00:00Z') },
    { execution_code: 'TCE-0001', action: 'APPROVED',  actor_id: auditorId,      comments: 'Results consistent with prior period. PASS confirmed.', previous_status: 'PENDING_REVIEW', new_status: 'APPROVED',    created_at: new Date('2026-04-13T14:00:00Z') },
    { execution_code: 'TCE-0001', action: 'CLOSED',    actor_id: adminId,        comments: null,                                              previous_status: 'APPROVED',      new_status: 'CLOSED',         created_at: new Date('2026-04-14T10:00:00Z') },
    // TCE-0002 lifecycle
    { execution_code: 'TCE-0002', action: 'CREATED',   actor_id: adminId,        comments: null,                                              previous_status: null,            new_status: 'PLANNED',        created_at: new Date('2026-04-10T08:00:00Z') },
    { execution_code: 'TCE-0002', action: 'STARTED',   actor_id: auditorId,      comments: 'Starting Q1 access review deprovisioning test.',   previous_status: 'PLANNED',       new_status: 'IN_PROGRESS',    created_at: new Date('2026-04-11T10:00:00Z') },
    { execution_code: 'TCE-0002', action: 'SUBMITTED',  actor_id: auditorId,      comments: 'Found SLA breaches. Recommend SCIM automation.',   previous_status: 'IN_PROGRESS',   new_status: 'PENDING_REVIEW', created_at: new Date('2026-04-25T16:00:00Z') },
    { execution_code: 'TCE-0002', action: 'APPROVED',  actor_id: adminId,        comments: 'Confirmed FAIL. Finding raised. Remediation plan required.', previous_status: 'PENDING_REVIEW', new_status: 'APPROVED', created_at: new Date('2026-04-27T11:00:00Z') },
    { execution_code: 'TCE-0002', action: 'CLOSED',    actor_id: riskMgrId,      comments: 'Closed. Retest scheduled after SCIM partial deployment.', previous_status: 'APPROVED',  new_status: 'CLOSED',         created_at: new Date('2026-04-28T09:00:00Z') },
    // TCE-0003 lifecycle
    { execution_code: 'TCE-0003', action: 'CREATED',   actor_id: adminId,        comments: null,                                              previous_status: null,            new_status: 'PLANNED',        created_at: new Date('2026-05-01T08:00:00Z') },
    { execution_code: 'TCE-0003', action: 'STARTED',   actor_id: controlOwnerId, comments: null,                                              previous_status: 'PLANNED',       new_status: 'IN_PROGRESS',    created_at: new Date('2026-05-02T09:00:00Z') },
    { execution_code: 'TCE-0003', action: 'SUBMITTED',  actor_id: controlOwnerId, comments: 'All 3 months pass 100% scan coverage. No CRITICAL overdue.', previous_status: 'IN_PROGRESS', new_status: 'PENDING_REVIEW', created_at: new Date('2026-05-14T15:30:00Z') },
    // TCE-0004 lifecycle
    { execution_code: 'TCE-0004', action: 'CREATED',   actor_id: adminId,        comments: null,                                              previous_status: null,            new_status: 'PLANNED',        created_at: new Date('2026-06-01T07:00:00Z') },
    { execution_code: 'TCE-0004', action: 'STARTED',   actor_id: adminId,        comments: 'DR test environment provisioned. Beginning restoration.', previous_status: 'PLANNED', new_status: 'IN_PROGRESS',    created_at: new Date('2026-06-02T09:00:00Z') },
    // TCE-0005 lifecycle
    { execution_code: 'TCE-0005', action: 'CREATED',   actor_id: auditorId,      comments: 'Retest created after SCIM partial deployment.',    previous_status: null,            new_status: 'PLANNED',        created_at: new Date('2026-05-20T08:00:00Z') },
    { execution_code: 'TCE-0005', action: 'STARTED',   actor_id: auditorId,      comments: null,                                              previous_status: 'PLANNED',       new_status: 'IN_PROGRESS',    created_at: new Date('2026-05-21T09:00:00Z') },
    { execution_code: 'TCE-0005', action: 'SUBMITTED',  actor_id: auditorId,      comments: '93% SLA compliance — improvement from 85%. 2 breaches remain from legacy apps.', previous_status: 'IN_PROGRESS', new_status: 'PENDING_REVIEW', created_at: new Date('2026-06-03T10:00:00Z') },
    { execution_code: 'TCE-0005', action: 'APPROVED',  actor_id: adminId,        comments: 'Significant improvement. Partially effective. Legacy app remediation tracked as finding.', previous_status: 'PENDING_REVIEW', new_status: 'APPROVED', created_at: new Date('2026-06-05T14:00:00Z') },
    // TCE-0006
    { execution_code: 'TCE-0006', action: 'CREATED',   actor_id: adminId,        comments: 'Q3 MFA test scheduled.',                          previous_status: null,            new_status: 'PLANNED',        created_at: new Date('2026-06-25T08:00:00Z') },
  ];

  let logsCreated = 0;
  for (const log of logsData) {
    const execId = execMap[log.execution_code];
    if (!execId) continue;
    const existing = await prisma.controlTestReviewLog.findFirst({
      where: {
        execution_id: execId,
        action: log.action,
        created_at: log.created_at,
      },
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
      logsCreated++;
    }
  }
  console.log(`  ✓ ${logsCreated} review log entries created`);

  // ── Summary ───────────────────────────────────────────────────

  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║   Control Testing Seed Complete                       ║');
  console.log('╠══════════════════════════════════════════════════════╣');
  console.log(`║  Plans:      ${String(plansCreated).padEnd(4)}  (TCP-0001 to TCP-0005)            ║`);
  console.log(`║  Executions: ${String(execsCreated).padEnd(4)}  (TCE-0001 to TCE-0006)            ║`);
  console.log(`║  Evidence:   ${String(evidenceCreated).padEnd(4)}  (attached to executions)            ║`);
  console.log(`║  Findings:   ${String(findingsCreated).padEnd(4)}  (HIGH + MEDIUM severity)            ║`);
  console.log(`║  Audit logs: ${String(logsCreated).padEnd(4)}  (full lifecycle trail)              ║`);
  console.log('╚══════════════════════════════════════════════════════╝\n');
}

main()
  .catch((err) => {
    console.error('\n[SEED ERROR]', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
