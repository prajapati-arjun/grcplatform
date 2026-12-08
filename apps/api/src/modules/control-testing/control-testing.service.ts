import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Prisma, FindingSeverity, FindingStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateTestPlanDto,
  TestPlanStatus,
  TEST_PLAN_STATUS_TRANSITIONS,
} from './dto/create-test-plan.dto';
import { UpdateTestPlanDto } from './dto/update-test-plan.dto';
import {
  CreateTestExecutionDto,
  TestRunStatus,
  TestResult,
  DesignEffectiveness,
  OperationalEffectiveness,
  OverallScore,
  EXECUTION_STATUS_TRANSITIONS,
} from './dto/create-test-execution.dto';
import { SubmitTestExecutionDto } from './dto/submit-test-execution.dto';
import {
  ApproveTestExecutionDto,
  RejectTestExecutionDto,
  CloseTestExecutionDto,
  CancelTestExecutionDto,
  RetestExecutionDto,
} from './dto/review-test-execution.dto';
import { CreateTestFindingDto, UpdateTestFindingDto } from './dto/test-finding.dto';
import { AddTestEvidenceDto } from './dto/add-evidence.dto';
import { TestPlanQueryDto } from './dto/test-plan-query.dto';
import { TestExecutionQueryDto } from './dto/test-execution-query.dto';
import {
  BulkUpdateTestPlanDto,
  BulkUpdateTestExecutionDto,
} from './dto/bulk-update-test.dto';
import {
  PaginationQueryDto,
  PaginatedResponseDto,
} from '../../common/dto/pagination.dto';

// ── Auto-code generation ──────────────────────────────────────

async function nextSequence(
  prisma: PrismaService,
  table: 'control_test_plans' | 'control_test_executions',
  codeField: 'plan_code' | 'execution_code',
  prefix: string,
  tenantId: string,
): Promise<string> {
  // Count all rows (including soft-deleted) to get a stable, monotonic sequence.
  const count = await (prisma as unknown as Record<string, { count: (args: object) => Promise<number> }>)[
    table === 'control_test_plans' ? 'controlTestPlan' : 'controlTestExecution'
  ].count({ where: { tenant_id: tenantId } });
  return `${prefix}-${String(count + 1).padStart(4, '0')}`;
}

// ── Effectiveness calculator ──────────────────────────────────

interface EffectivenessResult {
  designEffectiveness: DesignEffectiveness;
  operationalEffectiveness: OperationalEffectiveness;
  overallScore: OverallScore;
  effectivenessPct: number;
}

function calculateEffectiveness(
  result: TestResult,
  designOverride?: DesignEffectiveness,
  operationalOverride?: OperationalEffectiveness,
  pctOverride?: number,
): EffectivenessResult {
  let design: DesignEffectiveness;
  let operational: OperationalEffectiveness;
  let pct: number;

  switch (result) {
    case TestResult.PASS:
      design = designOverride ?? DesignEffectiveness.EFFECTIVE;
      operational = operationalOverride ?? OperationalEffectiveness.EFFECTIVE;
      pct = pctOverride ?? 100;
      break;
    case TestResult.PARTIALLY_EFFECTIVE:
      design = designOverride ?? DesignEffectiveness.PARTIALLY_EFFECTIVE;
      operational = operationalOverride ?? OperationalEffectiveness.PARTIALLY_EFFECTIVE;
      pct = pctOverride ?? 60;
      break;
    case TestResult.FAIL:
      design = designOverride ?? DesignEffectiveness.INEFFECTIVE;
      operational = operationalOverride ?? OperationalEffectiveness.INEFFECTIVE;
      pct = pctOverride ?? 20;
      break;
    case TestResult.INEFFECTIVE:
      design = designOverride ?? DesignEffectiveness.INEFFECTIVE;
      operational = operationalOverride ?? OperationalEffectiveness.INEFFECTIVE;
      pct = pctOverride ?? 0;
      break;
    case TestResult.NOT_APPLICABLE:
    case TestResult.DEFERRED:
    default:
      design = designOverride ?? DesignEffectiveness.NOT_ASSESSED;
      operational = operationalOverride ?? OperationalEffectiveness.NOT_ASSESSED;
      pct = pctOverride ?? 0;
      break;
  }

  let overallScore: OverallScore;
  if (result === TestResult.NOT_APPLICABLE || result === TestResult.DEFERRED) {
    overallScore = OverallScore.NOT_ASSESSED;
  } else if (pct >= 90) {
    overallScore = OverallScore.EXCELLENT;
  } else if (pct >= 70) {
    overallScore = OverallScore.GOOD;
  } else if (pct >= 50) {
    overallScore = OverallScore.FAIR;
  } else if (pct >= 25) {
    overallScore = OverallScore.POOR;
  } else {
    overallScore = OverallScore.FAILED;
  }

  return { designEffectiveness: design, operationalEffectiveness: operational, overallScore, effectivenessPct: pct };
}

// ── Metadata helpers ──────────────────────────────────────────

function buildPlanMetadata(dto: Partial<CreateTestPlanDto>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const fields = ['department', 'businessUnit', 'frameworkId', 'vendorId', 'assetId', 'tags'] as const;
  for (const f of fields) {
    if ((dto as Record<string, unknown>)[f] !== undefined) {
      patch[f] = (dto as Record<string, unknown>)[f];
    }
  }
  return patch;
}

