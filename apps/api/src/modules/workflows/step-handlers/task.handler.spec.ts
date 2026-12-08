import { TaskStepHandler } from './task.handler';
import { StepExecutionContext } from '../types/step.types';

describe('TaskStepHandler', () => {
  function buildHarness() {
    const notificationsService = {
      // C3 fix: handler now routes the in-app TASK insert through
      // `createWithClient` (RLS-bound transaction client). The legacy
      // `create` is kept on the mock for safety in case other code
      // paths land here later.
      create: jest.fn().mockResolvedValue({ id: 'task-notif-1' }),
      createWithClient: jest.fn().mockResolvedValue({ id: 'task-notif-1' }),
    };
    const capaCreate = jest.fn();
    const userTenantFind = jest.fn().mockResolvedValue(null);
    const prisma = {
      capaAction: { create: capaCreate },
      userTenant: { findFirst: userTenantFind },
      notification: { create: jest.fn() },
    } as any;

    const handler = new TaskStepHandler(notificationsService as any);
    return { handler, notificationsService, prisma, capaCreate, userTenantFind };
  }

  function ctx(
    config: Record<string, unknown>,
    overrides: Partial<StepExecutionContext> = {},
  ): StepExecutionContext {
    return {
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      workflowId: 'wf-1',
      step: { id: 'step-task', type: 'task', name: 'Task', config },
      triggerPayload: {},
      prismaTenantClient: {
        capaAction: { create: jest.fn() },
        userTenant: { findFirst: jest.fn().mockResolvedValue(null) },
      } as any,
      createdBy: null,
      ...overrides,
    };
  }

  it('creates a CAPA-backed task when triggerPayload includes findingId', async () => {
    const { handler } = buildHarness();
    const capaCreate = jest.fn().mockResolvedValue({ id: 'capa-1' });
    const userTenantFind = jest.fn().mockResolvedValue(null);
    const prisma = {
      capaAction: { create: capaCreate },
      userTenant: { findFirst: userTenantFind },
    } as any;

    const result = await handler.execute(
      ctx(
        {
          title: 'Remediate finding',
          description: 'Do the thing',
          assigneeUserId: 'assignee-1',
          dueInDays: 7,
        },
        {
          triggerPayload: { findingId: 'fnd-1' },
          prismaTenantClient: prisma,
        },
      ),
    );

    expect(capaCreate).toHaveBeenCalledTimes(1);
    const args = capaCreate.mock.calls[0][0];
    expect(args.data).toMatchObject({
      tenant_id: 'tenant-1',
      finding_id: 'fnd-1',
      assignee_id: 'assignee-1',
      title: 'Remediate finding',
    });
    expect(result.status).toBe('success');
    if (result.status === 'success') {
      expect(result.output).toMatchObject({ taskId: 'capa-1', kind: 'capa' });
    }
  });

  it('falls back to in-app TASK notification (via tenant-bound createWithClient) when no findingId in payload', async () => {
    const { handler, notificationsService } = buildHarness();

    const result = await handler.execute(
      ctx({
        title: 'Review evidence',
        assigneeUserId: 'user-1',
      }),
    );

    expect(notificationsService.createWithClient).toHaveBeenCalledWith(
      expect.anything(), // prismaTenantClient
      expect.objectContaining({
        userId: 'user-1',
        tenantId: 'tenant-1',
        title: 'Review evidence',
        type: 'TASK',
      }),
    );
    expect(result.status).toBe('success');
    if (result.status === 'success') {
      expect((result.output as any).kind).toBe('notification');
    }
  });

  it('M2: assignee role-code lookup queries userTenant with snake_case Prisma field names', async () => {
    // The Prisma model `UserTenant` uses snake_case field names —
    // this test guards the handler from regressing to camelCase
    // (which would silently null out the lookup).
    const userTenantFind = jest
      .fn()
      .mockResolvedValue({ user_id: 'role-user-9' });
    const prisma = {
      capaAction: { create: jest.fn() },
      userTenant: { findFirst: userTenantFind },
    } as any;
    const { handler, notificationsService } = buildHarness();

    const result = await handler.execute(
      ctx(
        {
          title: 'Role-resolved task',
          assigneeRoleCode: 'GRC_ADMIN',
        },
        { prismaTenantClient: prisma },
      ),
    );

    expect(userTenantFind).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenant_id: 'tenant-1',
          role: { code: 'GRC_ADMIN' },
        }),
        select: expect.objectContaining({ user_id: true }),
      }),
    );
    expect(notificationsService.createWithClient).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: 'role-user-9' }),
    );
    expect(result.status).toBe('success');
  });

  it('returns no_assignee when no user can be resolved', async () => {
    const { handler } = buildHarness();

    const result = await handler.execute(
      ctx({
        title: 'Anything',
      }),
    );

    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toBe('no_assignee');
    }
  });

  it('returns failed when CAPA create throws', async () => {
    const { handler } = buildHarness();
    const capaCreate = jest.fn().mockRejectedValue(new Error('db down'));
    const prisma = {
      capaAction: { create: capaCreate },
      userTenant: { findFirst: jest.fn().mockResolvedValue(null) },
    } as any;

    const result = await handler.execute(
      ctx(
        {
          title: 'Task',
          assigneeUserId: 'a-1',
          dueInDays: 5,
        },
        {
          triggerPayload: { findingId: 'fnd-1' },
          prismaTenantClient: prisma,
        },
      ),
    );

    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toContain('db down');
    }
  });
});
