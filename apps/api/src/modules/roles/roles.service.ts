/**
 * Enterprise Role & Permission Management Service
 *
 * Manages the full lifecycle of roles within a tenant:
 *   - CRUD for tenant-scoped custom roles (system roles are read-only)
 *   - Permission inheritance via parent role chain
 *   - Role cloning and templating
 *   - Separation of Duties (SoD) rule management and violation detection
 *   - Role change logging (immutable audit trail)
 *   - Role assignment to users with conflict detection
 *   - Dashboard KPIs for the administration view
 *
 * Architectural notes:
 *   - System rows (`is_system = true`, `tenant_id = null`) are never mutated
 *   - Write paths check `is_system` and `tenant_id` for ownership before proceeding
 *   - Permission keys are validated against the catalogue; invalid keys are dropped
 *   - Effective permissions = own permissions ∪ all ancestor inherited permissions
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import {
  CreateSodRuleDto,
  UpdateSodRuleDto,
  ResolveSodViolationDto,
  AssignRoleToUserDto,
  BulkAssignRoleDto,
  RoleListQueryDto,
} from './dto/sod-rule.dto';
import {
  PERMISSIONS,
  SYSTEM_ROLE_PERMISSIONS,
  filterValidPermissions,
} from './permissions-catalog';

// ── Output Shapes ──────────────────────────────────────────────────────────────

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  displayName: string | null;
  description: string | null;
  category: string | null;
  roleType: string;
  status: string;
  isSystem: boolean;
  tenantId: string | null;
  permissions: string[];
  effectivePermissions: string[];
  tags: string[];
  version: number;
  parentId: string | null;
  parentName: string | null;
  businessUnitId: string | null;
  departmentId: string | null;
  ownerId: string | null;
  userCount: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  archivedAt: string | null;
}

export interface RoleDashboardStats {
  total: number;
  system: number;
  custom: number;
  active: number;
  draft: number;
  archived: number;
  totalSeats: number;
  privilegedSeats: number;
  pendingApprovals: number;
  sodViolations: number;
  expiringDelegations: number;
  recentChanges: number;
}

export interface SodRuleDetail {
  id: string;
  name: string;
  description: string | null;
  roleAId: string | null;
  roleAName: string | null;
  roleBId: string | null;
  roleBName: string | null;
  permA: string | null;
  permB: string | null;
  ruleType: string;
  severity: string;
  isActive: boolean;
  violationCount: number;
  createdAt: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function toRoleSummary(
  r: {
    id: string;
    code: string;
    name: string;
    is_system: boolean;
    tenant_id: string | null;
    permissions: unknown;
    created_at: Date;
    updated_at?: Date | null;
    _count?: { user_tenants: number };
    // New fields added in schema v2 — may be absent on old DB rows
    [key: string]: unknown;
  },
  effectivePermissions?: string[],
): RoleSummary {
  const perms = Array.isArray(r.permissions)
    ? (r.permissions as unknown[]).filter((v): v is string => typeof v === 'string')
    : [];
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    displayName: (r.display_name as string | null) ?? null,
    description: (r.description as string | null) ?? null,
    category: (r.category as string | null) ?? null,
    roleType: ((r.role_type as string | null) ?? (r.is_system ? 'SYSTEM' : 'CUSTOM')) as RoleSummary['roleType'],
    status: ((r.status as string | null) ?? 'ACTIVE') as RoleSummary['status'],
    isSystem: r.is_system,
    tenantId: r.tenant_id,
    permissions: perms,
    effectivePermissions: effectivePermissions ?? perms,
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
    version: (r.version as number | null) ?? 1,
    parentId: (r.parent_id as string | null) ?? null,
    parentName: (r.parent as { name?: string } | null)?.name ?? null,
    businessUnitId: (r.business_unit_id as string | null) ?? null,
    departmentId: (r.department_id as string | null) ?? null,
    ownerId: (r.owner_id as string | null) ?? null,
    userCount: r._count?.user_tenants ?? 0,
    createdAt: r.created_at.toISOString(),
    updatedAt: (r.updated_at ?? r.created_at).toISOString(),
    publishedAt: (r.published_at as Date | null)?.toISOString() ?? null,
    archivedAt: (r.archived_at as Date | null)?.toISOString() ?? null,
  };
}

const ROLE_INCLUDE = {
  _count: {
    select: { user_tenants: true },
  },
};

@Injectable()
export class RolesService {
  private readonly logger = new Logger(RolesService.name);

  constructor(private readonly prisma: PrismaService) {}

  // Escape hatch for Prisma models added in schema v2 that may not yet be in
  // the generated client (if `prisma generate` hasn't been run after migration).
  private get db() {
    return this.prisma as unknown as Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>>;
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // PERMISSIONS CATALOGUE
  // ══════════════════════════════════════════════════════════════════════════════

  getPermissionsCatalogue() {
    return PERMISSIONS;
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // DASHBOARD KPIs
  // ══════════════════════════════════════════════════════════════════════════════

  async getDashboardStats(tenantId: string): Promise<RoleDashboardStats> {
    const safe = <T>(p: Promise<T> | undefined, fallback: T): Promise<T> =>
      (p ?? Promise.resolve(fallback)).catch(() => fallback);

    const [allRoles, pendingApprovals, sodViolations, expiringDelegations, recentChanges] =
      await Promise.all([
        this.prisma.role.findMany({
          where: { OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
          include: {
            _count: { select: { user_tenants: { where: { tenant_id: tenantId } } } },
          },
        }),
        safe(this.prisma.approvalRequest.count({ where: { tenant_id: tenantId, status: 'PENDING' } }), 0),
        safe(this.db.sodViolation?.count({ where: { tenant_id: tenantId, status: 'OPEN' } }) as Promise<number> | undefined, 0),
        safe(this.prisma.delegation.count({
          where: { tenant_id: tenantId, is_active: true, ends_at: { lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } },
        }), 0),
        safe(this.db.roleChangeLog?.count({
          where: { tenant_id: tenantId, created_at: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        }) as Promise<number> | undefined, 0),
      ]);

    const system = allRoles.filter((r) => r.is_system).length;
    const custom = allRoles.length - system;
    const active = allRoles.filter((r) => (r as unknown as Record<string, unknown>).status === 'ACTIVE').length;
    const draft = allRoles.filter((r) => (r as unknown as Record<string, unknown>).status === 'DRAFT').length;
    const archived = allRoles.filter((r) => (r as unknown as Record<string, unknown>).status === 'ARCHIVED').length;

    const totalSeats = allRoles.reduce((s, r) => s + (r._count?.user_tenants ?? 0), 0);

    // Privileged = roles with admin.* or critical-risk permissions
    const privilegedRoles = allRoles.filter((r) => {
      const perms = Array.isArray(r.permissions) ? (r.permissions as string[]) : [];
      return perms.some(
        (p) => p.startsWith('admin.') || p.includes('approve') || p.includes('delete'),
      );
    });
    const privilegedSeats = privilegedRoles.reduce(
      (s, r) => s + (r._count?.user_tenants ?? 0),
      0,
    );

    return {
      total: allRoles.length,
      system,
      custom,
      active,
      draft,
      archived,
      totalSeats,
      privilegedSeats,
      pendingApprovals,
      sodViolations,
      expiringDelegations,
      recentChanges,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // READ — ROLE LISTING & DETAIL
  // ══════════════════════════════════════════════════════════════════════════════

  async findAll(tenantId: string, query: RoleListQueryDto = {}): Promise<RoleSummary[]> {
    const {
      search,
      status,
      roleType,
      category,
      businessUnitId,
      departmentId,
      ownerId,
      includeSystem = true,
      page = 1,
      limit = 100,
    } = query;

    const where: Record<string, unknown> = {
      OR: includeSystem
        ? [{ tenant_id: null }, { tenant_id: tenantId }]
        : [{ tenant_id: tenantId }],
    };

    if (search) {
      (where as { AND?: unknown[] }).AND = [
        {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { code: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
          ],
        },
      ];
    }
    if (status) (where as Record<string, unknown>).status = status;
    if (roleType) (where as Record<string, unknown>).role_type = roleType;
    if (category) (where as Record<string, unknown>).category = category;
    if (businessUnitId) (where as Record<string, unknown>).business_unit_id = businessUnitId;
    if (departmentId) (where as Record<string, unknown>).department_id = departmentId;
    if (ownerId) (where as Record<string, unknown>).owner_id = ownerId;

    const rows = await this.prisma.role.findMany({
      where,
      orderBy: [{ is_system: 'desc' }, { name: 'asc' }],
      include: {
        ...ROLE_INCLUDE,
        _count: { select: { user_tenants: { where: { tenant_id: tenantId } } } },
      },
      skip: (page - 1) * limit,
      take: limit,
    });

    return Promise.all(
      rows.map(async (r) => {
        const effective = await this.resolveEffectivePermissions(r.id);
        return toRoleSummary(r, effective);
      }),
    );
  }

  async findOne(tenantId: string, id: string): Promise<RoleSummary> {
    const row = await this.prisma.role.findFirst({
      where: {
        id,
        OR: [{ tenant_id: null }, { tenant_id: tenantId }],
      },
      include: {
        ...ROLE_INCLUDE,
        _count: { select: { user_tenants: { where: { tenant_id: tenantId } } } },
      },
    });
    if (!row) throw new NotFoundException(`Role ${id} not found`);
    const effective = await this.resolveEffectivePermissions(id);
    return toRoleSummary(row, effective);
  }

  // ── Role Change History ──────────────────────────────────────────────────────

  async getChangeHistory(tenantId: string, roleId: string) {
    // Verify role belongs to tenant
    const role = await this.prisma.role.findFirst({
      where: { id: roleId, OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
      select: { id: true },
    });
    if (!role) throw new NotFoundException(`Role ${roleId} not found`);

    try {
      return await (this.db.roleChangeLog?.findMany({
        where: { role_id: roleId },
        orderBy: { created_at: 'desc' },
        take: 100,
      }) ?? Promise.resolve([]));
    } catch {
      return [];
    }
  }

  // ── Hierarchy tree ───────────────────────────────────────────────────────────

  async getRoleHierarchy(tenantId: string) {
    // Use minimal select (no new columns) so this works before or after migration.
    // role_type / parent_id / status are pulled out of the raw row and defaulted safely.
    const roles = await this.prisma.role.findMany({
      where: { OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
      select: {
        id: true,
        code: true,
        name: true,
        is_system: true,
        _count: { select: { user_tenants: { where: { tenant_id: tenantId } } } },
      },
      orderBy: { name: 'asc' },
    });

    return roles.map((r) => {
      const raw = r as unknown as Record<string, unknown>;
      return {
        id: r.id,
        code: r.code,
        name: r.name,
        roleType: (raw.role_type as string | null) ?? (r.is_system ? 'SYSTEM' : 'CUSTOM'),
        status: (raw.status as string | null) ?? 'ACTIVE',
        parentId: (raw.parent_id as string | null) ?? null,
        isSystem: r.is_system,
        userCount: (r as unknown as { _count?: { user_tenants?: number } })._count?.user_tenants ?? 0,
      };
    });
  }

  // ── Users assigned to a role ─────────────────────────────────────────────────

  async getRoleUsers(tenantId: string, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: { id: roleId, OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
      select: { id: true },
    });
    if (!role) throw new NotFoundException(`Role ${roleId} not found`);

    return this.prisma.userTenant.findMany({
      where: { tenant_id: tenantId, role_id: roleId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            first_name: true,
            last_name: true,
            status: true,
            last_login_at: true,
            avatar_url: true,
          },
        },
        business_unit: { select: { id: true, name: true } },
      },
    });
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // WRITE — ROLE LIFECYCLE
  // ══════════════════════════════════════════════════════════════════════════════

  async create(
    tenantId: string,
    dto: CreateRoleDto,
    actorId?: string,
    ipAddress?: string,
  ): Promise<RoleSummary> {
    // Collision check
    const collision = await this.prisma.role.findFirst({
      where: {
        code: dto.code,
        OR: [{ tenant_id: null }, { tenant_id: tenantId }],
      },
      select: { id: true, is_system: true },
    });
    if (collision) {
      throw new ConflictException(
        `Role code "${dto.code}" is already taken${collision.is_system ? ' (built-in)' : ''}.`,
      );
    }

    // If cloning, seed permissions from source role
    let clonedPerms: string[] = [];
    if (dto.cloneFromId) {
      const src = await this.prisma.role.findFirst({
        where: {
          id: dto.cloneFromId,
          OR: [{ tenant_id: null }, { tenant_id: tenantId }],
        },
        select: { permissions: true },
      });
      if (src) {
        clonedPerms = Array.isArray(src.permissions)
          ? (src.permissions as string[])
          : [];
      }
    }

    const cleanPerms = filterValidPermissions(
      dto.permissions?.length ? dto.permissions : clonedPerms,
    );

    const row = await this.prisma.role.create({
      data: {
        tenant_id: tenantId,
        code: dto.code,
        name: dto.name,
        description: dto.description ?? null,
        permissions: cleanPerms,
        is_system: false,
        // New schema v2 fields — cast so old Prisma client doesn't reject at compile time
        ...({
          display_name: dto.displayName ?? null,
          category: dto.category ?? null,
          role_type: 'CUSTOM',
          status: dto.status ?? 'ACTIVE',
          tags: dto.tags ?? [],
          parent_id: dto.parentId ?? null,
          business_unit_id: dto.businessUnitId ?? null,
          department_id: dto.departmentId ?? null,
          owner_id: dto.ownerId ?? null,
          created_by: actorId ?? null,
          updated_by: actorId ?? null,
        } as object),
      } as Parameters<typeof this.prisma.role.create>[0]['data'],
      include: {
        ...ROLE_INCLUDE,
        _count: { select: { user_tenants: { where: { tenant_id: tenantId } } } },
      },
    });

    await this.logChange(row.id, tenantId, 'CREATED', actorId, null, {
      code: row.code,
      name: row.name,
      permissions: cleanPerms,
      clonedFrom: dto.cloneFromId,
    }, undefined, ipAddress);

    this.logger.log(`Role created: tenant=${tenantId} id=${row.id} code=${row.code}`);
    const effective = await this.resolveEffectivePermissions(row.id);
    return toRoleSummary(row, effective);
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateRoleDto,
    actorId?: string,
    ipAddress?: string,
  ): Promise<RoleSummary> {
    const existing = await this.prisma.role.findFirst({
      where: { id, OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
    });
    if (!existing) throw new NotFoundException(`Role ${id} not found`);
    if (existing.is_system) {
      throw new ForbiddenException('Built-in system roles cannot be modified.');
    }
    if (existing.tenant_id !== tenantId) {
      throw new ForbiddenException('Role belongs to a different tenant.');
    }

    const existingRaw = existing as unknown as Record<string, unknown>;
    const before = {
      name: existing.name,
      description: existing.description,
      permissions: existing.permissions,
      status: existingRaw.status,
      tags: existingRaw.tags,
    };

    const data: Record<string, unknown> = { updated_by: actorId };
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.displayName !== undefined) data.display_name = dto.displayName;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.category !== undefined) data.category = dto.category;
    if (dto.tags !== undefined) data.tags = dto.tags;
    if (dto.parentId !== undefined) data.parent_id = dto.parentId;
    if (dto.businessUnitId !== undefined) data.business_unit_id = dto.businessUnitId;
    if (dto.departmentId !== undefined) data.department_id = dto.departmentId;
    if (dto.ownerId !== undefined) data.owner_id = dto.ownerId;
    if (dto.status !== undefined) {
      data.status = dto.status;
      if (dto.status === 'PUBLISHED') data.published_at = new Date();
      if (dto.status === 'ARCHIVED') data.archived_at = new Date();
    }
    if (dto.permissions !== undefined) {
      data.permissions = filterValidPermissions(dto.permissions);
    }
    data.version = { increment: 1 };

    const row = await this.prisma.role.update({
      where: { id },
      data: data as Parameters<typeof this.prisma.role.update>[0]['data'],
      include: {
        ...ROLE_INCLUDE,
        _count: { select: { user_tenants: { where: { tenant_id: tenantId } } } },
      },
    });
    const rowRaw = row as unknown as Record<string, unknown>;

    await this.logChange(id, tenantId, 'UPDATED', actorId, before, {
      name: row.name,
      description: row.description,
      permissions: row.permissions,
      status: rowRaw.status,
    }, undefined, ipAddress);

    const effective = await this.resolveEffectivePermissions(row.id);
    return toRoleSummary(row, effective);
  }

  async publish(tenantId: string, id: string, actorId?: string): Promise<RoleSummary> {
    return this.update(tenantId, id, { status: 'PUBLISHED' }, actorId);
  }

  async archive(tenantId: string, id: string, actorId?: string): Promise<RoleSummary> {
    return this.update(tenantId, id, { status: 'ARCHIVED' }, actorId);
  }

  async restore(tenantId: string, id: string, actorId?: string): Promise<RoleSummary> {
    return this.update(tenantId, id, { status: 'ACTIVE' }, actorId);
  }

  async remove(tenantId: string, id: string, actorId?: string): Promise<void> {
    const existing = await this.prisma.role.findFirst({
      where: { id, OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
      include: {
        _count: { select: { user_tenants: { where: { tenant_id: tenantId } } } },
      },
    });
    if (!existing) throw new NotFoundException(`Role ${id} not found`);
    if (existing.is_system) {
      throw new ForbiddenException('Built-in system roles cannot be deleted.');
    }
    if (existing.tenant_id !== tenantId) {
      throw new ForbiddenException('Role belongs to a different tenant.');
    }
    if (existing._count.user_tenants > 0) {
      throw new BadRequestException(
        `Role still has ${existing._count.user_tenants} user(s) assigned. Reassign them first.`,
      );
    }

    // Log before delete (cascade will remove change_logs too, so keep a copy)
    await this.logChange(id, tenantId, 'DELETED', actorId, {
      code: existing.code,
      name: existing.name,
    }, null);

    await this.prisma.role.delete({ where: { id } });
    this.logger.log(`Role deleted: tenant=${tenantId} id=${id}`);
  }

  // ── Cloning ──────────────────────────────────────────────────────────────────

  async clone(
    tenantId: string,
    sourceId: string,
    overrides: Partial<CreateRoleDto>,
    actorId?: string,
  ): Promise<RoleSummary> {
    const src = await this.prisma.role.findFirst({
      where: { id: sourceId, OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
    });
    if (!src) throw new NotFoundException(`Source role ${sourceId} not found`);

    return this.create(
      tenantId,
      {
        code: overrides.code ?? `${src.code}_COPY`,
        name: overrides.name ?? `${src.name} (Copy)`,
        displayName: overrides.displayName ?? src.display_name ?? undefined,
        description: overrides.description ?? src.description ?? undefined,
        category: overrides.category ?? src.category ?? undefined,
        permissions: Array.isArray(src.permissions) ? (src.permissions as string[]) : [],
        tags: src.tags ?? [],
        cloneFromId: sourceId,
        ...overrides,
      },
      actorId,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // PERMISSION INHERITANCE
  // ══════════════════════════════════════════════════════════════════════════════

  async resolveEffectivePermissions(roleId: string, _visited = new Set<string>()): Promise<string[]> {
    if (_visited.has(roleId)) return []; // cycle guard
    _visited.add(roleId);

    // Select only base fields; parent_id is read via raw cast (may not be in old Prisma client)
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      select: { permissions: true, is_system: true, code: true },
    });
    if (!role) return [];
    const roleRaw = role as unknown as Record<string, unknown>;

    // System roles may have hardcoded permission sets
    const ownPerms: string[] =
      role.is_system && SYSTEM_ROLE_PERMISSIONS[role.code]
        ? SYSTEM_ROLE_PERMISSIONS[role.code]
        : Array.isArray(role.permissions)
          ? (role.permissions as string[])
          : [];

    const parentId = roleRaw.parent_id as string | null | undefined;
    if (!parentId) return [...new Set(ownPerms)];

    const parentPerms = await this.resolveEffectivePermissions(parentId, _visited);
    return [...new Set([...parentPerms, ...ownPerms])];
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // ROLE ASSIGNMENT
  // ══════════════════════════════════════════════════════════════════════════════

  async assignRoleToUser(
    tenantId: string,
    roleId: string,
    dto: AssignRoleToUserDto,
    actorId?: string,
  ) {
    const role = await this.prisma.role.findFirst({
      where: { id: roleId, OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
      select: { id: true, name: true },
    });
    if (!role) throw new NotFoundException(`Role ${roleId} not found`);
    if ((role as unknown as Record<string, unknown>).status === 'ARCHIVED') {
      throw new BadRequestException('Cannot assign an archived role.');
    }

    // Check target user exists in tenant
    const userTenant = await this.prisma.userTenant.findUnique({
      where: { user_id_tenant_id: { user_id: dto.userId, tenant_id: tenantId } },
    });
    if (!userTenant) {
      throw new NotFoundException('User is not a member of this tenant.');
    }

    // Detect SoD conflicts
    await this.checkSodBeforeAssign(tenantId, dto.userId, roleId);

    const updated = await this.prisma.userTenant.update({
      where: { user_id_tenant_id: { user_id: dto.userId, tenant_id: tenantId } },
      data: { role_id: roleId },
    });

    await this.logChange(roleId, tenantId, 'USER_ASSIGNED', actorId, null, {
      userId: dto.userId,
    });

    return updated;
  }

  async bulkAssignRole(
    tenantId: string,
    roleId: string,
    dto: BulkAssignRoleDto,
    actorId?: string,
  ) {
    const role = await this.prisma.role.findFirst({
      where: { id: roleId, OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
      select: { id: true, status: true },
    });
    if (!role) throw new NotFoundException(`Role ${roleId} not found`);
    if (role.status === 'ARCHIVED') {
      throw new BadRequestException('Cannot assign an archived role.');
    }

    const results: Array<{ userId: string; success: boolean; error?: string }> = [];
    for (const userId of dto.userIds) {
      try {
        await this.checkSodBeforeAssign(tenantId, userId, roleId);
        await this.prisma.userTenant.updateMany({
          where: { user_id: userId, tenant_id: tenantId },
          data: { role_id: roleId },
        });
        results.push({ userId, success: true });
      } catch (e) {
        results.push({ userId, success: false, error: (e as Error).message });
      }
    }

    await this.logChange(roleId, tenantId, 'BULK_ASSIGN', actorId, null, {
      userIds: dto.userIds,
      results,
    });

    return results;
  }

  // SoD pre-check: does assigning this role create a violation?
  private async checkSodBeforeAssign(tenantId: string, userId: string, newRoleId: string) {
    const activeRules = await this.prisma.sodRule.findMany({
      where: { tenant_id: tenantId, is_active: true },
    });

    const userTenant = await this.prisma.userTenant.findUnique({
      where: { user_id_tenant_id: { user_id: userId, tenant_id: tenantId } },
      select: { role_id: true },
    });

    const currentRoleId = userTenant?.role_id;
    const conflicts: string[] = [];

    for (const rule of activeRules) {
      // Role-level conflict
      if (rule.role_a_id && rule.role_b_id) {
        const isConflict =
          (rule.role_a_id === currentRoleId && rule.role_b_id === newRoleId) ||
          (rule.role_b_id === currentRoleId && rule.role_a_id === newRoleId);
        if (isConflict) {
          conflicts.push(rule.name);
          // Create an SoD violation record
          await this.prisma.sodViolation.upsert({
            where: {
              tenant_id_rule_id_user_id_status: {
                tenant_id: tenantId,
                rule_id: rule.id,
                user_id: userId,
                status: 'OPEN',
              },
            },
            create: {
              tenant_id: tenantId,
              rule_id: rule.id,
              user_id: userId,
              status: 'OPEN',
            },
            update: { detected_at: new Date() },
          });
        }
      }
    }

    if (conflicts.length > 0) {
      this.logger.warn(
        `SoD violation detected for user=${userId} newRole=${newRoleId}: ${conflicts.join(', ')}`,
      );
      // We log but don't block by default — admin can remediate later
    }
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // SEPARATION OF DUTIES (SoD) RULES
  // ══════════════════════════════════════════════════════════════════════════════

  async getSodRules(tenantId: string): Promise<SodRuleDetail[]> {
    const prismaAny = this.prisma as unknown as Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>>;
    if (!prismaAny.sodRule) return [];
    const rules = await this.prisma.sodRule.findMany({
      where: { tenant_id: tenantId },
      include: {
        role_a: { select: { id: true, name: true } },
        role_b: { select: { id: true, name: true } },
        _count: { select: { violations: { where: { status: 'OPEN' } } } },
      },
      orderBy: [{ severity: 'asc' }, { name: 'asc' }],
    });

    return rules.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      roleAId: r.role_a_id,
      roleAName: r.role_a?.name ?? null,
      roleBId: r.role_b_id,
      roleBName: r.role_b?.name ?? null,
      permA: r.perm_a,
      permB: r.perm_b,
      ruleType: r.rule_type,
      severity: r.severity,
      isActive: r.is_active,
      violationCount: r._count.violations,
      createdAt: r.created_at.toISOString(),
    }));
  }

  async createSodRule(
    tenantId: string,
    dto: CreateSodRuleDto,
    actorId?: string,
  ): Promise<SodRuleDetail> {
    if (!dto.roleAId && !dto.permA) {
      throw new BadRequestException('Either roleAId or permA must be provided.');
    }

    const rule = await this.prisma.sodRule.create({
      data: {
        tenant_id: tenantId,
        name: dto.name,
        description: dto.description ?? null,
        role_a_id: dto.roleAId ?? null,
        role_b_id: dto.roleBId ?? null,
        perm_a: dto.permA ?? null,
        perm_b: dto.permB ?? null,
        rule_type: dto.ruleType ?? 'ROLE_CONFLICT',
        severity: dto.severity ?? 'HIGH',
        is_active: true,
        created_by: actorId ?? null,
      },
      include: {
        role_a: { select: { id: true, name: true } },
        role_b: { select: { id: true, name: true } },
        _count: { select: { violations: { where: { status: 'OPEN' } } } },
      },
    });

    // Run violation detection immediately after new rule is created
    await this.scanSodViolationsForRule(tenantId, rule.id);

    return {
      id: rule.id,
      name: rule.name,
      description: rule.description,
      roleAId: rule.role_a_id,
      roleAName: rule.role_a?.name ?? null,
      roleBId: rule.role_b_id,
      roleBName: rule.role_b?.name ?? null,
      permA: rule.perm_a,
      permB: rule.perm_b,
      ruleType: rule.rule_type,
      severity: rule.severity,
      isActive: rule.is_active,
      violationCount: rule._count.violations,
      createdAt: rule.created_at.toISOString(),
    };
  }

  async updateSodRule(tenantId: string, id: string, dto: UpdateSodRuleDto) {
    const existing = await this.prisma.sodRule.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) throw new NotFoundException(`SoD rule ${id} not found`);

    return this.prisma.sodRule.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.severity !== undefined && { severity: dto.severity }),
        ...(dto.isActive !== undefined && { is_active: dto.isActive }),
      },
    });
  }

  async deleteSodRule(tenantId: string, id: string): Promise<void> {
    const existing = await this.prisma.sodRule.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) throw new NotFoundException(`SoD rule ${id} not found`);
    await this.prisma.sodRule.delete({ where: { id } });
  }

  async getSodViolations(tenantId: string) {
    const prismaAny = this.prisma as unknown as Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>>;
    if (!prismaAny.sodViolation) return [];
    return this.prisma.sodViolation.findMany({
      where: { tenant_id: tenantId },
      include: {
        rule: { select: { id: true, name: true, severity: true } },
        user: { select: { id: true, email: true, first_name: true, last_name: true } },
      },
      orderBy: { detected_at: 'desc' },
    });
  }

  async resolveSodViolation(
    tenantId: string,
    violationId: string,
    dto: ResolveSodViolationDto,
    actorId?: string,
  ) {
    const violation = await this.prisma.sodViolation.findFirst({
      where: { id: violationId, tenant_id: tenantId },
    });
    if (!violation) throw new NotFoundException(`SoD violation ${violationId} not found`);

    return this.prisma.sodViolation.update({
      where: { id: violationId },
      data: {
        status: dto.status,
        notes: dto.notes ?? null,
        resolved_at: ['REMEDIATED', 'WAIVED'].includes(dto.status) ? new Date() : null,
        resolved_by: actorId ?? null,
      },
    });
  }

  async runSodScan(tenantId: string): Promise<{ scanned: number; violations: number }> {
    const prismaAny = this.prisma as unknown as Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>>;
    if (!prismaAny.sodRule) return { scanned: 0, violations: 0 };
    const rules = await this.prisma.sodRule.findMany({
      where: { tenant_id: tenantId, is_active: true },
      select: { id: true },
    });

    let totalViolations = 0;
    for (const rule of rules) {
      const count = await this.scanSodViolationsForRule(tenantId, rule.id);
      totalViolations += count;
    }

    return { scanned: rules.length, violations: totalViolations };
  }

  private async scanSodViolationsForRule(tenantId: string, ruleId: string): Promise<number> {
    const rule = await this.prisma.sodRule.findUnique({
      where: { id: ruleId },
      select: { role_a_id: true, role_b_id: true, perm_a: true, perm_b: true },
    });
    if (!rule || !rule.role_a_id || !rule.role_b_id) return 0;

    // Find users who hold role_a — check if they also have role_b
    // In this single-role-per-user model, a user with role_a cannot also have role_b
    // so violations occur when a user is assigned role_b after already having role_a
    const usersWithRoleA = await this.prisma.userTenant.findMany({
      where: { tenant_id: tenantId, role_id: rule.role_a_id },
      select: { user_id: true },
    });
    const usersWithRoleB = await this.prisma.userTenant.findMany({
      where: { tenant_id: tenantId, role_id: rule.role_b_id },
      select: { user_id: true },
    });

    const aIds = new Set(usersWithRoleA.map((u) => u.user_id));
    const bIds = new Set(usersWithRoleB.map((u) => u.user_id));
    const conflicting = [...aIds].filter((id) => bIds.has(id));

    let count = 0;
    for (const userId of conflicting) {
      await this.prisma.sodViolation.upsert({
        where: {
          tenant_id_rule_id_user_id_status: {
            tenant_id: tenantId,
            rule_id: ruleId,
            user_id: userId,
            status: 'OPEN',
          },
        },
        create: { tenant_id: tenantId, rule_id: ruleId, user_id: userId, status: 'OPEN' },
        update: { detected_at: new Date() },
      });
      count++;
    }
    return count;
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // ROLE COMPARISON
  // ══════════════════════════════════════════════════════════════════════════════

  async compareRoles(tenantId: string, roleIdA: string, roleIdB: string) {
    const [a, b] = await Promise.all([
      this.findOne(tenantId, roleIdA),
      this.findOne(tenantId, roleIdB),
    ]);

    const setA = new Set(a.effectivePermissions);
    const setB = new Set(b.effectivePermissions);

    const onlyInA = [...setA].filter((p) => !setB.has(p));
    const onlyInB = [...setB].filter((p) => !setA.has(p));
    const shared = [...setA].filter((p) => setB.has(p));

    return {
      roleA: { id: a.id, name: a.name, permissions: a.effectivePermissions },
      roleB: { id: b.id, name: b.name, permissions: b.effectivePermissions },
      onlyInA,
      onlyInB,
      shared,
      similarity: shared.length / Math.max(setA.size + setB.size - shared.length, 1),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // PERMISSION MATRIX — module-level overview
  // ══════════════════════════════════════════════════════════════════════════════

  async getPermissionMatrix(tenantId: string) {
    // Only select base Role fields that exist in both old and new Prisma clients.
    // status/role_type are read from the raw row and defaulted safely in memory.
    const allRoles = await this.prisma.role.findMany({
      where: { OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
      select: { id: true, code: true, name: true, permissions: true, is_system: true },
      orderBy: [{ is_system: 'desc' }, { name: 'asc' }],
    });

    // Exclude archived in memory; roles with null/missing status are treated as active.
    const roles = allRoles.filter((r) => {
      const raw = r as unknown as Record<string, unknown>;
      return raw.status !== 'ARCHIVED';
    });

    const groups = [...new Set(PERMISSIONS.map((p) => p.group))];
    const matrix: Record<string, Record<string, boolean>> = {};

    for (const role of roles) {
      const perms = Array.isArray(role.permissions) ? (role.permissions as string[]) : [];
      const permSet = new Set(perms);
      matrix[role.code] = {};
      for (const perm of PERMISSIONS) {
        matrix[role.code][perm.key] = permSet.has(perm.key);
      }
    }

    return {
      roles: roles.map((r) => ({ id: r.id, code: r.code, name: r.name, isSystem: r.is_system })),
      permissions: PERMISSIONS,
      groups,
      matrix,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // AUDIT TRAIL — CHANGE LOGGING
  // ══════════════════════════════════════════════════════════════════════════════

  private async logChange(
    roleId: string,
    tenantId: string | null,
    action: string,
    changedBy?: string,
    before?: unknown,
    after?: unknown,
    notes?: string,
    ipAddress?: string,
  ) {
    await this.prisma.roleChangeLog.create({
      data: {
        role_id: roleId,
        tenant_id: tenantId,
        action,
        changed_by: changedBy ?? null,
        before: before ? (before as object) : undefined,
        after: after ? (after as object) : undefined,
        notes: notes ?? null,
        ip_address: ipAddress ?? null,
      },
    });
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // LEGACY COMPAT — simple read paths used by existing frontend
  // ══════════════════════════════════════════════════════════════════════════════

  async findAllLegacy(tenantId: string): Promise<RoleSummary[]> {
    const rows = await this.prisma.role.findMany({
      where: { OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
      orderBy: [{ is_system: 'desc' }, { name: 'asc' }],
      include: {
        parent: { select: { name: true } },
        _count: { select: { user_tenants: { where: { tenant_id: tenantId } } } },
      },
    });
    return rows.map((r) => toRoleSummary(r));
  }
}
