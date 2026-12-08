/**
 * RisksService unit tests — Phase 5 enhancements.
 *
 * Coverage:
 *  1. create() — duplicate code rejection
 *  2. create() — new fields (priority, tags, reviewDate)
 *  3. update() — lifecycle transition guard (valid)
 *  4. update() — lifecycle transition guard (invalid → BadRequestException)
 *  5. archive() — happy path
 *  6. archive() — already archived → ConflictException
 *  7. restore() — happy path (reverts to previousStatus in metadata)
 *  8. restore() — not archived → BadRequestException
 *  9. duplicate() — happy path
 * 10. duplicate() — code conflict → ConflictException
 * 11. unlinkControls() — deletes correct rows
 * 12. bulkUpdate() — partial failure counted correctly
 * 13. bulkArchive() — delegates to archive() per id
 * 14. getMetrics() — correct totals derived from mocked counts
 * 15. assertValidTransition — all invalid transitions throw
 */

import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { RisksService } from './risks.service';
import { RiskStatus, RiskPriority } from './dto/create-risk.dto';
import type { PrismaService } from '../../database/prisma.service';
import type { RiskScoringService } from './risk-scoring.service';

// ─── Fake Prisma ────────────────────────────────────────────

function buildFakeRisk(overrides: Record<string, unknown> = {}) {
  return {
    id: 'risk-1',
    tenant_id: 'tenant-1',
    code: 'RSK-001',
    title: 'Test Risk',
    description: null,
    risk_statement: null,
    business_impact: null,
    category: 'OPERATIONAL',
    subcategory: null,
    department: null,
    status: 'OPEN',
    priority: 'MEDIUM',
    tags: [],
    inherent_impact: 3,
    inherent_likelihood: 3,
    inherent_score: { toNumber: () => 9 },
    residual_impact: 2,
    residual_likelihood: 2,
    residual_score: { toNumber: () => 4 },
    target_impact: null,
    target_likelihood: null,
    target_score: null,
    treatment_plan: null,
    treatment_strategy: null,
    treatment_status: 'NOT_STARTED',
    owner_user_id: 'user-1',
    reviewer_id: null,
    approver_id: null,
    business_unit_id: null,
    review_date: null,
    approved_at: null,
    archived_at: null,
    metadata: {},
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-01-01'),
    created_by: 'user-1',
    updated_by: 'user-1',
    version: 1,
    deleted_at: null,
    owner: { id: 'user-1', first_name: 'Alice', last_name: 'Smith', email: 'alice@example.com' },
    reviewer: null,
    approver: null,
    _count: { risk_control_links: 0, findings: 0 },
    ...overrides,
  };
}

