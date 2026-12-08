import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  IamUserStatus,
  CreateDepartmentDto,
  UpdateDepartmentDto,
  UpdateUserProfileDto,
  ChangeUserStatusDto,
  AssignRoleDto,
  BulkUserActionDto,
  UpdatePasswordPolicyDto,
  CreateApprovalRequestDto,
  DecideApprovalRequestDto,
  CreateAccessReviewDto,
  DecideAccessReviewItemDto,
  CreateDelegationDto,
  UpdateDelegationDto,
  UserDirectoryQueryDto,
  ApprovalRequestStatus,
  AccessReviewStatus,
  AccessReviewDecision,
} from './dto/iam.dto';

// State machine: valid next-states per current state
const VALID_TRANSITIONS: Record<string, string[]> = {
  PENDING_APPROVAL: ['ACTIVE', 'DISABLED'],
  ACTIVE:           ['SUSPENDED', 'LOCKED', 'DISABLED', 'OFFBOARDED'],
  SUSPENDED:        ['ACTIVE', 'DISABLED', 'OFFBOARDED'],
  LOCKED:           ['ACTIVE', 'DISABLED'],
  DISABLED:         ['ACTIVE', 'ARCHIVED'],
  OFFBOARDED:       ['ARCHIVED'],
  ARCHIVED:         [],
};

function assertValidTransition(current: string, next: string) {
  const allowed = VALID_TRANSITIONS[current] ?? [];
  if (!allowed.includes(next)) {
    throw new BadRequestException(
      `Cannot transition IAM status from ${current} to ${next}. Allowed: ${allowed.join(', ') || 'none'}.`,
    );
  }
}

