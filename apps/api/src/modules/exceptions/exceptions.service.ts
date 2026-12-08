import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { CreateExceptionDto, ExceptionStatus, ExceptionType, EXCEPTION_STATUS_TRANSITIONS } from './dto/create-exception.dto';
import { UpdateExceptionDto } from './dto/update-exception.dto';
import { ApproveExceptionDto } from './dto/approve-exception.dto';
import { RejectExceptionDto } from './dto/reject-exception.dto';
import { RenewExceptionDto } from './dto/renew-exception.dto';
import { ArchiveExceptionDto } from './dto/archive-exception.dto';
import { CloseExceptionDto } from './dto/close-exception.dto';
import { RevokeExceptionDto } from './dto/revoke-exception.dto';
import { BulkUpdateExceptionsDto } from './dto/bulk-update-exceptions.dto';
import { ExceptionQueryDto } from './dto/exception-query.dto';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto';

// ── Helpers ──────────────────────────────────────────────────

const EXCEPTION_SORT_FIELD_MAP: Record<string, string> = {
  createdAt:  'created_at',
  updatedAt:  'updated_at',
  approvedAt: 'approved_at',
  validFrom:  'valid_from',
  validUntil: 'valid_until',
  expiresAt:  'valid_until',
  title:      'title',
  status:     'status',
};

function normalizeOrderBy(
  raw: unknown,
): Prisma.ExceptionOrderByWithRelationInput | Prisma.ExceptionOrderByWithRelationInput[] | undefined {
  if (!raw) return { created_at: 'desc' };
  const normalize = (entry: Record<string, 'asc' | 'desc'>): Prisma.ExceptionOrderByWithRelationInput => {
    const out: Record<string, 'asc' | 'desc'> = {};
    for (const [k, v] of Object.entries(entry)) {
      out[EXCEPTION_SORT_FIELD_MAP[k] ?? k] = v;
    }
    return out as Prisma.ExceptionOrderByWithRelationInput;
  };
  if (Array.isArray(raw)) return raw.map((e) => normalize(e as Record<string, 'asc' | 'desc'>));
  return normalize(raw as Record<string, 'asc' | 'desc'>);
}

function parseIsoDate(value: string, fieldName: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`\`${fieldName}\` is not a valid ISO date`);
  return d;
}

function assertValidTransition(from: string, to: ExceptionStatus): void {
  const allowed = EXCEPTION_STATUS_TRANSITIONS[from as ExceptionStatus] ?? [];
  if (!allowed.includes(to)) {
    throw new BadRequestException(
      `Cannot transition exception from ${from} to ${to}. Allowed: ${allowed.join(', ') || 'none'}`,
    );
  }
}

const EXCEPTION_INCLUDE = {
  requested_by: { select: { id: true, first_name: true, last_name: true, email: true } },
  approved_by:  { select: { id: true, first_name: true, last_name: true } },
  control:      { select: { id: true, code: true, title: true } },
  requirement:  { select: { id: true, code: true, title: true } },
} satisfies Prisma.ExceptionInclude;