function buildExecMetadata(dto: Partial<CreateTestExecutionDto>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const fields = ['department', 'businessUnit', 'frameworkId', 'vendorId', 'assetId', 'notesForReviewer'] as const;
  for (const f of fields) {
    if ((dto as Record<string, unknown>)[f] !== undefined) {
      patch[f] = (dto as Record<string, unknown>)[f];
    }
  }
  return patch;
}

// ── Service ───────────────────────────────────────────────────

@Injectable()
export class ControlTestingService {
  private readonly logger = new Logger(ControlTestingService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ═══════════════════════════════════════════════════════════
  // DASHBOARD METRICS
  // ═══════════════════════════════════════════════════════════

  async getMetrics(tenantId: string) {
    const [
      totalPlans,
      activePlans,
      totalExecutions,
      byStatus,
      byResult,
      overdue,
      byScore,
    ] = await Promise.all([
      this.prisma.controlTestPlan.count({ where: { tenant_id: tenantId, deleted_at: null } }),
      this.prisma.controlTestPlan.count({ where: { tenant_id: tenantId, deleted_at: null, status: 'ACTIVE' } }),
      this.prisma.controlTestExecution.count({ where: { tenant_id: tenantId, deleted_at: null } }),
      // Count executions grouped by status
      this.prisma.controlTestExecution.groupBy({
        by: ['status'],
        where: { tenant_id: tenantId, deleted_at: null },
        _count: { id: true },
      }),
      // Count executions grouped by result
      this.prisma.controlTestExecution.groupBy({
        by: ['result'],
        where: { tenant_id: tenantId, deleted_at: null, result: { not: null } },
        _count: { id: true },
      }),
      // Overdue: planned_end < now and still in progress
      this.prisma.controlTestExecution.count({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          planned_end: { lt: new Date() },
          status: { in: ['PLANNED', 'ASSIGNED', 'IN_PROGRESS'] },
        },
      }),
      // By overall score
      this.prisma.controlTestExecution.groupBy({
        by: ['overall_score'],
        where: { tenant_id: tenantId, deleted_at: null, overall_score: { not: null } },
        _count: { id: true },
      }),
    ]);

    const statusMap: Record<string, number> = {};
    for (const row of byStatus) {
      statusMap[row.status] = row._count.id;
    }

    const resultMap: Record<string, number> = {};
    for (const row of byResult) {
      if (row.result) resultMap[row.result] = row._count.id;
    }

    const scoreMap: Record<string, number> = {};
    for (const row of byScore) {
      if (row.overall_score) scoreMap[row.overall_score] = row._count.id;
    }

    const totalCompleted = (statusMap['APPROVED'] ?? 0) + (statusMap['CLOSED'] ?? 0);
    const passed = resultMap['PASS'] ?? 0;
    const failed = (resultMap['FAIL'] ?? 0) + (resultMap['INEFFECTIVE'] ?? 0);
    const passRate = totalCompleted > 0 ? Math.round((passed / totalCompleted) * 100) : 0;

    return {
      plans: { total: totalPlans, active: activePlans },
      executions: {
        total: totalExecutions,
        planned: statusMap['PLANNED'] ?? 0,
        assigned: statusMap['ASSIGNED'] ?? 0,
        inProgress: statusMap['IN_PROGRESS'] ?? 0,
        pendingReview: statusMap['PENDING_REVIEW'] ?? 0,
        approved: statusMap['APPROVED'] ?? 0,
        rejected: statusMap['REJECTED'] ?? 0,
        closed: statusMap['CLOSED'] ?? 0,
        cancelled: statusMap['CANCELLED'] ?? 0,
        overdue,
      },
      results: {
        pass: passed,
        fail: failed,
        partiallyEffective: resultMap['PARTIALLY_EFFECTIVE'] ?? 0,
        notApplicable: resultMap['NOT_APPLICABLE'] ?? 0,
        deferred: resultMap['DEFERRED'] ?? 0,
        passRate,
      },
      effectiveness: {
        excellent: scoreMap['EXCELLENT'] ?? 0,
        good: scoreMap['GOOD'] ?? 0,
        fair: scoreMap['FAIR'] ?? 0,
        poor: scoreMap['POOR'] ?? 0,
        failed: scoreMap['FAILED'] ?? 0,
      },
    };
  }

  // ═══════════════════════════════════════════════════════════
  // TEST PLANS — CRUD
  // ═══════════════════════════════════════════════════════════