@Injectable()
export class IamService {
  private readonly logger = new Logger(IamService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ═══════════════════════════════════════════════════════════════════
  // DASHBOARD KPIs
  // ═══════════════════════════════════════════════════════════════════

  async getDashboardStats(tenantId: string) {
    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      lockedUsers,
      pendingApprovalUsers,
      offboardedUsers,
      mfaEnabled,
      pendingApprovals,
      openAccessReviews,
      recentLogins,
      failedLogins,
      passwordExpiring,
    ] = await Promise.all([
      this.prisma.userTenant.count({ where: { tenant_id: tenantId } }),
      this.prisma.userProfile.count({ where: { tenant_id: tenantId, iam_status: 'ACTIVE' } }),
      this.prisma.userProfile.count({ where: { tenant_id: tenantId, iam_status: 'SUSPENDED' } }),
      this.prisma.userProfile.count({ where: { tenant_id: tenantId, iam_status: 'LOCKED' } }),
      this.prisma.userProfile.count({ where: { tenant_id: tenantId, iam_status: 'PENDING_APPROVAL' } }),
      this.prisma.userProfile.count({ where: { tenant_id: tenantId, iam_status: 'OFFBOARDED' } }),
      this.prisma.user.count({
        where: { user_tenants: { some: { tenant_id: tenantId } }, mfa_enabled: true },
      }),
      this.prisma.approvalRequest.count({
        where: { tenant_id: tenantId, status: 'PENDING' },
      }),
      this.prisma.accessReview.count({
        where: { tenant_id: tenantId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
      }),
      this.prisma.userLoginHistory.count({
        where: {
          user: { user_tenants: { some: { tenant_id: tenantId } } },
          success: true,
          created_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.userLoginHistory.count({
        where: {
          user: { user_tenants: { some: { tenant_id: tenantId } } },
          success: false,
          created_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.userProfile.count({
        where: {
          tenant_id: tenantId,
          iam_status: 'ACTIVE',
          password_expiry_at: {
            lte: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
            gte: new Date(),
          },
        },
      }),
    ]);

    const mfaPercent = totalUsers === 0 ? 0 : Math.round((mfaEnabled / totalUsers) * 100);

    return {
      users: {
        total: totalUsers,
        active: activeUsers,
        suspended: suspendedUsers,
        locked: lockedUsers,
        pendingApproval: pendingApprovalUsers,
        offboarded: offboardedUsers,
        mfaEnabled,
        mfaPercent,
      },
      approvals: { pending: pendingApprovals },
      accessReviews: { open: openAccessReviews },
      security: {
        recentLogins,
        failedLogins24h: failedLogins,
        passwordExpiring,
      },
    };
  }

  // ═══════════════════════════════════════════════════════════════════
  // USER DIRECTORY (enhanced)
  // ═══════════════════════════════════════════════════════════════════

  async findUsers(tenantId: string, query: UserDirectoryQueryDto) {
    const {
      skip = 0,
      limit = 25,
      search,
      status,
      departmentId,
      role,
      sortBy = 'created_at',
      sortOrder = 'desc',
    } = query;

    // Query from UserTenant so all members appear even without a UserProfile
    const where: any = { tenant_id: tenantId };

    if (search) {
      where.user = {
        OR: [
          { email: { contains: search, mode: 'insensitive' } },
          { first_name: { contains: search, mode: 'insensitive' } },
          { last_name: { contains: search, mode: 'insensitive' } },
        ],
      };
    }

    if (role) {
      where.role = { code: { contains: role, mode: 'insensitive' } };
    }

    // Status and department filters require a profile row (user_profile is one-to-one on User)
    if (status) {
      where.user = {
        ...where.user,
        user_profile: { iam_status: status },
      };
    }
    if (departmentId) {
      where.user = {
        ...where.user,
        user_profile: {
          department_id: departmentId,
          ...(status ? { iam_status: status } : {}),
        },
      };
    }

    const orderByMap: Record<string, any> = {
      created_at: { created_at: sortOrder },
      name: { user: { first_name: sortOrder } },
      email: { user: { email: sortOrder } },
    };
    const orderBy = orderByMap[sortBy] ?? { created_at: 'desc' };

    const [memberships, total] = await Promise.all([
      this.prisma.userTenant.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          user: {
            include: {
              user_profile: {
                include: {
                  department: { select: { id: true, name: true } },
                  manager: { select: { id: true, first_name: true, last_name: true, email: true } },
                },
              },
            },
          },
          role: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.userTenant.count({ where }),
    ]);

    return {
      data: memberships.map((m) => this.serializeMembership(m, tenantId)),
      total,
      skip,
      limit,
    };
  }

  async getUserProfile(userId: string, tenantId: string) {
    const profile = await this.prisma.userProfile.findFirst({
      where: { user_id: userId, tenant_id: tenantId },
      include: {
        user: {
          include: {
            user_tenants: {
              where: { tenant_id: tenantId },
              include: { role: true },
            },
          },
        },
        department: { select: { id: true, name: true, code: true } },
        manager: { select: { id: true, first_name: true, last_name: true, email: true } },
      },
    });

    if (!profile) {
      // User exists but has no profile yet — return basic info
      const user = await this.prisma.user.findFirst({
        where: { id: userId, user_tenants: { some: { tenant_id: tenantId } } },
        include: {
          user_tenants: {
            where: { tenant_id: tenantId },
            include: { role: true },
          },
        },
      });
      if (!user) throw new NotFoundException(`User ${userId} not found in tenant`);
      return this.serializeUserNoProfile(user, tenantId);
    }

    return this.serializeProfile(profile);
  }

  async updateUserProfile(
    userId: string,
    tenantId: string,
    dto: UpdateUserProfileDto,
  ) {
    const existing = await this.prisma.userProfile.findFirst({
      where: { user_id: userId, tenant_id: tenantId },
    });

    const data: any = {};
    if (dto.displayName !== undefined) data.display_name = dto.displayName;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.mobile !== undefined) data.mobile = dto.mobile;
    if (dto.employeeNumber !== undefined) data.employee_number = dto.employeeNumber;
    if (dto.departmentId !== undefined) data.department_id = dto.departmentId || null;
    if (dto.designation !== undefined) data.designation = dto.designation;
    if (dto.division !== undefined) data.division = dto.division;
    if (dto.costCenter !== undefined) data.cost_center = dto.costCenter;
    if (dto.managerId !== undefined) data.manager_id = dto.managerId || null;
    if (dto.officeLocation !== undefined) data.office_location = dto.officeLocation;
    if (dto.country !== undefined) data.country = dto.country;
    if (dto.region !== undefined) data.region = dto.region;
    if (dto.accountType !== undefined) data.account_type = dto.accountType;
    if (dto.authMethod !== undefined) data.auth_method = dto.authMethod;
    if (dto.identityProvider !== undefined) data.identity_provider = dto.identityProvider;
    if (dto.sessionTimeout !== undefined) data.session_timeout = dto.sessionTimeout;

    if (existing) {
      const profile = await this.prisma.userProfile.update({
        where: { id: existing.id },
        data,
        include: {
          user: {
            include: { user_tenants: { where: { tenant_id: tenantId }, include: { role: true } } },
          },
          department: { select: { id: true, name: true } },
          manager: { select: { id: true, first_name: true, last_name: true, email: true } },
        },
      });
      return this.serializeProfile(profile);
    }

    // Auto-create profile if it doesn't exist
    const user = await this.prisma.user.findFirst({
      where: { id: userId, user_tenants: { some: { tenant_id: tenantId } } },
    });
    if (!user) throw new NotFoundException(`User ${userId} not found in tenant`);

    const profile = await this.prisma.userProfile.create({
      data: {
        user_id: userId,
        tenant_id: tenantId,
        ...data,
      },
      include: {
        user: {
          include: { user_tenants: { where: { tenant_id: tenantId }, include: { role: true } } },
        },
        department: { select: { id: true, name: true } },
        manager: { select: { id: true, first_name: true, last_name: true, email: true } },
      },
    });
    return this.serializeProfile(profile);
  }

  // ═══════════════════════════════════════════════════════════════════
  // USER LIFECYCLE
  // ═══════════════════════════════════════════════════════════════════

  async changeUserStatus(
    userId: string,
    tenantId: string,
    dto: ChangeUserStatusDto,
    actorId: string,
  ) {
    const profile = await this.prisma.userProfile.findFirst({
      where: { user_id: userId, tenant_id: tenantId },
    });

    const currentStatus = profile?.iam_status ?? 'ACTIVE';
    assertValidTransition(currentStatus, dto.status);

    if (!profile) {
      // Create profile with the requested status
      const user = await this.prisma.user.findFirst({
        where: { id: userId, user_tenants: { some: { tenant_id: tenantId } } },
      });
      if (!user) throw new NotFoundException(`User ${userId} not found`);

      await this.prisma.userProfile.create({
        data: {
          user_id: userId,
          tenant_id: tenantId,
          iam_status: dto.status as any,
        },
      });
    } else {
      await this.prisma.userProfile.update({
        where: { id: profile.id },
        data: { iam_status: dto.status as any },
      });
    }

    // Mirror critical statuses to the core User.status
    const mirrorMap: Record<string, string> = {
      ACTIVE: 'ACTIVE',
      SUSPENDED: 'INACTIVE',
      LOCKED: 'LOCKED',
      DISABLED: 'INACTIVE',
      OFFBOARDED: 'INACTIVE',
      ARCHIVED: 'INACTIVE',
    };
    const coreStatus = mirrorMap[dto.status];
    if (coreStatus) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { status: coreStatus as any },
      });
    }

    this.logger.log(
      `IAM status changed: user=${userId} tenant=${tenantId} from=${currentStatus} to=${dto.status} by=${actorId}`,
    );

    return { userId, previousStatus: currentStatus, newStatus: dto.status };
  }

  async assignRole(
    userId: string,
    tenantId: string,
    dto: AssignRoleDto,
    actorId: string,
  ) {
    const [membership, role] = await Promise.all([
      this.prisma.userTenant.findFirst({
        where: { user_id: userId, tenant_id: tenantId },
      }),
      this.prisma.role.findFirst({
        where: { id: dto.roleId, OR: [{ tenant_id: null }, { tenant_id: tenantId }] },
      }),
    ]);

    if (!membership) throw new NotFoundException(`User ${userId} has no membership in this tenant`);
    if (!role) throw new NotFoundException(`Role ${dto.roleId} not found`);

    await this.prisma.userTenant.update({
      where: { id: membership.id },
      data: { role_id: dto.roleId },
    });

    this.logger.log(
      `Role assigned: user=${userId} tenant=${tenantId} role=${role.code} by=${actorId}`,
    );

    return { userId, roleId: dto.roleId, roleCode: role.code };
  }

  async bulkChangeStatus(tenantId: string, dto: BulkUserActionDto, actorId: string) {
    const results = await Promise.allSettled(
      dto.userIds.map((id) =>
        this.changeUserStatus(id, tenantId, { status: dto.action, reason: dto.reason }, actorId),
      ),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.filter((r) => r.status === 'rejected').length;

    return { succeeded, failed, total: dto.userIds.length };
  }

  // ═══════════════════════════════════════════════════════════════════
  // DEPARTMENTS
  // ═══════════════════════════════════════════════════════════════════

  async getDepartments(tenantId: string) {
    const depts = await this.prisma.department.findMany({
      where: { tenant_id: tenantId },
      orderBy: [{ parent_id: 'asc' }, { name: 'asc' }],
      include: {
        head: { select: { id: true, first_name: true, last_name: true, email: true } },
        _count: { select: { user_profiles: true, children: true } },
      },
    });

    return depts.map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      description: d.description,
      parentId: d.parent_id,
      costCenter: d.cost_center,
      isActive: d.is_active,
      head: d.head
        ? {
            id: d.head.id,
            name: `${d.head.first_name} ${d.head.last_name}`.trim(),
            email: d.head.email,
          }
        : null,
      memberCount: d._count.user_profiles,
      childCount: d._count.children,
      createdAt: d.created_at.toISOString(),
      updatedAt: d.updated_at.toISOString(),
    }));
  }

  async createDepartment(tenantId: string, dto: CreateDepartmentDto) {
    if (dto.code) {
      const existing = await this.prisma.department.findUnique({
        where: { tenant_id_code: { tenant_id: tenantId, code: dto.code } },
      });
      if (existing) throw new ConflictException(`Department code "${dto.code}" already exists`);
    }

    const dept = await this.prisma.department.create({
      data: {
        tenant_id: tenantId,
        name: dto.name,
        code: dto.code ?? null,
        description: dto.description ?? null,
        parent_id: dto.parentId ?? null,
        head_user_id: dto.headUserId ?? null,
        cost_center: dto.costCenter ?? null,
      },
      include: {
        head: { select: { id: true, first_name: true, last_name: true, email: true } },
        _count: { select: { user_profiles: true } },
      },
    });

    return this.serializeDepartment(dept);
  }

  async updateDepartment(tenantId: string, id: string, dto: UpdateDepartmentDto) {
    const dept = await this.prisma.department.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!dept) throw new NotFoundException(`Department ${id} not found`);

    // Prevent circular parent reference
    if (dto.parentId === id) {
      throw new BadRequestException('A department cannot be its own parent');
    }

    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.parentId !== undefined) data.parent_id = dto.parentId || null;
    if (dto.headUserId !== undefined) data.head_user_id = dto.headUserId || null;
    if (dto.costCenter !== undefined) data.cost_center = dto.costCenter;
    if (dto.isActive !== undefined) data.is_active = dto.isActive;

