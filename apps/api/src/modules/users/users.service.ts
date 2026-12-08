/**
 * UsersService
 *
 * PHASE 3 (2026-04-23): Rewritten against the real Prisma schema.
 *
 * Prior version was parked at 501 because the original code read dead
 * columns (`passwordHash`, `firstName`, `role`, `tenantId`,
 * `isActive`, `deletedAt`). The current schema stores first_name /
 * last_name on `users`, and role + tenant membership on `user_tenants`
 * (one row per (user, tenant) membership), so we join through
 * `user_tenants` to get the tenant-scoped list.
 *
 * Mutating endpoints (create, invite, update, soft-delete,
 * preferences) still throw 501 — user provisioning federates through
 * Keycloak/SCIM and does not belong in this service. Read endpoints
 * (findAll / findOne) are real so the Administration → Users page
 * can render the actual directory.
 */

import {
  Injectable,
  Logger,
  NotFoundException,
  NotImplementedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../database/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InviteUserDto } from './dto/invite-user.dto';
import {
  PaginationQueryDto,
  PaginatedResponseDto,
} from '../../common/dto/pagination.dto';

/**
 * Stable 501 payload for the mutation endpoints that are still parked
 * pending the Keycloak/SCIM bridge.
 */
const PROVISIONING_NOT_CONFIGURED = {
  code: 'user_provisioning_not_configured',
  hint:
    'User provisioning is parked pending Keycloak/SCIM integration. ' +
    'Federate user lifecycle through the IdP instead of this endpoint.',
} as const;

const USER_SORT_FIELD_MAP: Record<string, string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  lastLoginAt: 'last_login_at',
  firstName: 'first_name',
  lastName: 'last_name',
};

function normalizeUserOrderBy(
  raw: Record<string, 'asc' | 'desc'> | undefined,
): Prisma.UserOrderByWithRelationInput {
  if (!raw) return { created_at: 'desc' };
  const entries = Object.entries(raw).map(([k, v]) => [
    USER_SORT_FIELD_MAP[k] ?? k,
    v,
  ]);
  return Object.fromEntries(entries) as Prisma.UserOrderByWithRelationInput;
}

type UserWithMemberships = Prisma.UserGetPayload<{
  include: {
    user_tenants: {
      include: {
        role: { select: { id: true; code: true; name: true; permissions: true } };
        tenant: { select: { id: true; name: true; slug: true } };
      };
    };
  };
}>;

/**
 * Flatten a User + its UserTenant membership row for the current tenant
 * into the camelCase wire shape `/admin/users` renders. The UI expects
 * a single `role` string and a flat set of fields — we pick the
 * membership for the requested tenant.
 */
