import {
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  PaginationQueryDto,
  PaginatedResponseDto,
} from '../../common/dto/pagination.dto';
import { normalizeEnumFilter } from '../../common/utils/enum-filter';

const FINDING_STATUS_ALIASES: Record<string, string> = {
  IN_PROGRESS: 'IN_REMEDIATION',
  REMEDIATED: 'RESOLVED',
};
const VALID_FINDING_STATUSES = new Set(['OPEN', 'IN_REMEDIATION', 'RESOLVED', 'ACCEPTED', 'CLOSED', 'REOPENED']);

const FINDING_SEVERITY_ALIASES: Record<string, string> = {};
const VALID_FINDING_SEVERITIES = new Set(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFORMATIONAL']);

export interface FindingFilters {
  status?: string;
  severity?: string;
  ownerId?: string;
  auditId?: string;
  controlId?: string;
}

export interface CreateFindingPayload {
  title: string;
  description?: string;
  severity: string;
  status?: string;
  auditId?: string;
  controlId?: string;
  riskId?: string;
  ownerUserId?: string;
  dueDate?: string;
  rootCause?: string;
}

export interface UpdateFindingPayload {
  title?: string;
  description?: string;
  severity?: string;
  status?: string;
  auditId?: string;
  controlId?: string;
  riskId?: string;
  ownerUserId?: string;
  dueDate?: string | null;
  closedAt?: string | null;
  rootCause?: string;
}

/**
 * Tenant-scoped findings service. Acts as the tenant-wide projection
 * of `prisma.finding` — the audits module still has its own
 * per-audit findings endpoints (`/audits/:id/findings`), but this
 * service powers the cross-audit views the dashboard and /findings
 * page consume.
 */
@Injectable()
export class FindingsService {
  private readonly logger = new Logger(FindingsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    tenantId: string,
    query: PaginationQueryDto,
    filters: FindingFilters,
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20, orderBy, search } = query;

    const where: any = { tenant_id: tenantId };
    const statusFilter = normalizeEnumFilter(filters.status, FINDING_STATUS_ALIASES, VALID_FINDING_STATUSES);
    if (statusFilter !== undefined) where.status = statusFilter;

    const severityFilter = normalizeEnumFilter(filters.severity, FINDING_SEVERITY_ALIASES, VALID_FINDING_SEVERITIES);
    if (severityFilter !== undefined) where.severity = severityFilter;
    if (filters.ownerId) where.owner_user_id = filters.ownerId;
    if (filters.auditId) where.audit_id = filters.auditId;
    if (filters.controlId) where.control_id = filters.controlId;

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      (this.prisma as any).finding.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          audit: { select: { id: true, code: true, title: true } },
          control: { select: { id: true, code: true, title: true } },
          owner: { select: { id: true, first_name: true, last_name: true } },
        },
      }),
      (this.prisma as any).finding.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async findOne(id: string, tenantId: string): Promise<any> {
    const finding = await (this.prisma as any).finding.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        audit: { select: { id: true, code: true, title: true } },
        control: { select: { id: true, code: true, title: true } },
        risk: { select: { id: true, title: true, severity: true } },
        owner: {
          select: { id: true, first_name: true, last_name: true, email: true },
        },
        capa_actions: true,
      },
    });

    if (!finding) throw new NotFoundException(`Finding ${id} not found`);
    return finding;
  }

  async create(
    tenantId: string,
    dto: CreateFindingPayload,
    createdById: string,
  ): Promise<any> {
    const finding = await (this.prisma as any).finding.create({
      data: {
        tenant_id: tenantId,
        title: dto.title,
        description: dto.description ?? null,
        severity: dto.severity,
        status: dto.status ?? undefined,
        audit_id: dto.auditId ?? null,
        control_id: dto.controlId ?? null,
        risk_id: dto.riskId ?? null,
        owner_user_id: dto.ownerUserId ?? createdById,
        due_date: dto.dueDate ? new Date(dto.dueDate) : null,
        root_cause: dto.rootCause ?? null,
        created_by: createdById,
        updated_by: createdById,
      },
    });

    this.logger.log(`Finding created: ${finding.id} (${finding.title})`);
    return finding;
  }

  async update(
    id: string,
    tenantId: string,
    dto: UpdateFindingPayload,
    updatedById: string,
  ): Promise<any> {
    await this.findOne(id, tenantId);

    const data: Record<string, unknown> = { updated_by: updatedById };
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.severity !== undefined) data.severity = dto.severity;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.auditId !== undefined) data.audit_id = dto.auditId;
    if (dto.controlId !== undefined) data.control_id = dto.controlId;
    if (dto.riskId !== undefined) data.risk_id = dto.riskId;
    if (dto.ownerUserId !== undefined) data.owner_user_id = dto.ownerUserId;
    if (dto.rootCause !== undefined) data.root_cause = dto.rootCause;
    if (dto.dueDate !== undefined) {
      data.due_date = dto.dueDate ? new Date(dto.dueDate) : null;
    }
    if (dto.closedAt !== undefined) {
      data.closed_at = dto.closedAt ? new Date(dto.closedAt) : null;
    }

    return (this.prisma as any).finding.update({ where: { id }, data });
  }

  async remove(id: string, tenantId: string): Promise<void> {
    await this.findOne(id, tenantId);
    await (this.prisma as any).finding.delete({ where: { id } });
  }

  async stats(tenantId: string): Promise<{
    total: number;
    bySeverity: Record<string, number>;
    byStatus: Record<string, number>;
    openCount: number;
    overdueCount: number;
  }> {
    const [bySeverity, byStatus, total, openCount, overdueCount] =
      await Promise.all([
        (this.prisma as any).finding.groupBy({
          by: ['severity'],
          where: { tenant_id: tenantId },
          _count: { _all: true },
        }),
        (this.prisma as any).finding.groupBy({
          by: ['status'],
          where: { tenant_id: tenantId },
          _count: { _all: true },
        }),
        (this.prisma as any).finding.count({
          where: { tenant_id: tenantId },
        }),
        (this.prisma as any).finding.count({
          where: { tenant_id: tenantId, status: 'OPEN' },
        }),
        (this.prisma as any).finding.count({
          where: {
            tenant_id: tenantId,
            status: { in: ['OPEN', 'IN_REMEDIATION'] },
            due_date: { lt: new Date() },
          },
        }),
      ]);

    const severityMap: Record<string, number> = {};
    for (const row of bySeverity) severityMap[row.severity] = row._count._all;

    const statusMap: Record<string, number> = {};
    for (const row of byStatus) statusMap[row.status] = row._count._all;

    return {
      total,
      bySeverity: severityMap,
      byStatus: statusMap,
      openCount,
      overdueCount,
    };
  }
}