function serializeException(row: any): any {
  if (!row) return row;
  const meta = (typeof row.metadata === 'object' && row.metadata !== null) ? row.metadata as Record<string, unknown> : {};
  return {
    id:                  row.id,
    tenantId:            row.tenant_id,
    title:               row.title,
    description:         row.description ?? null,
    exceptionType:       row.exception_type,
    category:            row.category ?? null,
    justification:       row.justification,
    compensatingControls: row.compensating_control ?? null,
    riskImpact:          row.risk_impact ?? null,
    rejectionReason:     row.rejection_reason ?? null,
    closureReason:       row.closure_reason ?? null,
    status:              row.status,
    requestedById:       row.requested_by_id,
    approvedById:        row.approved_by_id ?? null,
    approvedAt:          row.approved_at ?? null,
    validFrom:           row.valid_from ?? null,
    validUntil:          row.valid_until ?? null,
    expiryDate:          row.valid_until ?? null,
    renewalDate:         row.renewal_date ?? null,
    archivedAt:          row.archived_at ?? null,
    deletedAt:           row.deleted_at ?? null,
    controlId:           row.control_id ?? null,
    requirementId:       row.requirement_id ?? null,
    version:             row.version,
    createdAt:           row.created_at,
    updatedAt:           row.updated_at,
    // metadata-backed fields
    revocationReason: meta.revocationReason ?? null,
    riskId:          meta.riskId          ?? null,
    policyId:        meta.policyId        ?? null,
    vendorId:        meta.vendorId        ?? null,
    assetId:         meta.assetId         ?? null,
    reviewerId:      meta.reviewerId      ?? null,
    businessOwnerId: meta.businessOwnerId ?? null,
    department:      meta.department      ?? null,
    businessUnit:    meta.businessUnit    ?? null,
    riskLevel:       meta.riskLevel       ?? null,
    priority:        meta.priority        ?? null,
    tags:            meta.tags            ?? [],
    likelihood:      meta.likelihood      ?? null,
    impact:          meta.impact          ?? null,
    // relations
    requestedBy: row.requested_by
      ? {
          id:        row.requested_by.id,
          firstName: row.requested_by.first_name,
          lastName:  row.requested_by.last_name,
          fullName:  `${row.requested_by.first_name ?? ''} ${row.requested_by.last_name ?? ''}`.trim(),
          email:     row.requested_by.email,
        }
      : null,
    approvedBy: row.approved_by
      ? {
          id:        row.approved_by.id,
          firstName: row.approved_by.first_name,
          lastName:  row.approved_by.last_name,
          fullName:  `${row.approved_by.first_name ?? ''} ${row.approved_by.last_name ?? ''}`.trim(),
        }
      : null,
    control:     row.control     ? { id: row.control.id,     code: row.control.code,     title: row.control.title }     : null,
    requirement: row.requirement ? { id: row.requirement.id, code: row.requirement.code, title: row.requirement.title } : null,
  };
}

// ── Service ──────────────────────────────────────────────────

