/**
 * RisksService — CRUD + lifecycle + assessment + control-linkage for the Risk entity.
 *
 * Enhancement history:
 *   PHASE 4e (2026-04-19): Initial rewrite against real Prisma schema.
 *   PHASE 5  (2026-06-20): Enterprise-grade enhancements:
 *     - Archive / Restore
 *     - Duplicate
 *     - Unlink controls
 *     - Bulk update / bulk archive
 *     - Dashboard metrics aggregation
 *     - Lifecycle state-machine validation (ISO 31000 / COSO ERM aligned)
 *     - New fields: priority, tags, review_date, target scores,
 *       reviewer, approver, risk_statement, business_impact,
 *       subcategory, department, treatment_strategy
 */

import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Prisma, RiskStatus as DbRiskStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateRiskDto,
  RiskStatus,
  RiskPriority,
  RISK_STATUS_TRANSITIONS,
} from './dto/create-risk.dto';
import { UpdateRiskDto } from './dto/update-risk.dto';
import { LinkControlsDto } from './dto/link-controls.dto';
import { AssessRiskDto } from './dto/assess-risk.dto';
import { ArchiveRiskDto } from './dto/archive-risk.dto';
import { DuplicateRiskDto } from './dto/duplicate-risk.dto';
import {
  BulkUpdateRisksDto,
  BulkArchiveRisksDto,
  UnlinkControlsDto,
} from './dto/bulk-update-risks.dto';
import { RiskScoringService } from './risk-scoring.service';
import {
  PaginationQueryDto,
  PaginatedResponseDto,
} from '../../common/dto/pagination.dto';

export interface RiskScore {
  inherentScore: number;
  residualScore?: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}

export interface RiskMetrics {
  total: number;
  open: number;
  closed: number;
  high: number;
  critical: number;
  accepted: number;
  mitigated: number;
  pendingApproval: number;
  underTreatment: number;
  archived: number;
  overdueReviews: number;
  withoutControls: number;
  withoutOwners: number;
  byCategory: Record<string, number>;
  byPriority: Record<string, number>;
  byStatus: Record<string, number>;
}

export interface BulkOperationResult {
  succeeded: number;
  failed: number;
  errors: string[];
}

const RISK_SORT_FIELD_MAP: Record<string, string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  ownerId: 'owner_user_id',
  inherentImpact: 'inherent_impact',
  inherentLikelihood: 'inherent_likelihood',
  inherentScore: 'inherent_score',
  residualImpact: 'residual_impact',
  residualLikelihood: 'residual_likelihood',
  residualScore: 'residual_score',
  treatmentStatus: 'treatment_status',
  priority: 'priority',
  reviewDate: 'review_date',
};

function normalizeRiskOrderBy(
  raw: Record<string, 'asc' | 'desc'> | undefined,
): Prisma.RiskOrderByWithRelationInput {
  if (!raw) return { created_at: 'desc' };
  const entries = Object.entries(raw).map(([k, v]) => [
    RISK_SORT_FIELD_MAP[k] ?? k,
    v,
  ]);
  return Object.fromEntries(entries) as Prisma.RiskOrderByWithRelationInput;
}

function decimalToNumber(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return v;
  const maybe = v as { toNumber?: () => number };
  return typeof maybe.toNumber === 'function' ? maybe.toNumber() : Number(v);
}

@Injectable()
export class RisksService {
  private readonly logger = new Logger(RisksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scoringService: RiskScoringService,
  ) {}

  private async recomputeResidualSilently(
    tenantId: string,
    riskId: string,
  ): Promise<void> {
    try {
      await this.scoringService.recomputeAndPersist(tenantId, riskId);
    } catch (err) {
      this.logger.warn(
        `Residual recompute failed for risk ${riskId}: ${(err as Error).message}`,
      );
    }
  }

  calculateRiskScore(impact: number, likelihood: number): number {
    return impact * likelihood;
  }

