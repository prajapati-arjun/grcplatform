import {
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateAuditDto } from './dto/create-audit.dto';
import { UpdateAuditDto } from './dto/update-audit.dto';
import {
  CreateAuditRequestDto,
  UpdateAuditRequestDto,
} from './dto/create-audit-request.dto';
import { CreateFindingDto } from './dto/create-finding.dto';
import { CreateWalkthroughDto } from './dto/create-walkthrough.dto';
import { CreateSampleDto } from './dto/sample-audit.dto';
import { RetestFindingDto } from './dto/retest-finding.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { AuditSamplingService } from './audit-sampling.service';
import { WorkflowTriggerDispatcher } from '../workflows/workflow-trigger-dispatcher.service';
import { normalizeEnumFilter } from '../../common/utils/enum-filter';

const AUDIT_STATUS_ALIASES: Record<string, string> = {
  PLANNING: 'PLANNED',
  CLOSED: 'COMPLETED',
  REPORTING: 'REVIEW',
};
const VALID_AUDIT_STATUSES = new Set(['PLANNED', 'IN_PROGRESS', 'FIELDWORK', 'REVIEW', 'COMPLETED', 'CANCELLED']);

const AUDIT_TYPE_ALIASES: Record<string, string> = {
  CERTIFICATION: 'EXTERNAL',
};
const VALID_AUDIT_TYPES = new Set(['INTERNAL', 'EXTERNAL', 'REGULATORY', 'THIRD_PARTY', 'SELF_ASSESSMENT']);

/**
 * Generate a short, human-readable audit code. Uses the current year
 * plus a 6-char random segment. Uniqueness is enforced at the DB
 * level (`@@unique([tenant_id, code])`); if we collide we let the
 * caller retry.
 */
function generateAuditCode(): string {
  const year = new Date().getFullYear();
  const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `AUD-${year}-${suffix}`;
}

@Injectable()
export class AuditsService {
  private readonly logger = new Logger(AuditsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly samplingService: AuditSamplingService,
    private readonly triggerDispatcher: WorkflowTriggerDispatcher,
  ) {}

  // --- Audits ---

  async findAll(
    tenantId: string,
    query: PaginationQueryDto,
    filters: { status?: string; auditType?: string } = {},
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20, orderBy, search } = query;

    // NOTE: Audit has no `deleted_at` column. Soft-delete is not
    // supported for audits today; we list everything in the tenant.
    const where: any = { tenant_id: tenantId };
    const statusFilter = normalizeEnumFilter(filters.status, AUDIT_STATUS_ALIASES, VALID_AUDIT_STATUSES);
    if (statusFilter !== undefined) where.status = statusFilter;