function buildFakePrisma(riskOverrides: Record<string, unknown> = {}) {
  const risk = buildFakeRisk(riskOverrides);
  return {
    risk: {
      findFirst: jest.fn().mockResolvedValue(risk),
      findMany: jest.fn().mockResolvedValue([risk]),
      create: jest.fn().mockResolvedValue(risk),
      update: jest.fn().mockResolvedValue(risk),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(0),
    },
    riskControlLink: {
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    $transaction: jest.fn((fns: any[]) => Promise.all(fns)),
  };
}

function buildFakeScoring() {
  return {
    recomputeAndPersist: jest.fn().mockResolvedValue({}),
    recomputeAllForTenant: jest.fn().mockResolvedValue({ updated: 0, skipped: 0 }),
  };
}

function buildService(
  prismaOverrides: Partial<ReturnType<typeof buildFakePrisma>> = {},
  riskOverrides: Record<string, unknown> = {},
) {
  const prisma = { ...buildFakePrisma(riskOverrides), ...prismaOverrides } as unknown as PrismaService;
  const scoring = buildFakeScoring() as unknown as RiskScoringService;
  const svc = new RisksService(prisma, scoring);
  return { svc, prisma: prisma as any, scoring };
}

const TENANT = 'tenant-1';
const USER = 'user-1';
const RISK_ID = 'risk-1';

// ─── 1. create() — duplicate code rejection ──────────────────

describe('create()', () => {
  it('throws ConflictException when code already exists', async () => {
    const { svc, prisma } = buildService();
    prisma.risk.findFirst.mockResolvedValueOnce(buildFakeRisk()); // duplicate found

    await expect(
      svc.create(TENANT, {
        code: 'RSK-001',
        title: 'X',
        inherentImpact: 3,
        inherentLikelihood: 3,
      }, USER),
    ).rejects.toThrow(ConflictException);
  });

  it('persists priority, tags and reviewDate from DTO', async () => {
    const { svc, prisma } = buildService();
    prisma.risk.findFirst.mockResolvedValueOnce(null); // no duplicate

    await svc.create(TENANT, {
      code: 'RSK-002',
      title: 'New',
      inherentImpact: 4,
      inherentLikelihood: 4,
      priority: RiskPriority.HIGH,
      tags: ['gdpr', 'sox'],
      reviewDate: '2026-12-31',
    }, USER);

    const createCall = prisma.risk.create.mock.calls[0][0];
    expect(createCall.data.priority).toBe('HIGH');
    expect(createCall.data.tags).toEqual(['gdpr', 'sox']);
    expect(createCall.data.review_date).toEqual(new Date('2026-12-31'));
  });

  it('computes target_score when targetImpact and targetLikelihood provided', async () => {
    const { svc, prisma } = buildService();
    prisma.risk.findFirst.mockResolvedValueOnce(null);

    await svc.create(TENANT, {
      code: 'RSK-003',
      title: 'Target test',
      inherentImpact: 5,
      inherentLikelihood: 5,
      targetImpact: 2,
      targetLikelihood: 2,
    }, USER);

    const createCall = prisma.risk.create.mock.calls[0][0];
    expect(createCall.data.target_score).toBe(4); // 2 * 2
  });
});

// ─── 3–4. update() — lifecycle guard ─────────────────────────

describe('update() lifecycle transitions', () => {
  it('allows a valid transition (OPEN → UNDER_TREATMENT)', async () => {
    const { svc, prisma } = buildService({}, { status: 'OPEN' });
    prisma.risk.findFirst.mockResolvedValue(buildFakeRisk({ status: 'OPEN' }));

    await expect(
      svc.update(RISK_ID, TENANT, { status: RiskStatus.UNDER_TREATMENT }, USER),
    ).resolves.not.toThrow();
  });

  it('rejects an invalid transition (OPEN → DRAFT)', async () => {
    const { svc, prisma } = buildService({}, { status: 'OPEN' });
    prisma.risk.findFirst.mockResolvedValue(buildFakeRisk({ status: 'OPEN' }));

    await expect(
      svc.update(RISK_ID, TENANT, { status: RiskStatus.DRAFT }, USER),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects ARCHIVED → MITIGATED transition', async () => {
    const { svc, prisma } = buildService({}, { status: 'ARCHIVED' });
    prisma.risk.findFirst.mockResolvedValue(buildFakeRisk({ status: 'ARCHIVED' }));

    await expect(
      svc.update(RISK_ID, TENANT, { status: RiskStatus.MITIGATED }, USER),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows same-status update without throwing', async () => {
    const { svc, prisma } = buildService({}, { status: 'OPEN' });
    prisma.risk.findFirst.mockResolvedValue(buildFakeRisk({ status: 'OPEN' }));

    await expect(
      svc.update(RISK_ID, TENANT, { title: 'Updated title' }, USER),
    ).resolves.not.toThrow();
  });
});

// ─── 5–6. archive() ─────────────────────────────────────────

describe('archive()', () => {
  it('sets status=ARCHIVED and archived_at', async () => {
    const { svc, prisma } = buildService();
    prisma.risk.findFirst.mockResolvedValue(buildFakeRisk({ status: 'OPEN' }));

    await svc.archive(RISK_ID, TENANT, USER, { reason: 'end of project' });

    const updateCall = prisma.risk.update.mock.calls[0][0];
    expect(updateCall.data.status).toBe('ARCHIVED');
    expect(updateCall.data.archived_at).toBeInstanceOf(Date);
    expect((updateCall.data.metadata as any).archiveReason).toBe('end of project');
    expect((updateCall.data.metadata as any).previousStatus).toBe('OPEN');
  });

  it('throws ConflictException if already ARCHIVED', async () => {
    const { svc, prisma } = buildService({}, { status: 'ARCHIVED' });

    await expect(svc.archive(RISK_ID, TENANT, USER)).rejects.toThrow(ConflictException);
  });

  it('throws NotFoundException if risk not found', async () => {
    const { svc, prisma } = buildService();
    prisma.risk.findFirst.mockResolvedValue(null);

    await expect(svc.archive(RISK_ID, TENANT, USER)).rejects.toThrow(NotFoundException);
  });
});

// ─── 7–8. restore() ─────────────────────────────────────────

describe('restore()', () => {
  it('restores to previousStatus stored in metadata', async () => {
    const { svc, prisma } = buildService(
      {},
      { status: 'ARCHIVED', metadata: { previousStatus: 'OPEN' } },
    );

    await svc.restore(RISK_ID, TENANT, USER);

    const updateCall = prisma.risk.update.mock.calls[0][0];
    expect(updateCall.data.status).toBe('OPEN');
    expect(updateCall.data.archived_at).toBeNull();
  });

  it('throws BadRequestException if not ARCHIVED', async () => {
    const { svc, prisma } = buildService({}, { status: 'OPEN' });

    await expect(svc.restore(RISK_ID, TENANT, USER)).rejects.toThrow(BadRequestException);
  });

  it('falls back to OPEN when previousStatus missing from metadata', async () => {
    const { svc, prisma } = buildService({}, { status: 'ARCHIVED', metadata: {} });

    await svc.restore(RISK_ID, TENANT, USER);

    const updateCall = prisma.risk.update.mock.calls[0][0];
    expect(updateCall.data.status).toBe('OPEN');
  });
});

// ─── 9–10. duplicate() ──────────────────────────────────────

describe('duplicate()', () => {
  it('creates a DRAFT copy with the new code', async () => {
    const { svc, prisma } = buildService();
    // first findFirst = source risk found; second = no code conflict
    prisma.risk.findFirst
      .mockResolvedValueOnce(buildFakeRisk())
      .mockResolvedValueOnce(null);

    await svc.duplicate(RISK_ID, TENANT, USER, { newCode: 'RSK-002' });

    const createCall = prisma.risk.create.mock.calls[0][0];
    expect(createCall.data.code).toBe('RSK-002');
    expect(createCall.data.status).toBe('DRAFT');
    expect((createCall.data.metadata as any).duplicatedFrom).toBe(RISK_ID);
  });

  it('throws ConflictException when newCode already exists', async () => {
    const { svc, prisma } = buildService();
    prisma.risk.findFirst
      .mockResolvedValueOnce(buildFakeRisk())   // source found
      .mockResolvedValueOnce(buildFakeRisk());  // code conflict

    await expect(
      svc.duplicate(RISK_ID, TENANT, USER, { newCode: 'RSK-001' }),
    ).rejects.toThrow(ConflictException);
  });

  it('uses custom title override when provided', async () => {
    const { svc, prisma } = buildService();
    prisma.risk.findFirst
      .mockResolvedValueOnce(buildFakeRisk())
      .mockResolvedValueOnce(null);

    await svc.duplicate(RISK_ID, TENANT, USER, { newCode: 'RSK-003', title: 'Custom Title' });

    const createCall = prisma.risk.create.mock.calls[0][0];
    expect(createCall.data.title).toBe('Custom Title');
  });

  it('prefixes "Copy of" when no title override given', async () => {
    const { svc, prisma } = buildService();
    prisma.risk.findFirst
      .mockResolvedValueOnce(buildFakeRisk({ title: 'Source Risk' }))
      .mockResolvedValueOnce(null);

    await svc.duplicate(RISK_ID, TENANT, USER, { newCode: 'RSK-004' });

    const createCall = prisma.risk.create.mock.calls[0][0];
    expect(createCall.data.title).toBe('Copy of Source Risk');
  });
});

// ─── 11. unlinkControls() ───────────────────────────────────

describe('unlinkControls()', () => {
  it('calls deleteMany with the provided controlIds', async () => {
    const { svc, prisma } = buildService();

    await svc.unlinkControls(RISK_ID, TENANT, { controlIds: ['ctrl-1', 'ctrl-2'] });

    expect(prisma.riskControlLink.deleteMany).toHaveBeenCalledWith({
      where: {
        tenant_id: TENANT,
        risk_id: RISK_ID,
        control_id: { in: ['ctrl-1', 'ctrl-2'] },
      },
    });
  });

  it('triggers residual recompute after unlinking', async () => {
    const { svc, scoring } = buildService();

    await svc.unlinkControls(RISK_ID, TENANT, { controlIds: ['ctrl-1'] });

    expect(scoring.recomputeAndPersist).toHaveBeenCalledWith(TENANT, RISK_ID);
  });
});

// ─── 12. bulkUpdate() ───────────────────────────────────────

describe('bulkUpdate()', () => {
  it('counts successes and failures correctly', async () => {
    const { svc, prisma } = buildService();
    const existingRisk = buildFakeRisk({ status: 'OPEN' });

    // Risk 1 found; Risk 2 not found
    prisma.risk.findFirst
      .mockResolvedValueOnce(existingRisk)  // risk-1 ok
      .mockResolvedValueOnce(null);          // risk-2 missing

    const result = await svc.bulkUpdate(TENANT, {
      ids: ['risk-1', 'risk-2'],
      patch: { status: RiskStatus.UNDER_TREATMENT },
    }, USER);

    expect(result.succeeded).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('risk-2');
  });

  it('applies status and priority from patch', async () => {
    const { svc, prisma } = buildService();
    prisma.risk.findFirst.mockResolvedValue(buildFakeRisk({ status: 'OPEN' }));

    await svc.bulkUpdate(TENANT, {
      ids: ['risk-1'],
      patch: { status: RiskStatus.UNDER_TREATMENT, priority: RiskPriority.HIGH },
    }, USER);

    const updateCall = prisma.risk.update.mock.calls[0][0];
    expect(updateCall.data.status).toBe('UNDER_TREATMENT');
    expect(updateCall.data.priority).toBe('HIGH');
  });
});

// ─── 13. bulkArchive() ──────────────────────────────────────

describe('bulkArchive()', () => {
  it('returns correct counts for mixed success/failure', async () => {
    const { svc, prisma } = buildService();

    // First call: risk-1 found; Second call: risk-2 not found (archive fails)
    prisma.risk.findFirst
      .mockResolvedValueOnce(buildFakeRisk({ status: 'OPEN' }))   // archive risk-1 success
      .mockResolvedValueOnce(null);                                 // archive risk-2 fails

    const result = await svc.bulkArchive(TENANT, { ids: ['risk-1', 'risk-2'] }, USER);

    expect(result.succeeded).toBe(1);
    expect(result.failed).toBe(1);
  });
});

// ─── 14. getMetrics() ───────────────────────────────────────

describe('getMetrics()', () => {
  it('returns correct total, open, and closed counts', async () => {
    const { svc, prisma } = buildService();

    prisma.risk.count
      .mockResolvedValueOnce(50)  // total
      .mockResolvedValueOnce(20)  // open
      .mockResolvedValueOnce(10)  // closed
      .mockResolvedValueOnce(5)   // accepted
      .mockResolvedValueOnce(8)   // mitigated
      .mockResolvedValueOnce(3)   // pendingApproval
      .mockResolvedValueOnce(4)   // underTreatment
      .mockResolvedValueOnce(2)   // archived
      .mockResolvedValueOnce(1)   // overdueReviews
      .mockResolvedValueOnce(0);  // withoutOwners

    prisma.risk.findMany.mockResolvedValueOnce([
      { residual_score: { toNumber: () => 20 }, category: 'OPERATIONAL', priority: 'HIGH', status: 'OPEN', _count: { risk_control_links: 0 } },
      { residual_score: { toNumber: () => 5 }, category: 'COMPLIANCE', priority: 'LOW', status: 'OPEN', _count: { risk_control_links: 2 } },
    ]);

    const metrics = await svc.getMetrics(TENANT);

    expect(metrics.total).toBe(50);
    expect(metrics.open).toBe(20);
    expect(metrics.closed).toBe(10);
    expect(metrics.critical).toBe(1); // score 20 > 16
    expect(metrics.high).toBe(0);
    expect(metrics.withoutControls).toBe(1); // only first has 0 links
    expect(metrics.byCategory.OPERATIONAL).toBe(1);
    expect(metrics.byCategory.COMPLIANCE).toBe(1);
  });
});

// ─── 15. getRiskLevel() ─────────────────────────────────────

describe('getRiskLevel()', () => {
  let svc: RisksService;

  beforeEach(() => {
    ({ svc } = buildService());
  });

  test.each([
    [1, 'LOW'],
    [4, 'LOW'],
    [5, 'MEDIUM'],
    [9, 'MEDIUM'],
    [10, 'HIGH'],
    [16, 'HIGH'],
    [17, 'CRITICAL'],
    [25, 'CRITICAL'],
  ])('score %i → %s', (score, expected) => {
    expect(svc.getRiskLevel(score)).toBe(expected);
  });
});
