/**
 * TaskStepHandler — creates a tracked task for a user.
 *
 * The current schema has no general-purpose `tasks` table. Two
 * surrogate paths are used depending on what the trigger payload
 * carries:
 *
 *   1. `triggerPayload.findingId` is present
 *      → create a `capa_actions` row tied to that finding. CAPA
 *        actions are the closest match to a tracked task in this
 *        codebase (assignee, due date, status). RLS-bound write via
 *        the tenant prisma client.
 *
 *   2. No findingId in payload
 *      → create an in-app TASK notification via `NotificationsService`.
 *        This still surfaces in the user's task list (the My Work page
 *        consumes notifications) and unblocks the workflow runner
 *        without a generic Task table.
 *
 * Either path returns `{ status: 'success', output: { taskId, kind } }`.
 *
 * A v2 follow-up should introduce a generic `workflow_tasks` table so
 * approvals + ad-hoc tasks both have a stable surface to update from
 * (and the Approval step can fire a resume on completion).
 */
import { Injectable, Logger } from '@nestjs/common';
import { NotificationsService } from '../../notifications/notifications.service';
import { ChannelType } from '../../notifications/dto/create-channel.dto';
import {
  StepExecutionContext,
  StepHandler,
  StepResult,
  WorkflowStepType,
} from '../types/step.types';

interface TaskConfig {
  title?: string;
  description?: string;
  assigneeUserId?: string;
  assigneeRoleCode?: string;
  dueInDays?: number;
}

@Injectable()
export class TaskStepHandler implements StepHandler {
  readonly type: WorkflowStepType = 'task';
  private readonly logger = new Logger(TaskStepHandler.name);

  constructor(private readonly notifications: NotificationsService) {}

  async execute(ctx: StepExecutionContext): Promise<StepResult> {
    const config = (ctx.step.config ?? {}) as TaskConfig;
    const assigneeId = await this.resolveAssignee(ctx, config);
    if (!assigneeId) {
      return { status: 'failed', error: 'no_assignee' };
    }

    const findingId =
      typeof ctx.triggerPayload?.findingId === 'string'
        ? (ctx.triggerPayload.findingId as string)
        : null;
    const title = config.title ?? 'Workflow task';
    const description = config.description ?? null;
    const dueInDays =
      typeof config.dueInDays === 'number' && config.dueInDays > 0
        ? config.dueInDays
        : 7;
    const dueDate = new Date(Date.now() + dueInDays * 24 * 60 * 60 * 1000);

    if (findingId) {
      // CAPA-backed task: best surface for finding-related work.
      try {
        const prisma = ctx.prismaTenantClient as any;
        const created = await prisma.capaAction.create({
          data: {
            tenant_id: ctx.tenantId,
            finding_id: findingId,
            title,
            description,
            assignee_id: assigneeId,
            due_date: dueDate,
            status: 'OPEN',
          },
        });
        return {
          status: 'success',
          output: { taskId: created.id, kind: 'capa' },
        };
      } catch (err) {
        const msg = (err as Error).message ?? String(err);
        this.logger.warn(`Task step ${ctx.step.id} CAPA create failed: ${msg}`);
        return { status: 'failed', error: msg };
      }
    }

    // Fallback: in-app TASK notification — lands in the assignee's
    // notification feed and the My Work page until the v2 generic
    // tasks table ships.
    //
    // C3 fix: route this insert through the RLS-bound transaction
    // client (`ctx.prismaTenantClient`) rather than the bare
    // `NotificationsService.create()` which uses the un-bound
    // `PrismaService`. The CAPA-backed branch above already uses the
    // tenant client; this branch was the last unguarded write path
    // out of the workflow runner.
    try {
      const created = (await this.notifications.createWithClient(
        ctx.prismaTenantClient as any,
        {
          userId: assigneeId,
          tenantId: ctx.tenantId,
          title,
          message: description ?? title,
          type: 'TASK',
          entityType: 'WORKFLOW_EXECUTION',
          entityId: ctx.executionId,
          channels: [ChannelType.IN_APP],
        },
      )) as { id?: string } | null;
      return {
        status: 'success',
        output: {
          taskId: created?.id ?? null,
          kind: 'notification',
          dueAt: dueDate.toISOString(),
        },
      };
    } catch (err) {
      const msg = (err as Error).message ?? String(err);
      this.logger.warn(
        `Task step ${ctx.step.id} notification fallback failed: ${msg}`,
      );
      return { status: 'failed', error: msg };
    }
  }

  private async resolveAssignee(
    ctx: StepExecutionContext,
    config: TaskConfig,
  ): Promise<string | null> {
    if (config.assigneeUserId) return config.assigneeUserId;
    if (config.assigneeRoleCode) {
      const prisma = ctx.prismaTenantClient as any;
      const match = await prisma.userTenant?.findFirst?.({
        where: {
          tenant_id: ctx.tenantId,
          role: { code: config.assigneeRoleCode },
        },
        select: { user_id: true },
      });
      if (match?.user_id) return match.user_id;
    }
    return ctx.createdBy ?? null;
  }
}