  async findAllPlans(
    tenantId: string,
    query: TestPlanQueryDto,
  ): Promise<PaginatedResponseDto<unknown>> {
    const { skip, limit = 20, search } = query;

    const where: Prisma.ControlTestPlanWhereInput = {
      tenant_id: tenantId,
      deleted_at: query.includeArchived ? undefined : null,
    };

    if (search) {
      where.OR = [
        { plan_code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (query.status && !query.includeArchived) {
      where.status = query.status;
    }
    if (query.planType) where.plan_type = query.planType;
    if (query.frequency) where.frequency = query.frequency;
    if (query.controlId) where.control_id = query.controlId;
    if (query.testerId) where.tester_id = query.testerId;
    if (query.department) {
      where.metadata = { path: ['department'], equals: query.department };
    }
    if (query.frameworkId) {
      where.metadata = { path: ['frameworkId'], equals: query.frameworkId };
    }

    const [data, total] = await Promise.all([
      this.prisma.controlTestPlan.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          control: { select: { id: true, code: true, title: true, status: true } },
          tester: { select: { id: true, first_name: true, last_name: true } },
          reviewer: { select: { id: true, first_name: true, last_name: true } },
          _count: { select: { executions: true } },
        },
      }),
      this.prisma.controlTestPlan.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async findOnePlan(id: string, tenantId: string) {
    const plan = await this.prisma.controlTestPlan.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      include: {
        control: {
          select: { id: true, code: true, title: true, status: true, category: true, frequency: true },
        },
        tester: { select: { id: true, first_name: true, last_name: true, email: true } },
        reviewer: { select: { id: true, first_name: true, last_name: true, email: true } },
        approver: { select: { id: true, first_name: true, last_name: true, email: true } },
        _count: { select: { executions: true } },
      },
    });
    if (!plan) throw new NotFoundException(`Test plan ${id} not found`);
    return plan;
  }

  async createPlan(
    tenantId: string,
    dto: CreateTestPlanDto,
    createdById: string,
  ) {
    // Validate control exists and belongs to tenant
    const control = await this.prisma.control.findFirst({
      where: { id: dto.controlId, tenant_id: tenantId, deleted_at: null },
      select: { id: true, code: true },
    });
    if (!control) throw new NotFoundException(`Control ${dto.controlId} not found`);

    const planCode = await nextSequence(this.prisma, 'control_test_plans', 'plan_code', 'TCP', tenantId);
    const metadata = buildPlanMetadata(dto);

    const plan = await this.prisma.controlTestPlan.create({
      data: {
        tenant_id: tenantId,
        plan_code: planCode,
        name: dto.name,
        description: dto.description,
        control_id: dto.controlId,
        plan_type: dto.planType,
        frequency: dto.frequency,
        tester_id: dto.testerId,
        reviewer_id: dto.reviewerId,
        approver_id: dto.approverId,
        planned_start: dto.plannedStart ? new Date(dto.plannedStart) : null,
        planned_end: dto.plannedEnd ? new Date(dto.plannedEnd) : null,
        next_scheduled: dto.nextScheduled ? new Date(dto.nextScheduled) : null,
        sla_days: dto.slaDays,
        objective: dto.objective,
        scope: dto.scope,
        preconditions: dto.preconditions,
        steps: (dto.steps ?? []) as unknown as Prisma.InputJsonValue,
        expected_result: dto.expectedResult,
        pass_criteria: dto.passCriteria,
        fail_criteria: dto.failCriteria,
        acceptance_threshold: dto.acceptanceThreshold != null ? dto.acceptanceThreshold : null,
        sampling_method: dto.samplingMethod,
        population_size: dto.populationSize,
        sample_size: dto.sampleSize,
        sampling_notes: dto.samplingNotes,
        status: dto.status ?? TestPlanStatus.DRAFT,
        metadata: Object.keys(metadata).length > 0 ? metadata as Prisma.InputJsonValue : undefined,
        created_by: createdById,
        updated_by: createdById,
      },
      include: {
        control: { select: { id: true, code: true, title: true } },
        tester: { select: { id: true, first_name: true, last_name: true } },
      },
    });

    this.logger.log(`Test plan created: ${plan.id} (${planCode}) for control ${dto.controlId}`);
    return plan;
  }

  async updatePlan(
    id: string,
    tenantId: string,
    dto: UpdateTestPlanDto,
    updatedById: string,
  ) {
    const existing = await this.findOnePlan(id, tenantId);

    if (dto.status) {
      const current = (existing as Record<string, unknown>).status as TestPlanStatus;
      const allowed = TEST_PLAN_STATUS_TRANSITIONS[current] ?? [];
      if (dto.status !== current && !allowed.includes(dto.status)) {
        throw new BadRequestException(
          `Cannot transition plan from ${current} to ${dto.status}. Allowed: ${allowed.join(', ')}`,
        );
      }
    }

    const existingMeta = ((existing as Record<string, unknown>).metadata ?? {}) as Record<string, unknown>;
    const metaPatch = buildPlanMetadata(dto);
    const metadata = Object.keys(metaPatch).length > 0 ? { ...existingMeta, ...metaPatch } : undefined;

    return this.prisma.controlTestPlan.update({
      where: { id, tenant_id: tenantId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.planType !== undefined && { plan_type: dto.planType }),
        ...(dto.frequency !== undefined && { frequency: dto.frequency }),
        ...(dto.testerId !== undefined && { tester_id: dto.testerId }),
        ...(dto.reviewerId !== undefined && { reviewer_id: dto.reviewerId }),
        ...(dto.approverId !== undefined && { approver_id: dto.approverId }),
        ...(dto.plannedStart !== undefined && { planned_start: new Date(dto.plannedStart) }),
        ...(dto.plannedEnd !== undefined && { planned_end: new Date(dto.plannedEnd) }),
        ...(dto.nextScheduled !== undefined && { next_scheduled: new Date(dto.nextScheduled) }),
        ...(dto.slaDays !== undefined && { sla_days: dto.slaDays }),
        ...(dto.objective !== undefined && { objective: dto.objective }),
        ...(dto.scope !== undefined && { scope: dto.scope }),
        ...(dto.preconditions !== undefined && { preconditions: dto.preconditions }),
        ...(dto.steps !== undefined && { steps: dto.steps as unknown as Prisma.InputJsonValue }),
        ...(dto.expectedResult !== undefined && { expected_result: dto.expectedResult }),
        ...(dto.passCriteria !== undefined && { pass_criteria: dto.passCriteria }),
        ...(dto.failCriteria !== undefined && { fail_criteria: dto.failCriteria }),
        ...(dto.acceptanceThreshold !== undefined && { acceptance_threshold: dto.acceptanceThreshold }),
        ...(dto.samplingMethod !== undefined && { sampling_method: dto.samplingMethod }),
        ...(dto.populationSize !== undefined && { population_size: dto.populationSize }),
        ...(dto.sampleSize !== undefined && { sample_size: dto.sampleSize }),
        ...(dto.samplingNotes !== undefined && { sampling_notes: dto.samplingNotes }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(metadata !== undefined && { metadata: metadata as Prisma.InputJsonValue }),
        updated_by: updatedById,
        version: { increment: 1 },
      },
      include: {
        control: { select: { id: true, code: true, title: true } },
        tester: { select: { id: true, first_name: true, last_name: true } },
        reviewer: { select: { id: true, first_name: true, last_name: true } },
      },
    });
  }

  async deletePlan(id: string, tenantId: string, deletedById: string): Promise<void> {
    await this.findOnePlan(id, tenantId);
    await this.prisma.controlTestPlan.update({
      where: { id, tenant_id: tenantId },
      data: { deleted_at: new Date(), updated_by: deletedById },
    });
  }

  async archivePlan(id: string, tenantId: string, userId: string) {
    const plan = await this.findOnePlan(id, tenantId);
    const existingMeta = ((plan as Record<string, unknown>).metadata ?? {}) as Record<string, unknown>;
    return this.prisma.controlTestPlan.update({
      where: { id, tenant_id: tenantId },
      data: {
        status: TestPlanStatus.ARCHIVED,
        updated_by: userId,
        metadata: {
          ...existingMeta,
          archivedBy: userId,
          archivedAt: new Date().toISOString(),
          previousStatus: (plan as Record<string, unknown>).status,
        } as Prisma.InputJsonValue,
        version: { increment: 1 },
      },
    });
  }

  async restorePlan(id: string, tenantId: string, userId: string) {
    const plan = await this.prisma.controlTestPlan.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!plan) throw new NotFoundException(`Test plan ${id} not found`);
    const existingMeta = (plan.metadata ?? {}) as Record<string, unknown>;
    const previousStatus = (existingMeta.previousStatus as TestPlanStatus | undefined) ?? TestPlanStatus.ACTIVE;
    return this.prisma.controlTestPlan.update({
      where: { id, tenant_id: tenantId },
      data: {
        status: previousStatus,
        deleted_at: null,
        updated_by: userId,
        metadata: {
          ...existingMeta,
          restoredBy: userId,
          restoredAt: new Date().toISOString(),
          previousStatus: undefined,
        } as Prisma.InputJsonValue,
        version: { increment: 1 },
      },
    });
  }

