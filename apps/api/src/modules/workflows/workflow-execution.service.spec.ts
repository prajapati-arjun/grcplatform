import { NotFoundException } from '@nestjs/common';
import { WorkflowExecutionService } from './workflow-execution.service';

describe('WorkflowExecutionService', () => {
  function buildHarness() {
    const prisma = {
      workflow: {
        findFirst: jest.fn(),
      },
      workflowExecution: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn(),
      },
      userTenant: {
        findFirst: jest.fn().mockResolvedValue({
          user_id: 'system-user',
          user: { email: 'sys@example.com' },
        }),
      },
      activityLog: {
        create: jest.fn().mockResolvedValue({ id: 'log-1' }),
      },
    } as any;
    const queue = {
      add: jest.fn().mockResolvedValue({ id: 'job-1' }),
    } as any;

    const service = new WorkflowExecutionService(prisma, queue);
    return { service, prisma, queue };
  }

  describe('enqueue', () => {
    it('refuses to create execution for a workflow in another tenant', async () => {
      const { service, prisma, queue } = buildHarness();
      prisma.workflow.findFirst.mockResolvedValue(null);

      await expect(
        service.enqueue('tenant-a', 'wf-belongs-to-b', 'manual', {}),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.workflowExecution.create).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('creates a pending execution row and enqueues a Bull job', async () => {
      const { service, prisma, queue } = buildHarness();
      prisma.workflow.findFirst.mockResolvedValue({
        id: 'wf-1',
        tenantId: 'tenant-a',
        isActive: true,
      });
      prisma.workflowExecution.create.mockResolvedValue({
        id: 'exec-1',
        tenantId: 'tenant-a',
        workflowId: 'wf-1',
        status: 'pending',
      });

      const out = await service.enqueue(
        'tenant-a',
        'wf-1',
        'finding.created',
        { findingId: 'f1' },
        'user-1',
      );

      expect(out).toEqual({ executionId: 'exec-1', status: 'pending' });
      expect(prisma.workflowExecution.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: 'tenant-a',
            workflowId: 'wf-1',
            triggerType: 'finding.created',
            status: 'pending',
            createdBy: 'user-1',
          }),
        }),
      );
      expect(queue.add).toHaveBeenCalledWith(
        'run',
        expect.objectContaining({ tenantId: 'tenant-a', executionId: 'exec-1' }),
        expect.any(Object),
      );
    });

    it('throws when workflow exists but is inactive', async () => {
      const { service, prisma } = buildHarness();
      prisma.workflow.findFirst.mockResolvedValue({
        id: 'wf-1',
        tenantId: 'tenant-a',
        isActive: false,
      });

      await expect(
        service.enqueue('tenant-a', 'wf-1', 'manual', {}),
      ).rejects.toThrow(/inactive/i);
    });
  });

  describe('findExecution', () => {
    it('returns execution scoped to tenant', async () => {
      const { service, prisma } = buildHarness();
      prisma.workflowExecution.findFirst.mockResolvedValue({
        id: 'exec-1',
        tenantId: 'tenant-a',
      });
      const out = await service.findExecution('tenant-a', 'exec-1');
      expect(out).toMatchObject({ id: 'exec-1' });
      expect(prisma.workflowExecution.findFirst).toHaveBeenCalledWith({
        where: { id: 'exec-1', tenantId: 'tenant-a' },
      });
    });

    it('throws NotFound when execution does not match tenant', async () => {
      const { service, prisma } = buildHarness();
      prisma.workflowExecution.findFirst.mockResolvedValue(null);
      await expect(
        service.findExecution('tenant-a', 'exec-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('listForWorkflow', () => {
    it('returns paginated executions for the workflow', async () => {
      const { service, prisma } = buildHarness();
      prisma.workflow.findFirst.mockResolvedValue({
        id: 'wf-1',
        tenantId: 'tenant-a',
      });
      prisma.workflowExecution.findMany.mockResolvedValue([{ id: 'e1' }]);
      prisma.workflowExecution.count.mockResolvedValue(1);
      const out = await service.listForWorkflow('tenant-a', 'wf-1', {
        page: 1,
        limit: 20,
      });
      expect(out.data).toHaveLength(1);
      expect(out.meta.total).toBe(1);
    });

    it('throws NotFound when workflow is in another tenant', async () => {
      const { service, prisma } = buildHarness();
      prisma.workflow.findFirst.mockResolvedValue(null);
      await expect(
        service.listForWorkflow('tenant-a', 'wf-x', { page: 1, limit: 20 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('appendStepLog / markCompleted / markFailed', () => {
    it('appendStepLog appends to existing array via tenant-scoped where', async () => {
      const { service, prisma } = buildHarness();
      prisma.workflowExecution.findFirst.mockResolvedValue({
        id: 'exec-1',
        stepsLog: [{ stepId: 'a', status: 'success' }],
      });
      await service.appendStepLog('tenant-a', 'exec-1', {
        stepId: 'b',
        type: 'notification',
        status: 'success',
        startedAt: '2026-05-03T00:00:00.000Z',
      });
      // Tenant-scoped read.
      expect(prisma.workflowExecution.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'exec-1', tenantId: 'tenant-a' },
        }),
      );
      const args = prisma.workflowExecution.updateMany.mock.calls[0][0];
      expect(args.where).toEqual({ id: 'exec-1', tenantId: 'tenant-a' });
      expect(args.data.stepsLog).toHaveLength(2);
      expect(args.data.stepsLog[1].stepId).toBe('b');
    });

    it('markCompleted sets status + completedAt + tenant-scoped where + audit log', async () => {
      const { service, prisma } = buildHarness();
      await service.markCompleted('tenant-a', 'exec-1');
      const args = prisma.workflowExecution.updateMany.mock.calls[0][0];
      expect(args.where).toEqual({ id: 'exec-1', tenantId: 'tenant-a' });
      expect(args.data.status).toBe('completed');
      expect(args.data.completedAt).toBeInstanceOf(Date);
      expect(prisma.activityLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenant_id: 'tenant-a',
            entity_id: 'exec-1',
            entity_type: 'workflow_executions',
            action: 'WORKFLOW_EXECUTION_COMPLETED',
          }),
        }),
      );
    });

    it('markFailed sets status + errorMessage + tenant-scoped where + audit log', async () => {
      const { service, prisma } = buildHarness();
      await service.markFailed('tenant-a', 'exec-1', 'kaboom');
      const args = prisma.workflowExecution.updateMany.mock.calls[0][0];
      expect(args.where).toEqual({ id: 'exec-1', tenantId: 'tenant-a' });
      expect(args.data.status).toBe('failed');
      expect(args.data.errorMessage).toBe('kaboom');
      expect(prisma.activityLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'WORKFLOW_EXECUTION_FAILED',
            metadata: expect.objectContaining({ error: 'kaboom' }),
          }),
        }),
      );
    });

    it('markRunning sets status + startedAt + tenant-scoped where + audit log', async () => {
      const { service, prisma } = buildHarness();
      await service.markRunning('tenant-a', 'exec-1');
      const args = prisma.workflowExecution.updateMany.mock.calls[0][0];
      expect(args.where).toEqual({ id: 'exec-1', tenantId: 'tenant-a' });
      expect(args.data.status).toBe('running');
      expect(args.data.startedAt).toBeInstanceOf(Date);
      expect(prisma.activityLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'WORKFLOW_EXECUTION_STARTED',
          }),
        }),
      );
    });

    it('does not throw when audit log write fails', async () => {
      const { service, prisma } = buildHarness();
      prisma.activityLog.create.mockRejectedValueOnce(new Error('db'));
      // Should still resolve cleanly — state transition must not be
      // blocked by audit failure.
      await expect(
        service.markCompleted('tenant-a', 'exec-1'),
      ).resolves.toBeUndefined();
    });
  });
});