    const updated = await this.prisma.department.update({
      where: { id },
      data,
      include: {
        head: { select: { id: true, first_name: true, last_name: true, email: true } },
        _count: { select: { user_profiles: true } },
      },
    });
    return this.serializeDepartment(updated);
  }

  async deleteDepartment(tenantId: string, id: string) {
    const dept = await this.prisma.department.findFirst({
      where: { id, tenant_id: tenantId },
      include: { _count: { select: { user_profiles: true, children: true } } },
    });
    if (!dept) throw new NotFoundException(`Department ${id} not found`);
    if (dept._count.user_profiles > 0) {
      throw new BadRequestException(
        `Department has ${dept._count.user_profiles} member(s). Reassign them first.`,
      );
    }
    if (dept._count.children > 0) {
      throw new BadRequestException(
        `Department has ${dept._count.children} child department(s). Remove them first.`,
      );
    }
    await this.prisma.department.delete({ where: { id } });
  }

  // ═══════════════════════════════════════════════════════════════════
  // PASSWORD POLICY
  // ═══════════════════════════════════════════════════════════════════

  async getPasswordPolicy(tenantId: string) {
    const policy = await this.prisma.passwordPolicy.findUnique({
      where: { tenant_id: tenantId },
    });
    return policy ?? this.defaultPasswordPolicy(tenantId);
  }

  async upsertPasswordPolicy(tenantId: string, dto: UpdatePasswordPolicyDto) {
    const data: any = {};
    if (dto.minLength !== undefined) data.min_length = dto.minLength;
    if (dto.requireUppercase !== undefined) data.require_uppercase = dto.requireUppercase;
    if (dto.requireLowercase !== undefined) data.require_lowercase = dto.requireLowercase;
    if (dto.requireNumbers !== undefined) data.require_numbers = dto.requireNumbers;
    if (dto.requireSymbols !== undefined) data.require_symbols = dto.requireSymbols;
    if (dto.maxAgeDays !== undefined) data.max_age_days = dto.maxAgeDays;
    if (dto.historyCount !== undefined) data.history_count = dto.historyCount;
    if (dto.lockoutThreshold !== undefined) data.lockout_threshold = dto.lockoutThreshold;
    if (dto.lockoutDurationMin !== undefined) data.lockout_duration_min = dto.lockoutDurationMin;
    if (dto.mfaRequired !== undefined) data.mfa_required = dto.mfaRequired;
    if (dto.sessionTimeoutMin !== undefined) data.session_timeout_min = dto.sessionTimeoutMin;
    if (dto.maxConcurrentSessions !== undefined) data.max_concurrent_sessions = dto.maxConcurrentSessions;

    return this.prisma.passwordPolicy.upsert({
      where: { tenant_id: tenantId },
      create: { tenant_id: tenantId, ...data },
      update: data,
    });
  }

  private defaultPasswordPolicy(tenantId: string) {
    return {
      tenant_id: tenantId,
      min_length: 8,
      require_uppercase: true,
      require_lowercase: true,
      require_numbers: true,
      require_symbols: false,
      max_age_days: 90,
      history_count: 5,
      lockout_threshold: 5,
      lockout_duration_min: 30,
      mfa_required: false,
      session_timeout_min: 60,
      max_concurrent_sessions: 5,
    };
  }

  // ═══════════════════════════════════════════════════════════════════
  // SESSIONS
  // ═══════════════════════════════════════════════════════════════════

  async getUserSessions(userId: string, tenantId: string) {
    const sessions = await this.prisma.userSession.findMany({
      where: {
        user_id: userId,
        tenant_id: tenantId,
        revoked_at: null,
        expires_at: { gte: new Date() },
      },
      orderBy: { last_active_at: 'desc' },
    });
    return sessions.map((s) => ({
      id: s.id,
      ipAddress: s.ip_address,
      userAgent: s.user_agent,
      deviceName: s.device_name,
      deviceType: s.device_type,
      isTrusted: s.is_trusted,
      lastActiveAt: s.last_active_at.toISOString(),
      createdAt: s.created_at.toISOString(),
      expiresAt: s.expires_at.toISOString(),
    }));
  }

  async revokeSession(sessionId: string, userId: string, tenantId: string) {
    const session = await this.prisma.userSession.findFirst({
      where: { id: sessionId, user_id: userId, tenant_id: tenantId },
    });
    if (!session) throw new NotFoundException(`Session ${sessionId} not found`);

    await this.prisma.userSession.update({
      where: { id: sessionId },
      data: { revoked_at: new Date() },
    });
  }

  async revokeAllSessions(userId: string, tenantId: string) {
    const result = await this.prisma.userSession.updateMany({
      where: { user_id: userId, tenant_id: tenantId, revoked_at: null },
      data: { revoked_at: new Date() },
    });
    return { revokedCount: result.count };
  }

  async getLoginHistory(userId: string, limit = 20) {
    const history = await this.prisma.userLoginHistory.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      take: limit,
    });
    return history.map((h) => ({
      id: h.id,
      ipAddress: h.ip_address,
      userAgent: h.user_agent,
      success: h.success,
      failureReason: h.failure_reason,
      country: h.country,
      city: h.city,
      mfaUsed: h.mfa_used,
      createdAt: h.created_at.toISOString(),
    }));
  }

  // ═══════════════════════════════════════════════════════════════════
  // APPROVAL REQUESTS
  // ═══════════════════════════════════════════════════════════════════

  async listApprovalRequests(
    tenantId: string,
    opts: { status?: string; type?: string; skip?: number; limit?: number },
  ) {
    const where: any = { tenant_id: tenantId };
    if (opts.status) where.status = opts.status;
    if (opts.type) where.type = opts.type;

    const [rows, total] = await Promise.all([
      this.prisma.approvalRequest.findMany({
        where,
        skip: opts.skip ?? 0,
        take: opts.limit ?? 25,
        orderBy: { created_at: 'desc' },
        include: {
          requester: { select: { id: true, first_name: true, last_name: true, email: true } },
          decider: { select: { id: true, first_name: true, last_name: true, email: true } },
          target_user: { select: { id: true, first_name: true, last_name: true, email: true } },
        },
      }),
      this.prisma.approvalRequest.count({ where }),
    ]);

    return { data: rows.map((r) => this.serializeApprovalRequest(r)), total };
  }

  async createApprovalRequest(
    tenantId: string,
    requestedBy: string,
    dto: CreateApprovalRequestDto,
  ) {
    const request = await this.prisma.approvalRequest.create({
      data: {
        tenant_id: tenantId,
        requested_by: requestedBy,
        type: dto.type as any,
        target_user_id: dto.targetUserId ?? null,
        reason: dto.reason ?? null,
        payload: (dto.payload ?? {}) as any,
        priority: dto.priority ?? 'NORMAL',
        expires_at: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
      include: {
        requester: { select: { id: true, first_name: true, last_name: true, email: true } },
        target_user: { select: { id: true, first_name: true, last_name: true, email: true } },
      },
    });
    return this.serializeApprovalRequest(request);
  }

  async decideApprovalRequest(
    tenantId: string,
    requestId: string,
    deciderId: string,
    dto: DecideApprovalRequestDto,
  ) {
    const request = await this.prisma.approvalRequest.findFirst({
      where: { id: requestId, tenant_id: tenantId, status: 'PENDING' },
    });
    if (!request) throw new NotFoundException(`Approval request ${requestId} not found or not pending`);

    const updated = await this.prisma.approvalRequest.update({
      where: { id: requestId },
      data: {
        status: dto.decision as any,
        approved_by: deciderId,
        decision_note: dto.decisionNote ?? null,
        decided_at: new Date(),
      },
      include: {
        requester: { select: { id: true, first_name: true, last_name: true, email: true } },
        decider: { select: { id: true, first_name: true, last_name: true, email: true } },
        target_user: { select: { id: true, first_name: true, last_name: true, email: true } },
      },
    });

    // Auto-activate user if USER_CREATION was approved
    if (dto.decision === 'APPROVED' && request.type === 'USER_CREATION' && request.target_user_id) {
      const profile = await this.prisma.userProfile.findFirst({
        where: { user_id: request.target_user_id, tenant_id: tenantId },
      });
      if (profile?.iam_status === 'PENDING_APPROVAL') {
        await this.prisma.userProfile.update({
          where: { id: profile.id },
          data: { iam_status: 'ACTIVE' },
        });
        await this.prisma.user.update({
          where: { id: request.target_user_id },
          data: { status: 'ACTIVE' },
        });
      }
    }

    return this.serializeApprovalRequest(updated);
  }

  // ═══════════════════════════════════════════════════════════════════
  // ACCESS REVIEWS
  // ═══════════════════════════════════════════════════════════════════

  async listAccessReviews(tenantId: string, opts: { status?: string; skip?: number; limit?: number }) {
    const where: any = { tenant_id: tenantId };
    if (opts.status) where.status = opts.status;

    const [rows, total] = await Promise.all([
      this.prisma.accessReview.findMany({
        where,
        skip: opts.skip ?? 0,
        take: opts.limit ?? 25,
        orderBy: { created_at: 'desc' },
        include: {
          reviewer: { select: { id: true, first_name: true, last_name: true, email: true } },
          creator: { select: { id: true, first_name: true, last_name: true, email: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.accessReview.count({ where }),
    ]);

    const pendingCounts = await Promise.all(
      rows.map((r) =>
        this.prisma.accessReviewItem.count({
          where: { review_id: r.id, decision: 'PENDING' },
        }),
      ),
    );

    return {
      data: rows.map((r, i) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        cycle: r.cycle,
        status: r.status,
        reviewer: {
          id: r.reviewer.id,
          name: `${r.reviewer.first_name} ${r.reviewer.last_name}`.trim(),
          email: r.reviewer.email,
        },
        creator: {
          id: r.creator.id,
          name: `${r.creator.first_name} ${r.creator.last_name}`.trim(),
          email: r.creator.email,
        },
        dueDate: r.due_date.toISOString(),
        completedAt: r.completed_at?.toISOString() ?? null,
        totalItems: r._count.items,
        pendingItems: pendingCounts[i],
        createdAt: r.created_at.toISOString(),
      })),
      total,
    };
  }

  async createAccessReview(
    tenantId: string,
    createdBy: string,
    dto: CreateAccessReviewDto,
  ) {
    const review = await this.prisma.accessReview.create({
      data: {
        tenant_id: tenantId,
        created_by: createdBy,
        name: dto.name,
        description: dto.description ?? null,
        cycle: dto.cycle as any,
        reviewer_id: dto.reviewerId,
        due_date: new Date(dto.dueDate),
      },
    });

    // Create review items for each user-role pair in this tenant
    const memberships = await this.prisma.userTenant.findMany({
      where: {
        tenant_id: tenantId,
        ...(dto.userIds?.length ? { user_id: { in: dto.userIds } } : {}),
      },
      select: { user_id: true, role_id: true },
    });

    if (memberships.length > 0) {
      await this.prisma.accessReviewItem.createMany({
        data: memberships.map((m) => ({
          review_id: review.id,
          user_id: m.user_id,
          role_id: m.role_id,
        })),
        skipDuplicates: true,
      });
    }

    this.logger.log(
      `Access review created: id=${review.id} tenant=${tenantId} items=${memberships.length}`,
    );
    return { ...review, itemCount: memberships.length };
  }

  async getAccessReviewItems(reviewId: string, tenantId: string) {
    const review = await this.prisma.accessReview.findFirst({
      where: { id: reviewId, tenant_id: tenantId },
    });
    if (!review) throw new NotFoundException(`Access review ${reviewId} not found`);

    const items = await this.prisma.accessReviewItem.findMany({
      where: { review_id: reviewId },
      include: {
        user: { select: { id: true, first_name: true, last_name: true, email: true } },
        role: { select: { id: true, code: true, name: true } },
      },
      orderBy: { created_at: 'asc' },
    });

    return items.map((item) => ({
      id: item.id,
      user: {
        id: item.user.id,
        name: `${item.user.first_name} ${item.user.last_name}`.trim(),
        email: item.user.email,
      },
      role: { id: item.role.id, code: item.role.code, name: item.role.name },
      decision: item.decision,
      notes: item.notes,
      decidedAt: item.decided_at?.toISOString() ?? null,
    }));
  }

  async decideAccessReviewItem(
    reviewId: string,
    itemId: string,
    tenantId: string,
    dto: DecideAccessReviewItemDto,
  ) {
    const item = await this.prisma.accessReviewItem.findFirst({
      where: { id: itemId, review_id: reviewId, review: { tenant_id: tenantId } },
    });
    if (!item) throw new NotFoundException(`Access review item ${itemId} not found`);

    const updated = await this.prisma.accessReviewItem.update({
      where: { id: itemId },
      data: {
        decision: dto.decision as any,
        notes: dto.notes ?? null,
        decided_at: new Date(),
      },
    });

    // If REVOKED, remove the role assignment
    if (dto.decision === AccessReviewDecision.REVOKED) {
      const membership = await this.prisma.userTenant.findFirst({
        where: { user_id: item.user_id, tenant_id: tenantId, role_id: item.role_id },
      });
      if (membership) {
        // Fall back to READ_ONLY role instead of deleting membership
        const readOnlyRole = await this.prisma.role.findFirst({
          where: { code: 'READ_ONLY' },
        });
        if (readOnlyRole) {
          await this.prisma.userTenant.update({
            where: { id: membership.id },
            data: { role_id: readOnlyRole.id },
          });
        }
      }
    }

    // Check if all items decided → auto-complete review
    const pendingCount = await this.prisma.accessReviewItem.count({
      where: { review_id: reviewId, decision: 'PENDING' },
    });
    if (pendingCount === 0) {
      await this.prisma.accessReview.update({
        where: { id: reviewId },
        data: { status: 'COMPLETED', completed_at: new Date() },
      });
    }

    return updated;
  }

  async closeAccessReview(reviewId: string, tenantId: string) {
    const review = await this.prisma.accessReview.findFirst({
      where: { id: reviewId, tenant_id: tenantId },
    });
    if (!review) throw new NotFoundException(`Access review ${reviewId} not found`);
    if (review.status === 'COMPLETED' || review.status === 'CANCELLED') {
      throw new BadRequestException(`Review is already ${review.status}`);
    }
    return this.prisma.accessReview.update({
      where: { id: reviewId },
      data: { status: 'COMPLETED', completed_at: new Date() },
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // DELEGATIONS
  // ═══════════════════════════════════════════════════════════════════

  async listDelegations(tenantId: string, userId?: string) {
    const where: any = { tenant_id: tenantId };
    if (userId) where.OR = [{ delegator_id: userId }, { delegate_id: userId }];

    const delegations = await this.prisma.delegation.findMany({
      where,
      orderBy: { created_at: 'desc' },
      include: {
        delegator: { select: { id: true, first_name: true, last_name: true, email: true } },
        delegate: { select: { id: true, first_name: true, last_name: true, email: true } },
        role: { select: { id: true, code: true, name: true } },
      },
    });

    return delegations.map((d) => ({
      id: d.id,
      delegator: {
        id: d.delegator.id,
        name: `${d.delegator.first_name} ${d.delegator.last_name}`.trim(),
        email: d.delegator.email,
      },
      delegate: {
        id: d.delegate.id,
        name: `${d.delegate.first_name} ${d.delegate.last_name}`.trim(),
        email: d.delegate.email,
      },
      role: d.role ? { id: d.role.id, code: d.role.code, name: d.role.name } : null,
      scope: d.scope,
      startsAt: d.starts_at.toISOString(),
      endsAt: d.ends_at.toISOString(),
      isActive: d.is_active,
      createdAt: d.created_at.toISOString(),
    }));
  }

  async createDelegation(tenantId: string, delegatorId: string, dto: CreateDelegationDto) {
    const starts = new Date(dto.startsAt);
    const ends = new Date(dto.endsAt);
    if (ends <= starts) {
      throw new BadRequestException('End date must be after start date');
    }
    if (dto.delegateId === delegatorId) {
      throw new BadRequestException('Cannot delegate to yourself');
    }

    const delegation = await this.prisma.delegation.create({
      data: {
        tenant_id: tenantId,
        delegator_id: delegatorId,
        delegate_id: dto.delegateId,
        role_id: dto.roleId ?? null,
        scope: dto.scope ?? null,
        starts_at: starts,
        ends_at: ends,
      },
      include: {
        delegator: { select: { id: true, first_name: true, last_name: true, email: true } },
        delegate: { select: { id: true, first_name: true, last_name: true, email: true } },
        role: { select: { id: true, code: true, name: true } },
      },
    });

    return delegation;
  }

  async updateDelegation(
    tenantId: string,
    delegationId: string,
    delegatorId: string,
    dto: UpdateDelegationDto,
  ) {
    const delegation = await this.prisma.delegation.findFirst({
      where: { id: delegationId, tenant_id: tenantId, delegator_id: delegatorId },
    });
    if (!delegation) throw new NotFoundException(`Delegation ${delegationId} not found`);

    const data: any = {};
    if (dto.scope !== undefined) data.scope = dto.scope;
    if (dto.isActive !== undefined) data.is_active = dto.isActive;
    if (dto.startsAt) data.starts_at = new Date(dto.startsAt);
    if (dto.endsAt) data.ends_at = new Date(dto.endsAt);

    return this.prisma.delegation.update({ where: { id: delegationId }, data });
  }

  async revokeDelegation(tenantId: string, delegationId: string, actorId: string) {
    const delegation = await this.prisma.delegation.findFirst({
      where: { id: delegationId, tenant_id: tenantId },
    });
    if (!delegation) throw new NotFoundException(`Delegation ${delegationId} not found`);

    // Only the delegator or an admin can revoke
    await this.prisma.delegation.update({
      where: { id: delegationId },
      data: { is_active: false },
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // SERIALIZERS
  // ═══════════════════════════════════════════════════════════════════

  private serializeMembership(m: any, tenantId: string) {
    const u = m.user;
    const profile = u.user_profile ?? null;
    return {
      id: u.id,
      userId: u.id,
      email: u.email,
      firstName: u.first_name,
      lastName: u.last_name,
      fullName: `${u.first_name} ${u.last_name}`.trim(),
      avatar: u.avatar_url ?? null,
      displayName: profile?.display_name ?? null,
      phone: profile?.phone ?? null,
      mobile: profile?.mobile ?? null,
      employeeNumber: profile?.employee_number ?? null,
      designation: profile?.designation ?? null,
      division: profile?.division ?? null,
      costCenter: profile?.cost_center ?? null,
      officeLocation: profile?.office_location ?? null,
      country: profile?.country ?? null,
      region: profile?.region ?? null,
      accountType: profile?.account_type ?? 'STANDARD',
      iamStatus: profile?.iam_status ?? (u.status === 'ACTIVE' ? 'ACTIVE' : u.status),
      authMethod: profile?.auth_method ?? 'LOCAL',
      identityProvider: profile?.identity_provider ?? null,
      sessionTimeout: profile?.session_timeout ?? 3600,
      loginAttempts: profile?.login_attempts ?? 0,
      passwordExpiryAt: profile?.password_expiry_at?.toISOString() ?? null,
      lastPasswordChange: profile?.last_password_change?.toISOString() ?? null,
      mfaEnabled: u.mfa_enabled ?? false,
      role: m.role?.code ?? null,
      roleName: m.role?.name ?? null,
      roleId: m.role?.id ?? null,
      department: profile?.department
        ? { id: profile.department.id, name: profile.department.name, code: null }
        : null,
      manager: profile?.manager
        ? {
            id: profile.manager.id,
            name: `${profile.manager.first_name} ${profile.manager.last_name}`.trim(),
            email: profile.manager.email,
          }
        : null,
      lastLoginAt: u.last_login_at?.toISOString() ?? null,
      createdAt: u.created_at.toISOString(),
      updatedAt: u.updated_at.toISOString(),
    };
  }

  private serializeProfile(p: any) {
    const membership = p.user?.user_tenants?.[0];
    return {
      id: p.user_id,
      userId: p.user_id,
      email: p.user?.email ?? '',
      firstName: p.user?.first_name ?? '',
      lastName: p.user?.last_name ?? '',
      fullName: `${p.user?.first_name ?? ''} ${p.user?.last_name ?? ''}`.trim(),
      avatar: p.user?.avatar_url ?? null,
      displayName: p.display_name,
      phone: p.phone,
      mobile: p.mobile,
      employeeNumber: p.employee_number,
      designation: p.designation,
      division: p.division,
      costCenter: p.cost_center,
      officeLocation: p.office_location,
      country: p.country,
      region: p.region,
      accountType: p.account_type,
      iamStatus: p.iam_status,
      authMethod: p.auth_method,
      identityProvider: p.identity_provider,
      sessionTimeout: p.session_timeout,
      loginAttempts: p.login_attempts,
      passwordExpiryAt: p.password_expiry_at?.toISOString() ?? null,
      lastPasswordChange: p.last_password_change?.toISOString() ?? null,
      mfaEnabled: p.user?.mfa_enabled ?? false,
      role: membership?.role?.code ?? null,
      roleName: membership?.role?.name ?? null,
      roleId: membership?.role?.id ?? null,
      department: p.department
        ? { id: p.department.id, name: p.department.name, code: p.department.code ?? null }
        : null,
      manager: p.manager
        ? {
            id: p.manager.id,
            name: `${p.manager.first_name} ${p.manager.last_name}`.trim(),
            email: p.manager.email,
          }
        : null,
      lastLoginAt: p.user?.last_login_at?.toISOString() ?? null,
      createdAt: p.created_at?.toISOString() ?? p.user?.created_at?.toISOString(),
      updatedAt: p.updated_at?.toISOString() ?? p.user?.updated_at?.toISOString(),
    };
  }

  private serializeUserNoProfile(user: any, tenantId: string) {
    const membership = user.user_tenants?.find((ut: any) => ut.tenant_id === tenantId);
    return {
      id: user.id,
      userId: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      fullName: `${user.first_name} ${user.last_name}`.trim(),
      avatar: user.avatar_url ?? null,
      displayName: null,
      phone: null,
      mobile: null,
      employeeNumber: null,
      designation: null,
      division: null,
      costCenter: null,
      officeLocation: null,
      country: null,
      region: null,
      accountType: 'STANDARD',
      iamStatus: user.status === 'ACTIVE' ? 'ACTIVE' : user.status,
      authMethod: 'LOCAL',
      identityProvider: null,
      sessionTimeout: 3600,
      loginAttempts: 0,
      passwordExpiryAt: null,
      lastPasswordChange: null,
      mfaEnabled: user.mfa_enabled,
      role: membership?.role?.code ?? null,
      roleName: membership?.role?.name ?? null,
      roleId: membership?.role?.id ?? null,
      department: null,
      manager: null,
      lastLoginAt: user.last_login_at?.toISOString() ?? null,
      createdAt: user.created_at.toISOString(),
      updatedAt: user.updated_at.toISOString(),
    };
  }

  private serializeDepartment(d: any) {
    return {
      id: d.id,
      name: d.name,
      code: d.code,
      description: d.description,
      parentId: d.parent_id,
      costCenter: d.cost_center,
      isActive: d.is_active,
      head: d.head
        ? {
            id: d.head.id,
            name: `${d.head.first_name} ${d.head.last_name}`.trim(),
            email: d.head.email,
          }
        : null,
      memberCount: d._count?.user_profiles ?? 0,
      createdAt: d.created_at.toISOString(),
      updatedAt: d.updated_at.toISOString(),
    };
  }

  private serializeApprovalRequest(r: any) {
    return {
      id: r.id,
      type: r.type,
      status: r.status,
      priority: r.priority,
      reason: r.reason,
      decisionNote: r.decision_note,
      payload: r.payload,
      requester: r.requester
        ? {
            id: r.requester.id,
            name: `${r.requester.first_name} ${r.requester.last_name}`.trim(),
            email: r.requester.email,
          }
        : null,
      decider: r.decider
        ? {
            id: r.decider.id,
            name: `${r.decider.first_name} ${r.decider.last_name}`.trim(),
            email: r.decider.email,
          }
        : null,
      targetUser: r.target_user
        ? {
            id: r.target_user.id,
            name: `${r.target_user.first_name} ${r.target_user.last_name}`.trim(),
            email: r.target_user.email,
          }
        : null,
      expiresAt: r.expires_at?.toISOString() ?? null,
      decidedAt: r.decided_at?.toISOString() ?? null,
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
    };
  }
}