@Injectable()
export class ExceptionsService {
  private readonly logger = new Logger(ExceptionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string, query: ExceptionQueryDto): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20, orderBy, search, status, exceptionType, riskLevel, priority, requestedById, controlId, department, includeDeleted } = query;

    const where: Prisma.ExceptionWhereInput = {
      tenant_id: tenantId,
      ...(includeDeleted ? {} : { deleted_at: null }),
    };

    // FIX: search now includes category; previously only title/description/justification
    if (search) {
      where.OR = [
        { title:         { contains: search, mode: 'insensitive' } },
        { description:   { contains: search, mode: 'insensitive' } },
        { justification: { contains: search, mode: 'insensitive' } },
        { category:      { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status) {
      const vals = status.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
      (where as any).status = vals.length === 1 ? vals[0] : { in: vals };
    }
    if (exceptionType) where.exception_type = exceptionType as any;
    if (requestedById) where.requested_by_id = requestedById;
    if (controlId)     where.control_id    = controlId;

    // FIX: department and riskLevel both filter on metadata JSON — they cannot
    // both be set on `where.metadata` at once (the second assignment overwrites
    // the first).  Use AND[] to combine multiple JSON-path conditions safely.
    const jsonFilters: Prisma.ExceptionWhereInput[] = [];
    if (department) jsonFilters.push({ metadata: { path: ['department'], equals: department } });
    if (riskLevel)  jsonFilters.push({ metadata: { path: ['riskLevel'],  equals: riskLevel  } });
    if (priority)   jsonFilters.push({ metadata: { path: ['priority'],   equals: priority   } });
    if (jsonFilters.length) {
      where.AND = jsonFilters;
    }

    const [rows, total] = await Promise.all([
      this.prisma.exception.findMany({ where, skip, take: limit, orderBy: normalizeOrderBy(orderBy), include: EXCEPTION_INCLUDE }),
      this.prisma.exception.count({ where }),
    ]);

    return PaginatedResponseDto.of(rows.map(serializeException), total, query);
  }

  async findOne(id: string, tenantId: string): Promise<any> {
    const row = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      include: EXCEPTION_INCLUDE,
    });
    if (!row) throw new NotFoundException(`Exception ${id} not found`);
    return serializeException(row);
  }

  async create(tenantId: string, dto: CreateExceptionDto, requestedById: string): Promise<any> {
    const validUntil = parseIsoDate(dto.expiresAt, 'expiresAt');
    const validFrom  = dto.validFrom ? parseIsoDate(dto.validFrom, 'validFrom') : new Date();

    if (validUntil <= validFrom) {
      throw new BadRequestException('`expiresAt` must be after `validFrom`');
    }

    const metadata: Record<string, unknown> = {};
    if (dto.riskId)          metadata.riskId          = dto.riskId;
    if (dto.policyId)        metadata.policyId        = dto.policyId;
    if (dto.vendorId)        metadata.vendorId        = dto.vendorId;
    if (dto.assetId)         metadata.assetId         = dto.assetId;
    if (dto.reviewerId)      metadata.reviewerId      = dto.reviewerId;
    if (dto.businessOwnerId) metadata.businessOwnerId = dto.businessOwnerId;
    if (dto.department)      metadata.department      = dto.department;
    if (dto.businessUnit)    metadata.businessUnit    = dto.businessUnit;
    if (dto.riskLevel)       metadata.riskLevel       = dto.riskLevel;
    if (dto.priority)        metadata.priority        = dto.priority;
    if (dto.tags?.length)    metadata.tags            = dto.tags;
    if (dto.likelihood)      metadata.likelihood      = dto.likelihood;
    if (dto.impact)          metadata.impact          = dto.impact;

    const row = await this.prisma.exception.create({
      data: {
        tenant_id:            tenantId,
        title:                dto.title,
        description:          dto.description ?? null,
        justification:        dto.justification,
        compensating_control: dto.compensatingControls ?? null,
        risk_impact:          dto.riskImpact ?? null,
        exception_type:       dto.exceptionType as any,
        category:             dto.category ?? null,
        control_id:           dto.controlId ?? null,
        requirement_id:       dto.requirementId ?? null,
        requested_by_id:      requestedById,
        status:               ExceptionStatus.DRAFT as any,
        valid_from:           validFrom,
        valid_until:          validUntil,
        renewal_date:         dto.renewalDate ? parseIsoDate(dto.renewalDate, 'renewalDate') : null,
        metadata: metadata as any,
      },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception created: ${row.id} tenant=${tenantId}`);
    return serializeException(row);
  }

  async update(id: string, tenantId: string, dto: UpdateExceptionDto, updatedById: string): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true, metadata: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    const locked: ExceptionStatus[] = [ExceptionStatus.APPROVED, ExceptionStatus.ACTIVE, ExceptionStatus.CLOSED, ExceptionStatus.REVOKED];
    if (locked.includes(existing.status as ExceptionStatus)) {
      throw new BadRequestException(
        `${existing.status} exceptions cannot be modified. Create a renewal or new exception instead.`,
      );
    }

    const data: Prisma.ExceptionUpdateInput = { version: { increment: 1 } };
    if (dto.title !== undefined)                data.title                = dto.title;
    if (dto.description !== undefined)          data.description          = dto.description;
    if (dto.justification !== undefined)        data.justification        = dto.justification;
    if (dto.compensatingControls !== undefined) data.compensating_control = dto.compensatingControls;
    if (dto.riskImpact !== undefined)           data.risk_impact          = dto.riskImpact;
    if (dto.exceptionType !== undefined)        data.exception_type       = dto.exceptionType as any;
    if (dto.category !== undefined)             data.category             = dto.category;
    if (dto.controlId !== undefined)            data.control              = dto.controlId ? { connect: { id: dto.controlId } } : { disconnect: true };
    if (dto.requirementId !== undefined)        data.requirement          = dto.requirementId ? { connect: { id: dto.requirementId } } : { disconnect: true };
    if (dto.expiresAt) {
      const d = parseIsoDate(dto.expiresAt, 'expiresAt');
      data.valid_until = d;
    }
    if (dto.validFrom)   data.valid_from    = parseIsoDate(dto.validFrom, 'validFrom');
    if (dto.renewalDate) data.renewal_date  = parseIsoDate(dto.renewalDate, 'renewalDate');

    // Merge metadata patch without wiping unrelated fields
    const existingMeta = (typeof existing.metadata === 'object' && existing.metadata !== null)
      ? existing.metadata as Record<string, unknown>
      : {};
    const metaPatch: Record<string, unknown> = {};
    if (dto.riskId !== undefined)          metaPatch.riskId          = dto.riskId;
    if (dto.policyId !== undefined)        metaPatch.policyId        = dto.policyId;
    if (dto.vendorId !== undefined)        metaPatch.vendorId        = dto.vendorId;
    if ((dto as any).assetId !== undefined) metaPatch.assetId        = (dto as any).assetId;
    if (dto.reviewerId !== undefined)      metaPatch.reviewerId      = dto.reviewerId;
    if (dto.businessOwnerId !== undefined) metaPatch.businessOwnerId = dto.businessOwnerId;
    if (dto.department !== undefined)      metaPatch.department      = dto.department;
    if (dto.businessUnit !== undefined)    metaPatch.businessUnit    = dto.businessUnit;
    if (dto.riskLevel !== undefined)       metaPatch.riskLevel       = dto.riskLevel;
    if (dto.priority !== undefined)        metaPatch.priority        = dto.priority;
    if (dto.tags !== undefined)            metaPatch.tags            = dto.tags;
    if (dto.likelihood !== undefined)      metaPatch.likelihood      = dto.likelihood;
    if (dto.impact !== undefined)          metaPatch.impact          = dto.impact;

    data.metadata = { ...existingMeta, ...metaPatch, updatedById };

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data,
      include: EXCEPTION_INCLUDE,
    });

    return serializeException(updated);
  }

  async softDelete(id: string, tenantId: string): Promise<void> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    // FIX: also protect CLOSED and REVOKED — these are terminal audit-trail states
    const protectedStatuses: ExceptionStatus[] = [
      ExceptionStatus.APPROVED,
      ExceptionStatus.ACTIVE,
      ExceptionStatus.EXPIRED,
      ExceptionStatus.CLOSED,
      ExceptionStatus.REVOKED,
    ];
    if (protectedStatuses.includes(existing.status as ExceptionStatus)) {
      throw new BadRequestException(
        `${existing.status} exceptions are part of the audit trail. Use archive instead of delete.`,
      );
    }

    await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data:  { deleted_at: new Date() },
    });
    this.logger.log(`Exception ${id} soft-deleted from tenant ${tenantId}`);
  }

  async submit(id: string, tenantId: string, userId: string): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true, requested_by_id: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    assertValidTransition(existing.status, ExceptionStatus.SUBMITTED);

    if (existing.requested_by_id !== userId) {
      throw new ForbiddenException('Only the requestor can submit this exception');
    }

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data:  { status: ExceptionStatus.SUBMITTED as any, version: { increment: 1 } },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} submitted by ${userId}`);
    return serializeException(updated);
  }

  async withdraw(id: string, tenantId: string, userId: string): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true, requested_by_id: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    const withdrawableStatuses: ExceptionStatus[] = [
      ExceptionStatus.SUBMITTED,
      ExceptionStatus.REQUESTED,
      ExceptionStatus.UNDER_REVIEW,
    ];
    if (!withdrawableStatuses.includes(existing.status as ExceptionStatus)) {
      throw new BadRequestException(
        `Only submitted or under-review exceptions can be withdrawn. Current status: ${existing.status}`,
      );
    }

    if (existing.requested_by_id !== userId) {
      throw new ForbiddenException('Only the original requestor can withdraw this exception');
    }

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data:  { status: ExceptionStatus.DRAFT as any, version: { increment: 1 } },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} withdrawn by ${userId}`);
    return serializeException(updated);
  }

  async approve(id: string, tenantId: string, approverId: string, dto: ApproveExceptionDto): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true, requested_by_id: true, metadata: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    const approvableStatuses: ExceptionStatus[] = [
      ExceptionStatus.SUBMITTED,
      ExceptionStatus.REQUESTED,
      ExceptionStatus.UNDER_REVIEW,
      ExceptionStatus.PENDING_APPROVAL,
      ExceptionStatus.RENEWAL_REQUESTED,
    ];
    if (!approvableStatuses.includes(existing.status as ExceptionStatus)) {
      throw new BadRequestException(`Exception with status ${existing.status} cannot be approved`);
    }

    if (existing.requested_by_id === approverId) {
      throw new ForbiddenException('You cannot approve your own exception request');
    }

    const existingMeta = (typeof existing.metadata === 'object' && existing.metadata !== null)
      ? existing.metadata as Record<string, unknown>
      : {};

    const isRenewal = existing.status === ExceptionStatus.RENEWAL_REQUESTED;
    const newStatus = isRenewal ? ExceptionStatus.RENEWED : ExceptionStatus.APPROVED;

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data: {
        status:         newStatus as any,
        approved_by_id: approverId,
        approved_at:    new Date(),
        version:        { increment: 1 },
        metadata: {
          ...existingMeta,
          approvalNotes: dto.notes ?? null,
          approvedById:  approverId,
        },
      },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} approved by ${approverId}`);
    return serializeException(updated);
  }

  async reject(id: string, tenantId: string, rejectorId: string, dto: RejectExceptionDto): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    const rejectableStatuses: ExceptionStatus[] = [
      ExceptionStatus.SUBMITTED,
      ExceptionStatus.REQUESTED,
      ExceptionStatus.UNDER_REVIEW,
      ExceptionStatus.PENDING_APPROVAL,
      ExceptionStatus.RENEWAL_REQUESTED,
    ];
    if (!rejectableStatuses.includes(existing.status as ExceptionStatus)) {
      throw new BadRequestException(`Exception with status ${existing.status} cannot be rejected`);
    }

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data: {
        status:           ExceptionStatus.REJECTED as any,
        rejection_reason: dto.reason,
        version:          { increment: 1 },
      },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} rejected by ${rejectorId}: ${dto.reason}`);
    return serializeException(updated);
  }

  async close(id: string, tenantId: string, dto: CloseExceptionDto, closedById: string): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true, metadata: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    const closableStatuses: ExceptionStatus[] = [
      ExceptionStatus.APPROVED,
      ExceptionStatus.ACTIVE,
      ExceptionStatus.EXPIRED,
      ExceptionStatus.RENEWED,
    ];
    if (!closableStatuses.includes(existing.status as ExceptionStatus)) {
      throw new BadRequestException(
        `Only approved, active, renewed, or expired exceptions can be closed. Current status: ${existing.status}`,
      );
    }

    const existingMeta = (typeof existing.metadata === 'object' && existing.metadata !== null)
      ? existing.metadata as Record<string, unknown>
      : {};

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data: {
        status:          ExceptionStatus.CLOSED as any,
        closure_reason:  dto.reason ?? null,
        version:         { increment: 1 },
        metadata: {
          ...existingMeta,
          closedById,
          closedAt:       new Date().toISOString(),
          closureReason:  dto.reason ?? null,
        },
      },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} closed by ${closedById}`);
    return serializeException(updated);
  }

  async revoke(id: string, tenantId: string, dto: RevokeExceptionDto, revokedById: string): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true, metadata: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    const revokableStatuses: ExceptionStatus[] = [
      ExceptionStatus.APPROVED,
      ExceptionStatus.ACTIVE,
      ExceptionStatus.RENEWED,
    ];
    if (!revokableStatuses.includes(existing.status as ExceptionStatus)) {
      throw new BadRequestException(
        `Only approved or active exceptions can be revoked. Current status: ${existing.status}`,
      );
    }

    const existingMeta = (typeof existing.metadata === 'object' && existing.metadata !== null)
      ? existing.metadata as Record<string, unknown>
      : {};

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data: {
        status:  ExceptionStatus.REVOKED as any,
        version: { increment: 1 },
        metadata: {
          ...existingMeta,
          revokedById,
          revokedAt:        new Date().toISOString(),
          revocationReason: dto.reason,
          revocationNotes:  dto.notes ?? null,
        },
      },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} revoked by ${revokedById}: ${dto.reason}`);
    return serializeException(updated);
  }

  async archive(id: string, tenantId: string, dto: ArchiveExceptionDto): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true, metadata: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    if (existing.status === ExceptionStatus.ARCHIVED as string) {
      throw new ConflictException('Exception is already archived');
    }

    const existingMeta = (typeof existing.metadata === 'object' && existing.metadata !== null)
      ? existing.metadata as Record<string, unknown>
      : {};

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data: {
        status:      ExceptionStatus.ARCHIVED as any,
        archived_at: new Date(),
        metadata:    { ...existingMeta, previousStatus: existing.status, archiveReason: dto.reason ?? null },
        version:     { increment: 1 },
      },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} archived`);
    return serializeException(updated);
  }

  async restore(id: string, tenantId: string): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId },
      select: { id: true, status: true, metadata: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);
    if (existing.status !== ExceptionStatus.ARCHIVED as string) {
      throw new BadRequestException('Only archived exceptions can be restored');
    }

    const meta = (typeof existing.metadata === 'object' && existing.metadata !== null)
      ? existing.metadata as Record<string, unknown>
      : {};
    const previousStatus = (meta.previousStatus as string) ?? ExceptionStatus.DRAFT;

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data: {
        status:      previousStatus as any,
        archived_at: null,
        deleted_at:  null,
        version:     { increment: 1 },
      },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} restored to ${previousStatus}`);
    return serializeException(updated);
  }

  async duplicate(id: string, tenantId: string, requestedById: string): Promise<any> {
    const original = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
    });
    if (!original) throw new NotFoundException(`Exception ${id} not found`);

    const originalMeta = (typeof original.metadata === 'object' && original.metadata !== null)
      ? original.metadata as Record<string, unknown>
      : {};

    const copy = await this.prisma.exception.create({
      data: {
        tenant_id:            tenantId,
        title:                `${original.title} (Copy)`,
        description:          original.description,
        justification:        original.justification,
        compensating_control: original.compensating_control,
        risk_impact:          original.risk_impact,
        exception_type:       original.exception_type,
        category:             original.category,
        control_id:           original.control_id,
        requirement_id:       original.requirement_id,
        requested_by_id:      requestedById,
        status:               ExceptionStatus.DRAFT as any,
        valid_from:           new Date(),
        valid_until:          original.valid_until,
        metadata:             { ...originalMeta, duplicatedFrom: id },
      },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} duplicated → ${copy.id} tenant=${tenantId}`);
    return serializeException(copy);
  }

  async renew(id: string, tenantId: string, dto: RenewExceptionDto, requestedById: string): Promise<any> {
    const existing = await this.prisma.exception.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, status: true, justification: true, metadata: true, valid_until: true },
    });
    if (!existing) throw new NotFoundException(`Exception ${id} not found`);

    const renewableStatuses: ExceptionStatus[] = [ExceptionStatus.APPROVED, ExceptionStatus.ACTIVE, ExceptionStatus.EXPIRED];
    if (!renewableStatuses.includes(existing.status as ExceptionStatus)) {
      throw new BadRequestException('Only approved, active, or expired exceptions can be renewed');
    }

    const newValidUntil = parseIsoDate(dto.expiresAt, 'expiresAt');

    const existingMeta = (typeof existing.metadata === 'object' && existing.metadata !== null)
      ? existing.metadata as Record<string, unknown>
      : {};

    const renewalHistory = Array.isArray(existingMeta.renewalHistory) ? existingMeta.renewalHistory : [];
    (renewalHistory as unknown[]).push({
      renewedAt:          new Date().toISOString(),
      renewedById:        requestedById,
      previousValidUntil: existing.valid_until,
      justification:      dto.justification ?? null,
    });

    const updated = await this.prisma.exception.update({
      where: { id, tenant_id: tenantId },
      data: {
        status:      ExceptionStatus.RENEWAL_REQUESTED as any,
        valid_until: newValidUntil,
        // FIX: do NOT reset requested_by_id — original requestor must remain
        // the record owner; renewal requester is stored in renewalHistory only
        justification: dto.justification
          ? `${existing.justification}\n\n— Renewal (${new Date().toISOString()}): ${dto.justification}`
          : existing.justification,
        metadata: { ...existingMeta, renewalHistory },
        version:  { increment: 1 },
      },
      include: EXCEPTION_INCLUDE,
    });

    this.logger.log(`Exception ${id} renewal requested by ${requestedById}`);
    return serializeException(updated);
  }

  async getMetrics(tenantId: string): Promise<Record<string, unknown>> {
    const now = new Date();
    const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [
      total,
      byStatus,
      byType,
      expiringSoon,
      expired,
      highRisk,
    ] = await Promise.all([
      this.prisma.exception.count({ where: { tenant_id: tenantId, deleted_at: null } }),
      this.prisma.exception.groupBy({
        by: ['status'],
        where: { tenant_id: tenantId, deleted_at: null },
        _count: { id: true },
      }),
      this.prisma.exception.groupBy({
        by: ['exception_type'],
        where: { tenant_id: tenantId, deleted_at: null },
        _count: { id: true },
      }),
      this.prisma.exception.count({
        where: {
          tenant_id:   tenantId,
          deleted_at:  null,
          status:      { notIn: ['EXPIRED', 'CLOSED', 'REVOKED', 'ARCHIVED'] as any[] },
          valid_until: { lte: thirtyDaysFromNow, gte: now },
        },
      }),
      this.prisma.exception.count({
        where: { tenant_id: tenantId, deleted_at: null, status: ExceptionStatus.EXPIRED as any },
      }),
      // FIX: count both HIGH and CRITICAL risk exceptions (previously only HIGH)
      this.prisma.exception.count({
        where: {
          tenant_id:  tenantId,
          deleted_at: null,
          OR: [
            { metadata: { path: ['riskLevel'], equals: 'HIGH' } },
            { metadata: { path: ['riskLevel'], equals: 'CRITICAL' } },
          ],
        },
      }),
    ]);

    const statusMap: Record<string, number> = {};
    for (const row of byStatus) {
      statusMap[row.status as string] = row._count.id;
    }

    const typeMap: Record<string, number> = {};
    for (const row of byType) {
      typeMap[row.exception_type as string] = row._count.id;
    }

    return {
      total,
      draft:             statusMap[ExceptionStatus.DRAFT]             ?? 0,
      submitted:         statusMap[ExceptionStatus.SUBMITTED]         ?? 0,
      underReview:       statusMap[ExceptionStatus.UNDER_REVIEW]      ?? 0,
      pendingApproval:   statusMap[ExceptionStatus.PENDING_APPROVAL]  ?? 0,
      approved:          statusMap[ExceptionStatus.APPROVED]          ?? 0,
      active:            statusMap[ExceptionStatus.ACTIVE]            ?? 0,
      rejected:          statusMap[ExceptionStatus.REJECTED]          ?? 0,
      expired,
      renewalRequested:  statusMap[ExceptionStatus.RENEWAL_REQUESTED] ?? 0,
      renewed:           statusMap[ExceptionStatus.RENEWED]           ?? 0,
      closed:            statusMap[ExceptionStatus.CLOSED]            ?? 0,
      revoked:           statusMap[ExceptionStatus.REVOKED]           ?? 0,
      archived:          statusMap[ExceptionStatus.ARCHIVED]          ?? 0,
      expiringSoon,
      highRisk,
      byStatus:          statusMap,
      byType:            typeMap,
    };
  }

  async bulkUpdate(tenantId: string, dto: BulkUpdateExceptionsDto, updatedById: string): Promise<{ succeeded: number; failed: number; errors: string[] }> {
    // FIX: use per-record update (not updateMany) so we can properly merge
    // metadata rather than overwriting the entire JSON field
    const results = await Promise.allSettled(
      dto.ids.map(async (id) => {
        const existing = await this.prisma.exception.findFirst({
          where: { id, tenant_id: tenantId, deleted_at: null },
          select: { metadata: true },
        });
        if (!existing) throw new NotFoundException(`Exception ${id} not found`);

        const existingMeta = (typeof existing.metadata === 'object' && existing.metadata !== null)
          ? existing.metadata as Record<string, unknown>
          : {};

        const metaPatch: Record<string, unknown> = {};
        if (dto.data.department) metaPatch.department = dto.data.department;
        if (dto.data.priority)   metaPatch.priority   = dto.data.priority;
        if (dto.data.reviewerId) metaPatch.reviewerId = dto.data.reviewerId;

        return this.prisma.exception.update({
          where: { id, tenant_id: tenantId },
          data: {
            ...(dto.data.status ? { status: dto.data.status as any } : {}),
            metadata: { ...existingMeta, ...metaPatch, updatedById },
            version:  { increment: 1 },
          },
        });
      }),
    );

    const errors: string[] = [];
    let succeeded = 0;
    let failed    = 0;
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') succeeded++;
      else { failed++; errors.push(`${dto.ids[i]}: ${(r as PromiseRejectedResult).reason}`); }
    });

    return { succeeded, failed, errors };
  }
}
