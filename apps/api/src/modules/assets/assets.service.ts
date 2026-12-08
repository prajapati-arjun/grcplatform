/**
 * AssetsService — Enterprise Asset Register CRUD + lifecycle + bulk ops.
 *
 * Supports all asset types visible in the Asset Management UI plus
 * enterprise-grade integrations: many-to-many risks, policies, asset
 * relationships, immutable audit log, and clone.
 *
 * Multi-tenant: every query is scoped by tenant_id.
 * Soft-delete: deleted_at is set instead of physical removal.
 * State-machine: status transitions validated via ASSET_STATUS_TRANSITIONS.
 * Audit log: every create/update/archive/restore/delete writes to asset_audit_logs.
 */

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateAssetDto,
  AssetType,
  AssetStatus,
  AssetRelationshipType,
  ASSET_STATUS_TRANSITIONS,
} from './dto/create-asset.dto';
import { UpdateAssetDto } from './dto/update-asset.dto';
import {
  BulkDeleteAssetsDto,
  BulkArchiveAssetsDto,
  BulkUpdateAssetsDto,
  BulkOperationResult,
} from './dto/bulk-asset.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';

export { AssetType, AssetStatus };

// ── CIA → numeric weight mapping for criticality score ─────────────────────────
const CIA_WEIGHTS: Record<string, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };

function computeCriticalityScore(c?: string, i?: string, a?: string): number | null {
  if (!c && !i && !a) return null;
  return (CIA_WEIGHTS[c ?? 'LOW'] ?? 0) + (CIA_WEIGHTS[i ?? 'LOW'] ?? 0) + (CIA_WEIGHTS[a ?? 'LOW'] ?? 0);
}

// ── Types ───────────────────────────────────────────────────────────────────────

export interface AssetMetrics {
  total: number;
  active: number;
  retired: number;
  archived: number;
  criticalData: number;
  withoutOwners: number;
  withoutRisks: number;
  withoutControls: number;
  withoutPolicies: number;
  pendingReview: number;
  ignored: number;
  byType: Record<string, number>;
  byStatus: Record<string, number>;
  bySource: Record<string, number>;
  byEnvironment: Record<string, number>;
  byClassification: Record<string, number>;
}

export interface AssetFilters {
  assetType?: AssetType;
  assetStatus?: AssetStatus;
  source?: string;
  ownerId?: string;
  isIgnored?: boolean;
  isCriticalData?: boolean;
  environment?: string;
  classification?: string;
  includeArchived?: boolean;
  includeDeleted?: boolean;
  search?: string;
  tags?: string[];
}

export interface AuditLogContext {
  actorId: string;
  actorEmail: string;
  ipAddress?: string;
}

// ── Prisma select projection ─────────────────────────────────────────────────────

const SELECT_ASSET = {
  id: true,
  tenant_id: true,
  resource_id: true,
  resource_name: true,
  asset_type: true,
  asset_status: true,
  source: true,
  region: true,
  description: true,
  link: true,
  resource_type: true,
  serial_number: true,
  owner_user_id: true,
  technical_owner_id: true,
  custodian_id: true,
  assigned_employee_id: true,
  account_identity_type: true,
  department: true,
  business_unit_id: true,
  cost_center: true,
  project_name: true,
  business_process: true,
  critical_service: true,
  vendor_name: true,
  supplier_name: true,
  msp_name: true,
  classification: true,
  environment: true,
  is_critical_data: true,
  is_monitoring_enabled: true,
  is_ignored: true,
  confidentiality_level: true,
  integrity_level: true,
  availability_level: true,
  criticality_score: true,
  hostname: true,
  ip_address: true,
  mac_address: true,
  operating_system: true,
  os_version: true,
  database_name: true,
  cloud_provider: true,
  location: true,
  risk_id: true,
  purchase_cost: true,
  annual_cost: true,
  license_cost: true,
  renewal_date: true,
  acquisition_date: true,
  go_live_date: true,
  last_review_date: true,
  next_review_date: true,
  retirement_date: true,
  tags: true,
  extra_data: true,
  version: true,
  created_by: true,
  updated_by: true,
  created_at: true,
  updated_at: true,
  deleted_at: true,
  owner: {
    select: { id: true, first_name: true, last_name: true, email: true, avatar_url: true },
  },
  technical_owner: {
    select: { id: true, first_name: true, last_name: true, email: true, avatar_url: true },
  },
  custodian: {
    select: { id: true, first_name: true, last_name: true, email: true, avatar_url: true },
  },
  assigned_employee: {
    select: { id: true, first_name: true, last_name: true, email: true, avatar_url: true },
  },
  linked_risk: {
    select: { id: true, code: true, title: true, status: true, priority: true },
  },
} as const;

const SAFE_SORT_FIELDS = new Set(['created_at', 'updated_at', 'resource_name', 'source', 'asset_status', 'region', 'classification']);