    const typeFilter = normalizeEnumFilter(filters.auditType, AUDIT_TYPE_ALIASES, VALID_AUDIT_TYPES);
    if (typeFilter !== undefined) where.audit_type = typeFilter;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      (this.prisma as any).audit.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          lead_auditor: { select: { id: true, first_name: true, last_name: true } },
          _count: { select: { audit_requests: true, findings: true, walkthroughs: true } },
        },
      }),
      (this.prisma as any).audit.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async findOne(id: string, tenantId: string): Promise<any> {
    const audit = await (this.prisma as any).audit.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        lead_auditor: { select: { id: true, first_name: true, last_name: true, email: true } },
        _count: { select: { audit_requests: true, findings: true, walkthroughs: true } },
      },
    });

    if (!audit) throw new NotFoundException(`Audit ${id} not found`);
    return audit;
  }

  async create(tenantId: string, dto: CreateAuditDto, createdById: string): Promise<any> {
    const data: Record<string, unknown> = {
      tenant_id: tenantId,
      code: generateAuditCode(),
      title: dto.title,
      description: dto.description ?? null,
      audit_type: dto.auditType ?? 'INTERNAL',
      status: dto.status ?? undefined,
      start_date: dto.startDate ? new Date(dto.startDate) : null,
      end_date: dto.endDate ? new Date(dto.endDate) : null,
      lead_auditor_id: dto.leadAuditorId ?? createdById,
      created_by: createdById,
      updated_by: createdById,
    };

    const audit = await (this.prisma as any).audit.create({ data });

    this.logger.log(`Audit created: ${audit.id} in tenant ${tenantId}`);
    return audit;
  }

  async update(id: string, tenantId: string, dto: UpdateAuditDto): Promise<any> {
    await this.findOne(id, tenantId);

    const data: Record<string, unknown> = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.auditType !== undefined) data.audit_type = dto.auditType;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.startDate !== undefined) data.start_date = dto.startDate ? new Date(dto.startDate) : null;
    if (dto.endDate !== undefined) data.end_date = dto.endDate ? new Date(dto.endDate) : null;
    if (dto.leadAuditorId !== undefined) data.lead_auditor_id = dto.leadAuditorId;

    return (this.prisma as any).audit.update({
      where: { id },
      data,
    });
  }

  async softDelete(id: string, tenantId: string): Promise<void> {
    // Audit has no soft-delete column. Hard-delete instead, wrapped
    // in a tenant check so we can't escape-delete across tenants.
    await this.findOne(id, tenantId);
    await (this.prisma as any).audit.delete({ where: { id } });
  }

  // --- Audit Requests ---

  async createRequest(
    auditId: string,
    tenantId: string,
    dto: CreateAuditRequestDto,
    createdById: string,
  ): Promise<any> {
    await this.findOne(auditId, tenantId);

    return (this.prisma as any).auditRequest.create({
      data: {
        tenant_id: tenantId,
        audit_id: auditId,
        title: dto.title,
        description: dto.description ?? null,
        status: 'OPEN',
        assignee_id: dto.assigneeId ?? createdById,
        control_id: dto.controlId ?? null,
        due_date: dto.dueDate ? new Date(dto.dueDate) : null,
      },
    });
  }

  async getRequests(auditId: string, tenantId: string, query: PaginationQueryDto): Promise<PaginatedResponseDto<any>> {
    await this.findOne(auditId, tenantId);

    const { skip, limit = 20 } = query;
    const [data, total] = await Promise.all([
      (this.prisma as any).auditRequest.findMany({
        where: { audit_id: auditId, tenant_id: tenantId },
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          assignee: { select: { id: true, first_name: true, last_name: true } },
          control: { select: { id: true, code: true, title: true } },
        },
      }),
      (this.prisma as any).auditRequest.count({
        where: { audit_id: auditId, tenant_id: tenantId },
      }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async updateRequest(
    auditId: string,
    requestId: string,
    tenantId: string,
    dto: UpdateAuditRequestDto,
  ): Promise<any> {
    await this.findOne(auditId, tenantId);

    const request = await (this.prisma as any).auditRequest.findFirst({
      where: { id: requestId, audit_id: auditId },
    });

    if (!request) throw new NotFoundException(`Audit request ${requestId} not found`);

    const data: Record<string, unknown> = {};
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.notes !== undefined) data.notes = dto.notes;

    return (this.prisma as any).auditRequest.update({
      where: { id: requestId },
      data,
    });
  }

  // --- Findings ---

  async createFinding(
    auditId: string,
    tenantId: string,
    dto: CreateFindingDto,
    createdById: string,
  ): Promise<any> {
    await this.findOne(auditId, tenantId);

    // Schema model is `Finding` (tablename `findings`), accessed via
    // `prisma.finding`. NOT `auditFinding`.
    //
    // `recommendation` and `requirementId` from the DTO have no
    // first-class columns — fold recommendation into description,
    // drop requirementId (no such FK on findings).
    const description = [dto.description, dto.recommendation ? `Recommendation: ${dto.recommendation}` : null]
      .filter(Boolean)
      .join('\n\n')
      .trim() || null;

    return (this.prisma as any).finding.create({
      data: {
        tenant_id: tenantId,
        audit_id: auditId,
        control_id: dto.controlId ?? null,
        title: dto.title,
        description,
        severity: dto.severity,
        status: dto.status ?? undefined,
        owner_user_id: createdById,
        due_date: dto.targetRemediationDate ? new Date(dto.targetRemediationDate) : null,
        created_by: createdById,
        updated_by: createdById,
      },
    });
  }

  async getFindings(auditId: string, tenantId: string, query: PaginationQueryDto): Promise<PaginatedResponseDto<any>> {
    await this.findOne(auditId, tenantId);

    const { skip, limit = 20 } = query;
    const [data, total] = await Promise.all([
      (this.prisma as any).finding.findMany({
        where: { audit_id: auditId, tenant_id: tenantId },
        skip,
        take: limit,
        orderBy: [{ severity: 'desc' }, { created_at: 'desc' }],
        include: {
          control: { select: { id: true, code: true, title: true } },
          owner: { select: { id: true, first_name: true, last_name: true } },
        },
      }),
      (this.prisma as any).finding.count({
        where: { audit_id: auditId, tenant_id: tenantId },
      }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  // --- Walkthroughs ---

  async createWalkthrough(
    auditId: string,
    tenantId: string,
    dto: CreateWalkthroughDto,
    createdById: string,
  ): Promise<any> {
    await this.findOne(auditId, tenantId);

    // Schema model is `AuditWalkthrough` (tablename
    // `audit_walkthroughs`), accessed via `prisma.auditWalkthrough`.
    // NOT `walkthrough`.
    //
    // DTO fields not in schema: `result`, `evidenceIds`, `controlId`.
    // Fold them into notes + participants JSON so nothing is lost.
    const notesBits: string[] = [];
    if (dto.notes) notesBits.push(dto.notes);
    if (dto.result) notesBits.push(`Result: ${dto.result}`);
    if (dto.controlId) notesBits.push(`Control: ${dto.controlId}`);
    const notes = notesBits.join('\n\n') || null;

    const participants: Record<string, unknown> = {
      conducted_by: createdById,
    };
    if (dto.evidenceIds?.length) participants.evidence_ids = dto.evidenceIds;

    return (this.prisma as any).auditWalkthrough.create({
      data: {
        tenant_id: tenantId,
        audit_id: auditId,
        title: dto.title,
        conducted_by_id: createdById,
        conducted_at: dto.walkthroughDate ? new Date(dto.walkthroughDate) : new Date(),
        participants,
        notes,
      },
    });
  }

  // --- Sampling ---
  //
  // Thin wrappers around AuditSamplingService — the service does the
  // heavy lifting (population resolution, deterministic draw, persist).
  // We keep the public API on AuditsService so the controller has a
  // single collaborator to inject + the audit ownership check is
  // layered (AuditsService.findOne → samplingService.createSample also
  // does its own ownership check, defence in depth).

  async createSample(
    auditId: string,
    tenantId: string,
    dto: CreateSampleDto,
    createdBy: string,
  ): Promise<any> {
    // Audit ownership — throws NotFound if cross-tenant.
    await this.findOne(auditId, tenantId);
    return this.samplingService.createSample(tenantId, auditId, dto, createdBy);
  }

  async listSamples(
    auditId: string,
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    // Audit ownership first; ensures cross-tenant call returns 404,
    // not an empty list.
    await this.findOne(auditId, tenantId);
    return this.samplingService.listSamples(tenantId, auditId, query);
  }

  // --- Retests ---

  /**
   * Open a retest record for a finding tied to this audit.
   *
   * Cross-tenant safety: both the audit and the finding are loaded
   * with the tenant filter. The dispatcher is fired with the
   * REQUEST's tenantId, NOT a tenantId derived from the body — the
   * caller never controls tenant routing.
   *
   * The dispatcher is best-effort: a workflow misconfiguration must
   * not prevent the retest record from existing. If the workflow
   * call throws, we log and continue.
   *
   * Note: This method does NOT update the legacy `Finding.retest_date` /
   * `retest_result` columns. Those columns predate the AuditRetest model
   * and are scheduled for deprecation. The auditor UI must read from
   * AuditRetest going forward. See ticket TODO(retest-cleanup): drop
   * legacy columns once UI consumers migrate.
   */
  async requestRetest(
    auditId: string,
    findingId: string,
    tenantId: string,
    dto: RetestFindingDto,
    requestedBy: string,
  ): Promise<any> {
    await this.findOne(auditId, tenantId);

    const finding = await (this.prisma as any).finding.findFirst({
      where: { id: findingId, tenant_id: tenantId, audit_id: auditId },
      select: { id: true },
    });
    if (!finding) {
      throw new NotFoundException(
        `Finding ${findingId} not found for audit ${auditId}`,
      );
    }

    // Tenant safety: this write is safe because (1) the audit + finding
    // ownership checks above already verified tenantId matches both
    // parents, (2) we explicitly set tenantId in the payload, and (3)
    // the audit_retests table has FORCE RLS enabled at the migration
    // layer (20260502140000_add_audit_retests) — any bypass attempt at
    // the application layer will still be blocked at the DB.
    const retest = await (this.prisma as any).auditRetest.create({
      data: {
        tenantId,
        auditId,
        findingId,
        requestedBy,
        assigneeUserId: dto.assigneeUserId ?? requestedBy,
        reason: dto.reason ?? null,
        status: 'pending',
      },
    });

    this.logger.log(
      `Audit retest requested: tenant=${tenantId} audit=${auditId} finding=${findingId} retest=${retest.id}`,
    );

    // Fire workflow trigger. Best-effort — never fail the retest
    // creation because a workflow has a problem.
    try {
      await this.triggerDispatcher.dispatch({
        eventType: 'finding.retest_requested',
        tenantId,
        payload: {
          findingId,
          auditId,
          retestId: retest.id,
        },
        actorUserId: requestedBy,
      });
    } catch (err) {
      this.logger.warn(
        `Workflow dispatch failed for retest ${retest.id}: ${(err as Error).message}`,
      );
    }

    return retest;
  }

  async listRetests(
    auditId: string,
    findingId: string,
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    // Both ownership checks ensure cross-tenant returns 404, not [].
    await this.findOne(auditId, tenantId);

    const finding = await (this.prisma as any).finding.findFirst({
      where: { id: findingId, tenant_id: tenantId, audit_id: auditId },
      select: { id: true },
    });
    if (!finding) {
      throw new NotFoundException(
        `Finding ${findingId} not found for audit ${auditId}`,
      );
    }

    const { skip, limit = 20 } = query;
    const where = { tenantId, auditId, findingId };

    const [data, total] = await Promise.all([
      (this.prisma as any).auditRetest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { requestedAt: 'desc' },
      }),
      (this.prisma as any).auditRetest.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }
}
