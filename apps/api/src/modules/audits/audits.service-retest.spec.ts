/**
 * Unit tests — AuditsService.requestRetest + listRetests.
 *
 * The critical assertions:
 *   - Cross-tenant audit id ⇒ NotFound (no row created).
 *   - Cross-tenant or wrong-audit finding id ⇒ NotFound (no row).
 *   - Successful retest fires the workflow trigger with the REQUEST's
 *     tenantId (NOT a tenantId from the body — bodies don't control
 *     tenant routing here).
 *   - Workflow dispatcher failure does NOT fail the retest creation
 *     (best-effort fan-out).
 *   - Retest payload includes findingId + auditId + retestId.
 */

import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../database/prisma.service';
import { AuditsService } from './audits.service';
import type { AuditSamplingService } from './audit-sampling.service';
import type { WorkflowTriggerDispatcher } from '../workflows/workflow-trigger-dispatcher.service';

const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';
const AUDIT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FINDING_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const USER_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

function buildService() {
  const prisma = {
    audit: {
      findFirst: jest.fn().mockResolvedValue({ id: AUDIT_ID }),
    },
    finding: {
      findFirst: jest.fn().mockResolvedValue({ id: FINDING_ID }),
    },
    auditRetest: {
      create: jest.fn().mockImplementation(async ({ data }) => ({
        id: 'retest-1',
        ...data,
        requestedAt: new Date('2026-05-02T00:00:00Z'),
      })),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  } as unknown as PrismaService;

  const samplingService = {} as AuditSamplingService;

  const dispatcher = {
    dispatch: jest.fn().mockResolvedValue({ dispatched: [], errors: [] }),
  } as unknown as jest.Mocked<WorkflowTriggerDispatcher>;

  const service = new AuditsService(prisma, samplingService, dispatcher);
  return { service, prisma: prisma as any, dispatcher };
}

describe('AuditsService.requestRetest', () => {
  it('cross-tenant audit id throws NotFound — no row, no dispatch', async () => {
    const { service, prisma, dispatcher } = buildService();
    prisma.audit.findFirst.mockResolvedValueOnce(null); // tenant B has no such audit

    await expect(
      service.requestRetest(
        AUDIT_ID,
        FINDING_ID,
        TENANT_B,
        { reason: 'r' },
        USER_ID,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.auditRetest.create).not.toHaveBeenCalled();
    expect(dispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('finding scoped to a different audit throws NotFound', async () => {
    const { service, prisma, dispatcher } = buildService();
    prisma.finding.findFirst.mockResolvedValueOnce(null);

    await expect(
      service.requestRetest(
        AUDIT_ID,
        FINDING_ID,
        TENANT_A,
        { reason: 'r' },
        USER_ID,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.auditRetest.create).not.toHaveBeenCalled();
    expect(dispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('happy path: persists retest + fires workflow trigger with request tenant', async () => {
    const { service, prisma, dispatcher } = buildService();

    const out = await service.requestRetest(
      AUDIT_ID,
      FINDING_ID,
      TENANT_A,
      { reason: 'remediation done', assigneeUserId: 'tester-1' },
      USER_ID,
    );

    expect(prisma.auditRetest.create).toHaveBeenCalledWith({
      data: {
        tenantId: TENANT_A,
        auditId: AUDIT_ID,
        findingId: FINDING_ID,
        requestedBy: USER_ID,
        assigneeUserId: 'tester-1',
        reason: 'remediation done',
        status: 'pending',
      },
    });

    expect(dispatcher.dispatch).toHaveBeenCalledWith({
      eventType: 'finding.retest_requested',
      tenantId: TENANT_A, // ← the REQUEST's tenant, not from the body
      payload: {
        findingId: FINDING_ID,
        auditId: AUDIT_ID,
        retestId: 'retest-1',
      },
      actorUserId: USER_ID,
    });

    expect(out.id).toBe('retest-1');
  });

  it('defaults assignee to requester when omitted', async () => {
    const { service, prisma } = buildService();

    await service.requestRetest(AUDIT_ID, FINDING_ID, TENANT_A, {}, USER_ID);

    expect(prisma.auditRetest.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        assigneeUserId: USER_ID,
        requestedBy: USER_ID,
        reason: null,
      }),
    });
  });

  it('workflow dispatcher failure does NOT fail the retest creation', async () => {
    const { service, prisma, dispatcher } = buildService();
    dispatcher.dispatch.mockRejectedValueOnce(new Error('queue down'));

    const out = await service.requestRetest(
      AUDIT_ID,
      FINDING_ID,
      TENANT_A,
      { reason: 'r' },
      USER_ID,
    );

    expect(out.id).toBe('retest-1');
    expect(prisma.auditRetest.create).toHaveBeenCalled();
  });
});

describe('AuditsService.listRetests', () => {
  it('cross-tenant audit id throws NotFound', async () => {
    const { service, prisma } = buildService();
    prisma.audit.findFirst.mockResolvedValueOnce(null);

    await expect(
      service.listRetests(AUDIT_ID, FINDING_ID, TENANT_B, {} as any),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.auditRetest.findMany).not.toHaveBeenCalled();
  });

  it('queries are scoped to (tenant, audit, finding)', async () => {
    const { service, prisma } = buildService();
    prisma.auditRetest.findMany.mockResolvedValue([
      { id: 'r1', status: 'pending' },
    ]);
    prisma.auditRetest.count.mockResolvedValue(1);

    const out = await service.listRetests(AUDIT_ID, FINDING_ID, TENANT_A, {
      page: 1,
      limit: 20,
    } as any);

    expect(prisma.auditRetest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT_A, auditId: AUDIT_ID, findingId: FINDING_ID },
      }),
    );
    expect(out.data).toHaveLength(1);
    expect(out.meta.total).toBe(1);
  });
});