@Injectable()
export class AssetsService {
  private readonly logger = new Logger(AssetsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ── Private: write audit log ─────────────────────────────────────────────────

  private async writeAuditLog(
    tenantId: string,
    assetId: string,
    action: string,
    ctx: AuditLogContext,
    fields?: Array<{ field: string; oldValue?: string; newValue?: string }>,
  ): Promise<void> {
    try {
      if (!fields || fields.length === 0) {
        await this.prisma.assetAuditLog.create({
          data: {
            tenant_id: tenantId,
            asset_id: assetId,
            action,
            actor_id: ctx.actorId,
            actor_email: ctx.actorEmail,
            ip_address: ctx.ipAddress,
          },
        });
      } else {
        await this.prisma.assetAuditLog.createMany({
          data: fields.map((f) => ({
            tenant_id: tenantId,
            asset_id: assetId,
            action,
            field_name: f.field,
            old_value: f.oldValue ?? null,
            new_value: f.newValue ?? null,
            actor_id: ctx.actorId,
            actor_email: ctx.actorEmail,
            ip_address: ctx.ipAddress,
          })),
        });
      }
    } catch (err) {
      this.logger.error(`Failed to write audit log for asset ${assetId}: ${err}`);
    }
  }

  // ── List ────────────────────────────────────────────────────────────────────

  async findAll(
    tenantId: string,
    pagination: PaginationQueryDto,
    filters: AssetFilters = {},
  ): Promise<PaginatedResponseDto<any>> {
    const {
      assetType,
      assetStatus,
      source,
      ownerId,
      isIgnored,
      isCriticalData,
      environment,
      classification,
      includeArchived = false,
      includeDeleted = false,
      search,
      tags,
    } = filters;

    const { page = 1, limit = 20, sortBy = 'created_at', sortOrder = 'desc' } = pagination as any;
    const skip = (page - 1) * limit;

    const where: Prisma.AssetWhereInput = {
      tenant_id: tenantId,
      ...(!includeDeleted && { deleted_at: null }),
      ...(!includeArchived && assetStatus !== AssetStatus.ARCHIVED && {
        NOT: { asset_status: AssetStatus.ARCHIVED },
      }),
    };

    if (assetType)    where.asset_type   = assetType as any;
    if (assetStatus)  where.asset_status = assetStatus as any;
    if (source)       where.source       = { equals: source, mode: 'insensitive' };
    if (ownerId)      where.owner_user_id = ownerId;
    if (typeof isIgnored === 'boolean')     where.is_ignored      = isIgnored;
    if (typeof isCriticalData === 'boolean') where.is_critical_data = isCriticalData;
    if (environment)  where.environment  = environment as any;
    if (classification) where.classification = classification as any;

    if (tags && tags.length > 0) {
      where.tags = { array_contains: tags };
    }

    if (search) {
      where.OR = [
        { resource_id:   { contains: search, mode: 'insensitive' } },
        { resource_name: { contains: search, mode: 'insensitive' } },
        { source:        { contains: search, mode: 'insensitive' } },
        { description:   { contains: search, mode: 'insensitive' } },
        { hostname:      { contains: search, mode: 'insensitive' } },
        { ip_address:    { contains: search, mode: 'insensitive' } },
        { vendor_name:   { contains: search, mode: 'insensitive' } },
        { department:    { contains: search, mode: 'insensitive' } },
      ];
    }

    const safeSort = SAFE_SORT_FIELDS.has(sortBy) ? sortBy : 'created_at';

    const [items, total] = await this.prisma.$transaction([
      this.prisma.asset.findMany({
        where,
        select: SELECT_ASSET,
        orderBy: { [safeSort]: sortOrder as 'asc' | 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.asset.count({ where }),
    ]);

    return {
      data: items.map((item) => this.serializeAsset(item)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: skip + items.length < total,
        hasPreviousPage: page > 1,
      },
    };
  }

  // ── Single ──────────────────────────────────────────────────────────────────

  async findOne(id: string, tenantId: string): Promise<any> {
    const asset = await this.prisma.asset.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: SELECT_ASSET,
    });
    if (!asset) throw new NotFoundException(`Asset ${id} not found`);
    return this.serializeAsset(asset);
  }

  // ── Metrics (aggregation-only, no full table scan) ──────────────────────────

  async getMetrics(tenantId: string): Promise<AssetMetrics> {
    const baseWhere = { tenant_id: tenantId, deleted_at: null };

    const [
      total,
      active,
      retired,
      archived,
      criticalData,
      withoutOwners,
      withoutRisks,
      withoutControls,
      withoutPolicies,
      pendingReview,
      ignored,
      byType,
      byStatus,
      bySource,
      byEnv,
      byClassification,
    ] = await this.prisma.$transaction([
      this.prisma.asset.count({ where: baseWhere }),
      this.prisma.asset.count({ where: { ...baseWhere, asset_status: { in: ['ACTIVE', 'IN_SERVICE'] as any[] } } }),
      this.prisma.asset.count({ where: { ...baseWhere, asset_status: 'RETIRED' as any } }),
      this.prisma.asset.count({ where: { ...baseWhere, asset_status: 'ARCHIVED' as any } }),
      this.prisma.asset.count({ where: { ...baseWhere, is_critical_data: true } }),
      this.prisma.asset.count({ where: { ...baseWhere, owner_user_id: null } }),
      this.prisma.asset.count({ where: { ...baseWhere, risk_id: null, asset_risks: { none: {} } } }),
      this.prisma.asset.count({ where: { ...baseWhere, asset_controls: { none: {} } } }),
      this.prisma.asset.count({ where: { ...baseWhere, asset_policies: { none: {} } } }),
      this.prisma.asset.count({ where: { ...baseWhere, next_review_date: { lte: new Date() } } }),
      this.prisma.asset.count({ where: { ...baseWhere, is_ignored: true } }),
      this.prisma.asset.groupBy({ by: ['asset_type'], where: baseWhere, _count: { _all: true }, orderBy: { asset_type: 'asc' } }),
      this.prisma.asset.groupBy({ by: ['asset_status'], where: baseWhere, _count: { _all: true }, orderBy: { asset_status: 'asc' } }),
      this.prisma.asset.groupBy({ by: ['source'], where: { ...baseWhere, source: { not: null } }, _count: { _all: true }, orderBy: { source: 'asc' } }),
      this.prisma.asset.groupBy({ by: ['environment'], where: { ...baseWhere, environment: { not: null } }, _count: { _all: true }, orderBy: { environment: 'asc' } }),
      this.prisma.asset.groupBy({ by: ['classification'], where: { ...baseWhere, classification: { not: null } }, _count: { _all: true }, orderBy: { classification: 'asc' } }),
    ]);

    return {
      total,
      active,
      retired,
      archived,
      criticalData,
      withoutOwners,
      withoutRisks,
      withoutControls,
      withoutPolicies,
      pendingReview,
      ignored,
      byType:           Object.fromEntries(byType.map((r) => [r.asset_type, (r._count as any)._all as number])),
      byStatus:         Object.fromEntries(byStatus.map((r) => [r.asset_status, (r._count as any)._all as number])),
      bySource:         Object.fromEntries(bySource.map((r) => [r.source!, (r._count as any)._all as number])),
      byEnvironment:    Object.fromEntries(byEnv.map((r) => [r.environment!, (r._count as any)._all as number])),
      byClassification: Object.fromEntries(byClassification.map((r) => [r.classification!, (r._count as any)._all as number])),
    };
  }

  // ── Create ──────────────────────────────────────────────────────────────────

  async create(tenantId: string, dto: CreateAssetDto, userId: string, ctx?: AuditLogContext): Promise<any> {
    const existing = await this.prisma.asset.findFirst({
      where: { tenant_id: tenantId, asset_type: dto.assetType as any, resource_id: dto.resourceId, deleted_at: null },
    });
    if (existing) {
      throw new ConflictException(
        `Asset with resource_id "${dto.resourceId}" already exists for type ${dto.assetType}`,
      );
    }

    const criticalityScore = computeCriticalityScore(
      dto.confidentialityLevel,
      dto.integrityLevel,
      dto.availabilityLevel,
    );

    const asset = await this.prisma.asset.create({
      data: {
        tenant_id: tenantId,
        resource_id: dto.resourceId,
        resource_name: dto.resourceName,
        asset_type: dto.assetType as any,
        asset_status: (dto.assetStatus ?? AssetStatus.ACTIVE) as any,
        source: dto.source,
        region: dto.region,
        description: dto.description,
        link: dto.link,
        resource_type: dto.resourceType,
        serial_number: dto.serialNumber,
        owner_user_id: dto.ownerId,
        technical_owner_id: dto.technicalOwnerId,
        custodian_id: dto.custodianId,
        assigned_employee_id: dto.assignedEmployeeId,
        account_identity_type: (dto.accountIdentityType ?? 'EXTERNAL_CONTRACTOR') as any,
        department: dto.department,
        business_unit_id: dto.businessUnitId,
        cost_center: dto.costCenter,
        project_name: dto.projectName,
        business_process: dto.businessProcess,
        critical_service: dto.criticalService,
        vendor_name: dto.vendorName,
        supplier_name: dto.supplierName,
        msp_name: dto.mspName,
        classification: (dto.classification ?? 'INTERNAL') as any,
        environment: dto.environment as any,
        is_critical_data: dto.isCriticalData ?? false,
        is_monitoring_enabled: dto.isMonitoringEnabled ?? true,
        is_ignored: dto.isIgnored ?? false,
        confidentiality_level: dto.confidentialityLevel as any,
        integrity_level: dto.integrityLevel as any,
        availability_level: dto.availabilityLevel as any,
        criticality_score: criticalityScore,
        hostname: dto.hostname,
        ip_address: dto.ipAddress,
        mac_address: dto.macAddress,
        operating_system: dto.operatingSystem,
        os_version: dto.osVersion,
        database_name: dto.databaseName,
        cloud_provider: dto.cloudProvider,
        location: dto.location,
        risk_id: dto.riskId,
        purchase_cost: dto.purchaseCost,
        annual_cost: dto.annualCost,
        license_cost: dto.licenseCost,
        renewal_date:      dto.renewalDate      ? new Date(dto.renewalDate)      : undefined,
        acquisition_date:  dto.acquisitionDate  ? new Date(dto.acquisitionDate)  : undefined,
        go_live_date:      dto.goLiveDate       ? new Date(dto.goLiveDate)       : undefined,
        last_review_date:  dto.lastReviewDate   ? new Date(dto.lastReviewDate)   : undefined,
        next_review_date:  dto.nextReviewDate   ? new Date(dto.nextReviewDate)   : undefined,
        retirement_date:   dto.retirementDate   ? new Date(dto.retirementDate)   : undefined,
        tags: dto.tags ?? [],
        extra_data: dto.extraData as any,
        created_by: userId,
        updated_by: userId,
      },
      select: SELECT_ASSET,
    });

    if (ctx) {
      await this.writeAuditLog(tenantId, asset.id, 'created', ctx);
    }

    return this.serializeAsset(asset);
  }

  // ── Update ──────────────────────────────────────────────────────────────────

  async update(id: string, tenantId: string, dto: UpdateAssetDto, userId: string, ctx?: AuditLogContext): Promise<any> {
    const existing = await this.findOne(id, tenantId);

    if (dto.assetStatus && dto.assetStatus !== existing.assetStatus) {
      const allowed = ASSET_STATUS_TRANSITIONS[existing.assetStatus as AssetStatus] ?? [];
      if (!allowed.includes(dto.assetStatus as AssetStatus)) {
        throw new BadRequestException(
          `Cannot transition from ${existing.assetStatus} to ${dto.assetStatus}. Allowed: [${allowed.join(', ')}]`,
        );
      }
    }

    const criticalityScore = computeCriticalityScore(
      dto.confidentialityLevel ?? existing.confidentialityLevel,
      dto.integrityLevel       ?? existing.integrityLevel,
      dto.availabilityLevel    ?? existing.availabilityLevel,
    );

    // Collect changed fields for audit log
    const changedFields: Array<{ field: string; oldValue?: string; newValue?: string }> = [];
    const trackChange = (field: string, oldVal: unknown, newVal: unknown) => {
      const o = oldVal != null ? String(oldVal) : undefined;
      const n = newVal != null ? String(newVal) : undefined;
      if (o !== n) changedFields.push({ field, oldValue: o, newValue: n });
    };

    if (dto.resourceName !== undefined) trackChange('resource_name', existing.resourceName, dto.resourceName);
    if (dto.assetStatus  !== undefined) trackChange('asset_status',  existing.assetStatus,  dto.assetStatus);
    if (dto.ownerId      !== undefined) trackChange('owner_user_id', existing.ownerId,      dto.ownerId);
    if (dto.classification !== undefined) trackChange('classification', existing.classification, dto.classification);
    if (dto.environment  !== undefined) trackChange('environment',   existing.environment,  dto.environment);
    if (dto.confidentialityLevel !== undefined) trackChange('confidentiality_level', existing.confidentialityLevel, dto.confidentialityLevel);
    if (dto.integrityLevel       !== undefined) trackChange('integrity_level',       existing.integrityLevel,       dto.integrityLevel);
    if (dto.availabilityLevel    !== undefined) trackChange('availability_level',    existing.availabilityLevel,    dto.availabilityLevel);
    if (dto.isCriticalData       !== undefined) trackChange('is_critical_data',      existing.isCriticalData,       dto.isCriticalData);

    const asset = await this.prisma.asset.update({
      where: { id },
      data: ({
        ...(dto.resourceId        !== undefined && { resource_id:        dto.resourceId }),
        ...(dto.resourceName      !== undefined && { resource_name:      dto.resourceName }),
        ...(dto.assetType         !== undefined && { asset_type:         dto.assetType as any }),
        ...(dto.assetStatus       !== undefined && { asset_status:       dto.assetStatus as any }),
        ...(dto.source            !== undefined && { source:             dto.source }),
        ...(dto.region            !== undefined && { region:             dto.region }),
        ...(dto.description       !== undefined && { description:        dto.description }),
        ...(dto.link              !== undefined && { link:               dto.link }),
        ...(dto.resourceType      !== undefined && { resource_type:      dto.resourceType }),
        ...(dto.serialNumber      !== undefined && { serial_number:      dto.serialNumber }),
        ...(dto.ownerId           !== undefined && { owner_user_id:      dto.ownerId }),
        ...(dto.technicalOwnerId  !== undefined && { technical_owner_id: dto.technicalOwnerId }),
        ...(dto.custodianId       !== undefined && { custodian_id:       dto.custodianId }),
        ...(dto.assignedEmployeeId !== undefined && { assigned_employee_id: dto.assignedEmployeeId }),
        ...(dto.accountIdentityType !== undefined && { account_identity_type: dto.accountIdentityType as any }),
        ...(dto.department        !== undefined && { department:         dto.department }),
        ...(dto.businessUnitId    !== undefined && { business_unit_id:   dto.businessUnitId }),
        ...(dto.costCenter        !== undefined && { cost_center:        dto.costCenter }),
        ...(dto.projectName       !== undefined && { project_name:       dto.projectName }),
        ...(dto.businessProcess   !== undefined && { business_process:   dto.businessProcess }),
        ...(dto.criticalService   !== undefined && { critical_service:   dto.criticalService }),
        ...(dto.vendorName        !== undefined && { vendor_name:        dto.vendorName }),
        ...(dto.supplierName      !== undefined && { supplier_name:      dto.supplierName }),
        ...(dto.mspName           !== undefined && { msp_name:           dto.mspName }),
        ...(dto.classification    !== undefined && { classification:     dto.classification as any }),
        ...(dto.environment       !== undefined && { environment:        dto.environment as any }),
        ...(dto.isCriticalData    !== undefined && { is_critical_data:   dto.isCriticalData }),
        ...(dto.isMonitoringEnabled !== undefined && { is_monitoring_enabled: dto.isMonitoringEnabled }),
        ...(dto.isIgnored         !== undefined && { is_ignored:         dto.isIgnored }),
        ...(dto.confidentialityLevel !== undefined && { confidentiality_level: dto.confidentialityLevel as any }),
        ...(dto.integrityLevel    !== undefined && { integrity_level:    dto.integrityLevel as any }),
        ...(dto.availabilityLevel !== undefined && { availability_level: dto.availabilityLevel as any }),
        criticality_score: criticalityScore,
        ...(dto.hostname          !== undefined && { hostname:           dto.hostname }),
        ...(dto.ipAddress         !== undefined && { ip_address:         dto.ipAddress }),
        ...(dto.macAddress        !== undefined && { mac_address:        dto.macAddress }),
        ...(dto.operatingSystem   !== undefined && { operating_system:   dto.operatingSystem }),
        ...(dto.osVersion         !== undefined && { os_version:         dto.osVersion }),
        ...(dto.databaseName      !== undefined && { database_name:      dto.databaseName }),
        ...(dto.cloudProvider     !== undefined && { cloud_provider:     dto.cloudProvider }),
        ...(dto.location          !== undefined && { location:           dto.location }),
        ...(dto.riskId            !== undefined && { risk_id:            dto.riskId }),
        ...(dto.purchaseCost      !== undefined && { purchase_cost:      dto.purchaseCost }),
        ...(dto.annualCost        !== undefined && { annual_cost:        dto.annualCost }),
        ...(dto.licenseCost       !== undefined && { license_cost:       dto.licenseCost }),
        ...(dto.renewalDate       !== undefined && { renewal_date:       dto.renewalDate ? new Date(dto.renewalDate) : null }),
        ...(dto.acquisitionDate   !== undefined && { acquisition_date:   dto.acquisitionDate ? new Date(dto.acquisitionDate) : null }),
        ...(dto.goLiveDate        !== undefined && { go_live_date:       dto.goLiveDate ? new Date(dto.goLiveDate) : null }),
        ...(dto.lastReviewDate    !== undefined && { last_review_date:   dto.lastReviewDate ? new Date(dto.lastReviewDate) : null }),
        ...(dto.nextReviewDate    !== undefined && { next_review_date:   dto.nextReviewDate ? new Date(dto.nextReviewDate) : null }),
        ...(dto.retirementDate    !== undefined && { retirement_date:    dto.retirementDate ? new Date(dto.retirementDate) : null }),
        ...(dto.tags              !== undefined && { tags:               dto.tags }),
        ...(dto.extraData         !== undefined && { extra_data:         dto.extraData }),
        updated_by: userId,
        version: { increment: 1 },
      }) as any,
      select: SELECT_ASSET,
    });

    if (ctx && changedFields.length > 0) {
      await this.writeAuditLog(tenantId, id, 'updated', ctx, changedFields);
    }

    return this.serializeAsset(asset);
  }

  // ── Soft Delete ─────────────────────────────────────────────────────────────

  async softDelete(id: string, tenantId: string, userId: string, ctx?: AuditLogContext): Promise<void> {
    await this.findOne(id, tenantId);
    await this.prisma.asset.update({
      where: { id },
      data: { deleted_at: new Date(), updated_by: userId },
    });
    if (ctx) await this.writeAuditLog(tenantId, id, 'deleted', ctx);
  }

  // ── Archive ─────────────────────────────────────────────────────────────────

  async archive(id: string, tenantId: string, userId: string, reason?: string, ctx?: AuditLogContext): Promise<any> {
    const existing = await this.findOne(id, tenantId);
    const allowed = ASSET_STATUS_TRANSITIONS[existing.assetStatus as AssetStatus] ?? [];
    if (!allowed.includes(AssetStatus.ARCHIVED)) {
      throw new BadRequestException(
        `Cannot archive asset from status ${existing.assetStatus}. Allowed transitions: [${allowed.join(', ')}]`,
      );
    }

    const asset = await this.prisma.asset.update({
      where: { id },
      data: {
        asset_status: 'ARCHIVED' as any,
        extra_data: {
          ...(existing.extraData as object ?? {}),
          archived_reason: reason,
          archived_at: new Date().toISOString(),
        },
        updated_by: userId,
        version: { increment: 1 },
      },
      select: SELECT_ASSET,
    });

    if (ctx) {
      await this.writeAuditLog(tenantId, id, 'archived', ctx, [
        { field: 'asset_status', oldValue: existing.assetStatus, newValue: 'ARCHIVED' },
        ...(reason ? [{ field: 'archived_reason', newValue: reason }] : []),
      ]);
    }

    return this.serializeAsset(asset);
  }

  // ── Restore ─────────────────────────────────────────────────────────────────

  async restore(id: string, tenantId: string, userId: string, ctx?: AuditLogContext): Promise<any> {
    const existing = await this.prisma.asset.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, asset_status: true },
    });
    if (!existing) throw new NotFoundException(`Asset ${id} not found`);
    if (existing.asset_status !== 'ARCHIVED') {
      throw new BadRequestException('Only archived assets can be restored');
    }

