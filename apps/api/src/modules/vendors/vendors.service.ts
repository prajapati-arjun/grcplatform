import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateVendorDto } from './dto/create-vendor.dto';
import { CreateVendorAssessmentDto } from './dto/create-assessment.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';
import {
  TransitionVendorDto,
  VendorLifecycleStatus,
  CreateVendorFullDto,
} from './dto/vendor-tprm.dto';

export class UpdateVendorDto {
  name?: string;
  legalName?: string;
  description?: string;
  contactEmail?: string;
  contactName?: string;
  website?: string;
  tier?: string;
  status?: string;
  ownerId?: string;
  serviceDescription?: string;
  category?: string;
  categoryType?: string;
  country?: string;
  state?: string;
  city?: string;
  industry?: string;
  criticalBusinessFunction?: boolean;
  businessUnit?: string;
}

// Allowed lifecycle transitions
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  PROSPECTIVE: ['REGISTRATION', 'ARCHIVED'],
  REGISTRATION: ['DUE_DILIGENCE', 'ARCHIVED'],
  DUE_DILIGENCE: ['RISK_ASSESSMENT', 'DUE_DILIGENCE'],
  RISK_ASSESSMENT: ['SECURITY_REVIEW', 'DUE_DILIGENCE'],
  SECURITY_REVIEW: ['COMPLIANCE_REVIEW', 'RISK_ASSESSMENT'],
  COMPLIANCE_REVIEW: ['PENDING_APPROVAL'],
  PENDING_APPROVAL: ['ACTIVE', 'RISK_ASSESSMENT'],
  ACTIVE: ['PERIODIC_REVIEW', 'OFFBOARDING'],
  PERIODIC_REVIEW: ['ACTIVE', 'RISK_ASSESSMENT'],
  OFFBOARDING: ['TERMINATED'],
  TERMINATED: [],
  ARCHIVED: [],
};

/**
 * Translate the public-facing CreateVendorDto (camelCase, wider
 * surface) to the snake_case schema shape the DB actually stores.
 *
 * The DTO includes a few fields that are not first-class columns on
 * the Vendor model (`ownerId`, `serviceDescription`). We preserve
 * them by folding `serviceDescription` into `description` and
 * dropping `ownerId` — there's no `owner_id` column. If/when that
 * column is added, wire it here.
 */
function mapVendorCreateDto(dto: CreateVendorDto | CreateVendorFullDto) {
  const description = [
    (dto as any).description,
    (dto as any).serviceDescription,
  ].filter(Boolean).join('\n\n').trim() || null;

  return {
    name: dto.name,
    legal_name: (dto as any).legalName ?? null,
    description,
    category: (dto as any).categoryType ?? (dto as any).category ?? 'OTHER',
    category_type: (dto as any).categoryType ?? null,
    tier: (dto as any).tier ?? undefined,
    status: (dto as any).status ?? undefined,
    primary_contact_email: (dto as any).contactEmail ?? null,
    primary_contact_name: (dto as any).contactName ?? null,
    website: (dto as any).website ?? null,
    country: (dto as any).country ?? null,
    state: (dto as any).state ?? null,
    city: (dto as any).city ?? null,
    industry: (dto as any).industry ?? null,
    critical_business_function: (dto as any).criticalBusinessFunction ?? false,
    business_unit: (dto as any).businessUnit ?? null,
  };
}

function mapVendorUpdateDto(dto: UpdateVendorDto) {
  const out: Record<string, unknown> = {};
  if (dto.name !== undefined) out.name = dto.name;
  if (dto.legalName !== undefined) out.legal_name = dto.legalName;
  if (dto.description !== undefined || dto.serviceDescription !== undefined) {
    out.description =
      [dto.description, dto.serviceDescription].filter(Boolean).join('\n\n').trim() || null;
  }
  if (dto.category !== undefined) out.category = dto.category;
  if (dto.categoryType !== undefined) out.category_type = dto.categoryType;
  if (dto.tier !== undefined) out.tier = dto.tier;
  if (dto.status !== undefined) out.status = dto.status;
  if (dto.contactEmail !== undefined) out.primary_contact_email = dto.contactEmail;
  if (dto.contactName !== undefined) out.primary_contact_name = dto.contactName;
  if (dto.website !== undefined) out.website = dto.website;
  if (dto.country !== undefined) out.country = dto.country;
  if (dto.state !== undefined) out.state = dto.state;
  if (dto.city !== undefined) out.city = dto.city;
  if (dto.industry !== undefined) out.industry = dto.industry;
  if (dto.criticalBusinessFunction !== undefined) out.critical_business_function = dto.criticalBusinessFunction;
  if (dto.businessUnit !== undefined) out.business_unit = dto.businessUnit;
  return out;
}

