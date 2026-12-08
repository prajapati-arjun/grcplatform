import { ApprovalStepHandler } from './approval.handler';
import { StepExecutionContext } from '../types/step.types';

describe('ApprovalStepHandler', () => {
  function buildHarness() {
    const taskHandler = {
      execute: jest.fn().mockResolvedValue({
        status: 'success',
        output: { taskId: 'task-1', kind: 'notification' },
      }),
    };
    return { taskHandler };
  }

  function ctx(config: Record<string, unknown>): StepExecutionContext {
    return {
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      workflowId: 'wf-1',
      step: { id: 'step-approval', type: 'approval', name: 'Approve', config },
      triggerPayload: {},
      prismaTenantClient: {} as any,
      createdBy: 'creator-1',
    };
  }

  it('creates an approval task and returns waiting with default 7-day timer', async () => {
    const { taskHandler } = buildHarness();
    const handler = new ApprovalStepHandler(taskHandler as any);

    const before = Date.now();
    const result = await handler.execute(
      ctx({ approverUserId: 'approver-1' }),
    );
    const after = Date.now();

    expect(taskHandler.execute).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('waiting');
    if (result.status === 'waiting') {
      const ts = result.resumeAt.getTime();
      const sevenDays = 7 * 24 * 60 * 60 * 1000;
      expect(ts).toBeGreaterThanOrEqual(before + sevenDays);
      expect(ts).toBeLessThanOrEqual(after + sevenDays + 100);
      expect(result.reason).toBe('approval_pending');
    }
  });

  it('honors autoApproveAfterDays override', async () => {
    const { taskHandler } = buildHarness();
    const handler = new ApprovalStepHandler(taskHandler as any);
    const before = Date.now();
    const result = await handler.execute(
      ctx({ approverUserId: 'approver-1', autoApproveAfterDays: 1 }),
    );
    const after = Date.now();
    expect(result.status).toBe('waiting');
    if (result.status === 'waiting') {
      const ts = result.resumeAt.getTime();
      const oneDay = 24 * 60 * 60 * 1000;
      expect(ts).toBeGreaterThanOrEqual(before + oneDay);
      expect(ts).toBeLessThanOrEqual(after + oneDay + 100);
    }
  });

  it('forwards approverRoleCode to the underlying task handler', async () => {
    const { taskHandler } = buildHarness();
    const handler = new ApprovalStepHandler(taskHandler as any);
    await handler.execute(
      ctx({ approverRoleCode: 'COMPLIANCE_MANAGER' }),
    );

    const arg = taskHandler.execute.mock.calls[0][0];
    expect(arg.step.type).toBe('task');
    expect(arg.step.config.assigneeRoleCode).toBe('COMPLIANCE_MANAGER');
  });

  it('returns failed when underlying task creation fails', async () => {
    const taskHandler = {
      execute: jest
        .fn()
        .mockResolvedValue({ status: 'failed', error: 'no_assignee' }),
    };
    const handler = new ApprovalStepHandler(taskHandler as any);
    const result = await handler.execute(ctx({}));
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toContain('no_assignee');
    }
  });
});