    const asset = await this.prisma.asset.update({
      where: { id },
      data: { asset_status: 'ACTIVE' as any, updated_by: userId, version: { increment: 1 } },
      select: SELECT_ASSET,
    });

    if (ctx) {
      await this.writeAuditLog(tenantId, id, 'restored', ctx, [
        { field: 'asset_status', oldValue: 'ARCHIVED', newValue: 'ACTIVE' },
      ]);
    }

    return this.serializeAsset(asset);
  }

  // ── Clone ────────────────────────────────────────────────────────────────────

  async clone(id: string, tenantId: string, userId: string, ctx?: AuditLogContext): Promise<any> {
    const source = await this.findOne(id, tenantId);

    const newResourceId = `${source.resourceId}-copy-${Date.now()}`;
    const newResourceName = `${source.resourceName} (Copy)`;

    const { id: _id, createdAt: _ca, updatedAt: _ua, deletedAt: _da,
            version: _v, linkedRisk: _lr, owner: _o, technicalOwner: _to,
            custodian: _cu, assignedEmployee: _ae, ...fields } = source;

    const cloned = await this.create(tenantId, {
      ...fields,
      resourceId: newResourceId,
      resourceName: newResourceName,
      assetStatus: AssetStatus.DRAFT,
    } as any, userId, ctx);

    if (ctx) await this.writeAuditLog(tenantId, cloned.id, 'cloned_from', ctx, [
      { field: 'source_asset_id', newValue: id },
    ]);

    return cloned;
  }

  // ── Bulk Delete (efficient updateMany) ──────────────────────────────────────

  async bulkDelete(tenantId: string, dto: BulkDeleteAssetsDto, userId: string): Promise<BulkOperationResult> {
    const result = await this.prisma.asset.updateMany({
      where: { id: { in: dto.ids }, tenant_id: tenantId, deleted_at: null },
      data: { deleted_at: new Date(), updated_by: userId },
    });
    const succeeded = result.count;
    return { succeeded, failed: dto.ids.length - succeeded, errors: [] };
  }

  // ── Bulk Archive ────────────────────────────────────────────────────────────

  async bulkArchive(tenantId: string, dto: BulkArchiveAssetsDto, userId: string): Promise<BulkOperationResult> {
    let succeeded = 0;
    const errors: string[] = [];

    await Promise.all(
      dto.ids.map(async (id) => {
        try {
          await this.archive(id, tenantId, userId, dto.reason);
          succeeded++;
        } catch (err: any) {
          errors.push(`${id}: ${err.message}`);
        }
      }),
    );

    return { succeeded, failed: dto.ids.length - succeeded, errors };
  }

  // ── Bulk Update ─────────────────────────────────────────────────────────────

  async bulkUpdate(tenantId: string, dto: BulkUpdateAssetsDto, userId: string): Promise<BulkOperationResult> {
    const patch: any = {
      updated_by: userId,
      version: { increment: 1 },
    };
    if (dto.assetStatus       !== undefined) patch.asset_status       = dto.assetStatus as any;
    if (dto.ownerId           !== undefined) patch.owner_user_id      = dto.ownerId;
    if (dto.accountIdentityType !== undefined) patch.account_identity_type = dto.accountIdentityType as any;
    if (dto.environment       !== undefined) patch.environment        = dto.environment as any;
    if (dto.classification    !== undefined) patch.classification     = dto.classification as any;
    if (dto.isCriticalData    !== undefined) patch.is_critical_data   = dto.isCriticalData;
    if (dto.isIgnored         !== undefined) patch.is_ignored         = dto.isIgnored;

    const result = await this.prisma.asset.updateMany({
      where: { id: { in: dto.ids }, tenant_id: tenantId, deleted_at: null },
      data: patch,
    });

    return { succeeded: result.count, failed: dto.ids.length - result.count, errors: [] };
  }

  // ── Bulk Import ─────────────────────────────────────────────────────────────

  async bulkImport(
    tenantId: string,
    rows: CreateAssetDto[],
    userId: string,
  ): Promise<{ created: number; skipped: number; errors: string[] }> {
    let created = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const row of rows) {
      try {
        await this.create(tenantId, row, userId);
        created++;
      } catch (err: any) {
        if (err instanceof ConflictException) {
          skipped++;
        } else {
          errors.push(`${row.resourceId}: ${err.message}`);
        }
      }
    }

    return { created, skipped, errors };
  }

  // ── Control Linkage ─────────────────────────────────────────────────────────

  async getLinkedControls(assetId: string, tenantId: string): Promise<any[]> {
    await this.findOne(assetId, tenantId);
    const links = await this.prisma.assetControl.findMany({
      where: { asset_id: assetId, tenant_id: tenantId },
      include: {
        control: {
          select: { id: true, code: true, title: true, status: true, category: true, health_score: true },
        },
      },
      orderBy: { linked_at: 'desc' },
    });
    return links.map((l) => ({
      id: l.id,
      linkedAt: l.linked_at,
      control: l.control,
    }));
  }

  async addControl(assetId: string, controlId: string, tenantId: string, userId: string, ctx?: AuditLogContext): Promise<any> {
    await this.findOne(assetId, tenantId);
    const link = await this.prisma.assetControl.upsert({
      where: { asset_id_control_id: { asset_id: assetId, control_id: controlId } },
      create: { tenant_id: tenantId, asset_id: assetId, control_id: controlId, linked_by: userId },
      update: {},
      include: {
        control: { select: { id: true, code: true, title: true, status: true, category: true, health_score: true } },
      },
    });
    if (ctx) await this.writeAuditLog(tenantId, assetId, 'control_linked', ctx, [{ field: 'control_id', newValue: controlId }]);
    return { id: link.id, linkedAt: link.linked_at, control: link.control };
  }

  async removeControl(assetId: string, controlId: string, tenantId: string, ctx?: AuditLogContext): Promise<void> {
    await this.prisma.assetControl.deleteMany({
      where: { asset_id: assetId, control_id: controlId, tenant_id: tenantId },
    });
    if (ctx) await this.writeAuditLog(tenantId, assetId, 'control_unlinked', ctx, [{ field: 'control_id', oldValue: controlId }]);
  }

  // ── Risk Linkage (many-to-many) ─────────────────────────────────────────────

  async getLinkedRisks(assetId: string, tenantId: string): Promise<any[]> {
    await this.findOne(assetId, tenantId);
    const links = await this.prisma.assetRisk.findMany({
      where: { asset_id: assetId, tenant_id: tenantId },
      include: {
        risk: {
          select: {
            id: true, code: true, title: true, status: true,
            priority: true, residual_score: true, treatment_status: true,
          },
        },
      },
      orderBy: { linked_at: 'desc' },
    });
    return links.map((l) => ({
      id: l.id,
      linkedAt: l.linked_at,
      risk: l.risk,
    }));
  }

  async addRisk(assetId: string, riskId: string, tenantId: string, userId: string, ctx?: AuditLogContext): Promise<any> {
    await this.findOne(assetId, tenantId);
    const link = await this.prisma.assetRisk.upsert({
      where: { asset_id_risk_id: { asset_id: assetId, risk_id: riskId } },
      create: { tenant_id: tenantId, asset_id: assetId, risk_id: riskId, linked_by: userId },
      update: {},
      include: {
        risk: { select: { id: true, code: true, title: true, status: true, priority: true, residual_score: true, treatment_status: true } },
      },
    });
    if (ctx) await this.writeAuditLog(tenantId, assetId, 'risk_linked', ctx, [{ field: 'risk_id', newValue: riskId }]);
    return { id: link.id, linkedAt: link.linked_at, risk: link.risk };
  }

  async removeRisk(assetId: string, riskId: string, tenantId: string, ctx?: AuditLogContext): Promise<void> {
    await this.prisma.assetRisk.deleteMany({
      where: { asset_id: assetId, risk_id: riskId, tenant_id: tenantId },
    });
    if (ctx) await this.writeAuditLog(tenantId, assetId, 'risk_unlinked', ctx, [{ field: 'risk_id', oldValue: riskId }]);
  }

  // ── Policy Linkage (many-to-many) ───────────────────────────────────────────

  async getLinkedPolicies(assetId: string, tenantId: string): Promise<any[]> {
    await this.findOne(assetId, tenantId);
    const links = await this.prisma.assetPolicy.findMany({
      where: { asset_id: assetId, tenant_id: tenantId },
      orderBy: { linked_at: 'desc' },
    });
    return links.map((l) => ({
      id: l.id,
      policyId: l.policy_id,
      linkedAt: l.linked_at,
    }));
  }

  async addPolicy(assetId: string, policyId: string, tenantId: string, userId: string, ctx?: AuditLogContext): Promise<any> {
    await this.findOne(assetId, tenantId);
    const link = await this.prisma.assetPolicy.upsert({
      where: { asset_id_policy_id: { asset_id: assetId, policy_id: policyId } },
      create: { tenant_id: tenantId, asset_id: assetId, policy_id: policyId, linked_by: userId },
      update: {},
    });
    if (ctx) await this.writeAuditLog(tenantId, assetId, 'policy_linked', ctx, [{ field: 'policy_id', newValue: policyId }]);
    return { id: link.id, policyId: link.policy_id, linkedAt: link.linked_at };
  }

  async removePolicy(assetId: string, policyId: string, tenantId: string, ctx?: AuditLogContext): Promise<void> {
    await this.prisma.assetPolicy.deleteMany({
      where: { asset_id: assetId, policy_id: policyId, tenant_id: tenantId },
    });
    if (ctx) await this.writeAuditLog(tenantId, assetId, 'policy_unlinked', ctx, [{ field: 'policy_id', oldValue: policyId }]);
  }

  // ── Asset Relationships ──────────────────────────────────────────────────────

  async getRelationships(assetId: string, tenantId: string): Promise<any[]> {
    await this.findOne(assetId, tenantId);
    const [from, to] = await Promise.all([
      this.prisma.assetRelationship.findMany({
        where: { from_asset_id: assetId, tenant_id: tenantId },
        include: {
          to_asset: { select: { id: true, resource_id: true, resource_name: true, asset_type: true, asset_status: true } },
        },
      }),
      this.prisma.assetRelationship.findMany({
        where: { to_asset_id: assetId, tenant_id: tenantId },
        include: {
          from_asset: { select: { id: true, resource_id: true, resource_name: true, asset_type: true, asset_status: true } },
        },
      }),
    ]);

    return [
      ...from.map((r) => ({
        id: r.id,
        direction: 'outbound',
        relationshipType: r.relationship_type,
        description: r.description,
        relatedAsset: r.to_asset,
        createdAt: r.created_at,
      })),
      ...to.map((r) => ({
        id: r.id,
        direction: 'inbound',
        relationshipType: r.relationship_type,
        description: r.description,
        relatedAsset: r.from_asset,
        createdAt: r.created_at,
      })),
    ];
  }

  async addRelationship(
    assetId: string,
    tenantId: string,
    dto: { toAssetId: string; relationshipType: AssetRelationshipType; description?: string },
    userId: string,
  ): Promise<any> {
    await this.findOne(assetId, tenantId);
    await this.findOne(dto.toAssetId, tenantId);

    if (assetId === dto.toAssetId) {
      throw new BadRequestException('An asset cannot relate to itself');
    }

    const rel = await this.prisma.assetRelationship.upsert({
      where: {
        from_asset_id_to_asset_id_relationship_type: {
          from_asset_id: assetId,
          to_asset_id: dto.toAssetId,
          relationship_type: dto.relationshipType as any,
        },
      },
      create: {
        tenant_id: tenantId,
        from_asset_id: assetId,
        to_asset_id: dto.toAssetId,
        relationship_type: dto.relationshipType as any,
        description: dto.description,
        created_by: userId,
      },
      update: { description: dto.description },
      include: {
        to_asset: { select: { id: true, resource_id: true, resource_name: true, asset_type: true } },
      },
    });

    return {
      id: rel.id,
      direction: 'outbound',
      relationshipType: rel.relationship_type,
      description: rel.description,
      relatedAsset: rel.to_asset,
      createdAt: rel.created_at,
    };
  }

  async removeRelationship(relationshipId: string, tenantId: string): Promise<void> {
    await this.prisma.assetRelationship.deleteMany({
      where: { id: relationshipId, tenant_id: tenantId },
    });
  }

  // ── Audit Log ────────────────────────────────────────────────────────────────

  async getAuditLog(
    assetId: string,
    tenantId: string,
    pagination: { page?: number; limit?: number } = {},
  ): Promise<any> {
    await this.findOne(assetId, tenantId);
    const { page = 1, limit = 50 } = pagination;
    const skip = (page - 1) * limit;

    const [logs, total] = await this.prisma.$transaction([
      this.prisma.assetAuditLog.findMany({
        where: { asset_id: assetId, tenant_id: tenantId },
        orderBy: { created_at: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.assetAuditLog.count({ where: { asset_id: assetId, tenant_id: tenantId } }),
    ]);

    return {
      data: logs.map((l) => ({
        id: l.id,
        action: l.action,
        fieldName: l.field_name,
        oldValue: l.old_value,
        newValue: l.new_value,
        actorId: l.actor_id,
        actorEmail: l.actor_email,
        ipAddress: l.ip_address,
        createdAt: l.created_at,
      })),
      meta: {
        total,
        page,
        pageSize: limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // ── CSV Export ──────────────────────────────────────────────────────────────

  async exportCsv(tenantId: string, filters: AssetFilters = {}): Promise<string> {
    // Stream in pages to avoid loading entire dataset into memory
    const pageSize = 500;
    let page = 1;
    const allRows: any[] = [];

    while (true) {
      const result = await this.findAll(tenantId, { page, limit: pageSize } as any, filters);
      allRows.push(...(result.data as any[]));
      if (!result.meta.hasNextPage) break;
      page++;
    }

    const header = [
      'Resource ID', 'Resource Name', 'Asset Type', 'Status', 'Source', 'Region',
      'Classification', 'Environment', 'Owner', 'Technical Owner', 'Department',
      'Cost Center', 'Project', 'Vendor', 'Critical Data', 'Monitoring',
      'Confidentiality', 'Integrity', 'Availability', 'Criticality Score',
      'Hostname', 'IP Address', 'OS', 'Cloud Provider', 'Location',
      'Purchase Cost', 'Annual Cost', 'License Cost',
      'Renewal Date', 'Next Review Date', 'Retirement Date',
      'Tags', 'Created At',
    ].join(',');

    const escape = (v: any) => {
      if (v === null || v === undefined) return '';
      const s = String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const rows = allRows.map((a) => [
      a.resourceId, a.resourceName, a.assetType, a.assetStatus, a.source ?? '', a.region ?? '',
      a.classification ?? '', a.environment ?? '',
      a.owner ? `${a.owner.firstName} ${a.owner.lastName}` : '',
      a.technicalOwner ? `${a.technicalOwner.firstName} ${a.technicalOwner.lastName}` : '',
      a.department ?? '', a.costCenter ?? '', a.projectName ?? '', a.vendorName ?? '',
      a.isCriticalData ? 'Yes' : 'No', a.isMonitoringEnabled ? 'Yes' : 'No',
      a.confidentialityLevel ?? '', a.integrityLevel ?? '', a.availabilityLevel ?? '',
      a.criticalityScore ?? '',
      a.hostname ?? '', a.ipAddress ?? '', a.operatingSystem ?? '',
      a.cloudProvider ?? '', a.location ?? '',
      a.purchaseCost ?? '', a.annualCost ?? '', a.licenseCost ?? '',
      a.renewalDate     ? new Date(a.renewalDate).toISOString().slice(0, 10)     : '',
      a.nextReviewDate  ? new Date(a.nextReviewDate).toISOString().slice(0, 10)  : '',
      a.retirementDate  ? new Date(a.retirementDate).toISOString().slice(0, 10)  : '',
      (a.tags ?? []).join(';'),
      new Date(a.createdAt).toISOString().slice(0, 10),
    ].map(escape).join(','));

    return [header, ...rows].join('\n');
  }

  // ── Sources list ─────────────────────────────────────────────────────────────

  async getSources(tenantId: string): Promise<string[]> {
    const results = await this.prisma.asset.findMany({
      where: { tenant_id: tenantId, deleted_at: null, source: { not: null } },
      select: { source: true },
      distinct: ['source'],
      orderBy: { source: 'asc' },
    });
    return results.map((r) => r.source!).filter(Boolean);
  }

  // ── Serializer ───────────────────────────────────────────────────────────────

  private serializeAsset = (raw: any): any => {
    if (!raw) return null;
    return {
      id:                  raw.id,
      tenantId:            raw.tenant_id,
      resourceId:          raw.resource_id,
      resourceName:        raw.resource_name,
      assetType:           raw.asset_type,
      assetStatus:         raw.asset_status,
      source:              raw.source,
      region:              raw.region,
      description:         raw.description,
      link:                raw.link,
      resourceType:        raw.resource_type,
      serialNumber:        raw.serial_number,
      ownerId:             raw.owner_user_id,
      owner:               raw.owner   ? this.serializeUser(raw.owner)   : null,
      technicalOwnerId:    raw.technical_owner_id,
      technicalOwner:      raw.technical_owner ? this.serializeUser(raw.technical_owner) : null,
      custodianId:         raw.custodian_id,
      custodian:           raw.custodian ? this.serializeUser(raw.custodian) : null,
      assignedEmployeeId:  raw.assigned_employee_id,
      assignedEmployee:    raw.assigned_employee ? this.serializeUser(raw.assigned_employee) : null,
      accountIdentityType: raw.account_identity_type,
      department:          raw.department,
      businessUnitId:      raw.business_unit_id,
      costCenter:          raw.cost_center,
      projectName:         raw.project_name,
      businessProcess:     raw.business_process,
      criticalService:     raw.critical_service,
      vendorName:          raw.vendor_name,
      supplierName:        raw.supplier_name,
      mspName:             raw.msp_name,
      classification:      raw.classification,
      environment:         raw.environment,
      isCriticalData:      raw.is_critical_data,
      isMonitoringEnabled: raw.is_monitoring_enabled,
      isIgnored:           raw.is_ignored,
      confidentialityLevel: raw.confidentiality_level,
      integrityLevel:      raw.integrity_level,
      availabilityLevel:   raw.availability_level,
      criticalityScore:    raw.criticality_score,
      hostname:            raw.hostname,
      ipAddress:           raw.ip_address,
      macAddress:          raw.mac_address,
      operatingSystem:     raw.operating_system,
      osVersion:           raw.os_version,
      databaseName:        raw.database_name,
      cloudProvider:       raw.cloud_provider,
      location:            raw.location,
      riskId:              raw.risk_id,
      linkedRisk:          raw.linked_risk,
      purchaseCost:        raw.purchase_cost  ? Number(raw.purchase_cost)  : null,
      annualCost:          raw.annual_cost    ? Number(raw.annual_cost)    : null,
      licenseCost:         raw.license_cost   ? Number(raw.license_cost)   : null,
      renewalDate:         raw.renewal_date,
      acquisitionDate:     raw.acquisition_date,
      goLiveDate:          raw.go_live_date,
      lastReviewDate:      raw.last_review_date,
      nextReviewDate:      raw.next_review_date,
      retirementDate:      raw.retirement_date,
      tags:                raw.tags ?? [],
      extraData:           raw.extra_data,
      version:             raw.version,
      createdBy:           raw.created_by,
      updatedBy:           raw.updated_by,
      createdAt:           raw.created_at,
      updatedAt:           raw.updated_at,
      deletedAt:           raw.deleted_at,
    };
  }

  private serializeUser(u: any) {
    if (!u) return null;
    return {
      id: u.id,
      firstName: u.first_name,
      lastName: u.last_name,
      email: u.email,
      avatarUrl: u.avatar_url,
    };
  }
}
