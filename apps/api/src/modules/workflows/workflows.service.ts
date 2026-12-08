/**
 * WorkflowsService — tenant-scoped CRUD + manual run for the
 * Administration → Workflows surface.
 *
 * Notes:
 *   - All reads/writes are filtered by `tenant_id`. Postgres RLS
 *     additionally enforces this at the row level (see migration
 *     20260425090000_add_workflows_templates), so even a service bug
 *     cannot cross-tenant.
 *   - "Run" is currently a synchronous in-process executor that walks
 *     the steps and increments runCount/lastRunAt. The Q3 release
 *     swaps it for the Temporal-backed executor without changing the
 *     controller surface.
 *   - Trigger string is validated against `WORKFLOW_TRIGGERS` at the
 *     service layer so an admin can't save a workflow that will never
 *     fire.
 */

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { UpdateWorkflowDto } from './dto/update-workflow.dto';
import { isValidTrigger, WORKFLOW_TRIGGERS } from './workflow-triggers';
import { Prisma } from '@prisma/client';

export interface WorkflowSummary {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  trigger: string;
  steps: unknown[];
  isActive: boolean;
  runCount: number;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class WorkflowsService {
  private readonly logger = new Logger(WorkflowsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ── Catalogue ────────────────────────────────────────────────────

  getTriggers() {
    return WORKFLOW_TRIGGERS;
  }

  // ── CRUD ─────────────────────────────────────────────────────────

  async findAll(
    tenantId: string,
    opts: {
      page?: number;
      limit?: number;
      search?: string;
      trigger?: string;
      isActive?: boolean;
    } = {},
  ) {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(100, Math.max(1, opts.limit ?? 20));

    const where: Prisma.WorkflowWhereInput = {
      tenantId,
      deletedAt: null,
      ...(opts.trigger ? { trigger: opts.trigger } : {}),
      ...(opts.isActive !== undefined ? { isActive: opts.isActive } : {}),
      ...(opts.search
        ? {
            OR: [
              { name: { contains: opts.search, mode: 'insensitive' } },
              { description: { contains: opts.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.workflow.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.workflow.count({ where }),
    ]);

    return {
      data: rows.map(this.toSummary),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(tenantId: string, id: string): Promise<WorkflowSummary> {
    const row = await this.prisma.workflow.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!row) {
      throw new NotFoundException(`Workflow ${id} not found`);
    }
    return this.toSummary(row);
  }

  async create(
    tenantId: string,
    dto: CreateWorkflowDto,
    userId?: string,
  ): Promise<WorkflowSummary> {
    if (!isValidTrigger(dto.trigger)) {
      throw new BadRequestException(
        `Unknown trigger "${dto.trigger}". See GET /workflows/triggers for the catalogue.`,
      );
    }

    const row = await this.prisma.workflow.create({
      data: {
        tenantId,
        name: dto.name,
        description: dto.description ?? null,
        trigger: dto.trigger,
        steps: dto.steps as unknown as Prisma.InputJsonValue,
        isActive: dto.isActive ?? true,
        createdBy: userId ?? null,
      },
    });

    this.logger.log(
      `Workflow created: tenant=${tenantId} id=${row.id} trigger=${row.trigger}`,
    );
    return this.toSummary(row);
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateWorkflowDto,
  ): Promise<WorkflowSummary> {
    if (dto.trigger !== undefined && !isValidTrigger(dto.trigger)) {
      throw new BadRequestException(
        `Unknown trigger "${dto.trigger}". See GET /workflows/triggers for the catalogue.`,
      );
    }

    const existing = await this.prisma.workflow.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Workflow ${id} not found`);
    }

    const data: Prisma.WorkflowUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.trigger !== undefined) data.trigger = dto.trigger;
    if (dto.steps !== undefined)
      data.steps = dto.steps as unknown as Prisma.InputJsonValue;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    // H1 fix: include `tenantId` in the WHERE so the Prisma compound
    // selector pins the update to the caller's tenant at SQL level.
    // This is a defence-in-depth alongside the pre-flight `findFirst`
    // ownership check above — closes the TOCTOU window where another
    // tenant's row could be swapped in between read and write.
    const row = await this.prisma.workflow.update({
      where: { id, tenantId },
      data,
    });
    return this.toSummary(row);
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const existing = await this.prisma.workflow.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Workflow ${id} not found`);
    }
    await this.prisma.workflow.update({
      where: { id, tenantId },
      data: { deletedAt: new Date(), isActive: false },
    });
    this.logger.log(`Workflow soft-deleted: tenant=${tenantId} id=${id}`);
  }

  // ── Run ──────────────────────────────────────────────────────────

  /**
   * Manually run a workflow. The current implementation just records
   * the run and walks the step list synchronously — every step is
   * treated as a "logged" action. Real side-effects (slack ping,
   * email send, http_call) ship in the Q3 Temporal-backed runner;
   * this stub gives admins the immediate "I tested it and it ran"
   * feedback they need without committing us to a runtime now.
   */
  async run(
    tenantId: string,
    id: string,
    userId: string,
    payload: Record<string, unknown> = {},
  ) {
    const wf = await this.prisma.workflow.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!wf) throw new NotFoundException(`Workflow ${id} not found`);
    if (!wf.isActive) {
      throw new BadRequestException('Workflow is inactive — enable it first.');
    }

    const steps = Array.isArray(wf.steps) ? (wf.steps as unknown[]) : [];
    const startedAt = new Date();
    const log: Array<{ stepId: string; type: string; status: string }> = [];

    for (const step of steps) {
      if (!step || typeof step !== 'object') continue;
      const s = step as { id?: string; type?: string };
      log.push({
        stepId: s.id ?? '<unset>',
        type: s.type ?? '<unset>',
        status: 'logged',
      });
    }

    const completedAt = new Date();
    const runStatus = 'COMPLETED';

    await this.prisma.workflow.update({
      where: { id, tenantId },
      data: {
        runCount: { increment: 1 },
        lastRunAt: completedAt,
        lastRunStatus: runStatus,
      },
    });

    this.logger.log(
      `Workflow run: tenant=${tenantId} id=${id} by=${userId} steps=${log.length}`,
    );

    return {
      workflowId: id,
      status: runStatus,
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      stepsExecuted: log.length,
      log,
      payload,
    };
  }

  // ── Helpers ──────────────────────────────────────────────────────

  private toSummary = (row: {
    id: string;
    tenantId: string;
    name: string;
    description: string | null;
    trigger: string;
    steps: unknown;
    isActive: boolean;
    runCount: number;
    lastRunAt: Date | null;
    lastRunStatus: string | null;
    createdBy: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): WorkflowSummary => ({
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    description: row.description,
    trigger: row.trigger,
    steps: Array.isArray(row.steps) ? (row.steps as unknown[]) : [],
    isActive: row.isActive,
    runCount: row.runCount,
    lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
    lastRunStatus: row.lastRunStatus,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}
