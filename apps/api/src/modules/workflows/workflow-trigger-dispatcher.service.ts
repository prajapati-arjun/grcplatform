/**
 * WorkflowTriggerDispatcher — single entry-point for the rest of the
 * platform to fire a workflow trigger.
 *
 * Why a service rather than an event-emitter
 * ──────────────────────────────────────────
 * This codebase doesn't ship `@nestjs/event-emitter` — the original
 * notifications module already uses direct service calls. Keeping the
 * trigger dispatch on the same model means:
 *
 *   - producers (findings, audits, evidence) get clear, typed call
 *     sites with no string-event matching at runtime,
 *   - testing is straightforward (no event bus to set up),
 *   - the dispatcher is the single, obvious place to enforce the
 *     tenantId === event.tenantId invariant before enqueueing.
 *
 * Cross-tenant safety
 * ───────────────────
 *   1. `findMany` filter pins `tenantId` from the event.
 *   2. We re-check `tenantId` on every returned workflow before
 *      enqueueing — defence-in-depth in case an upstream change ever
 *      removes the where-clause filter.
 *   3. `WorkflowExecutionService.enqueue` re-validates ownership a
 *      third time at the service layer, and FORCE RLS on
 *      `workflow_executions` is the final line of defence.
 *
 * Trigger types listed below stay in sync with WORKFLOW_TRIGGERS in
 * `workflow-triggers.ts`. The plan calls for at least 6; we expose
 * the full catalogue minus 'manual' (manual runs go through the
 * controller, not the dispatcher).
 */
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { WorkflowExecutionService } from './workflow-execution.service';
import { WORKFLOW_TRIGGERS } from './workflow-triggers';

export interface TriggerEvent {
  eventType: string;
  tenantId: string;
  payload: Record<string, unknown>;
  /** Optional user id of the actor who caused the event (for `createdBy`). */
  actorUserId?: string;
}

export interface DispatchResult {
  dispatched: string[];
  errors: string[];
}

@Injectable()
export class WorkflowTriggerDispatcher {
  private readonly logger = new Logger(WorkflowTriggerDispatcher.name);
  private readonly supported: ReadonlySet<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly executionService: WorkflowExecutionService,
  ) {
    this.supported = new Set(
      WORKFLOW_TRIGGERS.filter((t) => t.key !== 'manual').map((t) => t.key),
    );
  }

  /**
   * @returns the set of trigger keys the dispatcher subscribes to.
   * Used by callers (and tests) to verify coverage.
   */
  getSupportedTriggerTypes(): string[] {
    return Array.from(this.supported);
  }

  async dispatch(event: TriggerEvent): Promise<DispatchResult> {
    if (!this.supported.has(event.eventType)) {
      return {
        dispatched: [],
        errors: [`unknown_trigger:${event.eventType}`],
      };
    }

    const candidates = await this.prisma.workflow.findMany({
      where: {
        tenantId: event.tenantId,
        trigger: event.eventType,
        isActive: true,
        deletedAt: null,
      },
      select: { id: true, tenantId: true },
    });

    const dispatched: string[] = [];
    const errors: string[] = [];

    for (const wf of candidates) {
      // Defence-in-depth: never enqueue across tenants.
      if (wf.tenantId !== event.tenantId) {
        this.logger.warn(
          `Cross-tenant guard refused: wf ${wf.id} tenant=${wf.tenantId} event tenant=${event.tenantId}`,
        );
        continue;
      }
      try {
        const out = await this.executionService.enqueue(
          event.tenantId,
          wf.id,
          event.eventType,
          event.payload ?? {},
          event.actorUserId,
        );
        dispatched.push(out.executionId);
      } catch (err) {
        const msg = (err as Error).message ?? String(err);
        errors.push(`wf=${wf.id}:${msg}`);
        this.logger.warn(
          `Trigger dispatch failed for wf ${wf.id}: ${msg}`,
        );
      }
    }

    if (dispatched.length > 0 || errors.length > 0) {
      this.logger.log(
        `Trigger ${event.eventType} for tenant=${event.tenantId}: dispatched=${dispatched.length} errors=${errors.length}`,
      );
    }

    return { dispatched, errors };
  }
}