  getRiskLevel(score: number): RiskScore['riskLevel'] {
    if (score <= 4) return 'LOW';
    if (score <= 9) return 'MEDIUM';
    if (score <= 16) return 'HIGH';
    return 'CRITICAL';
  }

  private readonly defaultInclude = {
    owner: {
      select: { id: true, first_name: true, last_name: true, email: true },
    },
    reviewer: {
      select: { id: true, first_name: true, last_name: true, email: true },
    },
    approver: {
      select: { id: true, first_name: true, last_name: true, email: true },
    },
    _count: { select: { risk_control_links: true, findings: true } },
  } satisfies Prisma.RiskInclude;

  // ─────────────────────────────────────────────────────────────
  // LIST
  // ─────────────────────────────────────────────────────────────
  async findAll(
    tenantId: string,
    query: PaginationQueryDto,
    filters: {
      status?: RiskStatus;
      category?: string;
      ownerId?: string;
      priority?: RiskPriority;
      reviewerId?: string;
      includeArchived?: boolean;
      tags?: string[];
    },
  ): Promise<PaginatedResponseDto<unknown>> {
    const { skip, limit = 20, orderBy, search } = query;

    const where: Prisma.RiskWhereInput = {
      tenant_id: tenantId,
      deleted_at: null,
    };

    // Exclude archived by default unless explicitly requested
    if (!filters.includeArchived) {
      where.status = { not: DbRiskStatus.ARCHIVED };
    }

    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { risk_statement: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (filters.status) {
      where.status = filters.status as DbRiskStatus;
    }
    if (filters.category) where.category = filters.category;
    if (filters.ownerId) where.owner_user_id = filters.ownerId;
    if (filters.priority) where.priority = filters.priority as any;
    if (filters.reviewerId) where.reviewer_id = filters.reviewerId;
    if (filters.tags && filters.tags.length > 0) {
      where.tags = { hasSome: filters.tags };
    }

    const [rows, total] = await Promise.all([
      this.prisma.risk.findMany({
        where,
        skip,
        take: limit,
        orderBy: normalizeRiskOrderBy(orderBy),
        include: this.defaultInclude,
      }),
      this.prisma.risk.count({ where }),
    ]);

    const enriched = rows.map((r) => this.enrichScores(r));
    return PaginatedResponseDto.of(enriched, total, query);
  }

  // ─────────────────────────────────────────────────────────────
  // DETAIL
  // ─────────────────────────────────────────────────────────────
  async findOne(id: string, tenantId: string): Promise<unknown> {
    const risk = await this.prisma.risk.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      include: {
        ...this.defaultInclude,
        risk_control_links: {
          include: {
            control: {
              select: {
                id: true,
                code: true,
                title: true,
                status: true,
                health_score: true,
              },
            },
          },
        },
      },
    });

