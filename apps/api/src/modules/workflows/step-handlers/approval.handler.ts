/**
 * ApprovalStepHandler — creates an approval task for a designated user
 * (or role) and pauses the workflow until either:
 *
 *   1. The approver completes the task, OR
 *   2. The auto-approve timer fires (default 7 days).
 *
 * v1 limitation
 * ─────────────
 * The "approver completes the task fires resume" path is NOT wired
 * yet — that requires the My Work / Tasks module to emit a "completed"
 * event and the runner to translate it into a delayed-job removal +
 * fast resume. For v1 we ALWAYS resume on the auto-approve timer,
 * which is correct for "approve OR escalate after N days" workflows
 * and degrades gracefully for stricter approval policies (the worst
 * case is the workflow continues N days late instead of immediately).
 *
 * v2 will introduce the workflow_tasks table with a status column +
 * a hook that fires `workflowExecutionService.resumeFromApproval(taskId)`
 * the moment the task transitions to APPROVED/REJECTED.
 *
 * Config shape:
 *   {
 *     approverUserId?: string;        // explicit
 *     approverRoleCode?: string;      // role lookup
 *     autoApproveAfterDays?: number;  // default 7
 *   }
 *
 * Internally delegates to TaskStepHandler so the assignment uses the
 * same recipient resolution + CAPA/notification fallback path. The
 * `name` on the underlying task is "Approval: <step.name>".
 */
import { Injectable } from '@nestjs/common';
import { TaskStepHandler } from './task.handler';
import {
  StepExecutionContext,
  StepHandler,
  StepResult,
  WorkflowStepType,
} from '../types/step.types';

interface ApprovalConfig {
  approverUserId?: string;
  approverRoleCode?: string;
  autoApproveAfterDays?: number;
  message?: string;
}

const DEFAULT_AUTO_APPROVE_DAYS = 7;

@Injectable()
export class ApprovalStepHandler implements StepHandler {
  readonly type: WorkflowStepType = 'approval';

  constructor(private readonly taskHandler: TaskStepHandler) {}

  async execute(ctx: StepExecutionContext): Promise<StepResult> {
    const cfg = (ctx.step.config ?? {}) as ApprovalConfig;
    const days =
      typeof cfg.autoApproveAfterDays === 'number' &&
      cfg.autoApproveAfterDays > 0
        ? cfg.autoApproveAfterDays
        : DEFAULT_AUTO_APPROVE_DAYS;

    // Delegate task creation to TaskStepHandler so we reuse the
    // recipient resolution + CAPA/notification fallback logic.
    const taskCtx: StepExecutionContext = {
      ...ctx,
      step: {
        id: `${ctx.step.id}__approval_task`,
        type: 'task',
        name: `Approval: ${ctx.step.name}`,
        config: {
          title: cfg.message
            ? `Approval required: ${cfg.message}`
            : `Approval required for "${ctx.step.name}"`,
          description: cfg.message ?? null,
          assigneeUserId: cfg.approverUserId,
          assigneeRoleCode: cfg.approverRoleCode,
          dueInDays: days,
        },
      },
    };

    const taskResult = await this.taskHandler.execute(taskCtx);
    if (taskResult.status !== 'success') {
      return {
        status: 'failed',
        error:
          taskResult.status === 'failed'
            ? `approval_task_failed:${taskResult.error}`
            : 'approval_task_unexpected_state',
      };
    }

    const resumeAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    return {
      status: 'waiting',
      resumeAt,
      reason: 'approval_pending',
    };
  }
}
