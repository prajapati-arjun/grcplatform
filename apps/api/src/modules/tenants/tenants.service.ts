import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';

@Injectable()
export class TenantsService {
  private readonly logger = new Logger(TenantsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Serialize a raw Prisma Tenant row into the shape the web UI expects
   * (camelCase + derived `plan` / `isActive` convenience fields).
   *
   * The persistence model stores tenant-scoped config in the `settings`
   * JSON blob because the original schema only had `status` on the top
   * level. The Administration → Tenants table renders `plan` and
   * `isActive` columns directly, so we project them out here instead of
   * making each consumer re-derive them.
   */
  private serializeTenant(t: any) {
    const settings = (t?.settings ?? {}) as Record<string, any>;
    const plan: string = String(settings.plan ?? 'starter').toLowerCase();
    const normalizedPlan =
      plan === 'enterprise' || plan === 'professional' ? plan : 'starter';
    return {
      id: t.id,
      name: t.name,
      slug: t.slug,
      domain: t.domain ?? null,
      status: t.status,
      isActive: t.status === 'ACTIVE',
      plan: normalizedPlan,
      logoUrl: t.logo_url ?? null,
      settings,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
      userCount: t?._count?.user_tenants ?? 0,
      controlCount: t?._count?.controls ?? 0,
      _count: t?._count ?? { user_tenants: 0, controls: 0 },
    };
  }

  async findAll(query: PaginationQueryDto): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20, orderBy, search } = query;

    // Tenant has no `deleted_at` column. `status` carries the lifecycle
    // state; we surface everything and let callers filter on it.
    const where: any = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { slug: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const [rawData, total] = await Promise.all([
      (this.prisma as any).tenant.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          name: true,
          slug: true,
          domain: true,
          status: true,
          logo_url: true,
          settings: true,
          created_at: true,
          updated_at: true,
          _count: {
            select: {
              user_tenants: true,
              controls: true,
            },
          },
        },
      }),
      (this.prisma as any).tenant.count({ where }),
    ]);

    const data = rawData.map((t: any) => this.serializeTenant(t));
    return PaginatedResponseDto.of(data, total, query);
  }

  async findOne(id: string): Promise<any> {
    const tenant = await (this.prisma as any).tenant.findFirst({
      where: { id },
      include: {
        _count: {
          select: {
            user_tenants: true,
            controls: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant ${id} not found`);
    }

    return this.serializeTenant(tenant);
  }

  /**
   * Load the tenant for the currently-authenticated caller. Backing
   * store for the Settings page which shouldn't need to know the
   * tenant UUID.
   */
  async getCurrent(tenantId: string): Promise<any> {
    return this.findOne(tenantId);
  }

  /**
   * List tenants a specific user is a member of. Tenant-scoped admins
   * (GRC_ADMIN / TENANT_ADMIN / COMPLIANCE_MANAGER) can see every
   * tenant they have a UserTenant row for but nothing else, which
   * keeps `/v1/tenants` useful for their Administration grid without
   * requiring SUPER_ADMIN.
   */
  async findAllForUser(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20, orderBy, search } = query;

    const memberships: { tenant_id: string }[] =
      await this.prisma.userTenant.findMany({
        where: { user_id: userId },
        select: { tenant_id: true },
      });
    const tenantIds = memberships.map((m) => m.tenant_id);
    if (tenantIds.length === 0) {
      return PaginatedResponseDto.of([], 0, query);
    }

    const where: any = {
      id: { in: tenantIds },
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { slug: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rawData, total] = await Promise.all([
      (this.prisma as any).tenant.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          name: true,
          slug: true,
          domain: true,
          status: true,
          logo_url: true,
          settings: true,
          created_at: true,
          updated_at: true,
          _count: {
            select: {
              user_tenants: true,
              controls: true,
            },
          },
        },
      }),
      (this.prisma as any).tenant.count({ where }),
    ]);

    const data = rawData.map((t: any) => this.serializeTenant(t));
    return PaginatedResponseDto.of(data, total, query);
  }

  async create(dto: CreateTenantDto): Promise<any> {
    const existing = await (this.prisma as any).tenant.findFirst({
      where: { slug: dto.slug },
    });

    if (existing) {
      throw new ConflictException(`A tenant with slug "${dto.slug}" already exists`);
    }

    const tenant = await (this.prisma as any).tenant.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        domain: (dto as any).domain ?? (dto as any).website ?? null,
        logo_url: dto.logoUrl ?? null,
        settings: dto.settings ?? {},
        status: 'ACTIVE',
      },
    });

    this.logger.log(`Tenant created: ${tenant.id} (${tenant.slug})`);
    return tenant;
  }

  async update(id: string, dto: UpdateTenantDto): Promise<any> {
    await this.findOne(id);

    if (dto.slug) {
      const existing = await (this.prisma as any).tenant.findFirst({
        where: { slug: dto.slug, id: { not: id } },
      });
      if (existing) {
        throw new ConflictException(`Slug "${dto.slug}" is already taken`);
      }
    }

    const data: Record<string, unknown> = {};
    if (dto.name) data.name = dto.name;
    if (dto.slug) data.slug = dto.slug;
    if (dto.logoUrl !== undefined) data.logo_url = dto.logoUrl;
    if ((dto as any).domain !== undefined) data.domain = (dto as any).domain;
    if ((dto as any).website !== undefined) data.domain = (dto as any).website;
    if (dto.isActive !== undefined) {
      data.status = dto.isActive ? 'ACTIVE' : 'SUSPENDED';
    }
    if (dto.settings) data.settings = dto.settings;

    const updated = await (this.prisma as any).tenant.update({
      where: { id },
      data,
      include: {
        _count: {
          select: {
            user_tenants: true,
            controls: true,
          },
        },
      },
    });
    return this.serializeTenant(updated);
  }

  async softDelete(id: string, requestingUserId: string): Promise<void> {
    // Tenant has no soft-delete column — flip its status to
    // SUSPENDED so it stops showing up in active-tenant views without
    // losing the row.
    await this.findOne(id);
    await (this.prisma as any).tenant.update({
      where: { id },
      data: { status: 'SUSPENDED' },
    });
    this.logger.warn(`Tenant ${id} suspended by user ${requestingUserId}`);
  }
}