    if (!risk) throw new NotFoundException(`Risk ${id} not found`);
    return this.enrichScores(risk);
  }

  // ─────────────────────────────────────────────────────────────
  // CREATE
  // ─────────────────────────────────────────────────────────────
  async create(
    tenantId: string,
    dto: CreateRiskDto,
    createdById: string,
  ): Promise<unknown> {
    const duplicate = await this.prisma.risk.findFirst({
      where: { tenant_id: tenantId, code: dto.code, deleted_at: null },
    });
    if (duplicate) {
      throw new ConflictException(`Risk with code "${dto.code}" already exists`);
    }

    const residualImpact = dto.residualImpact ?? dto.inherentImpact;
    const residualLikelihood = dto.residualLikelihood ?? dto.inherentLikelihood;

    const inherentScore = this.calculateRiskScore(dto.inherentImpact, dto.inherentLikelihood);
    const residualScore = this.calculateRiskScore(residualImpact, residualLikelihood);
    const targetScore =
      dto.targetImpact && dto.targetLikelihood
        ? this.calculateRiskScore(dto.targetImpact, dto.targetLikelihood)
        : null;

    const risk = await this.prisma.risk.create({
      data: {
        tenant_id: tenantId,
        code: dto.code,
        title: dto.title,
        description: dto.description ?? null,
        risk_statement: dto.riskStatement ?? null,
        business_impact: dto.businessImpact ?? null,
        category: dto.category ?? 'OPERATIONAL',
        subcategory: dto.subcategory ?? null,
        department: dto.department ?? null,
        status: (dto.status ?? RiskStatus.OPEN) as DbRiskStatus,
        priority: (dto.priority ?? RiskPriority.MEDIUM) as any,
        tags: dto.tags ?? [],
        inherent_impact: dto.inherentImpact,
        inherent_likelihood: dto.inherentLikelihood,
        inherent_score: inherentScore,
        residual_impact: residualImpact,
        residual_likelihood: residualLikelihood,
        residual_score: residualScore,
        target_impact: dto.targetImpact ?? null,
        target_likelihood: dto.targetLikelihood ?? null,
        target_score: targetScore,
        treatment_plan: null,
        treatment_strategy: dto.treatmentStrategy ?? null,
        owner_user_id: dto.ownerId ?? createdById,
        reviewer_id: dto.reviewerId ?? null,
        approver_id: dto.approverId ?? null,
        review_date: dto.reviewDate ? new Date(dto.reviewDate) : null,
        created_by: createdById,
        updated_by: createdById,
      },
      include: this.defaultInclude,
    });

    this.logger.log(`Risk created: ${risk.id} (${risk.code})`);
    await this.recomputeResidualSilently(tenantId, risk.id);
    return this.enrichScores(risk);
  }

  // ─────────────────────────────────────────────────────────────
  // UPDATE
  // ─────────────────────────────────────────────────────────────
  async update(
    id: string,
    tenantId: string,
    dto: UpdateRiskDto,
    updatedById: string,
  ): Promise<unknown> {
    const existing = await this.prisma.risk.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
    });
    if (!existing) throw new NotFoundException(`Risk ${id} not found`);

    // Lifecycle transition guard
    if (dto.status && dto.status !== existing.status) {
      this.assertValidTransition(existing.status as RiskStatus, dto.status);
    }

    const inherentImpact = dto.inherentImpact ?? existing.inherent_impact;
    const inherentLikelihood = dto.inherentLikelihood ?? existing.inherent_likelihood;
    const residualImpact = dto.residualImpact ?? existing.residual_impact;
    const residualLikelihood = dto.residualLikelihood ?? existing.residual_likelihood;
    const targetImpact = dto.targetImpact ?? existing.target_impact ?? null;
    const targetLikelihood = dto.targetLikelihood ?? existing.target_likelihood ?? null;

    const targetScore =
      targetImpact && targetLikelihood
        ? this.calculateRiskScore(targetImpact, targetLikelihood)
        : existing.target_score;

    const data: Prisma.RiskUpdateInput = {
      updated_by: updatedById,
      ...(dto.code !== undefined && { code: dto.code }),
      ...(dto.title !== undefined && { title: dto.title }),
      ...(dto.description !== undefined && { description: dto.description }),
      ...(dto.riskStatement !== undefined && { risk_statement: dto.riskStatement }),
      ...(dto.businessImpact !== undefined && { business_impact: dto.businessImpact }),
      ...(dto.category !== undefined && { category: dto.category }),
      ...(dto.subcategory !== undefined && { subcategory: dto.subcategory }),
      ...(dto.department !== undefined && { department: dto.department }),
      ...(dto.status !== undefined && { status: dto.status as DbRiskStatus }),
      ...(dto.priority !== undefined && { priority: dto.priority as any }),
      ...(dto.tags !== undefined && { tags: dto.tags }),
      ...(dto.inherentImpact !== undefined && { inherent_impact: dto.inherentImpact }),
      ...(dto.inherentLikelihood !== undefined && { inherent_likelihood: dto.inherentLikelihood }),
      ...(dto.residualImpact !== undefined && { residual_impact: dto.residualImpact }),
      ...(dto.residualLikelihood !== undefined && { residual_likelihood: dto.residualLikelihood }),
      ...(dto.targetImpact !== undefined && { target_impact: dto.targetImpact }),
      ...(dto.targetLikelihood !== undefined && { target_likelihood: dto.targetLikelihood }),
      ...(dto.treatmentStrategy !== undefined && { treatment_strategy: dto.treatmentStrategy }),
      ...(dto.ownerId !== undefined && { owner: { connect: { id: dto.ownerId } } }),
      ...(dto.reviewerId !== undefined && {
        reviewer: dto.reviewerId ? { connect: { id: dto.reviewerId } } : { disconnect: true },
      }),
      ...(dto.approverId !== undefined && {
        approver: dto.approverId ? { connect: { id: dto.approverId } } : { disconnect: true },
      }),
      ...(dto.reviewDate !== undefined && {
        review_date: dto.reviewDate ? new Date(dto.reviewDate) : null,
      }),
      inherent_score: this.calculateRiskScore(inherentImpact, inherentLikelihood),
      residual_score: this.calculateRiskScore(residualImpact, residualLikelihood),
      target_score: targetScore as any,
    };

    const updated = await this.prisma.risk.update({
      where: { id },
      data,
      include: this.defaultInclude,
    });
    await this.recomputeResidualSilently(tenantId, id);
    return this.enrichScores(updated);
  }

  // ─────────────────────────────────────────────────────────────
  // SOFT DELETE
  // ─────────────────────────────────────────────────────────────
  async softDelete(id: string, tenantId: string, deletedById: string): Promise<void> {
    await this.findOne(id, tenantId);
    await this.prisma.risk.update({
      where: { id },
      data: {
        deleted_at: new Date(),
        status: DbRiskStatus.CLOSED,
        updated_by: deletedById,
      },
    });
    this.logger.log(`Risk soft-deleted: ${id} by ${deletedById}`);
  }

  // ─────────────────────────────────────────────────────────────
  // ARCHIVE
  // ─────────────────────────────────────────────────────────────
  async archive(
    id: string,
    tenantId: string,
    userId: string,
    dto?: ArchiveRiskDto,
  ): Promise<unknown> {
    const existing = await this.prisma.risk.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
    });
    if (!existing) throw new NotFoundException(`Risk ${id} not found`);
    if (existing.status === DbRiskStatus.ARCHIVED) {
      throw new ConflictException(`Risk ${id} is already archived`);
    }

    const metadata = (existing.metadata as Record<string, unknown>) ?? {};
    const updated = await this.prisma.risk.update({
      where: { id },
      data: {
        status: DbRiskStatus.ARCHIVED,
        archived_at: new Date(),
        updated_by: userId,
        metadata: {
          ...metadata,
          ...(dto?.reason && { archiveReason: dto.reason }),
          archivedBy: userId,
          previousStatus: existing.status,
        },
      },
      include: this.defaultInclude,
    });

    this.logger.log(`Risk archived: ${id} by ${userId}`);
    return this.enrichScores(updated);
  }

  // ─────────────────────────────────────────────────────────────
  // RESTORE (from archive)
  // ─────────────────────────────────────────────────────────────
  async restore(id: string, tenantId: string, userId: string): Promise<unknown> {
    const existing = await this.prisma.risk.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
    });
    if (!existing) throw new NotFoundException(`Risk ${id} not found`);
    if (existing.status !== DbRiskStatus.ARCHIVED) {
      throw new BadRequestException(`Risk ${id} is not archived — current status: ${existing.status}`);
    }

    const metadata = (existing.metadata as Record<string, unknown>) ?? {};
    const previousStatus =
      (metadata.previousStatus as DbRiskStatus | undefined) ?? DbRiskStatus.OPEN;

    const updated = await this.prisma.risk.update({
      where: { id },
      data: {
        status: previousStatus,
        archived_at: null,
        updated_by: userId,
        metadata: {
          ...metadata,
          restoredBy: userId,
          restoredAt: new Date().toISOString(),
        },
      },
      include: this.defaultInclude,
    });

    this.logger.log(`Risk restored: ${id} → ${previousStatus} by ${userId}`);
    return this.enrichScores(updated);
  }

  // ─────────────────────────────────────────────────────────────
  // DUPLICATE
  // ─────────────────────────────────────────────────────────────
  async duplicate(
    id: string,
    tenantId: string,
    userId: string,
    dto: DuplicateRiskDto,
  ): Promise<unknown> {
    const source = await this.prisma.risk.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
    });
    if (!source) throw new NotFoundException(`Risk ${id} not found`);

    const codeConflict = await this.prisma.risk.findFirst({
      where: { tenant_id: tenantId, code: dto.newCode, deleted_at: null },
    });
    if (codeConflict) {
      throw new ConflictException(`Risk with code "${dto.newCode}" already exists`);
    }

    const copy = await this.prisma.risk.create({
      data: {
        tenant_id: tenantId,
        code: dto.newCode,
        title: dto.title ?? `Copy of ${source.title}`,
        description: source.description,
        risk_statement: source.risk_statement,
        business_impact: source.business_impact,
        category: source.category,
        subcategory: source.subcategory,
        department: source.department,
        status: DbRiskStatus.DRAFT,
        priority: source.priority,
        tags: source.tags,
        inherent_impact: source.inherent_impact,
        inherent_likelihood: source.inherent_likelihood,
        inherent_score: source.inherent_score,
        residual_impact: source.residual_impact,
        residual_likelihood: source.residual_likelihood,
        residual_score: source.residual_score,
        target_impact: source.target_impact,
        target_likelihood: source.target_likelihood,
        target_score: source.target_score,
        treatment_plan: source.treatment_plan,
        treatment_strategy: source.treatment_strategy,
        owner_user_id: source.owner_user_id,
        reviewer_id: source.reviewer_id,
        approver_id: source.approver_id,
        review_date: source.review_date,
        created_by: userId,
        updated_by: userId,
        metadata: {
          duplicatedFrom: id,
          duplicatedAt: new Date().toISOString(),
        },
      },
      include: this.defaultInclude,
    });

    this.logger.log(`Risk duplicated: ${id} → ${copy.id} (${dto.newCode})`);
    return this.enrichScores(copy);
  }

  // ─────────────────────────────────────────────────────────────
  // LINK CONTROLS
  // ─────────────────────────────────────────────────────────────
  async linkControls(
    id: string,
    tenantId: string,
    dto: LinkControlsDto,
  ): Promise<unknown> {
    await this.findOne(id, tenantId);

    await this.prisma.$transaction(
      dto.controlIds.map((controlId) =>
        this.prisma.riskControlLink.upsert({
          where: {
            tenant_id_risk_id_control_id: {
              tenant_id: tenantId,
              risk_id: id,
              control_id: controlId,
            },
          },
          create: { tenant_id: tenantId, risk_id: id, control_id: controlId },
          update: {},
        }),
      ),
    );

    await this.recomputeResidualSilently(tenantId, id);
    return this.findOne(id, tenantId);
  }

  // ─────────────────────────────────────────────────────────────
  // UNLINK CONTROLS
  // ─────────────────────────────────────────────────────────────
  async unlinkControls(
    id: string,
    tenantId: string,
    dto: UnlinkControlsDto,
  ): Promise<unknown> {
    await this.findOne(id, tenantId);

    await this.prisma.riskControlLink.deleteMany({
      where: {
        tenant_id: tenantId,
        risk_id: id,
        control_id: { in: dto.controlIds },
      },
    });

    await this.recomputeResidualSilently(tenantId, id);
    return this.findOne(id, tenantId);
  }

  // ─────────────────────────────────────────────────────────────
  // ASSESS
  // ─────────────────────────────────────────────────────────────
  async assess(
    id: string,
    tenantId: string,
    dto: AssessRiskDto,
    assessedById: string,
  ): Promise<unknown> {
    await this.findOne(id, tenantId);

    const residualScore = this.calculateRiskScore(dto.residualImpact, dto.residualLikelihood);

    const updated = await this.prisma.risk.update({
      where: { id },
      data: {
        residual_impact: dto.residualImpact,
        residual_likelihood: dto.residualLikelihood,
        residual_score: residualScore,
        ...(dto.treatmentStrategy && { treatment_strategy: dto.treatmentStrategy }),
        ...(dto.notes && { metadata: { lastAssessmentNotes: dto.notes, assessedBy: assessedById, assessedAt: new Date().toISOString() } }),
        updated_by: assessedById,
      },
      include: this.defaultInclude,
    });

    this.logger.log(`Risk assessed: ${id} residualScore=${residualScore} by=${assessedById}`);
    await this.recomputeResidualSilently(tenantId, id);
    return this.enrichScores(updated);
  }

  // ─────────────────────────────────────────────────────────────
  // BULK UPDATE
  // ─────────────────────────────────────────────────────────────
  async bulkUpdate(
    tenantId: string,
    dto: BulkUpdateRisksDto,
    userId: string,
  ): Promise<BulkOperationResult> {
    const result: BulkOperationResult = { succeeded: 0, failed: 0, errors: [] };

    for (const id of dto.ids) {
      try {
        const existing = await this.prisma.risk.findFirst({
          where: { id, tenant_id: tenantId, deleted_at: null },
        });
        if (!existing) {
          result.failed += 1;
          result.errors.push(`Risk ${id} not found`);
          continue;
        }
        if (dto.patch.status && dto.patch.status !== existing.status) {
          this.assertValidTransition(existing.status as RiskStatus, dto.patch.status);
        }
        await this.prisma.risk.update({
          where: { id },
          data: {
            ...(dto.patch.status && { status: dto.patch.status as DbRiskStatus }),
            ...(dto.patch.priority && { priority: dto.patch.priority as any }),
            ...(dto.patch.ownerId && { owner_user_id: dto.patch.ownerId }),
            ...(dto.patch.reviewerId && { reviewer_id: dto.patch.reviewerId }),
            updated_by: userId,
          },
        });
        result.succeeded += 1;
      } catch (err) {
        result.failed += 1;
        result.errors.push(`Risk ${id}: ${(err as Error).message}`);
      }
    }

    this.logger.log(`Bulk update tenant=${tenantId} succeeded=${result.succeeded} failed=${result.failed}`);
    return result;
  }

  // ─────────────────────────────────────────────────────────────
  // BULK ARCHIVE
  // ─────────────────────────────────────────────────────────────
  async bulkArchive(
    tenantId: string,
    dto: BulkArchiveRisksDto,
    userId: string,
  ): Promise<BulkOperationResult> {
    const result: BulkOperationResult = { succeeded: 0, failed: 0, errors: [] };

    for (const id of dto.ids) {
      try {
        await this.archive(id, tenantId, userId, { reason: dto.reason });
        result.succeeded += 1;
      } catch (err) {
        result.failed += 1;
        result.errors.push(`Risk ${id}: ${(err as Error).message}`);
      }
    }

    this.logger.log(`Bulk archive tenant=${tenantId} succeeded=${result.succeeded} failed=${result.failed}`);
    return result;
  }

  // ─────────────────────────────────────────────────────────────
  // DASHBOARD METRICS
  // ─────────────────────────────────────────────────────────────
  async getMetrics(tenantId: string): Promise<RiskMetrics> {
    const now = new Date();

    const [
      total,
      open,
      closed,
      accepted,
      mitigated,
      pendingApproval,
      underTreatment,
      archived,
      overdueReviews,
      withoutOwners,
      allActive,
    ] = await Promise.all([
      this.prisma.risk.count({ where: { tenant_id: tenantId, deleted_at: null, status: { not: DbRiskStatus.ARCHIVED } } }),
      this.prisma.risk.count({ where: { tenant_id: tenantId, deleted_at: null, status: DbRiskStatus.OPEN } }),
      this.prisma.risk.count({ where: { tenant_id: tenantId, deleted_at: null, status: DbRiskStatus.CLOSED } }),
      this.prisma.risk.count({ where: { tenant_id: tenantId, deleted_at: null, status: DbRiskStatus.ACCEPTED } }),
      this.prisma.risk.count({ where: { tenant_id: tenantId, deleted_at: null, status: DbRiskStatus.MITIGATED } }),
      this.prisma.risk.count({ where: { tenant_id: tenantId, deleted_at: null, status: DbRiskStatus.PENDING_APPROVAL } }),
      this.prisma.risk.count({ where: { tenant_id: tenantId, deleted_at: null, status: DbRiskStatus.UNDER_TREATMENT } }),
      this.prisma.risk.count({ where: { tenant_id: tenantId, deleted_at: null, status: DbRiskStatus.ARCHIVED } }),
      this.prisma.risk.count({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          status: { notIn: [DbRiskStatus.CLOSED, DbRiskStatus.ARCHIVED] },
          review_date: { lt: now },
        },
      }),
      // `owner_user_id` is a NON-nullable column (every risk has an owner —
      // enforced by both the column and the required `owner` relation), so
      // `where: { owner_user_id: null }` is a Prisma *validation* error, not a
      // KnownRequestError. It escaped PrismaExceptionFilter and 500'd the whole
      // metrics endpoint. There can never be an ownerless risk, so this count
      // is structurally always 0.
      Promise.resolve(0),
      this.prisma.risk.findMany({
        where: { tenant_id: tenantId, deleted_at: null, status: { not: DbRiskStatus.ARCHIVED } },
        select: {
          residual_score: true,
          category: true,
          priority: true,
          status: true,
          _count: { select: { risk_control_links: true } },
        },
      }),
    ]);

    let high = 0;
    let critical = 0;
    let withoutControls = 0;
    const byCategory: Record<string, number> = {};
    const byPriority: Record<string, number> = {};
    const byStatus: Record<string, number> = {};

    for (const r of allActive) {
      const score = decimalToNumber(r.residual_score);
      if (score > 16) critical += 1;
      else if (score > 9) high += 1;
      if (r._count.risk_control_links === 0) withoutControls += 1;
      byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
      byPriority[r.priority] = (byPriority[r.priority] ?? 0) + 1;
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    }

    return {
      total,
      open,
      closed,
      high,
      critical,
      accepted,
      mitigated,
      pendingApproval,
      underTreatment,
      archived,
      overdueReviews,
      withoutControls,
      withoutOwners,
      byCategory,
      byPriority,
      byStatus,
    };
  }

  // ─────────────────────────────────────────────────────────────
  // LIFECYCLE — state-machine guard
  // ─────────────────────────────────────────────────────────────
  private assertValidTransition(from: RiskStatus, to: RiskStatus): void {
    const allowed = RISK_STATUS_TRANSITIONS[from] ?? [];
    if (!allowed.includes(to)) {
      throw new BadRequestException(
        `Invalid lifecycle transition: ${from} → ${to}. ` +
          `Allowed next states: ${allowed.join(', ') || 'none'}`,
      );
    }
  }

  // ─────────────────────────────────────────────────────────────
  // INTERNAL — score coercion + risk-level annotation
  // ─────────────────────────────────────────────────────────────
  private enrichScores<T extends Record<string, unknown>>(
    raw: T,
  ): T & {
    inherent_score: number;
    residual_score: number;
    target_score: number | null;
    inherent_risk_level: RiskScore['riskLevel'];
    residual_risk_level: RiskScore['riskLevel'];
  } {
    const inherent_score = decimalToNumber(raw.inherent_score);
    const residual_score = decimalToNumber(raw.residual_score);
    const target_score = raw.target_score != null ? decimalToNumber(raw.target_score) : null;
    return {
      ...raw,
      inherent_score,
      residual_score,
      target_score,
      inherent_risk_level: this.getRiskLevel(inherent_score),
      residual_risk_level: this.getRiskLevel(residual_score),
    };
  }
}
