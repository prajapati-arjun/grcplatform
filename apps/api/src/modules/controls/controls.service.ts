/**
 * ControlsService — CRUD + mapping + testing for the Control entity.
 *
 * PHASE 4b (2026-04-19): Rewritten against the real Prisma schema.
 *
 * The prior implementation used `(this.prisma as any).control` on every
 * call so the TypeScript compiler never noticed that:
 *   - field identifiers are snake_case (`tenant_id`, `deleted_at`,
 *     `owner_user_id`) not camelCase;
 *   - the relation is `requirement_mappings` not `requirements`;
 *   - there is no `controlRequirement` model — the join table is
 *     `RequirementMapping` (prisma accessor: `requirementMapping`);
 *   - `EvidenceItem` is not linked to `Control` directly; the linkage
 *     goes through `EvidenceLink` with `entity_type='control'`;
 *   - `ControlTest` has no `next_test_date` — the schedule lives on
 *     `Control.next_test_due_at`.
 *
 * All casts are removed. Field names now match the schema, DTO
 * camelCase inputs are translated to snake_case at the service
 * boundary, and we enforce NOT-NULL columns (`owner_user_id`,
 * `approver_user_id`, `frequency`, `created_by`, `updated_by`) by
 * defaulting missing values to the caller's id rather than letting
 * Prisma reject the insert at runtime.
 */

import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Prisma, ControlStatus as DbControlStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { CreateControlDto, ControlStatus } from './dto/create-control.dto';
import { UpdateControlDto } from './dto/update-control.dto';
import { MapRequirementsDto } from './dto/map-requirements.dto';
import { CreateControlTestDto } from './dto/create-control-test.dto';
import {
  PaginationQueryDto,
  PaginatedResponseDto,
} from '../../common/dto/pagination.dto';

export interface ControlsFilter {
  status?: ControlStatus;
  category?: string;
  ownerId?: string;
  automationLevel?: string;
  requirementId?: string;
}

/**
 * PaginationQueryDto.orderBy emits camelCase keys (`createdAt`, `updatedAt`,
 * `ownerId`, ...) because that's the public API contract clients code
 * against. Our Prisma schema uses snake_case field identifiers
 * (`created_at`, `updated_at`, `owner_user_id`), so passing the DTO's
 * orderBy straight to Prisma errors with
 * `Unknown argument 'createdAt'. Did you mean 'created_at'?`.
 *
 * This map is the single translation layer for the Control model. Keep
 * it here — not in PaginationQueryDto — because the camelCase→snake_case
 * mapping is model-specific (e.g. `owner` translates to `owner_user_id`
 * on Control but would be `owner_id` elsewhere).
 */
const CONTROL_SORT_FIELD_MAP: Record<string, string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  ownerId: 'owner_user_id',
  approverId: 'approver_user_id',
  automationLevel: 'automation_level',
  healthScore: 'health_score',
  lastTestedAt: 'last_tested_at',
  nextTestDueAt: 'next_test_due_at',
};

function normalizeControlOrderBy(
  raw: Record<string, 'asc' | 'desc'> | undefined,
): Prisma.ControlOrderByWithRelationInput {
  if (!raw) return { created_at: 'desc' };
  const entries = Object.entries(raw).map(([k, v]) => [
    CONTROL_SORT_FIELD_MAP[k] ?? k,
    v,
  ]);
  return Object.fromEntries(entries) as Prisma.ControlOrderByWithRelationInput;
}

// Valid lifecycle transitions for a Control. The state machine prevents
// nonsensical moves (e.g. RETIRED → DRAFT) that would corrupt audit history.
const ALLOWED_TRANSITIONS: Partial<Record<ControlStatus, ControlStatus[]>> = {
  [ControlStatus.DRAFT]: [ControlStatus.ACTIVE, ControlStatus.UNDER_REVIEW, ControlStatus.RETIRED],
  [ControlStatus.ACTIVE]: [ControlStatus.UNDER_REVIEW, ControlStatus.INACTIVE, ControlStatus.RETIRED],
  [ControlStatus.UNDER_REVIEW]: [ControlStatus.ACTIVE, ControlStatus.DRAFT, ControlStatus.INACTIVE, ControlStatus.RETIRED],
  [ControlStatus.INACTIVE]: [ControlStatus.ACTIVE, ControlStatus.RETIRED],
  [ControlStatus.RETIRED]: [], // terminal — use restore endpoint to revive
};

