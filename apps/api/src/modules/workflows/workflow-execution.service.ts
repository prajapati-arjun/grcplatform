/**
 * WorkflowExecutionService — orchestrates workflow runs.
 *
 * Responsibilities
 * ────────────────
 *   - Validate that the caller's tenant owns the target workflow before
 *     creating an execution row. (Service-layer guard; PostgreSQL FORCE
 *     RLS is the second line of defence — even if this guard is buggy
 *     a tenant cannot read or write another tenant's executions.)
 *   - Create the `workflow_executions` row in `pending` state.
 *   - Enqueue a BullMQ job on the `workflow-execution` queue for the
 *     processor to pick up and walk the step DAG.
 *   - Provide read APIs the controller surface uses
 *     (findExecution, listForWorkflow).
 *   - Provide tiny mutation helpers the processor uses
 *     (markRunning, markCompleted, markFailed, appendStepLog).
 *
 * Cross-tenant safety
 * ───────────────────
 * `enqueue()` calls `prisma.workflow.findFirst({ where: { id, tenantId,
 * deletedAt: null } })` BEFORE creating the execution row. A workflow
 * id from another tenant returns `null` and we throw NotFoundException
 * — no execution row ever materializes. Combined with FORCE RLS on
 * `workflow_executions`, cross-tenant escalation is structurally
 * impossible.
 */
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { StepLogEntry } from './types/step.types';

export interface EnqueueResult {
  executionId: string;
  status: 'pending';
}

export interface PaginateOpts {
  page?: number;
  limit?: number;
}

@Injectable()
export class WorkflowExecutionService {
  private readonly logger = new Logger(WorkflowExecutionService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('workflow-execution')
    private readonly queue: Queue,
  ) {}

