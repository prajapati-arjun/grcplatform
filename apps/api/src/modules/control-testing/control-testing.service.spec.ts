import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ControlTestingService } from './control-testing.service';
import { PrismaService } from '../../database/prisma.service';
import { TestPlanStatus, TEST_PLAN_STATUS_TRANSITIONS } from './dto/create-test-plan.dto';
import {
  TestRunStatus,
  TestResult,
  OverallScore,
  EXECUTION_STATUS_TRANSITIONS,
} from './dto/create-test-execution.dto';

// ── Fixtures ──────────────────────────────────────────────────

const TENANT_ID  = 'aaaaaaaa-0000-4000-a000-000000000001';
const USER_ID    = 'bbbbbbbb-0000-4000-a000-000000000002';
const CONTROL_ID = 'cccccccc-0000-4000-a000-000000000003';
const PLAN_ID    = 'dddddddd-0000-4000-a000-000000000004';
const EXEC_ID    = 'eeeeeeee-0000-4000-a000-000000000005';

function makePlan(overrides: Record<string, unknown> = {}) {
  return {
    id:          PLAN_ID,
    tenant_id:   TENANT_ID,
    plan_code:   'TCP-0001',
    name:        'Test Plan',
    control_id:  CONTROL_ID,
    plan_type:   'DESIGN_EFFECTIVENESS',
    frequency:   'QUARTERLY',
    status:      TestPlanStatus.DRAFT,
    metadata:    {},
    version:     1,
    deleted_at:  null,
    created_at:  new Date(),
    updated_at:  new Date(),
    ...overrides,
  };
}

function makeExecution(overrides: Record<string, unknown> = {}) {
  return {
    id:           EXEC_ID,
    tenant_id:    TENANT_ID,
    execution_code: 'TCE-0001',
    plan_id:      PLAN_ID,
    control_id:   CONTROL_ID,
    plan_type:    'DESIGN_EFFECTIVENESS',
    status:       TestRunStatus.PLANNED,
    result:       null,
    metadata:     {},
    version:      1,
    deleted_at:   null,
    is_retest:    false,
    created_at:   new Date(),
    updated_at:   new Date(),
    control:      { id: CONTROL_ID, code: 'AC-001', title: 'Access Control' },
    tester:       null,
    reviewer:     null,
    ...overrides,
  };
}

// ── Mock builder ──────────────────────────────────────────────