function validateStatusTransition(current: ControlStatus, next: ControlStatus): void {
  if (current === next) return;
  const allowed = ALLOWED_TRANSITIONS[current] ?? [];
  if (!allowed.includes(next)) {
    throw new BadRequestException(
      `Cannot transition control from ${current} to ${next}. Allowed: ${allowed.join(', ') || 'none'}`,
    );
  }
}

// Extract GRC metadata fields from the DTO and return only the defined ones
// so we can merge them into the existing JSON blob without overwriting unrelated keys.
function buildMetadataPatch(dto: Partial<CreateControlDto>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const fields = [
    'priority', 'criticality', 'riskRating', 'department', 'businessUnit',
    'process', 'tags', 'implementationDate', 'lastReviewDate', 'nextReviewDate',
    'expiryDate', 'controlObjective', 'controlNature', 'controlType',
  ] as const;
  for (const f of fields) {
    if ((dto as Record<string, unknown>)[f] !== undefined) {
      patch[f] = (dto as Record<string, unknown>)[f];
    }
  }
  return patch;
}

@Injectable()
export class ControlsService {
  private readonly logger = new Logger(ControlsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ─────────────────────────────────────────────────────────────
  // LIST
  // ─────────────────────────────────────────────────────────────
  async findAll(
    tenantId: string,
    query: PaginationQueryDto,
    filters: ControlsFilter,
  ): Promise<PaginatedResponseDto<unknown>> {
    const { skip, limit = 20, orderBy, search } = query;

    const where: Prisma.ControlWhereInput = {
      tenant_id: tenantId,
      deleted_at: null,
    };

    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (filters.status) where.status = filters.status as DbControlStatus;
    if (filters.category) where.category = filters.category;
    if (filters.ownerId) where.owner_user_id = filters.ownerId;
    if (filters.automationLevel) {
      where.automation_level = filters.automationLevel as Prisma.ControlWhereInput['automation_level'];
    }
    if (filters.requirementId) {
      // Controls mapped to a specific requirement — join through
      // RequirementMapping. The schema scopes mappings per tenant, so
      // we don't need to filter tenantId on the nested some() since
      // the outer `tenant_id` already does.
      where.requirement_mappings = {
        some: { requirement_id: filters.requirementId },
      };
    }

    const [data, total] = await Promise.all([
      this.prisma.control.findMany({
        where,
        skip,
        take: limit,
        orderBy: normalizeControlOrderBy(orderBy),
        include: {
          owner: {
            select: {
              id: true,
              first_name: true,
              last_name: true,
              email: true,
            },
          },
          // We pull the first mapping + its framework so the list UI
          // can render a primary framework badge without a second
          // round-trip. `take: 1` keeps this cheap even when a control
          // is mapped to many requirements.
          requirement_mappings: {
            take: 1,
            include: {
              requirement: {
                select: {
                  framework: {
                    select: { id: true, code: true, short_name: true, name: true },
                  },
                },
              },
            },
          },
          _count: {
            select: {
              tests: true,
              requirement_mappings: true,
              findings: true,
              evidence_requests: true,
            },
          },
        },
      }),
      this.prisma.control.count({ where }),
    ]);

    // Shape each row so the web client gets a `primary_framework` name
    // without having to walk the nested `requirement_mappings[0].requirement.framework`
    // path. Keeps the public contract stable if we later change the
    // include strategy (e.g. switch to a denormalized column).
    const shaped = (data as Array<Record<string, unknown>>).map((row) => {
      const rm = row.requirement_mappings as
        | Array<{ requirement?: { framework?: { short_name?: string | null; name?: string | null } } }>
        | undefined;
      const fw = rm?.[0]?.requirement?.framework;
      const primary_framework = fw?.short_name ?? fw?.name ?? null;
      return { ...row, primary_framework };
    });

    return PaginatedResponseDto.of(shaped, total, query);
  }

  // ─────────────────────────────────────────────────────────────
  // GET ONE
  // ─────────────────────────────────────────────────────────────
  async findOne(id: string, tenantId: string) {
    const control = await this.prisma.control.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      include: {
        owner: {
          select: {
            id: true,
            first_name: true,
            last_name: true,
            email: true,
          },
        },
        approver: {
          select: {
            id: true,
            first_name: true,
            last_name: true,
            email: true,
          },
        },
        requirement_mappings: {
          include: {
            requirement: {
              include: {
                framework: {
                  select: { id: true, name: true, version: true },
                },
              },
            },
          },
        },
        _count: {
          select: {
            tests: true,
            findings: true,
            evidence_requests: true,
            requirement_mappings: true,
          },
        },
      },
    });