  async bulkUpdatePlans(
    tenantId: string,
    dto: BulkUpdateTestPlanDto,
    updatedById: string,
  ) {
    const found = await this.prisma.controlTestPlan.findMany({
      where: { id: { in: dto.ids }, tenant_id: tenantId, deleted_at: null },
      select: { id: true },
    });
    if (found.length !== dto.ids.length) {
      const missing = dto.ids.filter((i) => !found.some((f) => f.id === i));
      throw new NotFoundException(`Test plans not found: ${missing.join(', ')}`);
    }
    const result = await this.prisma.controlTestPlan.updateMany({
      where: { id: { in: dto.ids }, tenant_id: tenantId },
      data: {
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.testerId !== undefined && { tester_id: dto.testerId }),
        ...(dto.reviewerId !== undefined && { reviewer_id: dto.reviewerId }),
        updated_by: updatedById,
      },
    });
    return { updated: result.count };
  }

  // ── Execute a plan (spawn an execution) ─────────────────────

  async executePlan(
    planId: string,
    tenantId: string,
    userId: string,
    overrides?: { testerId?: string; reviewerId?: string; plannedStart?: string; plannedEnd?: string },
  ) {
    const plan = await this.findOnePlan(planId, tenantId);
    if ((plan as Record<string, unknown>).status === TestPlanStatus.ARCHIVED) {
      throw new BadRequestException('Cannot execute an archived test plan');
    }

    const execCode = await nextSequence(this.prisma, 'control_test_executions', 'execution_code', 'TCE', tenantId);
    const planData = plan as Record<string, unknown>;

    const execution = await this.prisma.controlTestExecution.create({
      data: {
        tenant_id: tenantId,
        execution_code: execCode,
        plan_id: planId,
        control_id: planData.control_id as string,
        plan_type: planData.plan_type as string,
        tester_id: overrides?.testerId ?? (planData.tester_id as string | undefined),
        reviewer_id: overrides?.reviewerId ?? (planData.reviewer_id as string | undefined),
        approver_id: planData.approver_id as string | undefined,
        status: TestRunStatus.PLANNED,
        planned_start: overrides?.plannedStart
          ? new Date(overrides.plannedStart)
          : (planData.planned_start as Date | null),
        planned_end: overrides?.plannedEnd
          ? new Date(overrides.plannedEnd)
          : (planData.planned_end as Date | null),
        sampling_method: planData.sampling_method as string | undefined,
        population_size: planData.population_size as number | undefined,
        sample_size: planData.sample_size as number | undefined,
        sampling_notes: planData.sampling_notes as string | undefined,
        created_by: userId,
        updated_by: userId,
      },
      include: {
        plan: { select: { id: true, plan_code: true, name: true } },
        control: { select: { id: true, code: true, title: true } },
        tester: { select: { id: true, first_name: true, last_name: true } },
      },
    });

    await this.logReviewAction(tenantId, execution.id, 'CREATED', userId, null, TestRunStatus.PLANNED);
    return execution;
  }

  // ═══════════════════════════════════════════════════════════
  // TEST EXECUTIONS — CRUD + WORKFLOW
  // ═══════════════════════════════════════════════════════════

  async findAllExecutions(
    tenantId: string,
    query: TestExecutionQueryDto,
  ): Promise<PaginatedResponseDto<unknown>> {
    const { skip, limit = 20, search } = query;

    const where: Prisma.ControlTestExecutionWhereInput = {
      tenant_id: tenantId,
      deleted_at: query.includeDeleted ? undefined : null,
    };

    if (search) {
      where.OR = [
        { execution_code: { contains: search, mode: 'insensitive' } },
        { control: { title: { contains: search, mode: 'insensitive' } } },
        { control: { code: { contains: search, mode: 'insensitive' } } },
      ];
    }
    if (query.status) where.status = query.status;
    if (query.result) where.result = query.result;
    if (query.planType) where.plan_type = query.planType;
    if (query.controlId) where.control_id = query.controlId;
    if (query.planId) where.plan_id = query.planId;
    if (query.testerId) where.tester_id = query.testerId;
    if (query.reviewerId) where.reviewer_id = query.reviewerId;
    if (query.isRetest !== undefined) where.is_retest = query.isRetest;
    if (query.fromDate) where.planned_start = { gte: new Date(query.fromDate) };
    if (query.toDate) {
      where.planned_start = {
        ...(where.planned_start as object),
        lte: new Date(query.toDate),
      };
    }
    if (query.overdue) {
      where.planned_end = { lt: new Date() };
      where.status = { in: ['PLANNED', 'ASSIGNED', 'IN_PROGRESS'] };
    }
    if (query.department) {
      where.metadata = { path: ['department'], equals: query.department };
    }

    const [data, total] = await Promise.all([
      this.prisma.controlTestExecution.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          plan: { select: { id: true, plan_code: true, name: true } },
          control: { select: { id: true, code: true, title: true, status: true } },
          tester: { select: { id: true, first_name: true, last_name: true } },
          reviewer: { select: { id: true, first_name: true, last_name: true } },
          _count: { select: { evidence: true, test_findings: true } },
        },
      }),
      this.prisma.controlTestExecution.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async findOneExecution(id: string, tenantId: string) {
    const exec = await this.prisma.controlTestExecution.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      include: {
        plan: { select: { id: true, plan_code: true, name: true, objective: true, pass_criteria: true, fail_criteria: true } },
        control: {
          select: {
            id: true, code: true, title: true, status: true, category: true,
            owner: { select: { id: true, first_name: true, last_name: true } },
          },
        },
        tester: { select: { id: true, first_name: true, last_name: true, email: true } },
        reviewer: { select: { id: true, first_name: true, last_name: true, email: true } },
        approver: { select: { id: true, first_name: true, last_name: true, email: true } },
        original_execution: { select: { id: true, execution_code: true, result: true, approved_at: true } },
        evidence: {
          orderBy: { created_at: 'desc' },
          include: { uploaded_by: { select: { id: true, first_name: true, last_name: true } } },
        },
        test_findings: {
          orderBy: { created_at: 'desc' },
          include: { owner: { select: { id: true, first_name: true, last_name: true } } },
        },
        review_logs: {
          orderBy: { created_at: 'asc' },
          include: { actor: { select: { id: true, first_name: true, last_name: true } } },
        },
        _count: { select: { retests: true } },
      },
    });
    if (!exec) throw new NotFoundException(`Test execution ${id} not found`);
    return exec;
  }

  async createExecution(
    tenantId: string,
    dto: CreateTestExecutionDto,
    createdById: string,
  ) {
    // Validate control
    const control = await this.prisma.control.findFirst({
      where: { id: dto.controlId, tenant_id: tenantId, deleted_at: null },
      select: { id: true },
    });
    if (!control) throw new NotFoundException(`Control ${dto.controlId} not found`);

    // Validate plan if provided
    if (dto.planId) {
      const plan = await this.prisma.controlTestPlan.findFirst({
        where: { id: dto.planId, tenant_id: tenantId, deleted_at: null },
        select: { id: true },
      });
      if (!plan) throw new NotFoundException(`Test plan ${dto.planId} not found`);
    }

    const execCode = await nextSequence(this.prisma, 'control_test_executions', 'execution_code', 'TCE', tenantId);
    const metadata = buildExecMetadata(dto);

    return this.prisma.$transaction(async (tx) => {
      const exec = await tx.controlTestExecution.create({
        data: {
          tenant_id: tenantId,
          execution_code: execCode,
          plan_id: dto.planId,
          control_id: dto.controlId,
          plan_type: dto.planType,
          tester_id: dto.testerId,
          reviewer_id: dto.reviewerId,
          approver_id: dto.approverId,
          status: dto.status ?? TestRunStatus.PLANNED,
          planned_start: dto.plannedStart ? new Date(dto.plannedStart) : null,
          planned_end: dto.plannedEnd ? new Date(dto.plannedEnd) : null,
          sampling_method: dto.samplingMethod,
          population_size: dto.populationSize,
          sample_size: dto.sampleSize,
          sampling_notes: dto.samplingNotes,
          metadata: Object.keys(metadata).length > 0 ? metadata as Prisma.InputJsonValue : undefined,
          created_by: createdById,
          updated_by: createdById,
        },
        include: {
          control: { select: { id: true, code: true, title: true } },
          tester: { select: { id: true, first_name: true, last_name: true } },
        },
      });

      await tx.controlTestReviewLog.create({
        data: {
          tenant_id: tenantId,
          execution_id: exec.id,
          action: 'CREATED',
          actor_id: createdById,
          new_status: exec.status,
        },
      });

      return exec;
    });
  }

  async updateExecution(
    id: string,
    tenantId: string,
    dto: Partial<CreateTestExecutionDto>,
    updatedById: string,
  ) {
    const existing = await this.findOneExecution(id, tenantId);
    const terminalStatuses = [TestRunStatus.CLOSED, TestRunStatus.CANCELLED];
    if (terminalStatuses.includes((existing as Record<string, unknown>).status as TestRunStatus)) {
      throw new BadRequestException('Cannot update a closed or cancelled execution');
    }

    const existingMeta = ((existing as Record<string, unknown>).metadata ?? {}) as Record<string, unknown>;
    const metaPatch = buildExecMetadata(dto);
    const metadata = Object.keys(metaPatch).length > 0 ? { ...existingMeta, ...metaPatch } : undefined;

    return this.prisma.controlTestExecution.update({
      where: { id, tenant_id: tenantId },
      data: {
        ...(dto.testerId !== undefined && { tester_id: dto.testerId }),
        ...(dto.reviewerId !== undefined && { reviewer_id: dto.reviewerId }),
        ...(dto.approverId !== undefined && { approver_id: dto.approverId }),
        ...(dto.plannedStart !== undefined && { planned_start: new Date(dto.plannedStart) }),
        ...(dto.plannedEnd !== undefined && { planned_end: new Date(dto.plannedEnd) }),
        ...(dto.samplingMethod !== undefined && { sampling_method: dto.samplingMethod }),
        ...(dto.populationSize !== undefined && { population_size: dto.populationSize }),
        ...(dto.sampleSize !== undefined && { sample_size: dto.sampleSize }),
        ...(dto.samplingNotes !== undefined && { sampling_notes: dto.samplingNotes }),
        ...(metadata !== undefined && { metadata: metadata as Prisma.InputJsonValue }),
        updated_by: updatedById,
        version: { increment: 1 },
      },
      include: {
        control: { select: { id: true, code: true, title: true } },
        tester: { select: { id: true, first_name: true, last_name: true } },
        reviewer: { select: { id: true, first_name: true, last_name: true } },
      },
    });
  }

  async deleteExecution(id: string, tenantId: string, userId: string): Promise<void> {
    await this.findOneExecution(id, tenantId);
    await this.prisma.controlTestExecution.update({
      where: { id, tenant_id: tenantId },
      data: { deleted_at: new Date(), updated_by: userId },
    });
  }

  // ── Workflow transitions ──────────────────────────────────────

  private async transitionExecution(
    id: string,
    tenantId: string,
    target: TestRunStatus,
    actorId: string,
    action: string,
    extraData: Partial<Prisma.ControlTestExecutionUncheckedUpdateInput> = {},
    comments?: string,
  ) {
    const existing = await this.findOneExecution(id, tenantId);
    const current = (existing as Record<string, unknown>).status as TestRunStatus;
    const allowed = EXECUTION_STATUS_TRANSITIONS[current] ?? [];
    if (!allowed.includes(target)) {
      throw new BadRequestException(
        `Cannot transition execution from ${current} to ${target}. Allowed: ${allowed.join(', ')}`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.controlTestExecution.update({
        where: { id, tenant_id: tenantId },
        data: {
          status: target,
          updated_by: actorId,
          version: { increment: 1 },
          ...extraData,
        },
        include: {
          control: { select: { id: true, code: true, title: true } },
          tester: { select: { id: true, first_name: true, last_name: true } },
          reviewer: { select: { id: true, first_name: true, last_name: true } },
        },
      });

      await tx.controlTestReviewLog.create({
        data: {
          tenant_id: tenantId,
          execution_id: id,
          action,
          actor_id: actorId,
          comments,
          previous_status: current,
          new_status: target,
        },
      });

      return updated;
    });
  }

  async startExecution(id: string, tenantId: string, userId: string) {
    return this.transitionExecution(
      id, tenantId, TestRunStatus.IN_PROGRESS, userId, 'STARTED',
      { actual_start: new Date() },
    );
  }

  async submitExecution(
    id: string,
    tenantId: string,
    dto: SubmitTestExecutionDto,
    userId: string,
  ) {
    const effectiveness = calculateEffectiveness(
      dto.result,
      dto.designEffectiveness,
      dto.operationalEffectiveness,
      dto.effectivenessPct,
    );

    const updated = await this.transitionExecution(
      id, tenantId, TestRunStatus.PENDING_REVIEW, userId, 'SUBMITTED',
      {
        result: dto.result,
        observation: dto.observation,
        root_cause: dto.rootCause,
        recommendations: dto.recommendations,
        comments: dto.comments,
        design_effectiveness: effectiveness.designEffectiveness,
        operational_effectiveness: effectiveness.operationalEffectiveness,
        overall_score: effectiveness.overallScore,
        effectiveness_pct: effectiveness.effectivenessPct,
        actual_end: new Date(),
        submitted_at: new Date(),
      },
      dto.notesForReviewer,
    );

    // Auto-create a finding if the test failed
    if (dto.result === TestResult.FAIL || dto.result === TestResult.INEFFECTIVE) {
      const exec = updated as Record<string, unknown>;
      await this.prisma.controlTestFinding.create({
        data: {
          tenant_id: tenantId,
          execution_id: id,
          control_id: exec.control_id as string,
          title: `Control test failed — ${dto.result}`,
          description: dto.observation ?? 'Control test returned a failing result.',
          severity: FindingSeverity.HIGH,
          status: FindingStatus.OPEN,
          root_cause: dto.rootCause,
          recommendation: dto.recommendations,
          created_by: userId,
          updated_by: userId,
        },
      });
      this.logger.warn(`Auto-created finding for failed execution ${id}`);
    }

    return updated;
  }

  async approveExecution(
    id: string,
    tenantId: string,
    dto: ApproveTestExecutionDto,
    userId: string,
  ) {
    return this.transitionExecution(
      id, tenantId, TestRunStatus.APPROVED, userId, 'APPROVED',
      { reviewed_at: new Date(), approved_at: new Date(), reviewer_id: userId },
      dto.comments,
    );
  }

  async rejectExecution(
    id: string,
    tenantId: string,
    dto: RejectTestExecutionDto,
    userId: string,
  ) {
    return this.transitionExecution(
      id, tenantId, TestRunStatus.REJECTED, userId, 'REJECTED',
      { reviewed_at: new Date(), reviewer_id: userId },
      `${dto.reason}${dto.comments ? ' — ' + dto.comments : ''}`,
    );
  }

  async closeExecution(
    id: string,
    tenantId: string,
    dto: CloseTestExecutionDto,
    userId: string,
  ) {
    return this.transitionExecution(
      id, tenantId, TestRunStatus.CLOSED, userId, 'CLOSED',
      {},
      dto.closureNotes,
    );
  }

  async cancelExecution(
    id: string,
    tenantId: string,
    dto: CancelTestExecutionDto,
    userId: string,
  ) {
    return this.transitionExecution(
      id, tenantId, TestRunStatus.CANCELLED, userId, 'CANCELLED',
      {},
      dto.reason,
    );
  }

  async createRetest(
    id: string,
    tenantId: string,
    dto: RetestExecutionDto,
    userId: string,
  ) {
    const original = await this.findOneExecution(id, tenantId);
    const origData = original as Record<string, unknown>;

    const execCode = await nextSequence(this.prisma, 'control_test_executions', 'execution_code', 'TCE', tenantId);

    return this.prisma.$transaction(async (tx) => {
      const retest = await tx.controlTestExecution.create({
        data: {
          tenant_id: tenantId,
          execution_code: execCode,
          plan_id: origData.plan_id as string | undefined,
          control_id: origData.control_id as string,
          plan_type: origData.plan_type as string,
          tester_id: dto.testerId ?? (origData.tester_id as string | undefined),
          reviewer_id: dto.reviewerId ?? (origData.reviewer_id as string | undefined),
          approver_id: origData.approver_id as string | undefined,
          status: TestRunStatus.PLANNED,
          is_retest: true,
          original_execution_id: id,
          retest_reason: dto.reason,
          sampling_method: origData.sampling_method as string | undefined,
          population_size: origData.population_size as number | undefined,
          sample_size: origData.sample_size as number | undefined,
          created_by: userId,
          updated_by: userId,
        },
        include: {
          control: { select: { id: true, code: true, title: true } },
          original_execution: { select: { id: true, execution_code: true } },
        },
      });

      await tx.controlTestReviewLog.create({
        data: {
          tenant_id: tenantId,
          execution_id: retest.id,
          action: 'RETESTED',
          actor_id: userId,
          comments: `Retest of ${origData.execution_code as string}: ${dto.reason}`,
          new_status: TestRunStatus.PLANNED,
        },
      });

      return retest;
    });
  }

  // ═══════════════════════════════════════════════════════════
  // EVIDENCE
  // ═══════════════════════════════════════════════════════════

  async listEvidence(executionId: string, tenantId: string, query: PaginationQueryDto) {
    await this.findOneExecution(executionId, tenantId);
    const { skip, limit = 20 } = query;

    const [data, total] = await Promise.all([
      this.prisma.controlTestEvidence.findMany({
        where: { execution_id: executionId, tenant_id: tenantId },
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: { uploaded_by: { select: { id: true, first_name: true, last_name: true } } },
      }),
      this.prisma.controlTestEvidence.count({ where: { execution_id: executionId, tenant_id: tenantId } }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async addEvidence(
    executionId: string,
    tenantId: string,
    dto: AddTestEvidenceDto,
    userId: string,
  ) {
    const exec = await this.findOneExecution(executionId, tenantId);
    const terminalStatuses = [TestRunStatus.CLOSED, TestRunStatus.CANCELLED];
    if (terminalStatuses.includes((exec as Record<string, unknown>).status as TestRunStatus)) {
      throw new BadRequestException('Cannot add evidence to a closed or cancelled execution');
    }

    return this.prisma.$transaction(async (tx) => {
      const evidence = await tx.controlTestEvidence.create({
        data: {
          tenant_id: tenantId,
          execution_id: executionId,
          file_name: dto.fileName,
          file_type: dto.fileType,
          file_size_bytes: dto.fileSizeBytes,
          storage_key: dto.storageKey,
          evidence_type: dto.evidenceType,
          description: dto.description,
          notes: dto.notes,
          uploaded_by_id: userId,
          created_by: userId,
        },
        include: { uploaded_by: { select: { id: true, first_name: true, last_name: true } } },
      });

      await tx.controlTestReviewLog.create({
        data: {
          tenant_id: tenantId,
          execution_id: executionId,
          action: 'EVIDENCE_ADDED',
          actor_id: userId,
          comments: `Evidence uploaded: ${dto.fileName}`,
        },
      });

      return evidence;
    });
  }

  async deleteEvidence(
    executionId: string,
    evidenceId: string,
    tenantId: string,
    userId: string,
  ): Promise<void> {
    const evidence = await this.prisma.controlTestEvidence.findFirst({
      where: { id: evidenceId, execution_id: executionId, tenant_id: tenantId },
    });
    if (!evidence) throw new NotFoundException(`Evidence ${evidenceId} not found`);

    await this.prisma.controlTestEvidence.delete({ where: { id: evidenceId } });
    await this.logReviewAction(tenantId, executionId, 'EVIDENCE_DELETED', userId, null, null, `Deleted: ${evidence.file_name}`);
  }

  // ═══════════════════════════════════════════════════════════
  // FINDINGS
  // ═══════════════════════════════════════════════════════════

  async listFindings(executionId: string, tenantId: string, query: PaginationQueryDto) {
    await this.findOneExecution(executionId, tenantId);
    const { skip, limit = 20 } = query;

    const [data, total] = await Promise.all([
      this.prisma.controlTestFinding.findMany({
        where: { execution_id: executionId, tenant_id: tenantId },
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: { owner: { select: { id: true, first_name: true, last_name: true } } },
      }),
      this.prisma.controlTestFinding.count({ where: { execution_id: executionId, tenant_id: tenantId } }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async createFinding(
    executionId: string,
    tenantId: string,
    dto: CreateTestFindingDto,
    userId: string,
  ) {
    const exec = await this.findOneExecution(executionId, tenantId);
    return this.prisma.controlTestFinding.create({
      data: {
        tenant_id: tenantId,
        execution_id: executionId,
        control_id: (exec as Record<string, unknown>).control_id as string,
        title: dto.title,
        description: dto.description,
        severity: dto.severity as unknown as FindingSeverity,
        root_cause: dto.rootCause,
        recommendation: dto.recommendation,
        owner_id: dto.ownerId,
        due_date: dto.dueDate ? new Date(dto.dueDate) : null,
        created_by: userId,
        updated_by: userId,
      },
      include: { owner: { select: { id: true, first_name: true, last_name: true } } },
    });
  }

  async updateFinding(
    executionId: string,
    findingId: string,
    tenantId: string,
    dto: UpdateTestFindingDto,
    userId: string,
  ) {
    const finding = await this.prisma.controlTestFinding.findFirst({
      where: { id: findingId, execution_id: executionId, tenant_id: tenantId },
    });
    if (!finding) throw new NotFoundException(`Finding ${findingId} not found`);

    return this.prisma.controlTestFinding.update({
      where: { id: findingId },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.severity !== undefined && { severity: dto.severity as unknown as FindingSeverity }),
        ...(dto.status !== undefined && { status: dto.status as unknown as FindingStatus }),
        ...(dto.rootCause !== undefined && { root_cause: dto.rootCause }),
        ...(dto.recommendation !== undefined && { recommendation: dto.recommendation }),
        ...(dto.ownerId !== undefined && { owner_id: dto.ownerId }),
        ...(dto.dueDate !== undefined && { due_date: new Date(dto.dueDate) }),
        ...(dto.resolvedAt !== undefined && { resolved_at: new Date(dto.resolvedAt) }),
        updated_by: userId,
      },
      include: { owner: { select: { id: true, first_name: true, last_name: true } } },
    });
  }

  // ═══════════════════════════════════════════════════════════
  // REVIEW LOG
  // ═══════════════════════════════════════════════════════════

  async getReviewLog(executionId: string, tenantId: string) {
    await this.findOneExecution(executionId, tenantId);
    return this.prisma.controlTestReviewLog.findMany({
      where: { execution_id: executionId, tenant_id: tenantId },
      orderBy: { created_at: 'asc' },
      include: { actor: { select: { id: true, first_name: true, last_name: true } } },
    });
  }

  // ── Private helpers ───────────────────────────────────────

  private async logReviewAction(
    tenantId: string,
    executionId: string,
    action: string,
    actorId: string,
    previousStatus: string | null,
    newStatus: string | null,
    comments?: string,
  ) {
    await this.prisma.controlTestReviewLog.create({
      data: {
        tenant_id: tenantId,
        execution_id: executionId,
        action,
        actor_id: actorId,
        comments,
        previous_status: previousStatus ?? undefined,
        new_status: newStatus ?? undefined,
      },
    });
  }
}