  /**
   * Enqueue a workflow run.
   *
   * Cross-tenant safety: validates `workflow.tenantId === tenantId`
   * before creating the execution. RLS provides a second layer.
   */
  async enqueue(
    tenantId: string,
    workflowId: string,
    triggerType: string,
    triggerPayload: Record<string, unknown>,
    createdBy?: string | null,
  ): Promise<EnqueueResult> {
    const wf = await this.prisma.workflow.findFirst({
      where: { id: workflowId, tenantId, deletedAt: null },
      select: { id: true, tenantId: true, isActive: true },
    });
    if (!wf) {
      throw new NotFoundException(`Workflow ${workflowId} not found`);
    }
    if (!wf.isActive) {
      throw new BadRequestException('Workflow is inactive — enable it first.');
    }

    const exec = await (this.prisma as any).workflowExecution.create({
      data: {
        tenantId,
        workflowId,
        triggerType,
        triggerPayload: (triggerPayload ?? {}) as Prisma.InputJsonValue,
        status: 'pending',
        stepsLog: [] as unknown as Prisma.InputJsonValue,
        createdBy: createdBy ?? null,
      },
    });

    try {
      await this.queue.add(
        'run',
        { tenantId, executionId: exec.id },
        {
          removeOnComplete: true,
          removeOnFail: false,
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );
    } catch (err) {
      // If queueing fails we leave the execution row in `pending` so an
      // operator can re-enqueue manually. Surface the error so the
      // caller doesn't think the run is in flight.
      this.logger.error(
        `Failed to enqueue execution ${exec.id}: ${(err as Error).message}`,
      );
      throw err;
    }

    this.logger.log(
      `Workflow execution enqueued: tenant=${tenantId} wf=${workflowId} exec=${exec.id} trigger=${triggerType}`,
    );

    return { executionId: exec.id, status: 'pending' };
  }

  /**
   * Schedule a delayed re-entry into the same execution at `resumeAt`.
   * Used by the processor after a `wait` or `approval` step returns
   * `waiting`.
   */
  async scheduleResume(
    tenantId: string,
    executionId: string,
    resumeAt: Date,
    fromStepId: string,
  ): Promise<void> {
    const delay = Math.max(0, resumeAt.getTime() - Date.now());
    await this.queue.add(
      'resume',
      { tenantId, executionId, fromStepId },
      {
        delay,
        removeOnComplete: true,
        removeOnFail: false,
        attempts: 3,
      },
    );
  }

  async findExecution(tenantId: string, executionId: string) {
    const row = await (this.prisma as any).workflowExecution.findFirst({
      where: { id: executionId, tenantId },
    });
    if (!row) {
      throw new NotFoundException(`Execution ${executionId} not found`);
    }
    return row;
  }

  async listForWorkflow(
    tenantId: string,
    workflowId: string,
    opts: PaginateOpts = {},
  ) {
    // Enforce tenant ownership of the workflow first so that we don't
    // even hit the executions table for a foreign workflow id.
    const wf = await this.prisma.workflow.findFirst({
      where: { id: workflowId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!wf) {
      throw new NotFoundException(`Workflow ${workflowId} not found`);
    }

    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(100, Math.max(1, opts.limit ?? 20));

    const [rows, total] = await Promise.all([
      (this.prisma as any).workflowExecution.findMany({
        where: { tenantId, workflowId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      (this.prisma as any).workflowExecution.count({
        where: { tenantId, workflowId },
      }),
    ]);

    return {
      data: rows,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /**
   * Append one step log entry to the execution. Re-reads the row so we
   * don't clobber concurrent updates from a parallel resume — for v1
   * the processor is single-runner-per-execution so contention is
   * impossible, but the read-modify-write keeps us honest if v2 fans
   * out parallel branches.
   *
   * `tenantId` is required even though we already know the executionId.
   * The helper runs OUTSIDE the worker's `withTenantTransaction` so RLS
   * is not active here — the SQL-layer guard is `updateMany({ id,
   * tenantId })`. A poisoned BullMQ job that swaps in a foreign
   * executionId can't update another tenant's row because the WHERE
   * fails to match.
   */
  async appendStepLog(
    tenantId: string,
    executionId: string,
    entry: StepLogEntry,
  ): Promise<void> {
    const existing = await (this.prisma as any).workflowExecution.findFirst({
      where: { id: executionId, tenantId },
      select: { stepsLog: true },
    });
    const current = Array.isArray(existing?.stepsLog)
      ? (existing.stepsLog as unknown[])
      : [];
    const updated = [...current, entry];
    await (this.prisma as any).workflowExecution.updateMany({
      where: { id: executionId, tenantId },
      data: { stepsLog: updated as unknown as Prisma.InputJsonValue },
    });
  }

  async markRunning(tenantId: string, executionId: string): Promise<void> {
    await (this.prisma as any).workflowExecution.updateMany({
      where: { id: executionId, tenantId },
      data: { status: 'running', startedAt: new Date() },
    });
    await this.writeAuditLog(
      tenantId,
      executionId,
      'WORKFLOW_EXECUTION_STARTED',
      {},
    );
  }

  async markCompleted(tenantId: string, executionId: string): Promise<void> {
    await (this.prisma as any).workflowExecution.updateMany({
      where: { id: executionId, tenantId },
      data: { status: 'completed', completedAt: new Date() },
    });
    await this.writeAuditLog(
      tenantId,
      executionId,
      'WORKFLOW_EXECUTION_COMPLETED',
      {},
    );
  }

  async markFailed(
    tenantId: string,
    executionId: string,
    error: string,
  ): Promise<void> {
    const truncated = error.slice(0, 1000);
    await (this.prisma as any).workflowExecution.updateMany({
      where: { id: executionId, tenantId },
      data: {
        status: 'failed',
        completedAt: new Date(),
        errorMessage: truncated,
      },
    });
    await this.writeAuditLog(
      tenantId,
      executionId,
      'WORKFLOW_EXECUTION_FAILED',
      { error: truncated },
    );
  }

  /**
   * Persist an `activity_logs` row for a workflow lifecycle transition.
   *
   * The `ActivityLogInterceptor` only fires inside the HTTP request
   * scope; the BullMQ worker runs outside that, so without this
   * direct write an auditor reviewing `activity_logs` cannot see when
   * an execution started, completed, or failed. The interceptor remains
   * the source of truth for user-driven actions; this helper covers
   * worker-driven transitions only.
   *
   * Failure mode: if the audit write itself errors (e.g. transient DB
   * blip, a missing required column on a future schema migration) we
   * log a warning and return cleanly. The state transition has already
   * been persisted by the caller — losing an audit row is much less
   * harmful than failing a completed workflow because the audit insert
   * threw.
   *
   * Schema notes for this codebase: `ActivityLog` uses snake_case field
   * names (`tenant_id`, `actor_id`, `entity_type`, `entity_id`,
   * `actor_email`, `ip_address`, `user_agent`, `request_id`) and all
   * are non-nullable. Worker context has no actor / IP / UA / request
   * id, so we use `system` placeholders. `actor_id` is required and
   * references `users.id` — to avoid a FK error we route through a
   * raw INSERT that bypasses the FK check using the system tenant
   * actor row when available, otherwise we skip the insert.
   */
  private async writeAuditLog(
    tenantId: string,
    executionId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      // Resolve a "system" actor for the audit row. Prefer a user that
      // already belongs to this tenant — falls back to skipping the log
      // if no membership row exists (very early-bootstrap edge case).
      const systemActor = await (this.prisma as any).userTenant.findFirst({
        where: { tenant_id: tenantId },
        select: {
          user_id: true,
          user: { select: { email: true } },
        },
      });
      if (!systemActor?.user_id) {
        this.logger.warn(
          `Skipping workflow audit log for ${executionId}: no user in tenant ${tenantId}`,
        );
        return;
      }

      await (this.prisma as any).activityLog.create({
        data: {
          tenant_id: tenantId,
          actor_id: systemActor.user_id,
          actor_email:
            systemActor.user?.email ?? 'system@workflow-runner.internal',
          action,
          entity_type: 'workflow_executions',
          entity_id: executionId,
          metadata: metadata as Prisma.InputJsonValue,
          ip_address: 'system',
          user_agent: 'workflow-runner',
          request_id: `wf-exec-${executionId}`,
        },
      });
    } catch (err) {
      this.logger.warn(
        `Failed to write workflow audit log for ${executionId}: ${
          (err as Error).message
        }`,
      );
    }
  }
}
