import { NotificationStepHandler } from './notification.handler';
import { StepExecutionContext } from '../types/step.types';

describe('NotificationStepHandler', () => {
  function buildHarness(
    overrides: Partial<{
      notificationsService: any;
      prisma: any;
    }> = {},
  ) {
    const notificationsService = overrides.notificationsService ?? {
      // C3 fix: handler now routes the notification write through
      // `createWithClient` (tenant-bound transaction client) for
      // IN_APP / SLACK paths. The EMAIL path uses the public
      // `create()` because external-channel delivery (SES / SMTP /
      // log-only) needs the un-bound service.
      create: jest.fn().mockResolvedValue({ id: 'notif-1' }),
      createWithClient: jest.fn().mockResolvedValue({ id: 'notif-1' }),
    };

    // RLS-bound prisma client (tenant context already set by the worker).
    const prisma =
      overrides.prisma ??
      ({
        userTenant: {
          findFirst: jest.fn().mockResolvedValue(null),
        },
        user: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ id: 'user-1', email: 'user-1@example.com' }),
        },
        notification: {
          create: jest.fn().mockResolvedValue({ id: 'notif-1' }),
        },
      } as any);

    const handler = new NotificationStepHandler(notificationsService);

    const ctx = (
      type: 'in_app' | 'slack' | 'email' | 'unknown',
      extra: Record<string, unknown> = {},
    ): StepExecutionContext => ({
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      workflowId: 'wf-1',
      step: {
        id: 'step-1',
        type: 'notification',
        name: 'Notify',
        config: {
          channel: type,
          recipientUserId: 'user-1',
          title: 'Hi',
          body: 'There',
          ...extra,
        },
      },
      triggerPayload: {},
      prismaTenantClient: prisma,
      createdBy: null,
    });

    return { handler, notificationsService, prisma, ctx };
  }

  it('sends in_app notification via tenant-bound transaction client and returns success', async () => {
    const { handler, notificationsService, ctx } = buildHarness();

    const result = await handler.execute(ctx('in_app'));

    expect(notificationsService.createWithClient).toHaveBeenCalledWith(
      expect.anything(), // the prismaTenantClient
      expect.objectContaining({
        userId: 'user-1',
        tenantId: 'tenant-1',
        title: 'Hi',
        message: 'There',
        channels: ['IN_APP'],
      }),
    );
    expect(result.status).toBe('success');
    if (result.status === 'success') {
      expect(result.output).toMatchObject({ notificationId: 'notif-1' });
    }
  });

  it('sends slack notification (IN_APP + SLACK channels) and returns success', async () => {
    const { handler, notificationsService, ctx } = buildHarness();

    const result = await handler.execute(ctx('slack'));

    const call = notificationsService.createWithClient.mock.calls[0][1];
    expect(call.channels).toEqual(expect.arrayContaining(['IN_APP', 'SLACK']));
    expect(result.status).toBe('success');
  });

  it('sends email notification (IN_APP + EMAIL) via NotificationsService.create with the resolved email', async () => {
    const { handler, notificationsService, ctx } = buildHarness();

    const result = await handler.execute(ctx('email'));

    expect(result.status).toBe('success');
    expect(notificationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        tenantId: 'tenant-1',
        recipientEmail: 'user-1@example.com',
        channels: expect.arrayContaining(['IN_APP', 'EMAIL']),
      }),
    );
    // EMAIL path must NOT use createWithClient (it short-circuits the
    // RLS-bound write so external-channel delivery fires).
    expect(notificationsService.createWithClient).not.toHaveBeenCalled();
  });

  it('returns no_recipient_email when channel is email but the resolved user has no email', async () => {
    const prisma = {
      userTenant: { findFirst: jest.fn().mockResolvedValue(null) },
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 'user-1', email: null }),
      },
    };
    const { handler, ctx } = buildHarness({ prisma });

    const result = await handler.execute(ctx('email'));

    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toBe('no_recipient_email');
    }
  });

  it('returns unknown_channel when channel is invalid', async () => {
    const { handler, ctx } = buildHarness();
    const result = await handler.execute(ctx('unknown'));
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toBe('unknown_channel');
    }
  });

  it('falls back to role lookup when explicit recipientUserId is absent (M2: snake_case userTenant where clause matches Prisma schema)', async () => {
    // Prisma schema for `UserTenant` uses snake_case field names
    // (`user_id`, `tenant_id`) — see prisma/schema.prisma. The
    // recipient resolution must therefore query with those exact
    // keys. This test guards against a regression that would silently
    // null-out the role-code lookup.
    const findFirst = jest
      .fn()
      .mockResolvedValue({ user_id: 'role-user-1' });
    const prisma = {
      userTenant: { findFirst },
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'role-user-1', email: 'role@example.com' }),
      },
    };
    const { handler, notificationsService } = buildHarness({ prisma });

    const ctx: StepExecutionContext = {
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      workflowId: 'wf-1',
      step: {
        id: 'step-1',
        type: 'notification',
        name: 'Notify',
        config: {
          channel: 'in_app',
          recipientRoleCode: 'GRC_ADMIN',
          title: 'Hi',
          body: 'There',
        },
      },
      triggerPayload: {},
      prismaTenantClient: prisma as any,
      createdBy: null,
    };

    const result = await handler.execute(ctx);
    expect(findFirst).toHaveBeenCalledWith(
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
      expect.objectContaining({ userId: 'role-user-1' }),
    );
    expect(result.status).toBe('success');
  });

  it('falls back to createdBy when no explicit user nor role match', async () => {
    const prisma = {
      userTenant: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'creator-user', email: 'creator@example.com' }),
      },
    };
    const { handler, notificationsService } = buildHarness({ prisma });

    const ctx: StepExecutionContext = {
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      workflowId: 'wf-1',
      step: {
        id: 'step-1',
        type: 'notification',
        name: 'Notify',
        config: {
          channel: 'in_app',
          title: 'Hi',
          body: 'There',
        },
      },
      triggerPayload: {},
      prismaTenantClient: prisma as any,
      createdBy: 'creator-user',
    };

    const result = await handler.execute(ctx);
    expect(notificationsService.createWithClient).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: 'creator-user' }),
    );
    expect(result.status).toBe('success');
  });

  it('returns no_recipient when no recipient can be resolved', async () => {
    const prisma = {
      userTenant: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const { handler } = buildHarness({ prisma });

    const ctx: StepExecutionContext = {
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      workflowId: 'wf-1',
      step: {
        id: 'step-1',
        type: 'notification',
        name: 'Notify',
        config: {
          channel: 'in_app',
          title: 'Hi',
          body: 'There',
        },
      },
      triggerPayload: {},
      prismaTenantClient: prisma as any,
      createdBy: null,
    };

    const result = await handler.execute(ctx);
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toBe('no_recipient');
    }
  });

  it('returns failed when NotificationsService throws', async () => {
    const failing = {
      create: jest.fn().mockRejectedValue(new Error('boom')),
      createWithClient: jest.fn().mockRejectedValue(new Error('boom')),
    };
    const { handler, ctx } = buildHarness({ notificationsService: failing });
    const result = await handler.execute(ctx('in_app'));
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toContain('boom');
    }
  });
});
