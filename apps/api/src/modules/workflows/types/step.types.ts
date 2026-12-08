/**
 * Workflow runner v1 step types.
 *
 * Each workflow step has a `type` (notification | task | http_call |
 * wait | approval) that maps to a handler implementation under
 * `apps/api/src/modules/workflows/step-handlers`. The runner walks the
 * step DAG (linear in v1: each step has an optional `next` pointer)
 * and dispatches to the right handler by type.
 *
 * Out of scope for v1 (deferred to v2):
 *   - Parallel branches in the DAG
 *   - Approval chains (sequential / quorum) — single approver only
 *   - Approval-completion-fires-resume — v1 resumes on a timer instead
 *   - Escalation ladders
 */
import type { Prisma, PrismaClient } from '@prisma/client';

export type WorkflowStepType =
  | 'notification'
  | 'task'
  | 'http_call'
  | 'wait'
  | 'approval';

export interface WorkflowStep {
  /** Stable id for this step within the workflow DAG. */
  id: string;
  type: WorkflowStepType;
  name: string;
  /** Type-specific configuration. Validated inside the handler. */
  config: Record<string, unknown>;
  /**
   * Id of the next step on success (linear DAG only in v1).
   * If absent, this is the terminal step.
   */
  next?: string;
  /**
   * What the runner should do if `execute` returns `failed`.
   *   - 'fail'     → mark execution failed, exit (default)
   *   - 'continue' → log the failure, move to `next`
   */
  onError?: 'continue' | 'fail';
}

/**
 * The transactional Prisma client passed to each handler is
 * tenant-context-bound: the calling worker has already executed
 * `set_current_tenant(<tenantId>::uuid)` on the same connection.
 * Handlers must use this client (not a bare PrismaService) for any
 * Prisma read/write that should be tenant-isolated by RLS.
 */
export type TenantBoundPrismaClient = Prisma.TransactionClient | PrismaClient;

export interface StepExecutionContext {
  tenantId: string;
  executionId: string;
  workflowId: string;
  step: WorkflowStep;
  triggerPayload: Record<string, unknown>;
  /** RLS-bound Prisma client. See {@link TenantBoundPrismaClient}. */
  prismaTenantClient: TenantBoundPrismaClient;
  /** Optional createdBy from the WorkflowExecution row. */
  createdBy?: string | null;
}

export type StepResult =
  | { status: 'success'; output: unknown }
  | { status: 'failed'; error: string }
  | { status: 'waiting'; resumeAt: Date; reason: string };

export type StepLogStatus = 'success' | 'failed' | 'waiting' | 'skipped';

export interface StepLogEntry {
  stepId: string;
  type: WorkflowStepType;
  status: StepLogStatus;
  startedAt: string;
  completedAt?: string;
  output?: unknown;
  error?: string;
}

export interface StepHandler {
  readonly type: WorkflowStepType;
  execute(ctx: StepExecutionContext): Promise<StepResult>;
}
