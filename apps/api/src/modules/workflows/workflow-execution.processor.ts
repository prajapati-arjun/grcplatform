/**
 * WorkflowExecutionProcessor — BullMQ worker that walks the step DAG
 * for a `workflow_executions` row and dispatches each step to the
 * right handler.
 *
 * Step walk
 * ─────────
 *   1. Load WorkflowExecution + parent Workflow.
 *   2. If `payload.fromStepId` is set we're resuming a `waiting` step
 *      — start at the next step. Otherwise mark the execution
 *      `running` and start at steps[0].
 *   3. For each step:
 *        - Run inside `prisma.withTenantTransaction(tenantId, tx)` so
 *          every Prisma read/write the handler issues is RLS-bound.
 *        - Append a StepLogEntry on success/failed.
 *        - On `waiting`: schedule a delayed `resume` job and EXIT the
 *          current job WITHOUT marking the execution failed.
 *        - On `failed` + `onError === 'continue'`: log and walk to
 *          `next`.
 *        - On `failed` + `onError === 'fail'` (default): mark
 *          execution failed and exit.
 *   4. If the walk reaches a step with no `next`, mark completed.
 *
 * Tenant context binding (cross-tenant safety)
 * ────────────────────────────────────────────
 * Each step runs inside its own `withTenantTransaction` so the
 * `set_current_tenant(uuid)` call is bound to the same connection
 * as every Prisma query the handler issues. PostgreSQL FORCE RLS
 * means that even if a handler queries a peer tenant's row, the
 * row is invisible — there is no escalation path through this
 * processor.
 */
import { OnQueueFailed, Process, Processor } from '@nestjs/bull';
import type { Job } from 'bull';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { WorkflowExecutionService } from './workflow-execution.service';
import { NotificationStepHandler } from './step-handlers/notification.handler';
import { TaskStepHandler } from './step-handlers/task.handler';
import { HttpCallStepHandler } from './step-handlers/http-call.handler';
import { WaitStepHandler } from './step-handlers/wait.handler';
import { ApprovalStepHandler } from './step-handlers/approval.handler';
import {
  StepExecutionContext,
  StepHandler,
  StepLogEntry,
  WorkflowStep,
  WorkflowStepType,
} from './types/step.types';

interface ExecJobData {
  tenantId: string;
  executionId: string;
  fromStepId?: string;
}