    if (!control) throw new NotFoundException(`Control ${id} not found`);
    return control;
  }

  // ─────────────────────────────────────────────────────────────
  // CREATE
  // ─────────────────────────────────────────────────────────────
  async create(
    tenantId: string,
    dto: CreateControlDto,
    createdById: string,
  ) {
    const existing = await this.prisma.control.findFirst({
      where: { tenant_id: tenantId, code: dto.code, deleted_at: null },
    });

    if (existing) {
      throw new ConflictException(
        `Control with code "${dto.code}" already exists`,
      );
    }

    const { requirementIds, ownerId, automationLevel, status, ...rest } = dto;

    // NOT-NULL columns on Control — default to caller when DTO doesn't
    // supply them. This mirrors how the UI "create control" wizard
    // behaves (the creator is the implicit owner+approver on day one;
    // tenants re-assign later via /controls/:id PATCH).
    const { approverId } = dto as CreateControlDto & { approverId?: string };
    const metadata = buildMetadataPatch(dto);

    const control = await this.prisma.control.create({
      data: {
        tenant_id: tenantId,
        code: rest.code,
        title: rest.title,
        description: rest.description,
        category: rest.category ?? 'PREVENTIVE',
        frequency: rest.frequency ?? 'MONTHLY',
        automation_level: automationLevel ?? 'MANUAL',
        status: (status ?? ControlStatus.DRAFT) as DbControlStatus,
        owner_user_id: ownerId ?? createdById,
        approver_user_id: approverId ?? ownerId ?? createdById,
        created_by: createdById,
        updated_by: createdById,
        ...(Object.keys(metadata).length > 0 && { metadata: metadata as any }),
        requirement_mappings: requirementIds?.length
          ? {
              create: requirementIds.map((requirement_id) => ({
                tenant_id: tenantId,
                requirement_id,
                created_by: createdById,
              })),
            }
          : undefined,
      },
      include: {
        owner: {
          select: { id: true, first_name: true, last_name: true },
        },
        requirement_mappings: { include: { requirement: true } },
      },
    });

    this.logger.log(
      `Control created: ${control.id} (${control.code}) in tenant ${tenantId}`,
    );
    return control;
  }

  // ─────────────────────────────────────────────────────────────
  // UPDATE
  // ─────────────────────────────────────────────────────────────
  async update(
    id: string,
    tenantId: string,
    dto: UpdateControlDto,
    updatedById: string,
  ) {
    const existing = await this.findOne(id, tenantId);

    // Guard duplicate code within the same tenant when the code is changing.
    if (dto.code && dto.code !== (existing as Record<string, unknown>).code) {
      const conflict = await this.prisma.control.findFirst({
        where: { tenant_id: tenantId, code: dto.code, deleted_at: null, id: { not: id } },
        select: { id: true },
      });
      if (conflict) {
        throw new ConflictException(`Control with code "${dto.code}" already exists`);
      }
    }

    // Validate state transition: only allow meaningful forward/backward moves.
    if (dto.status) {
      validateStatusTransition(
        (existing as Record<string, unknown>).status as ControlStatus,
        dto.status,
      );
    }

    const { requirementIds: _ignored, ownerId, approverId, automationLevel, status, ...rest } = dto;

    // Build metadata patch — merge incoming GRC fields onto the existing JSON blob.
    const existingMeta = ((existing as Record<string, unknown>).metadata ?? {}) as Record<string, unknown>;
    const metaPatch = buildMetadataPatch(dto);
    const metadata = Object.keys(metaPatch).length > 0
      ? { ...existingMeta, ...metaPatch }
      : undefined;

    const data: Prisma.ControlUpdateInput = {
      ...(rest.code !== undefined && { code: rest.code }),
      ...(rest.title !== undefined && { title: rest.title }),
      ...(rest.description !== undefined && { description: rest.description }),
      ...(rest.category !== undefined && { category: rest.category }),
      ...(rest.frequency !== undefined && { frequency: rest.frequency }),
      ...(automationLevel !== undefined && { automation_level: automationLevel }),
      ...(status !== undefined && { status: status as DbControlStatus }),
      ...(ownerId !== undefined && { owner: { connect: { id: ownerId } } }),
      ...(approverId !== undefined && { approver: { connect: { id: approverId } } }),
      ...(metadata !== undefined && { metadata: metadata as any }),
      updated_by: updatedById,
      version: { increment: 1 },
    };

    return this.prisma.control.update({
      // Include tenant_id in the where clause to prevent cross-tenant updates
      // even if the findOne check above is bypassed somehow (defence-in-depth).
      where: { id, tenant_id: tenantId },
      data,
      include: {
        owner: { select: { id: true, first_name: true, last_name: true, email: true } },
        approver: { select: { id: true, first_name: true, last_name: true, email: true } },
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // SOFT DELETE
  // ─────────────────────────────────────────────────────────────
  async softDelete(id: string, tenantId: string, deletedById: string): Promise<void> {
    const existing = await this.findOne(id, tenantId);
    const existingMeta = ((existing as Record<string, unknown>).metadata ?? {}) as Record<string, unknown>;

    await this.prisma.control.update({
      // Defence-in-depth: scope delete to tenant even though findOne already checked.
      where: { id, tenant_id: tenantId },
      data: {
        deleted_at: new Date(),
        status: DbControlStatus.RETIRED,
        updated_by: deletedById,
        metadata: { ...existingMeta, deletedBy: deletedById, deletedAt: new Date().toISOString() },
      },
    });
    this.logger.warn(`Control ${id} soft-deleted by ${deletedById}`);
  }

  // ─────────────────────────────────────────────────────────────
  // MAP REQUIREMENTS (idempotent upsert)
  // ─────────────────────────────────────────────────────────────
  async mapRequirements(
    id: string,
    tenantId: string,
    dto: MapRequirementsDto,
    userId: string,
  ) {
    await this.findOne(id, tenantId);

    // Validate that all requirement IDs actually exist before touching
    // the join table, so we surface a 400 instead of a Prisma FK 500.
    const found = await this.prisma.requirement.findMany({
      where: { id: { in: dto.requirementIds } },
      select: { id: true },
    });
    if (found.length !== dto.requirementIds.length) {
      const missing = dto.requirementIds.filter(
        (rid) => !found.some((f) => f.id === rid),
      );
      throw new BadRequestException(
        `Requirement IDs not found: ${missing.join(', ')}`,
      );
    }

    // RequirementMapping's unique constraint is (tenant_id,
    // requirement_id, control_id) so we key the upsert on that
    // composite. `created_by` only runs on first insert; existing
    // rows are left untouched.
    await Promise.all(
      dto.requirementIds.map((requirement_id) =>
        this.prisma.requirementMapping.upsert({
          where: {
            tenant_id_requirement_id_control_id: {
              tenant_id: tenantId,
              requirement_id,
              control_id: id,
            },
          },
          create: {
            tenant_id: tenantId,
            requirement_id,
            control_id: id,
            created_by: userId,
          },
          update: {},
        }),
      ),
    );

    return this.findOne(id, tenantId);
  }

  // ─────────────────────────────────────────────────────────────
  // ARCHIVE / RESTORE
  // ─────────────────────────────────────────────────────────────

  async archive(id: string, tenantId: string, userId: string) {
    const existing = await this.findOne(id, tenantId);
    const current = (existing as Record<string, unknown>).status as ControlStatus;
    if (current === ControlStatus.RETIRED) {
      throw new BadRequestException('Control is already archived/retired');
    }
    const existingMeta = ((existing as Record<string, unknown>).metadata ?? {}) as Record<string, unknown>;

    return this.prisma.control.update({
      where: { id, tenant_id: tenantId },
      data: {
        status: DbControlStatus.RETIRED,
        deleted_at: new Date(),
        updated_by: userId,
        metadata: {
          ...existingMeta,
          archivedBy: userId,
          archivedAt: new Date().toISOString(),
          previousStatus: current,
        },
      },
      include: { owner: { select: { id: true, first_name: true, last_name: true } } },
    });
  }

  async restore(id: string, tenantId: string, userId: string) {
    // Include deleted controls in findFirst because archive sets deleted_at.
    const existing = await this.prisma.control.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) throw new NotFoundException(`Control ${id} not found`);
    if (existing.deleted_at === null) {
      throw new BadRequestException('Control is not archived');
    }

    const existingMeta = (existing.metadata ?? {}) as Record<string, unknown>;
    const previousStatus = (existingMeta.previousStatus as ControlStatus | undefined) ?? ControlStatus.INACTIVE;

    return this.prisma.control.update({
      where: { id, tenant_id: tenantId },
      data: {
        status: previousStatus as DbControlStatus,
        deleted_at: null,
        updated_by: userId,
        metadata: {
          ...existingMeta,
          restoredBy: userId,
          restoredAt: new Date().toISOString(),
          previousStatus: undefined,
        },
      },
      include: { owner: { select: { id: true, first_name: true, last_name: true } } },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // RISK MAPPING
  // ─────────────────────────────────────────────────────────────

  async getRisks(id: string, tenantId: string): Promise<unknown[]> {
    await this.findOne(id, tenantId);

    const links = await this.prisma.riskControlLink.findMany({
      where: { control_id: id, tenant_id: tenantId },
      include: {
        risk: {
          select: {
            id: true,
            code: true,
            title: true,
            status: true,
            category: true,
            inherent_score: true,
            residual_score: true,
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    return links.map((l) => l.risk);
  }

  async mapRisks(
    id: string,
    tenantId: string,
    riskIds: string[],
    userId: string,
  ): Promise<unknown[]> {
    await this.findOne(id, tenantId);

    // Validate risks exist
    const found = await this.prisma.risk.findMany({
      where: { id: { in: riskIds }, tenant_id: tenantId },
      select: { id: true },
    });
    if (found.length !== riskIds.length) {
      const missing = riskIds.filter((rid) => !found.some((f) => f.id === rid));
      throw new BadRequestException(`Risk IDs not found: ${missing.join(', ')}`);
    }

    await Promise.all(
      riskIds.map((risk_id) =>
        this.prisma.riskControlLink.upsert({
          where: {
            tenant_id_risk_id_control_id: {
              tenant_id: tenantId,
              risk_id,
              control_id: id,
            },
          },
          create: { tenant_id: tenantId, risk_id, control_id: id },
          update: {},
        }),
      ),
    );

    return this.getRisks(id, tenantId);
  }

  async unmapRisk(id: string, tenantId: string, riskId: string): Promise<void> {
    await this.findOne(id, tenantId);
    await this.prisma.riskControlLink.deleteMany({
      where: { control_id: id, risk_id: riskId, tenant_id: tenantId },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // BULK UPDATE
  // ─────────────────────────────────────────────────────────────

  async bulkUpdate(
    tenantId: string,
    ids: string[],
    dto: UpdateControlDto,
    updatedById: string,
  ): Promise<{ updated: number }> {
    // Verify all controls belong to this tenant
    const existing = await this.prisma.control.findMany({
      where: { id: { in: ids }, tenant_id: tenantId, deleted_at: null },
      select: { id: true },
    });
    if (existing.length !== ids.length) {
      const missing = ids.filter((i) => !existing.some((e) => e.id === i));
      throw new NotFoundException(`Controls not found: ${missing.join(', ')}`);
    }

    const { requirementIds: _r, ownerId, approverId, automationLevel, status, ...rest } = dto;
    const data: Prisma.ControlUpdateInput = {
      ...(rest.category !== undefined && { category: rest.category }),
      ...(rest.frequency !== undefined && { frequency: rest.frequency }),
      ...(automationLevel !== undefined && { automation_level: automationLevel }),
      ...(status !== undefined && { status: status as DbControlStatus }),
      ...(ownerId !== undefined && { owner: { connect: { id: ownerId } } }),
      ...(approverId !== undefined && { approver: { connect: { id: approverId } } }),
      updated_by: updatedById,
      version: { increment: 1 },
    };

    const result = await this.prisma.control.updateMany({
      where: { id: { in: ids }, tenant_id: tenantId, deleted_at: null },
      data: {
        ...(rest.category !== undefined && { category: rest.category }),
        ...(rest.frequency !== undefined && { frequency: rest.frequency }),
        ...(automationLevel !== undefined && { automation_level: automationLevel }),
        ...(status !== undefined && { status: status as DbControlStatus }),
        updated_by: updatedById,
      } as Prisma.ControlUncheckedUpdateManyInput,
    });

    void data; // data used for typed reference above; updateMany needs flat fields
    this.logger.log(`Bulk update: ${result.count} controls updated by ${updatedById}`);
    return { updated: result.count };
  }

  // ─────────────────────────────────────────────────────────────
  // EVIDENCE attached to a control via EvidenceLink
  // ─────────────────────────────────────────────────────────────
  // EvidenceItem has no direct FK to Control — the linkage is
  // polymorphic through EvidenceLink(entity_type, entity_id), which
  // is how the same evidence can satisfy a control AND an audit
  // request AND a finding simultaneously without duplication.
  async getEvidence(
    id: string,
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<unknown>> {
    await this.findOne(id, tenantId);
    const { skip, limit = 20 } = query;

    const where: Prisma.EvidenceLinkWhereInput = {
      tenant_id: tenantId,
      entity_type: 'control',
      entity_id: id,
    };

    const [links, total] = await Promise.all([
      this.prisma.evidenceLink.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          evidence_item: {
            include: {
              uploaded_by: {
                select: { id: true, first_name: true, last_name: true },
              },
              reviewed_by: {
                select: { id: true, first_name: true, last_name: true },
              },
            },
          },
        },
      }),
      // Count only active (non-deleted) evidence items so the total
      // matches the returned data array and pagination is consistent.
      this.prisma.evidenceLink.count({
        where: {
          ...where,
          evidence_item: { deleted_at: null },
        },
      }),
    ]);

    // Flatten one level so the response is `[EvidenceItem, ...]`
    // rather than `[{ evidence_item: {...}, ... }]` — matches what
    // the web `useLiveEvidence` hook already expects.
    const data = links
      .map((l) => l.evidence_item)
      .filter((e) => e !== null && e.deleted_at === null);

    return PaginatedResponseDto.of(data, total, query);
  }

  // ─────────────────────────────────────────────────────────────
  // CREATE TEST (and advance `Control.next_test_due_at`)
  // ─────────────────────────────────────────────────────────────
  async createTest(
    id: string,
    tenantId: string,
    dto: CreateControlTestDto,
    testedById: string,
  ) {
    // Load the parent control so we can default `procedure` from its
    // description if the tester didn't supply one. `procedure` is
    // REQUIRED on the ControlTest table (non-null) — we refuse to
    // accept a blank string since that would pollute audit evidence
    // with empty procedure records.
    const parent = await this.findOne(id, tenantId);
    const parentControl = parent as { description?: string | null };
    const defaultProcedure =
      parentControl.description?.trim() ||
      '(See parent control description — no explicit procedure recorded.)';

    // The old DTO field `nextTestDate` is not a column on ControlTest;
    // the schedule lives on the parent Control as `next_test_due_at`.
    // We accept it here for UI ergonomics and roll it up onto the
    // control itself in the same transaction so the dashboard query
    // (`Control.findMany({ where: { next_test_due_at: { lte: ... }}})`)
    // stays consistent immediately after the test is recorded.
    const dtoAny = dto as CreateControlTestDto & {
      nextTestDate?: string;
      testedAt?: string;
      testType?: string;
    };

    return this.prisma.$transaction(async (tx) => {
      const test = await tx.controlTest.create({
        data: {
          tenant_id: tenantId,
          control_id: id,
          title: dto.title,
          procedure: dto.procedure?.trim() || defaultProcedure,
          test_type: (dtoAny.testType ?? 'DESIGN') as Prisma.ControlTestCreateInput['test_type'],
          frequency: dto.frequency ?? 'MONTHLY',
          status: (dto.status ?? 'PLANNED') as Prisma.ControlTestCreateInput['status'],
          tested_by_id: testedById,
          tested_at: dtoAny.testedAt ? new Date(dtoAny.testedAt) : new Date(),
          result: dto.result,
          notes: dto.notes,
        },
      });

      await tx.control.update({
        where: { id },
        data: {
          last_tested_at: test.tested_at,
          ...(dtoAny.nextTestDate && {
            next_test_due_at: new Date(dtoAny.nextTestDate),
          }),
          updated_by: testedById,
        },
      });

      return test;
    });
  }

  // ─────────────────────────────────────────────────────────────
  // TEST HISTORY
  // ─────────────────────────────────────────────────────────────
  async getTests(
    id: string,
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<unknown>> {
    await this.findOne(id, tenantId);
    const { skip, limit = 20 } = query;

    const where: Prisma.ControlTestWhereInput = {
      tenant_id: tenantId,
      control_id: id,
    };

    const [data, total] = await Promise.all([
      this.prisma.controlTest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { tested_at: 'desc' },
        include: {
          tested_by: {
            select: { id: true, first_name: true, last_name: true },
          },
        },
      }),
      this.prisma.controlTest.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }
}
