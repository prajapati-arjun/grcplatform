import { WorkflowTriggerDispatcher } from './workflow-trigger-dispatcher.service';

describe('WorkflowTriggerDispatcher', () => {
  function buildHarness() {
    const prisma = {
      workflow: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as any;
    const execService = {
      enqueue: jest.fn().mockResolvedValue({
        executionId: 'exec-1',
        status: 'pending',
      }),
    } as any;
    const dispatcher = new WorkflowTriggerDispatcher(prisma, execService);
    return { dispatcher, prisma, execService };
  }

  it('subscribes to all required trigger types', () => {
    const { dispatcher } = buildHarness();
    const types = dispatcher.getSupportedTriggerTypes();
    // At least the 6 the plan requires.
    expect(types).toEqual(
      expect.arrayContaining([
        'finding.created',
        'finding.severity_high_or_critical',
        'finding.overdue',
        'risk.threshold_breached',
        'audit.opened',
        'evidence.expiring_soon',
      ]),
    );
    expect(types.length).toBeGreaterThanOrEqual(6);
  });

  it('queries workflows scoped to tenant + trigger + isActive only', async () => {
    const { dispatcher, prisma, execService } = buildHarness();
    prisma.workflow.findMany.mockResolvedValue([
      { id: 'wf-1', tenantId: 'tenant-a' },
      { id: 'wf-2', tenantId: 'tenant-a' },
    ]);

    await dispatcher.dispatch({
      eventType: 'finding.created',
      tenantId: 'tenant-a',
      payload: { findingId: 'f1' },
    });

    expect(prisma.workflow.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-a',
        trigger: 'finding.created',
        isActive: true,
        deletedAt: null,
      },
      select: { id: true, tenantId: true },
    });
    expect(execService.enqueue).toHaveBeenCalledTimes(2);
    expect(execService.enqueue).toHaveBeenCalledWith(
      'tenant-a',
      'wf-1',
      'finding.created',
      { findingId: 'f1' },
      undefined,
    );
  });

  it('cross-tenant safety: never enqueues a workflow whose tenantId differs from the event tenant', async () => {
    const { dispatcher, prisma, execService } = buildHarness();
    // Even if the DB returns a foreign-tenant row (which RLS would
    // normally prevent), the dispatcher still filters defensively.
    prisma.workflow.findMany.mockResolvedValue([
      { id: 'wf-foreign', tenantId: 'tenant-b' },
    ]);

    await dispatcher.dispatch({
      eventType: 'finding.created',
      tenantId: 'tenant-a',
      payload: { findingId: 'f1' },
    });

    expect(execService.enqueue).not.toHaveBeenCalled();
  });

  it('continues dispatching when one enqueue fails', async () => {
    const { dispatcher, prisma, execService } = buildHarness();
    prisma.workflow.findMany.mockResolvedValue([
      { id: 'wf-1', tenantId: 'tenant-a' },
      { id: 'wf-2', tenantId: 'tenant-a' },
    ]);
    execService.enqueue
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ executionId: 'exec-2', status: 'pending' });

    const result = await dispatcher.dispatch({
      eventType: 'finding.created',
      tenantId: 'tenant-a',
      payload: {},
    });

    expect(execService.enqueue).toHaveBeenCalledTimes(2);
    expect(result.dispatched).toEqual(['exec-2']);
    expect(result.errors).toHaveLength(1);
  });

  it('rejects unknown trigger types', async () => {
    const { dispatcher, prisma } = buildHarness();
    const result = await dispatcher.dispatch({
      eventType: 'totally.fake.trigger' as any,
      tenantId: 'tenant-a',
      payload: {},
    });
    expect(result.dispatched).toEqual([]);
    expect(result.errors[0]).toMatch(/unknown_trigger/);
    expect(prisma.workflow.findMany).not.toHaveBeenCalled();
  });
});
