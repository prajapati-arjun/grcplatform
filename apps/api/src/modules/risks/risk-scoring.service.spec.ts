/**
 * RiskScoringService unit tests.
 *
 * Strategy: stub PrismaService at the method level (findFirst, findMany,
 * updateMany) and the WorkflowTriggerDispatcher. No real DB calls.
 *
 * Coverage:
 *   1. Zero coverage + zero treatment   → residual ≈ inherent
 *   2. Full coverage (5+) + zero treat  → expected reductions
 *   3. Half coverage + half treatment   → expected mid-range numbers
 *   4. Threshold breach (cross UP)      → dispatcher fired
 *   5. No breach (already above before) → dispatcher NOT fired
 *   6. Cross-tenant isolation           → tenant_id pinned in WHERE
 *   7. RETIRED controls don't count
 *   8. recomputeAllForTenant pages
 */

import {
  RiskScoringService,
  RISK_THRESHOLD,
  COVERAGE_LIKELIHOOD_W,
  COVERAGE_IMPACT_W,
  TREATMENT_LIKELIHOOD_W,
  TREATMENT_IMPACT_W,
  FULL_COVERAGE_CONTROL_COUNT,
} from './risk-scoring.service';
import type { WorkflowTriggerDispatcher } from '../workflows/workflow-trigger-dispatcher.service';
import type { PrismaService } from '../../database/prisma.service';

interface FakePrisma {
  risk: {
    findFirst: jest.Mock;
    findMany: jest.Mock;
    updateMany: jest.Mock;
  };
  riskControlLink: {
    findMany: jest.Mock;
  };
  withTenantTransaction: jest.Mock;
}

interface FakeDispatcher {
  dispatch: jest.Mock;
}

const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';
const RISK_ID = '33333333-3333-3333-3333-333333333333';