@Injectable()
export class VendorsService {
  private readonly logger = new Logger(VendorsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string, query: PaginationQueryDto & { lifecycleStatus?: string; riskRating?: string; categoryType?: string }): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20, orderBy, search } = query;

    const where: any = { tenant_id: tenantId, deleted_at: null };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { legal_name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (query.lifecycleStatus) where.lifecycle_status = query.lifecycleStatus;
    if (query.riskRating) where.overall_risk_rating = query.riskRating;
    if (query.categoryType) where.category_type = query.categoryType;

    const [data, total] = await Promise.all([
      (this.prisma as any).vendor.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          _count: {
            select: { assessments: true, questionnaires: true, contracts: true, certificates: true },
          },
        },
      }),
      (this.prisma as any).vendor.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async findOne(id: string, tenantId: string): Promise<any> {
    const vendor = await (this.prisma as any).vendor.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      include: {
        _count: { select: { assessments: true, questionnaires: true, contracts: true } },
      },
    });

    if (!vendor) throw new NotFoundException(`Vendor ${id} not found`);
    return vendor;
  }

  async create(tenantId: string, dto: CreateVendorDto, createdById: string): Promise<any> {
    const existing = await (this.prisma as any).vendor.findFirst({
      where: {
        tenant_id: tenantId,
        name: { equals: dto.name, mode: 'insensitive' },
        deleted_at: null,
      },
    });

    if (existing) {
      throw new ConflictException(`A vendor named "${dto.name}" already exists`);
    }

    const data = mapVendorCreateDto(dto);

    const vendor = await (this.prisma as any).vendor.create({
      data: {
        ...data,
        tenant_id: tenantId,
        created_by: createdById,
        updated_by: createdById,
      },
    });

    this.logger.log(`Vendor created: ${vendor.id} (${vendor.name})`);
    return vendor;
  }

  async update(id: string, tenantId: string, dto: UpdateVendorDto): Promise<any> {
    await this.findOne(id, tenantId);

    const data = mapVendorUpdateDto(dto);

    return (this.prisma as any).vendor.update({
      where: { id },
      data,
    });
  }

  async softDelete(id: string, tenantId: string): Promise<void> {
    await this.findOne(id, tenantId);
    await (this.prisma as any).vendor.update({
      where: { id },
      data: { deleted_at: new Date() },
    });
  }

  async createAssessment(
    vendorId: string,
    tenantId: string,
    dto: CreateVendorAssessmentDto,
    createdById: string,
  ): Promise<any> {
    await this.findOne(vendorId, tenantId);

    // Fold optional "findings" narrative into notes — schema has no
    // findings column. scheduledDate maps to due_date. completedDate
    // maps to assessed_at.
    const notes =
      [dto.notes, dto.findings ? `Findings: ${dto.findings}` : null]
        .filter(Boolean)
        .join('\n\n')
        .trim() || null;

    return (this.prisma as any).vendorAssessment.create({
      data: {
        tenant_id: tenantId,
        vendor_id: vendorId,
        title: dto.title,
        assessment_type: dto.assessmentType ?? 'QUESTIONNAIRE',
        status: dto.status ?? undefined,
        assessor_id: createdById,
        risk_level: 'MEDIUM',
        score: dto.score ?? null,
        notes,
        due_date: dto.scheduledDate ? new Date(dto.scheduledDate) : null,
        assessed_at: dto.completedDate ? new Date(dto.completedDate) : null,
      },
    });
  }

  async getAssessments(
    vendorId: string,
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    await this.findOne(vendorId, tenantId);

    const { skip, limit = 20 } = query;
    const [data, total] = await Promise.all([
      (this.prisma as any).vendorAssessment.findMany({
        where: { vendor_id: vendorId, tenant_id: tenantId },
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          assessor: { select: { id: true, first_name: true, last_name: true } },
        },
      }),
      (this.prisma as any).vendorAssessment.count({
        where: { vendor_id: vendorId, tenant_id: tenantId },
      }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async transition(
    vendorId: string,
    tenantId: string,
    dto: TransitionVendorDto,
    userId: string,
  ): Promise<any> {
    const vendor = await this.findOne(vendorId, tenantId);
    const currentStatus: string = vendor.lifecycle_status ?? 'ACTIVE';
    const allowed = ALLOWED_TRANSITIONS[currentStatus] ?? [];

    if (!allowed.includes(dto.toStatus)) {
      throw new BadRequestException(
        `Transition from ${currentStatus} to ${dto.toStatus} is not allowed`,
      );
    }

    const [updated] = await (this.prisma as any).$transaction([
      (this.prisma as any).vendor.update({
        where: { id: vendorId },
        data: { lifecycle_status: dto.toStatus, updated_at: new Date(), updated_by: userId },
      }),
      (this.prisma as any).vendorLifecycleEvent.create({
        data: {
          vendor_id: vendorId,
          tenant_id: tenantId,
          from_status: currentStatus,
          to_status: dto.toStatus,
          triggered_by_id: userId,
          notes: dto.notes ?? null,
        },
      }),
    ]);

    this.logger.log(`Vendor ${vendorId} transitioned ${currentStatus} → ${dto.toStatus}`);
    return updated;
  }

  async getTimeline(vendorId: string, tenantId: string): Promise<any[]> {
    return (this.prisma as any).vendorLifecycleEvent.findMany({
      where: { vendor_id: vendorId, tenant_id: tenantId },
      orderBy: { occurred_at: 'desc' },
    });
  }

  async getDashboardSummary(tenantId: string): Promise<any> {
    const [
      total, active, critical, high, pendingApproval, offboarding,
    ] = await Promise.all([
      (this.prisma as any).vendor.count({ where: { tenant_id: tenantId, deleted_at: null } }),
      (this.prisma as any).vendor.count({ where: { tenant_id: tenantId, deleted_at: null, lifecycle_status: 'ACTIVE' } }),
      (this.prisma as any).vendor.count({ where: { tenant_id: tenantId, deleted_at: null, overall_risk_rating: 'CRITICAL' } }),
      (this.prisma as any).vendor.count({ where: { tenant_id: tenantId, deleted_at: null, overall_risk_rating: 'HIGH' } }),
      (this.prisma as any).vendor.count({ where: { tenant_id: tenantId, deleted_at: null, lifecycle_status: 'PENDING_APPROVAL' } }),
      (this.prisma as any).vendor.count({ where: { tenant_id: tenantId, deleted_at: null, lifecycle_status: 'OFFBOARDING' } }),
    ]);

    const now = new Date();
    const in60 = new Date(now);
    in60.setDate(in60.getDate() + 60);
    const in30 = new Date(now);
    in30.setDate(in30.getDate() + 30);

    const [expiringContracts, expiringCerts] = await Promise.all([
      (this.prisma as any).vendorContract.count({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          status: { in: ['ACTIVE', 'PENDING_RENEWAL'] },
          end_date: { gte: now, lte: in60 },
        },
      }),
      (this.prisma as any).vendorCertificate.count({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          status: { not: 'EXPIRED' },
          expiry_date: { lte: in30 },
        },
      }),
    ]);

    const riskDistribution = await (this.prisma as any).vendor.groupBy({
      by: ['overall_risk_rating'],
      where: { tenant_id: tenantId, deleted_at: null },
      _count: { id: true },
    });

    return {
      total,
      active,
      critical,
      high,
      pendingApproval,
      offboarding,
      expiringContracts,
      expiringCerts,
      riskDistribution: riskDistribution.map((r: any) => ({
        rating: r.overall_risk_rating,
        count: r._count.id,
      })),
    };
  }
}