function buildPrismaMock() {
  const txMock = {
    controlTestExecution: {
      update: jest.fn(),
    },
    controlTestReviewLog: {
      create: jest.fn(),
    },
    controlTestFinding: {
      create: jest.fn(),
    },
  };

  return {
    control: {
      findFirst: jest.fn(),
    },
    controlTestPlan: {
      count:             jest.fn().mockResolvedValue(0),
      findMany:          jest.fn(),
      findFirst:         jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create:            jest.fn(),
      update:            jest.fn(),
      updateMany:        jest.fn(),
      groupBy:           jest.fn(),
    },
    controlTestExecution: {
      count:             jest.fn().mockResolvedValue(0),
      findMany:          jest.fn(),
      findFirst:         jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create:            jest.fn(),
      update:            jest.fn(),
      updateMany:        jest.fn(),
      groupBy:           jest.fn(),
    },
    controlTestEvidence: {
      findMany:  jest.fn(),
      findFirst: jest.fn(),
      create:    jest.fn(),
      update:    jest.fn(),
    },
    controlTestFinding: {
      findMany:  jest.fn(),
      findFirst: jest.fn(),
      create:    jest.fn(),
      update:    jest.fn(),
    },
    controlTestReviewLog: {
      findMany: jest.fn(),
      create:   jest.fn(),
    },
    $transaction: jest.fn((fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
    _txMock: txMock,
  };
}

// ── Test suite ────────────────────────────────────────────────

describe('ControlTestingService', () => {
  let service: ControlTestingService;
  let prisma: ReturnType<typeof buildPrismaMock>;

  beforeEach(async () => {
    prisma = buildPrismaMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ControlTestingService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ControlTestingService>(ControlTestingService);
  });

  // ── Status transition constants ─────────────────────────────

  describe('TEST_PLAN_STATUS_TRANSITIONS', () => {
    it('allows DRAFT → ACTIVE', () => {
      expect(TEST_PLAN_STATUS_TRANSITIONS[TestPlanStatus.DRAFT]).toContain(TestPlanStatus.ACTIVE);
    });

    it('allows DRAFT → ARCHIVED', () => {
      expect(TEST_PLAN_STATUS_TRANSITIONS[TestPlanStatus.DRAFT]).toContain(TestPlanStatus.ARCHIVED);
    });

    it('does not allow ARCHIVED → ACTIVE', () => {
      expect(TEST_PLAN_STATUS_TRANSITIONS[TestPlanStatus.ARCHIVED] ?? []).not.toContain(TestPlanStatus.ACTIVE);
    });
  });

  describe('EXECUTION_STATUS_TRANSITIONS', () => {
    it('allows PLANNED → IN_PROGRESS', () => {
      expect(EXECUTION_STATUS_TRANSITIONS[TestRunStatus.PLANNED]).toContain(TestRunStatus.IN_PROGRESS);
    });

    it('allows IN_PROGRESS → PENDING_REVIEW', () => {
      expect(EXECUTION_STATUS_TRANSITIONS[TestRunStatus.IN_PROGRESS]).toContain(TestRunStatus.PENDING_REVIEW);
    });

    it('allows PENDING_REVIEW → APPROVED', () => {
      expect(EXECUTION_STATUS_TRANSITIONS[TestRunStatus.PENDING_REVIEW]).toContain(TestRunStatus.APPROVED);
    });

    it('allows PENDING_REVIEW → REJECTED', () => {
      expect(EXECUTION_STATUS_TRANSITIONS[TestRunStatus.PENDING_REVIEW]).toContain(TestRunStatus.REJECTED);
    });

    it('does not allow CLOSED → any transition', () => {
      expect(EXECUTION_STATUS_TRANSITIONS[TestRunStatus.CLOSED] ?? []).toHaveLength(0);
    });

    it('does not allow CANCELLED → any transition', () => {
      expect(EXECUTION_STATUS_TRANSITIONS[TestRunStatus.CANCELLED] ?? []).toHaveLength(0);
    });
  });

  // ── getMetrics ───────────────────────────────────────────────

  describe('getMetrics', () => {
    it('returns structured dashboard metrics', async () => {
      prisma.controlTestPlan.count
        .mockResolvedValueOnce(10) // totalPlans
        .mockResolvedValueOnce(6); // activePlans

      prisma.controlTestExecution.count
        .mockResolvedValueOnce(25) // totalExecutions
        .mockResolvedValueOnce(3); // overdue

      prisma.controlTestExecution.groupBy
        .mockResolvedValueOnce([
          { status: 'PLANNED', _count: { id: 5 } },
          { status: 'IN_PROGRESS', _count: { id: 8 } },
          { status: 'CLOSED', _count: { id: 12 } },
        ])
        .mockResolvedValueOnce([
          { result: 'PASS', _count: { id: 10 } },
          { result: 'FAIL', _count: { id: 3 } },
        ])
        .mockResolvedValueOnce([
          { overall_score: 'EXCELLENT', _count: { id: 8 } },
          { overall_score: 'FAIR', _count: { id: 2 } },
        ]);

      const metrics = await service.getMetrics(TENANT_ID);

      expect(metrics.plans.total).toBe(10);
      expect(metrics.plans.active).toBe(6);
      expect(metrics.executions.total).toBe(25);
      expect(metrics.executions.overdue).toBe(3);
      expect(metrics.executions.inProgress).toBe(8);
      expect(metrics.results.pass).toBe(10);
      expect(metrics.results.fail).toBe(3);
      expect(typeof metrics.results.passRate).toBe('number');
    });
  });

  // ── Plan CRUD ────────────────────────────────────────────────

  describe('findOnePlan', () => {
    it('returns plan when found', async () => {
      const plan = makePlan();
      prisma.controlTestPlan.findFirst.mockResolvedValue(plan);

      const result = await service.findOnePlan(PLAN_ID, TENANT_ID);
      expect(result).toEqual(plan);
    });

    it('throws NotFoundException when plan does not exist', async () => {
      prisma.controlTestPlan.findFirst.mockResolvedValue(null);

      await expect(service.findOnePlan('non-existent', TENANT_ID))
        .rejects.toThrow(NotFoundException);
    });
  });

  describe('createPlan', () => {
    it('creates a plan and returns it with auto-generated code', async () => {
      const createdPlan = makePlan({ status: TestPlanStatus.DRAFT });
      prisma.controlTestPlan.count.mockResolvedValue(0); // nextSequence → TCP-0001
      prisma.controlTestPlan.create.mockResolvedValue(createdPlan);

      const dto = {
        name: 'My Test Plan',
        controlId: CONTROL_ID,
        planType: 'DESIGN_EFFECTIVENESS' as const,
        frequency: 'QUARTERLY' as const,
      } as Parameters<typeof service.createPlan>[2];

      const result = await service.createPlan(TENANT_ID, USER_ID, dto);
      expect(result).toEqual(createdPlan);
      expect(prisma.controlTestPlan.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            plan_code: 'TCP-0001',
            name: 'My Test Plan',
            status: TestPlanStatus.DRAFT,
          }),
        }),
      );
    });

    it('generates code based on existing count', async () => {
      prisma.controlTestPlan.count.mockResolvedValue(4); // → TCP-0005
      prisma.controlTestPlan.create.mockResolvedValue(makePlan({ plan_code: 'TCP-0005' }));

      const dto = {
        name: 'Plan',
        controlId: CONTROL_ID,
        planType: 'COMPLIANCE' as const,
        frequency: 'ANNUAL' as const,
      } as Parameters<typeof service.createPlan>[2];

      await service.createPlan(TENANT_ID, USER_ID, dto);
      expect(prisma.controlTestPlan.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ plan_code: 'TCP-0005' }),
        }),
      );
    });
  });

  describe('updatePlan — status transitions', () => {
    it('rejects an invalid plan status transition', async () => {
      prisma.controlTestPlan.findFirst.mockResolvedValue(makePlan({ status: TestPlanStatus.ARCHIVED }));

      const dto = { status: TestPlanStatus.ACTIVE } as Parameters<typeof service.updatePlan>[2];

      await expect(service.updatePlan(PLAN_ID, TENANT_ID, dto, USER_ID))
        .rejects.toThrow(BadRequestException);
    });

    it('allows a valid plan status transition', async () => {
      prisma.controlTestPlan.findFirst.mockResolvedValue(makePlan({ status: TestPlanStatus.DRAFT }));
      prisma.controlTestPlan.update.mockResolvedValue(makePlan({ status: TestPlanStatus.ACTIVE }));

      const dto = { status: TestPlanStatus.ACTIVE } as Parameters<typeof service.updatePlan>[2];
      const result = await service.updatePlan(PLAN_ID, TENANT_ID, dto, USER_ID);

      expect(result).toMatchObject({ status: TestPlanStatus.ACTIVE });
    });
  });

  describe('archivePlan', () => {
    it('archives an active plan', async () => {
      prisma.controlTestPlan.findFirst.mockResolvedValue(makePlan({ status: TestPlanStatus.ACTIVE }));
      prisma.controlTestPlan.update.mockResolvedValue(makePlan({ status: TestPlanStatus.ARCHIVED }));

      const result = await service.archivePlan(PLAN_ID, TENANT_ID, USER_ID);
      expect(prisma.controlTestPlan.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: TestPlanStatus.ARCHIVED }),
        }),
      );
      expect(result).toMatchObject({ status: TestPlanStatus.ARCHIVED });
    });

    it('throws NotFoundException when plan does not exist', async () => {
      prisma.controlTestPlan.findFirst.mockResolvedValue(null);

      await expect(service.archivePlan('missing-id', TENANT_ID, USER_ID))
        .rejects.toThrow(NotFoundException);
    });
  });

  describe('executePlan', () => {
    it('throws BadRequestException when plan is archived', async () => {
      prisma.controlTestPlan.findFirst.mockResolvedValue(
        makePlan({ status: TestPlanStatus.ARCHIVED }),
      );

      await expect(service.executePlan(PLAN_ID, TENANT_ID, USER_ID))
        .rejects.toThrow(BadRequestException);
    });

    it('creates an execution from an active plan', async () => {
      const plan = makePlan({ status: TestPlanStatus.ACTIVE, control_id: CONTROL_ID });
      const exec = makeExecution();
      prisma.controlTestPlan.findFirst.mockResolvedValue(plan);
      prisma.controlTestExecution.count.mockResolvedValue(0); // → TCE-0001
      prisma.controlTestExecution.create.mockResolvedValue(exec);
      prisma.controlTestReviewLog.create.mockResolvedValue({});

      const result = await service.executePlan(PLAN_ID, TENANT_ID, USER_ID);
      expect(result).toEqual(exec);
      expect(prisma.controlTestExecution.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            execution_code: 'TCE-0001',
            plan_id: PLAN_ID,
            status: TestRunStatus.PLANNED,
          }),
        }),
      );
    });
  });

  // ── Execution workflow ────────────────────────────────────────

  describe('startExecution', () => {
    it('transitions PLANNED → IN_PROGRESS', async () => {
      const exec = makeExecution({ status: TestRunStatus.PLANNED });
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const updated = makeExecution({ status: TestRunStatus.IN_PROGRESS });
      prisma._txMock.controlTestExecution.update.mockResolvedValue(updated);
      prisma._txMock.controlTestReviewLog.create.mockResolvedValue({});

      const result = await service.startExecution(EXEC_ID, TENANT_ID, USER_ID);
      expect(result).toMatchObject({ status: TestRunStatus.IN_PROGRESS });
    });

    it('throws BadRequestException when execution is already CLOSED', async () => {
      prisma.controlTestExecution.findFirst.mockResolvedValue(
        makeExecution({ status: TestRunStatus.CLOSED }),
      );

      await expect(service.startExecution(EXEC_ID, TENANT_ID, USER_ID))
        .rejects.toThrow(BadRequestException);
    });
  });

  describe('submitExecution', () => {
    it('calculates EXCELLENT effectiveness for PASS result', async () => {
      const exec = makeExecution({ status: TestRunStatus.IN_PROGRESS });
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const updated = makeExecution({
        status: TestRunStatus.PENDING_REVIEW,
        result: TestResult.PASS,
        overall_score: OverallScore.EXCELLENT,
        effectiveness_pct: 100,
      });
      prisma._txMock.controlTestExecution.update.mockResolvedValue(updated);
      prisma._txMock.controlTestReviewLog.create.mockResolvedValue({});

      const dto = {
        result: TestResult.PASS,
        observation: 'All controls effective',
      } as Parameters<typeof service.submitExecution>[2];

      const result = await service.submitExecution(EXEC_ID, TENANT_ID, dto, USER_ID);
      expect(result).toMatchObject({ status: TestRunStatus.PENDING_REVIEW });
      // No auto-finding created for PASS
      expect(prisma.controlTestFinding.create).not.toHaveBeenCalled();
    });

    it('auto-creates a finding when result is FAIL', async () => {
      const exec = makeExecution({ status: TestRunStatus.IN_PROGRESS });
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const updated = makeExecution({
        status: TestRunStatus.PENDING_REVIEW,
        result: TestResult.FAIL,
        overall_score: OverallScore.FAILED,
        effectiveness_pct: 20,
        control_id: CONTROL_ID,
      });
      prisma._txMock.controlTestExecution.update.mockResolvedValue(updated);
      prisma._txMock.controlTestReviewLog.create.mockResolvedValue({});
      prisma.controlTestFinding.create.mockResolvedValue({});

      const dto = {
        result: TestResult.FAIL,
        observation: 'Control is not operating as designed',
      } as Parameters<typeof service.submitExecution>[2];

      await service.submitExecution(EXEC_ID, TENANT_ID, dto, USER_ID);
      expect(prisma.controlTestFinding.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            execution_id: EXEC_ID,
            severity: 'HIGH',
            status: 'OPEN',
          }),
        }),
      );
    });

    it('auto-creates a finding when result is INEFFECTIVE', async () => {
      const exec = makeExecution({ status: TestRunStatus.IN_PROGRESS });
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const updated = makeExecution({ status: TestRunStatus.PENDING_REVIEW, control_id: CONTROL_ID });
      prisma._txMock.controlTestExecution.update.mockResolvedValue(updated);
      prisma._txMock.controlTestReviewLog.create.mockResolvedValue({});
      prisma.controlTestFinding.create.mockResolvedValue({});

      const dto = {
        result: TestResult.INEFFECTIVE,
        observation: 'Control is ineffective',
      } as Parameters<typeof service.submitExecution>[2];

      await service.submitExecution(EXEC_ID, TENANT_ID, dto, USER_ID);
      expect(prisma.controlTestFinding.create).toHaveBeenCalled();
    });

    it('does NOT auto-create a finding for NOT_APPLICABLE result', async () => {
      const exec = makeExecution({ status: TestRunStatus.IN_PROGRESS });
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const updated = makeExecution({ status: TestRunStatus.PENDING_REVIEW });
      prisma._txMock.controlTestExecution.update.mockResolvedValue(updated);
      prisma._txMock.controlTestReviewLog.create.mockResolvedValue({});

      const dto = {
        result: TestResult.NOT_APPLICABLE,
        observation: 'Not in scope',
      } as Parameters<typeof service.submitExecution>[2];

      await service.submitExecution(EXEC_ID, TENANT_ID, dto, USER_ID);
      expect(prisma.controlTestFinding.create).not.toHaveBeenCalled();
    });
  });

  describe('approveExecution', () => {
    it('transitions PENDING_REVIEW → APPROVED', async () => {
      const exec = makeExecution({ status: TestRunStatus.PENDING_REVIEW });
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const updated = makeExecution({ status: TestRunStatus.APPROVED });
      prisma._txMock.controlTestExecution.update.mockResolvedValue(updated);
      prisma._txMock.controlTestReviewLog.create.mockResolvedValue({});

      const result = await service.approveExecution(EXEC_ID, TENANT_ID, { comments: 'LGTM' }, USER_ID);
      expect(result).toMatchObject({ status: TestRunStatus.APPROVED });
    });

    it('rejects approval when status is IN_PROGRESS', async () => {
      prisma.controlTestExecution.findFirst.mockResolvedValue(
        makeExecution({ status: TestRunStatus.IN_PROGRESS }),
      );

      await expect(service.approveExecution(EXEC_ID, TENANT_ID, {}, USER_ID))
        .rejects.toThrow(BadRequestException);
    });
  });

  describe('rejectExecution', () => {
    it('transitions PENDING_REVIEW → REJECTED', async () => {
      const exec = makeExecution({ status: TestRunStatus.PENDING_REVIEW });
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const updated = makeExecution({ status: TestRunStatus.REJECTED });
      prisma._txMock.controlTestExecution.update.mockResolvedValue(updated);
      prisma._txMock.controlTestReviewLog.create.mockResolvedValue({});

      const result = await service.rejectExecution(EXEC_ID, TENANT_ID, { reason: 'Insufficient evidence' }, USER_ID);
      expect(result).toMatchObject({ status: TestRunStatus.REJECTED });
    });
  });

  describe('cancelExecution', () => {
    it('cancels a PLANNED execution', async () => {
      const exec = makeExecution({ status: TestRunStatus.PLANNED });
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const updated = makeExecution({ status: TestRunStatus.CANCELLED });
      prisma._txMock.controlTestExecution.update.mockResolvedValue(updated);
      prisma._txMock.controlTestReviewLog.create.mockResolvedValue({});

      const result = await service.cancelExecution(EXEC_ID, TENANT_ID, { reason: 'Test abandoned' }, USER_ID);
      expect(result).toMatchObject({ status: TestRunStatus.CANCELLED });
    });

    it('cannot cancel a CLOSED execution', async () => {
      prisma.controlTestExecution.findFirst.mockResolvedValue(
        makeExecution({ status: TestRunStatus.CLOSED }),
      );

      await expect(service.cancelExecution(EXEC_ID, TENANT_ID, { reason: 'x' }, USER_ID))
        .rejects.toThrow(BadRequestException);
    });
  });

  describe('createRetest', () => {
    it('creates a retest execution linked to the original', async () => {
      const closedExec = makeExecution({ status: TestRunStatus.CLOSED, control_id: CONTROL_ID, plan_id: PLAN_ID });
      prisma.controlTestExecution.findFirst.mockResolvedValue(closedExec);
      prisma.controlTestExecution.count.mockResolvedValue(5); // → TCE-0006

      const retestExec = makeExecution({
        execution_code: 'TCE-0006',
        is_retest: true,
        original_execution_id: EXEC_ID,
        status: TestRunStatus.PLANNED,
      });

      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
        const fakeTx = {
          controlTestExecution: { create: jest.fn().mockResolvedValue(retestExec) },
          controlTestReviewLog: { create: jest.fn().mockResolvedValue({}) },
        };
        return fn(fakeTx);
      });

      const result = await service.createRetest(
        EXEC_ID, TENANT_ID,
        { reason: 'Retest after fix', testerId: USER_ID },
        USER_ID,
      );

      expect((result as typeof retestExec).is_retest).toBe(true);
      expect((result as typeof retestExec).execution_code).toBe('TCE-0006');
    });

    it('throws BadRequestException when trying to retest a PLANNED execution', async () => {
      prisma.controlTestExecution.findFirst.mockResolvedValue(
        makeExecution({ status: TestRunStatus.PLANNED }),
      );

      await expect(
        service.createRetest(EXEC_ID, TENANT_ID, { reason: 'x' }, USER_ID),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── Evidence ──────────────────────────────────────────────────

  describe('addEvidence', () => {
    it('adds evidence and writes a review log entry', async () => {
      const exec = makeExecution({ status: TestRunStatus.IN_PROGRESS });
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const evidence = {
        id: 'ev-001', execution_id: EXEC_ID, file_name: 'screenshot.png',
        file_type: 'image/png', file_size_bytes: 1024,
        storage_key: 'ct/ev-001', evidence_type: 'SCREENSHOT',
      };

      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
        const fakeTx = {
          controlTestEvidence: { create: jest.fn().mockResolvedValue(evidence) },
          controlTestReviewLog: { create: jest.fn().mockResolvedValue({}) },
        };
        return fn(fakeTx);
      });

      const dto = {
        fileName: 'screenshot.png',
        fileType: 'image/png',
        fileSizeBytes: 1024,
        storageKey: 'ct/ev-001',
        evidenceType: 'SCREENSHOT' as const,
      };

      const result = await service.addEvidence(EXEC_ID, TENANT_ID, USER_ID, dto);
      expect((result as typeof evidence).file_name).toBe('screenshot.png');
    });
  });

  // ── Findings ──────────────────────────────────────────────────

  describe('createFinding', () => {
    it('creates a finding for an execution', async () => {
      const exec = makeExecution();
      prisma.controlTestExecution.findFirst.mockResolvedValue(exec);

      const finding = {
        id: 'f-001', execution_id: EXEC_ID, control_id: CONTROL_ID,
        title: 'Missing MFA', severity: 'HIGH', status: 'OPEN',
      };
      prisma.controlTestFinding.create.mockResolvedValue(finding);

      const dto = {
        title: 'Missing MFA',
        severity: 'HIGH' as const,
      } as Parameters<typeof service.createFinding>[3];

      const result = await service.createFinding(EXEC_ID, TENANT_ID, USER_ID, dto);
      expect((result as typeof finding).title).toBe('Missing MFA');
      expect(prisma.controlTestFinding.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            execution_id: EXEC_ID,
            control_id: CONTROL_ID,
            title: 'Missing MFA',
          }),
        }),
      );
    });
  });

  // ── Tenant isolation ──────────────────────────────────────────

  describe('tenant isolation', () => {
    it('findOnePlan always scopes to tenant_id', async () => {
      prisma.controlTestPlan.findFirst.mockResolvedValue(null);

      await expect(service.findOnePlan(PLAN_ID, 'wrong-tenant'))
        .rejects.toThrow(NotFoundException);

      expect(prisma.controlTestPlan.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenant_id: 'wrong-tenant' }),
        }),
      );
    });

    it('findOneExecution always scopes to tenant_id', async () => {
      prisma.controlTestExecution.findFirst.mockResolvedValue(null);

      await expect(service.findOneExecution(EXEC_ID, 'other-tenant'))
        .rejects.toThrow(NotFoundException);

      expect(prisma.controlTestExecution.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenant_id: 'other-tenant' }),
        }),
      );
    });
  });

  // ── Effectiveness score mapping ───────────────────────────────

  describe('effectiveness scoring (via submitExecution)', () => {
    function mockSubmit(result: TestResult) {
      prisma.controlTestExecution.findFirst.mockResolvedValue(
        makeExecution({ status: TestRunStatus.IN_PROGRESS }),
      );
      const updated = makeExecution({ status: TestRunStatus.PENDING_REVIEW, result, control_id: CONTROL_ID });
      prisma._txMock.controlTestExecution.update.mockResolvedValue(updated);
      prisma._txMock.controlTestReviewLog.create.mockResolvedValue({});
      if (result === TestResult.FAIL || result === TestResult.INEFFECTIVE) {
        prisma.controlTestFinding.create.mockResolvedValue({});
      }
    }

    it('PASS maps to 100% effectiveness', () => {
      // The service calculates effectiveness internally before calling update.
      // We verify the update was called with the right data for each path.
      mockSubmit(TestResult.PASS);
      const dto = { result: TestResult.PASS, observation: 'ok' } as Parameters<typeof service.submitExecution>[2];
      return service.submitExecution(EXEC_ID, TENANT_ID, dto, USER_ID).then(() => {
        const updateCall = prisma._txMock.controlTestExecution.update.mock.calls[0][0];
        expect(updateCall.data.effectiveness_pct).toBe(100);
        expect(updateCall.data.overall_score).toBe(OverallScore.EXCELLENT);
      });
    });

    it('FAIL maps to 20% effectiveness', () => {
      mockSubmit(TestResult.FAIL);
      const dto = { result: TestResult.FAIL, observation: 'fail' } as Parameters<typeof service.submitExecution>[2];
      return service.submitExecution(EXEC_ID, TENANT_ID, dto, USER_ID).then(() => {
        const updateCall = prisma._txMock.controlTestExecution.update.mock.calls[0][0];
        expect(updateCall.data.effectiveness_pct).toBe(20);
        expect(updateCall.data.overall_score).toBe(OverallScore.POOR);
      });
    });

    it('PARTIALLY_EFFECTIVE maps to 60%', () => {
      mockSubmit(TestResult.PARTIALLY_EFFECTIVE);
      const dto = { result: TestResult.PARTIALLY_EFFECTIVE, observation: 'partial' } as Parameters<typeof service.submitExecution>[2];
      return service.submitExecution(EXEC_ID, TENANT_ID, dto, USER_ID).then(() => {
        const updateCall = prisma._txMock.controlTestExecution.update.mock.calls[0][0];
        expect(updateCall.data.effectiveness_pct).toBe(60);
        expect(updateCall.data.overall_score).toBe(OverallScore.FAIR);
      });
    });

    it('INEFFECTIVE maps to 0% and FAILED overall score', () => {
      mockSubmit(TestResult.INEFFECTIVE);
      const dto = { result: TestResult.INEFFECTIVE, observation: 'none' } as Parameters<typeof service.submitExecution>[2];
      return service.submitExecution(EXEC_ID, TENANT_ID, dto, USER_ID).then(() => {
        const updateCall = prisma._txMock.controlTestExecution.update.mock.calls[0][0];
        expect(updateCall.data.effectiveness_pct).toBe(0);
        expect(updateCall.data.overall_score).toBe(OverallScore.FAILED);
      });
    });
  });

  // ── Soft delete ───────────────────────────────────────────────

  describe('deletePlan', () => {
    it('soft-deletes a plan by setting deleted_at', async () => {
      prisma.controlTestPlan.findFirst.mockResolvedValue(makePlan());
      prisma.controlTestPlan.update.mockResolvedValue({});

      await service.deletePlan(PLAN_ID, TENANT_ID, USER_ID);

      expect(prisma.controlTestPlan.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ deleted_at: expect.any(Date) }),
        }),
      );
    });
  });
});