function buildHarness(opts?: {
  inherentLikelihood?: number;
  inherentImpact?: number;
  prevResidualScore?: number;
  treatmentStatus?: string;
  links?: Array<{
    effectiveness: string;
    control: { status: string; deleted_at: Date | null } | null;
  }>;
}) {
  const prisma: FakePrisma = {
    risk: {
      findFirst: jest.fn().mockResolvedValue({
        id: RISK_ID,
        tenant_id: TENANT_A,
        inherent_likelihood: opts?.inherentLikelihood ?? 5,
        inherent_impact: opts?.inherentImpact ?? 5,
        residual_score: opts?.prevResidualScore ?? 25,
        treatment_status: opts?.treatmentStatus ?? 'NOT_STARTED',
        status: 'OPEN',
      }),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    riskControlLink: {
      findMany: jest.fn().mockResolvedValue(opts?.links ?? []),
    },
    withTenantTransaction: jest.fn(async (_tenant: string, fn: any) => fn()),
  };
  const dispatcher: FakeDispatcher = {
    dispatch: jest.fn().mockResolvedValue({ dispatched: [], errors: [] }),
  };
  const service = new RiskScoringService(
    prisma as unknown as PrismaService,
    dispatcher as unknown as WorkflowTriggerDispatcher,
  );
  return { service, prisma, dispatcher };
}

describe('RiskScoringService', () => {
  describe('computeResidual', () => {
    it('returns inherent values when there are no controls and no treatment', async () => {
      const { service } = buildHarness({
        inherentLikelihood: 4,
        inherentImpact: 4,
        treatmentStatus: 'NOT_STARTED',
        links: [],
      });

      const out = await service.computeResidual(TENANT_A, RISK_ID);

      // No coverage, no treatment → residual = inherent.
      expect(out.likelihood).toBeCloseTo(4, 2);
      expect(out.impact).toBeCloseTo(4, 2);
      expect(out.score).toBeCloseTo(16, 2);
      expect(out.activeControlCount).toBe(0);
      expect(out.controlCoverage).toBe(0);
      expect(out.treatmentEffect).toBe(0);
    });

    it('applies the configured reductions at full coverage with zero treatment', async () => {
      // FULL_COVERAGE_CONTROL_COUNT (5) NOT_ASSESSED links → coverage = 1.0
      // but treatment_effect average = 0 because NOT_ASSESSED is 0.
      const links = Array.from(
        { length: FULL_COVERAGE_CONTROL_COUNT },
        () => ({
          effectiveness: 'NOT_ASSESSED',
          control: { status: 'ACTIVE', deleted_at: null as Date | null },
        }),
      );
      const { service } = buildHarness({
        inherentLikelihood: 5,
        inherentImpact: 5,
        treatmentStatus: 'NOT_STARTED',
        links,
      });

      const out = await service.computeResidual(TENANT_A, RISK_ID);

      // residual_likelihood = 5 * (1 - 1.0 * 0.6) * 1 = 2.0
      // residual_impact     = 5 * (1 - 1.0 * 0.4) * 1 = 3.0
      const expectedL = 5 * (1 - COVERAGE_LIKELIHOOD_W);
      const expectedI = 5 * (1 - COVERAGE_IMPACT_W);
      expect(out.likelihood).toBeCloseTo(expectedL, 2);
      expect(out.impact).toBeCloseTo(expectedI, 2);
      expect(out.score).toBeCloseTo(expectedL * expectedI, 2);
      expect(out.controlCoverage).toBe(1);
      expect(out.activeControlCount).toBe(FULL_COVERAGE_CONTROL_COUNT);
    });

    it('combines half coverage with half treatment effectiveness', async () => {
      // 3 active controls = 60% coverage; capped at <1.
      // 2 EFFECTIVE + 1 INEFFECTIVE → avg = (1+1+0)/3 ≈ 0.667
      // treatment_status = IN_PROGRESS → +0.25
      // treatmentEffect ≈ min(0.917, 1) = 0.917
      const links = [
        {
          effectiveness: 'EFFECTIVE',
          control: { status: 'ACTIVE', deleted_at: null as Date | null },
        },
        {
          effectiveness: 'EFFECTIVE',
          control: { status: 'ACTIVE', deleted_at: null as Date | null },
        },
        {
          effectiveness: 'INEFFECTIVE',
          control: { status: 'ACTIVE', deleted_at: null as Date | null },
        },
      ];
      const { service } = buildHarness({
        inherentLikelihood: 4,
        inherentImpact: 4,
        treatmentStatus: 'IN_PROGRESS',
        links,
      });

      const out = await service.computeResidual(TENANT_A, RISK_ID);

      const coverage = 3 / FULL_COVERAGE_CONTROL_COUNT; // 0.6
      const linkAvg = 2 / 3;
      const treatmentEffect = Math.min(linkAvg + 0.25, 1);

      const expectedL =
        4 *
        (1 - coverage * COVERAGE_LIKELIHOOD_W) *
        (1 - treatmentEffect * TREATMENT_LIKELIHOOD_W);
      const expectedI =
        4 *
        (1 - coverage * COVERAGE_IMPACT_W) *
        (1 - treatmentEffect * TREATMENT_IMPACT_W);

      expect(out.likelihood).toBeCloseTo(expectedL, 2);
      expect(out.impact).toBeCloseTo(expectedI, 2);
      expect(out.score).toBeCloseTo(expectedL * expectedI, 2);
      expect(out.activeControlCount).toBe(3);
    });

    it('ignores RETIRED, DRAFT, and soft-deleted controls', async () => {
      const links = [
        {
          effectiveness: 'EFFECTIVE',
          control: { status: 'RETIRED', deleted_at: null as Date | null },
        },
        {
          effectiveness: 'EFFECTIVE',
          control: { status: 'DRAFT', deleted_at: null as Date | null },
        },
        {
          effectiveness: 'EFFECTIVE',
          control: { status: 'ACTIVE', deleted_at: new Date() },
        },
        {
          effectiveness: 'EFFECTIVE',
          control: { status: 'ACTIVE', deleted_at: null as Date | null },
        },
      ];
      const { service } = buildHarness({
        inherentLikelihood: 5,
        inherentImpact: 5,
        treatmentStatus: 'NOT_STARTED',
        links,
      });

      const out = await service.computeResidual(TENANT_A, RISK_ID);

      // Only the last link counts (status=ACTIVE + not deleted).
      expect(out.activeControlCount).toBe(1);
    });

    it('throws NotFoundException when the risk does not exist', async () => {
      const { service, prisma } = buildHarness();
      prisma.risk.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.computeResidual(TENANT_A, RISK_ID),
      ).rejects.toThrow(/not found/i);
    });
  });

  describe('recomputeAndPersist', () => {
    it('writes residual fields tenant-scoped via updateMany', async () => {
      const { service, prisma } = buildHarness({
        inherentLikelihood: 5,
        inherentImpact: 5,
        prevResidualScore: 25,
        treatmentStatus: 'NOT_STARTED',
        links: [],
      });

      await service.recomputeAndPersist(TENANT_A, RISK_ID);

      expect(prisma.risk.updateMany).toHaveBeenCalledWith({
        where: { id: RISK_ID, tenant_id: TENANT_A, deleted_at: null },
        data: expect.objectContaining({
          residual_likelihood: expect.any(Number),
          residual_impact: expect.any(Number),
          residual_score: expect.any(Number),
        }),
      });
    });

    it('fires risk.threshold_breached when residual crosses UP', async () => {
      // Inherent 5x5=25, no controls → residual = 25 (above 15).
      // Previous residual_score = 10 (below 15) → crossing UP.
      const { service, dispatcher } = buildHarness({
        inherentLikelihood: 5,
        inherentImpact: 5,
        prevResidualScore: 10,
        links: [],
      });

      await service.recomputeAndPersist(TENANT_A, RISK_ID);

      expect(dispatcher.dispatch).toHaveBeenCalledWith({
        eventType: 'risk.threshold_breached',
        tenantId: TENANT_A,
        payload: expect.objectContaining({
          riskId: RISK_ID,
          residualScore: expect.any(Number),
          threshold: RISK_THRESHOLD,
        }),
      });
    });

    it('does NOT fire trigger when previous score was already above threshold', async () => {
      const { service, dispatcher } = buildHarness({
        inherentLikelihood: 5,
        inherentImpact: 5,
        prevResidualScore: 20, // already breached
        links: [],
      });

      await service.recomputeAndPersist(TENANT_A, RISK_ID);

      expect(dispatcher.dispatch).not.toHaveBeenCalled();
    });

    it('does NOT fire trigger when residual stays below threshold', async () => {
      // Inherent 2x2=4, no controls → residual=4, well below 15.
      const { service, dispatcher } = buildHarness({
        inherentLikelihood: 2,
        inherentImpact: 2,
        prevResidualScore: 4,
        links: [],
      });

      await service.recomputeAndPersist(TENANT_A, RISK_ID);

      expect(dispatcher.dispatch).not.toHaveBeenCalled();
    });

    it('cross-tenant isolation: every read pins tenant_id in the WHERE', async () => {
      const { service, prisma } = buildHarness();

      await service.recomputeAndPersist(TENANT_B, RISK_ID);

      // findFirst on the risk
      expect(prisma.risk.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: RISK_ID,
            tenant_id: TENANT_B,
          }),
        }),
      );
      // findMany on the links
      expect(prisma.riskControlLink.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenant_id: TENANT_B,
            risk_id: RISK_ID,
          }),
        }),
      );
      // updateMany write
      expect(prisma.risk.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: RISK_ID,
            tenant_id: TENANT_B,
          }),
        }),
      );
    });

    it('returns the updated risk row after persist', async () => {
      const { service, prisma } = buildHarness();
      prisma.risk.findFirst
        .mockResolvedValueOnce({
          id: RISK_ID,
          tenant_id: TENANT_A,
          inherent_likelihood: 3,
          inherent_impact: 3,
          residual_score: 9,
          treatment_status: 'NOT_STARTED',
        })
        .mockResolvedValueOnce({
          id: RISK_ID,
          tenant_id: TENANT_A,
          residual_score: 9,
        });

      const out = (await service.recomputeAndPersist(
        TENANT_A,
        RISK_ID,
      )) as { id: string };

      expect(out.id).toBe(RISK_ID);
    });

    it('a dispatcher failure does not prevent the risk update', async () => {
      const { service, prisma, dispatcher } = buildHarness({
        inherentLikelihood: 5,
        inherentImpact: 5,
        prevResidualScore: 1, // breach incoming
      });
      dispatcher.dispatch.mockRejectedValueOnce(new Error('queue down'));

      await expect(
        service.recomputeAndPersist(TENANT_A, RISK_ID),
      ).resolves.toBeDefined();
      expect(prisma.risk.updateMany).toHaveBeenCalled();
    });
  });

  describe('recomputeAllForTenant', () => {
    it('paginates through all risks and counts updates / skips', async () => {
      const { service, prisma } = buildHarness();
      // Two pages of 2 + final empty page (well, less-than-batchSize).
      prisma.risk.findMany
        .mockResolvedValueOnce([{ id: 'r-1' }, { id: 'r-2' }])
        .mockResolvedValueOnce([{ id: 'r-3' }]);

      const result = await service.recomputeAllForTenant(TENANT_A, 2);

      expect(result.updated).toBe(3);
      expect(result.skipped).toBe(0);
      expect(prisma.risk.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenant_id: TENANT_A }),
        }),
      );
    });

    it('counts a per-risk failure as skipped without aborting the batch', async () => {
      const { service, prisma } = buildHarness();
      prisma.risk.findMany.mockResolvedValueOnce([
        { id: 'r-1' },
        { id: 'r-2' },
      ]);
      // One findFirst inside recomputeAndPersist returns null → throws.
      prisma.risk.findFirst
        .mockResolvedValueOnce(null) // r-1: not found
        .mockResolvedValueOnce({
          id: 'r-2',
          tenant_id: TENANT_A,
          inherent_likelihood: 2,
          inherent_impact: 2,
          residual_score: 4,
          treatment_status: 'NOT_STARTED',
        })
        .mockResolvedValueOnce({
          id: 'r-2',
          tenant_id: TENANT_A,
          residual_score: 4,
        });

      const result = await service.recomputeAllForTenant(TENANT_A, 100);

      expect(result.updated).toBe(1);
      expect(result.skipped).toBe(1);
    });
  });
});