@Processor('workflow-execution')
export class WorkflowExecutionProcessor {
  private readonly logger = new Logger(WorkflowExecutionProcessor.name);
  private readonly handlers: Map<WorkflowStepType, StepHandler>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly executionService: WorkflowExecutionService,
    notificationHandler: NotificationStepHandler,
    taskHandler: TaskStepHandler,
    httpCallHandler: HttpCallStepHandler,
    waitHandler: WaitStepHandler,
    approvalHandler: ApprovalStepHandler,
  ) {
    this.handlers = new Map<WorkflowStepType, StepHandler>([
      ['notification', notificationHandler],
      ['task', taskHandler],
      ['http_call', httpCallHandler],
      ['wait', waitHandler],
      ['approval', approvalHandler],
    ]);
  }

  @Process('run')
  async runJob(job: Job<ExecJobData>): Promise<void> {
    return this.handle(job.data, false);
  }

  @Process('resume')
  async resumeJob(job: Job<ExecJobData>): Promise<void> {
    return this.handle(job.data, true);
  }

  private async handle(data: ExecJobData, isResume: boolean): Promise<void> {
    const { tenantId, executionId, fromStepId } = data;
    this.logger.log(
      `${isResume ? 'Resuming' : 'Running'} workflow execution ${executionId} (tenant=${tenantId})`,
    );

    // 1. Load + transition to running (top-level reads still need a
    //    tenant context for RLS).
    const exec = await this.prisma.withTenantTransaction(tenantId, (tx) =>
      tx.$queryRaw<
        Array<{
          id: string;
          status: string;
          steps: unknown;
          trigger_payload: unknown;
          steps_log: unknown;
          created_by: string | null;
          workflow_id: string;
        }>
      >`
        SELECT we.id,
               we.status,
               wf.steps,
               we.trigger_payload,
               we.steps_log,
               we.created_by,
               we.workflow_id
          FROM workflow_executions we
          JOIN workflows wf ON wf.id = we.workflow_id
         WHERE we.id = ${executionId}::uuid
           AND we.tenant_id = ${tenantId}::uuid
         LIMIT 1
      `,
    );

    const row = exec[0];
    if (!row) {
      this.logger.warn(
        `Execution ${executionId} not found for tenant ${tenantId} — RLS or stale job.`,
      );
      return;
    }

    // Cancelled or already terminal — nothing to do.
    if (
      row.status === 'completed' ||
      row.status === 'failed' ||
      row.status === 'cancelled'
    ) {
      this.logger.log(
        `Execution ${executionId} already ${row.status} — skipping.`,
      );
      return;
    }

    if (!isResume && row.status !== 'running') {
      await this.executionService.markRunning(tenantId, executionId);
    }

    const steps = parseSteps(row.steps);
    const triggerPayload = (row.trigger_payload ?? {}) as Record<
      string,
      unknown
    >;
    const stepsLog = parseStepsLog(row.steps_log);
    const createdBy = row.created_by;
    const workflowId = row.workflow_id;

    // 2. Walk steps starting at the right place.
    let currentId = isResume
      ? this.nextAfter(steps, fromStepId)
      : steps[0]?.id ?? null;

    while (currentId) {
      const step = steps.find((s) => s.id === currentId);
      if (!step) {
        // Broken DAG — mark as failed for visibility.
        await this.executionService.markFailed(
          tenantId,
          executionId,
          `unknown_step:${currentId}`,
        );
        return;
      }

      // ── H3 idempotency on BullMQ redelivery ─────────────────────
      // If the same execution row already records this step as a
      // success (Redis AOF replay, worker crash + redelivery), do
      // NOT re-run the handler — that would double-fire HTTP / CAPA
      // / notification side-effects. Walk past it instead.
      if (this.alreadySucceeded(stepsLog, step.id)) {
        this.logger.log(
          `Step ${step.id} already succeeded for execution ${executionId}, skipping on redelivery`,
        );
        currentId = step.next ?? null;
        continue;
      }

      const handler = this.handlers.get(step.type);
      if (!handler) {
        await this.appendLog(tenantId, executionId, {
          stepId: step.id,
          type: step.type,
          status: 'failed',
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          error: `unknown_step_type:${step.type}`,
        });
        if ((step.onError ?? 'fail') === 'continue') {
          currentId = step.next ?? null;
          continue;
        }
        await this.executionService.markFailed(
          tenantId,
          executionId,
          `unknown_step_type:${step.type}`,
        );
        return;
      }

      const startedAt = new Date().toISOString();
      let result;
      try {
        result = await this.prisma.withTenantTransaction(tenantId, async (tx) => {
          const ctx: StepExecutionContext = {
            tenantId,
            executionId,
            workflowId,
            step,
            triggerPayload,
            prismaTenantClient: tx as any,
            createdBy,
          };
          return handler.execute(ctx);
        });
      } catch (err) {
        const msg = (err as Error).message ?? String(err);
        this.logger.error(
          `Step ${step.id} threw uncaught error: ${msg}`,
        );
        result = { status: 'failed' as const, error: msg };
      }

      if (result.status === 'success') {
        const successEntry: StepLogEntry = {
          stepId: step.id,
          type: step.type,
          status: 'success',
          startedAt,
          completedAt: new Date().toISOString(),
          output: result.output,
        };
        await this.appendLog(tenantId, executionId, successEntry);
        // Track in-memory so a later step inside the SAME job tick
        // doesn't re-evaluate this id as "not yet succeeded" if a
        // prior crash partially populated steps_log.
        stepsLog.push(successEntry);
        currentId = step.next ?? null;
        continue;
      }

      if (result.status === 'waiting') {
        await this.appendLog(tenantId, executionId, {
          stepId: step.id,
          type: step.type,
          status: 'waiting',
          startedAt,
          output: { reason: result.reason, resumeAt: result.resumeAt.toISOString() },
        });
        await this.executionService.scheduleResume(
          tenantId,
          executionId,
          result.resumeAt,
          step.id,
        );
        return;
      }

      // failed
      await this.appendLog(tenantId, executionId, {
        stepId: step.id,
        type: step.type,
        status: 'failed',
        startedAt,
        completedAt: new Date().toISOString(),
        error: result.error,
      });
      if ((step.onError ?? 'fail') === 'continue') {
        currentId = step.next ?? null;
        continue;
      }
      await this.executionService.markFailed(tenantId, executionId, result.error);
      return;
    }

    // 3. End of walk — mark completed.
    await this.executionService.markCompleted(tenantId, executionId);
    this.logger.log(`Execution ${executionId} completed`);
  }

  @OnQueueFailed()
  async onJobFailed(job: Job<ExecJobData>, err: Error): Promise<void> {
    if (!job?.data) return;
    if (job.attemptsMade < (job.opts?.attempts ?? 1)) return;
    this.logger.error(
      `Workflow execution job failed (final attempt): ${err.message}`,
    );
    try {
      await this.executionService.markFailed(
        job.data.tenantId,
        job.data.executionId,
        `worker_error:${err.message}`,
      );
    } catch (markErr) {
      this.logger.error(
        `Failed to mark execution failed after worker crash: ${(markErr as Error).message}`,
      );
    }
  }

  // ── helpers ──────────────────────────────────────────────────────

  private nextAfter(steps: WorkflowStep[], fromStepId?: string): string | null {
    if (!fromStepId) return steps[0]?.id ?? null;
    const idx = steps.findIndex((s) => s.id === fromStepId);
    if (idx === -1) return null;
    return steps[idx]?.next ?? null;
  }

  /**
   * Has this step already been recorded as `success` in the
   * execution's steps_log? Used by the runner to skip steps that
   * BullMQ has redelivered after a successful prior run, so we don't
   * double-fire side effects (HTTP calls, CAPA inserts, notifications).
   */
  private alreadySucceeded(stepsLog: StepLogEntry[], stepId: string): boolean {
    return stepsLog.some(
      (entry) => entry.stepId === stepId && entry.status === 'success',
    );
  }

  private async appendLog(
    tenantId: string,
    executionId: string,
    entry: StepLogEntry,
  ): Promise<void> {
    try {
      await this.executionService.appendStepLog(tenantId, executionId, entry);
    } catch (err) {
      this.logger.warn(
        `Failed to persist step log for ${executionId}: ${(err as Error).message}`,
      );
    }
  }
}

function parseSteps(raw: unknown): WorkflowStep[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is WorkflowStep => {
    if (!s || typeof s !== 'object') return false;
    const o = s as Record<string, unknown>;
    return typeof o.id === 'string' && typeof o.type === 'string';
  });
}

function parseStepsLog(raw: unknown): StepLogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is StepLogEntry => {
    if (!entry || typeof entry !== 'object') return false;
    const o = entry as Record<string, unknown>;
    return typeof o.stepId === 'string' && typeof o.status === 'string';
  });
}