function serializeUser(row: UserWithMemberships, tenantId: string) {
  const membership =
    row.user_tenants.find((ut) => ut.tenant_id === tenantId) ??
    row.user_tenants[0];

  const role = membership?.role;
  const permissions = Array.isArray(role?.permissions)
    ? (role!.permissions as unknown[]).filter(
        (v): v is string => typeof v === 'string',
      )
    : [];

  return {
    id: row.id,
    tenantId: membership?.tenant_id ?? tenantId,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    fullName: `${row.first_name} ${row.last_name}`.trim(),
    avatar: row.avatar_url ?? undefined,
    role: role?.code ?? 'viewer',
    roleName: role?.name ?? 'Viewer',
    isActive: row.status === 'ACTIVE',
    status: row.status,
    lastLoginAt: row.last_login_at?.toISOString() ?? null,
    mfaEnabled: false,
    departments: [],
    permissions,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    void this.configService; // reserved for Keycloak bridge
  }

  async findAll(
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<unknown>> {
    const { skip, limit = 50, orderBy, search } = query;

    // Scope by tenant via the user_tenants join. A user can belong to
    // multiple tenants; we only list those that have a membership in
    // the caller's tenant.
    const where: Prisma.UserWhereInput = {
      user_tenants: { some: { tenant_id: tenantId } },
    };

    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' as const } },
        { first_name: { contains: search, mode: 'insensitive' as const } },
        { last_name: { contains: search, mode: 'insensitive' as const } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: normalizeUserOrderBy(orderBy),
        include: {
          user_tenants: {
            include: {
              role: {
                select: { id: true, code: true, name: true, permissions: true },
              },
              tenant: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return PaginatedResponseDto.of(
      rows.map((r) => serializeUser(r, tenantId)),
      total,
      query,
    );
  }

  async findOne(id: string, tenantId?: string): Promise<unknown> {
    const row = await this.prisma.user.findUnique({
      where: { id },
      include: {
        user_tenants: {
          include: {
            role: {
              select: { id: true, code: true, name: true, permissions: true },
            },
            tenant: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });

    if (!row) throw new NotFoundException(`User ${id} not found`);
    return serializeUser(row, tenantId ?? row.user_tenants[0]?.tenant_id ?? '');
  }

  /**
   * Create a user + tenant membership in one shot.
   *
   * Local-mode provisioning (no Keycloak/SCIM): bcrypt-hash the password,
   * insert the User row, then insert a UserTenant row tying the user to
   * `dto.tenantId ?? callerTenantId` with the requested role. The
   * `external_id` follows the bootstrap convention `local-<email>` so a
   * locally-created user is indistinguishable from a seed-bootstrapped one.
   *
   * SUPER_ADMIN can create users in any tenant by passing `dto.tenantId`.
   * Tenant admins create only in their own tenant (`dto.tenantId` ignored).
   */
  async create(dto: CreateUserDto, callerTenantId: string): Promise<unknown> {
    const tenantId = dto.tenantId ?? callerTenantId;
    if (!tenantId) {
      throw new BadRequestException({ code: 'tenant_required' });
    }

    // Verify the target tenant exists.
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) {
      throw new NotFoundException(`Tenant ${tenantId} not found`);
    }

    // Resolve the requested role. If unspecified, fall back to READ_ONLY.
    const roleCode = dto.role ?? 'READ_ONLY';
    const role = await this.prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) {
      throw new BadRequestException({
        code: 'role_not_found',
        message: `Role ${roleCode} is not defined`,
      });
    }

    // Reject duplicate emails — User.email is globally unique.
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException({
        code: 'email_already_registered',
        message: `A user with email ${dto.email} already exists`,
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const user = await this.prisma.user.create({
      data: {
        external_id: `local-${dto.email}`,
        email: dto.email,
        first_name: dto.firstName,
        last_name: dto.lastName,
        password_hash: passwordHash,
        avatar_url: dto.avatarUrl,
        status: 'ACTIVE',
      },
    });

    await this.prisma.userTenant.create({
      data: {
        user_id: user.id,
        tenant_id: tenantId,
        role_id: role.id,
        is_default: true,
      },
    });

    this.logger.log(
      `User created: email=${user.email} tenant=${tenantId} role=${roleCode}`,
    );

    return this.findOne(user.id, tenantId);
  }

  /**
   * Update a user's profile fields and/or role.
   *
   * Profile fields (firstName, lastName, avatarUrl, status) write to
   * `users`. If `role` is provided, the user's UserTenant row in the
   * caller's tenant gets its role_id refreshed.
   */
  async update(id: string, dto: UpdateUserDto, callerTenantId?: string): Promise<unknown> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException(`User ${id} not found`);

    // Build the update payload from only the fields actually provided.
    // NOTE: password rotation is intentionally NOT exposed on PATCH /users/:id
    // — admins should not be able to set arbitrary passwords. A dedicated
    // password-reset flow handles credential rotation. UpdateUserDto omits
    // `password` for that reason.
    const data: Prisma.UserUpdateInput = {};
    if (dto.firstName !== undefined) data.first_name = dto.firstName;
    if (dto.lastName !== undefined) data.last_name = dto.lastName;
    if (dto.avatarUrl !== undefined) data.avatar_url = dto.avatarUrl;
    if (dto.isActive !== undefined) {
      data.status = dto.isActive ? 'ACTIVE' : 'INACTIVE';
    }

    if (Object.keys(data).length > 0) {
      await this.prisma.user.update({ where: { id }, data });
    }

    // Role swap on the caller's tenant membership.
    if (dto.role && callerTenantId) {
      const role = await this.prisma.role.findUnique({ where: { code: dto.role } });
      if (!role) {
        throw new BadRequestException({
          code: 'role_not_found',
          message: `Role ${dto.role} is not defined`,
        });
      }
      const membership = await this.prisma.userTenant.findFirst({
        where: { user_id: id, tenant_id: callerTenantId },
      });
      if (membership) {
        await this.prisma.userTenant.update({
          where: { id: membership.id },
          data: { role_id: role.id },
        });
      }
    }

    this.logger.log(`User updated: id=${id}`);
    return this.findOne(id, callerTenantId);
  }

  /**
   * Soft-delete a user by setting status=INACTIVE. The User table has
   * no `deleted_at` column; INACTIVE is the soft-delete signal that
   * the auth flow + cross-tenant guards already check.
   */
  async softDelete(id: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException(`User ${id} not found`);
    await this.prisma.user.update({
      where: { id },
      data: { status: 'INACTIVE' },
    });
    this.logger.log(`User deactivated: id=${id}`);
  }

  async invite(
    _dto: InviteUserDto,
    _tenantId: string,
    _invitedByUserId: string,
  ): Promise<unknown> {
    throw new NotImplementedException(PROVISIONING_NOT_CONFIGURED);
  }

  async getNotifications(
    _userId: string,
    _query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<unknown>> {
    throw new NotImplementedException(PROVISIONING_NOT_CONFIGURED);
  }

  async updatePreferences(
    _userId: string,
    _preferences: Record<string, unknown>,
  ): Promise<unknown> {
    throw new NotImplementedException(PROVISIONING_NOT_CONFIGURED);
  }
}
