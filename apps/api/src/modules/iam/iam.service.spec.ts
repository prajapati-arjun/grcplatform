import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { IamService } from './iam.service';
import { PrismaService } from '../../database/prisma.service';
import {
  IamUserStatus,
  AccountType,
  AuthMethod,
  ApprovalRequestType,
  AccessReviewCycle,
  AccessReviewDecision,
} from './dto/iam.dto';

const TENANT_ID = 'tenant-uuid';
const USER_ID = 'user-uuid';
const ACTOR_ID = 'actor-uuid';

function makePrismaMock() {
  return {
    userProfile: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    userTenant: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    role: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    department: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    passwordPolicy: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    approvalRequest: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    accessReview: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    accessReviewItem: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
    },
    delegation: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    userSession: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    userLoginHistory: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };
}

describe('IamService', () => {
  let service: IamService;
  let prisma: ReturnType<typeof makePrismaMock>;

  beforeEach(async () => {
    prisma = makePrismaMock();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IamService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<IamService>(IamService);
  });

  // ── changeUserStatus ────────────────────────────────────────────

  describe('changeUserStatus', () => {
    it('activates a PENDING_APPROVAL user', async () => {
      prisma.userProfile.findFirst.mockResolvedValue({
        id: 'profile-id',
        iam_status: 'PENDING_APPROVAL',
        user_id: USER_ID,
      });
      prisma.userProfile.update.mockResolvedValue({});
      prisma.user.update.mockResolvedValue({});

      const result = await service.changeUserStatus(
        USER_ID,
        TENANT_ID,
        { status: IamUserStatus.ACTIVE },
        ACTOR_ID,
      );

      expect(result.previousStatus).toBe('PENDING_APPROVAL');
      expect(result.newStatus).toBe('ACTIVE');
      expect(prisma.userProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { iam_status: 'ACTIVE' } }),
      );
    });

    it('rejects invalid transitions', async () => {
      prisma.userProfile.findFirst.mockResolvedValue({
        id: 'p',
        iam_status: 'ARCHIVED',
        user_id: USER_ID,
      });

      await expect(
        service.changeUserStatus(USER_ID, TENANT_ID, { status: IamUserStatus.ACTIVE }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('suspends an active user', async () => {
      prisma.userProfile.findFirst.mockResolvedValue({
        id: 'p',
        iam_status: 'ACTIVE',
        user_id: USER_ID,
      });
      prisma.userProfile.update.mockResolvedValue({});
      prisma.user.update.mockResolvedValue({});

      const result = await service.changeUserStatus(
        USER_ID,
        TENANT_ID,
        { status: IamUserStatus.SUSPENDED, reason: 'Policy violation' },
        ACTOR_ID,
      );

      expect(result.newStatus).toBe('SUSPENDED');
    });

    it('creates profile if none exists for new status', async () => {
      prisma.userProfile.findFirst.mockResolvedValue(null);
      prisma.user.findFirst.mockResolvedValue({ id: USER_ID });
      prisma.userProfile.create.mockResolvedValue({});
      prisma.user.update.mockResolvedValue({});

      await service.changeUserStatus(
        USER_ID,
        TENANT_ID,
        { status: IamUserStatus.ACTIVE },
        ACTOR_ID,
      );

      expect(prisma.userProfile.create).toHaveBeenCalled();
    });
  });

  // ── assignRole ──────────────────────────────────────────────────

  describe('assignRole', () => {
    it('assigns a role to a user membership', async () => {
      prisma.userTenant.findFirst.mockResolvedValue({ id: 'ut-id', user_id: USER_ID });
      prisma.role.findFirst.mockResolvedValue({ id: 'role-id', code: 'AUDITOR' });
      prisma.userTenant.update.mockResolvedValue({});

      const result = await service.assignRole(
        USER_ID,
        TENANT_ID,
        { roleId: 'role-id', reason: 'Promoted' },
        ACTOR_ID,
      );

      expect(result.roleCode).toBe('AUDITOR');
      expect(prisma.userTenant.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { role_id: 'role-id' } }),
      );
    });

    it('throws NotFoundException when no membership', async () => {
      prisma.userTenant.findFirst.mockResolvedValue(null);
      prisma.role.findFirst.mockResolvedValue({ id: 'role-id', code: 'AUDITOR' });

      await expect(
        service.assignRole(USER_ID, TENANT_ID, { roleId: 'role-id' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFoundException when role not found', async () => {
      prisma.userTenant.findFirst.mockResolvedValue({ id: 'ut-id' });
      prisma.role.findFirst.mockResolvedValue(null);

      await expect(
        service.assignRole(USER_ID, TENANT_ID, { roleId: 'bad-role' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ── departments ─────────────────────────────────────────────────

  describe('createDepartment', () => {
    it('creates a department', async () => {
      prisma.department.findUnique.mockResolvedValue(null);
      prisma.department.create.mockResolvedValue({
        id: 'dept-id',
        name: 'Engineering',
        code: 'ENG',
        description: null,
        parent_id: null,
        cost_center: null,
        is_active: true,
        head: null,
        _count: { user_profiles: 0 },
        created_at: new Date(),
        updated_at: new Date(),
      });

      const result = await service.createDepartment(TENANT_ID, {
        name: 'Engineering',
        code: 'ENG',
      });

      expect(result.name).toBe('Engineering');
      expect(result.code).toBe('ENG');
    });

    it('rejects duplicate department codes', async () => {
      prisma.department.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(
        service.createDepartment(TENANT_ID, { name: 'Dup', code: 'ENG' }),
      ).rejects.toBeInstanceOf(Error);
    });
  });

  describe('deleteDepartment', () => {
    it('rejects deleting a department with members', async () => {
      prisma.department.findFirst.mockResolvedValue({
        id: 'dept-id',
        _count: { user_profiles: 5, children: 0 },
      });

      await expect(
        service.deleteDepartment(TENANT_ID, 'dept-id'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects deleting a department with children', async () => {
      prisma.department.findFirst.mockResolvedValue({
        id: 'dept-id',
        _count: { user_profiles: 0, children: 2 },
      });

      await expect(
        service.deleteDepartment(TENANT_ID, 'dept-id'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  // ── approvals ───────────────────────────────────────────────────

  describe('decideApprovalRequest', () => {
    it('approves a pending request', async () => {
      prisma.approvalRequest.findFirst.mockResolvedValue({
        id: 'ar-id',
        type: 'ROLE_CHANGE',
        target_user_id: null,
        status: 'PENDING',
      });
      prisma.approvalRequest.update.mockResolvedValue({
        id: 'ar-id',
        type: 'ROLE_CHANGE',
        status: 'APPROVED',
        priority: 'NORMAL',
        reason: null,
        decision_note: 'Looks good',
        payload: {},
        requester: { id: 'r', first_name: 'A', last_name: 'B', email: 'a@b.com' },
        decider: { id: 'd', first_name: 'C', last_name: 'D', email: 'c@d.com' },
        target_user: null,
        expires_at: null,
        decided_at: new Date(),
        created_at: new Date(),
        updated_at: new Date(),
      });

      const result = await service.decideApprovalRequest(
        TENANT_ID,
        'ar-id',
        ACTOR_ID,
        { decision: 'APPROVED', decisionNote: 'Looks good' },
      );

      expect(result.status).toBe('APPROVED');
    });

    it('rejects deciding a non-pending request', async () => {
      prisma.approvalRequest.findFirst.mockResolvedValue(null);

      await expect(
        service.decideApprovalRequest(TENANT_ID, 'ar-id', ACTOR_ID, { decision: 'APPROVED' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ── access reviews ──────────────────────────────────────────────

  describe('createAccessReview', () => {
    it('creates a review and generates items from memberships', async () => {
      prisma.accessReview.create.mockResolvedValue({ id: 'review-id', name: 'Q1 Review' });
      prisma.userTenant.findMany.mockResolvedValue([
        { user_id: 'u1', role_id: 'r1' },
        { user_id: 'u2', role_id: 'r1' },
      ]);
      prisma.accessReviewItem.createMany.mockResolvedValue({ count: 2 });

      const result = await service.createAccessReview(TENANT_ID, ACTOR_ID, {
        name: 'Q1 Review',
        cycle: AccessReviewCycle.QUARTERLY,
        reviewerId: 'reviewer-id',
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      });

      expect(result.itemCount).toBe(2);
      expect(prisma.accessReviewItem.createMany).toHaveBeenCalled();
    });
  });

  describe('decideAccessReviewItem', () => {
    it('certifies an item', async () => {
      prisma.accessReviewItem.findFirst.mockResolvedValue({
        id: 'item-id',
        review_id: 'rev-id',
        user_id: USER_ID,
        role_id: 'role-id',
        decision: 'PENDING',
      });
      prisma.accessReviewItem.update.mockResolvedValue({
        decision: 'CERTIFIED',
      });
      prisma.accessReviewItem.count.mockResolvedValue(0); // all decided
      prisma.accessReview.update.mockResolvedValue({});

      const result = await service.decideAccessReviewItem(
        'rev-id',
        'item-id',
        TENANT_ID,
        { decision: AccessReviewDecision.CERTIFIED },
      );

      expect(result.decision).toBe('CERTIFIED');
      // Should auto-complete review when no pending items remain
      expect(prisma.accessReview.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'COMPLETED' }) }),
      );
    });

    it('revokes role assignment when decision is REVOKED', async () => {
      prisma.accessReviewItem.findFirst.mockResolvedValue({
        id: 'item-id',
        review_id: 'rev-id',
        user_id: USER_ID,
        role_id: 'role-id',
        decision: 'PENDING',
      });
      prisma.accessReviewItem.update.mockResolvedValue({ decision: 'REVOKED' });
      prisma.accessReviewItem.count.mockResolvedValue(1);
      prisma.userTenant.findFirst.mockResolvedValue({ id: 'ut-id' });
      prisma.role.findFirst.mockResolvedValue({ id: 'readonly-id', code: 'READ_ONLY' });
      prisma.userTenant.update.mockResolvedValue({});

      await service.decideAccessReviewItem(
        'rev-id',
        'item-id',
        TENANT_ID,
        { decision: AccessReviewDecision.REVOKED },
      );

      expect(prisma.userTenant.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { role_id: 'readonly-id' } }),
      );
    });
  });

  // ── delegations ─────────────────────────────────────────────────

  describe('createDelegation', () => {
    it('rejects self-delegation', async () => {
      await expect(
        service.createDelegation(TENANT_ID, USER_ID, {
          delegateId: USER_ID,
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 86400000).toISOString(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects when end date is before start date', async () => {
      await expect(
        service.createDelegation(TENANT_ID, USER_ID, {
          delegateId: 'other-user',
          startsAt: new Date(Date.now() + 86400000).toISOString(),
          endsAt: new Date().toISOString(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('creates a valid delegation', async () => {
      prisma.delegation.create.mockResolvedValue({
        id: 'del-id',
        delegator_id: USER_ID,
        delegate_id: 'other-user',
        delegator: { id: USER_ID, first_name: 'Alice', last_name: 'Smith', email: 'a@s.com' },
        delegate: { id: 'other-user', first_name: 'Bob', last_name: 'Jones', email: 'b@j.com' },
        role: null,
        scope: null,
        starts_at: new Date(),
        ends_at: new Date(Date.now() + 86400000),
        is_active: true,
        created_at: new Date(),
        updated_at: new Date(),
      });

      const result = await service.createDelegation(TENANT_ID, USER_ID, {
        delegateId: 'other-user',
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 86400000).toISOString(),
      });

      expect(result.id).toBe('del-id');
    });
  });

  // ── password policy ─────────────────────────────────────────────

  describe('getPasswordPolicy', () => {
    it('returns existing policy', async () => {
      const policy = {
        tenant_id: TENANT_ID,
        min_length: 12,
        require_uppercase: true,
        require_lowercase: true,
        require_numbers: true,
        require_symbols: true,
        max_age_days: 60,
        history_count: 10,
        lockout_threshold: 3,
        lockout_duration_min: 15,
        mfa_required: true,
        session_timeout_min: 30,
        max_concurrent_sessions: 3,
      };
      prisma.passwordPolicy.findUnique.mockResolvedValue(policy);

      const result = await service.getPasswordPolicy(TENANT_ID);
      expect(result.min_length).toBe(12);
      expect(result.mfa_required).toBe(true);
    });

    it('returns defaults when no policy configured', async () => {
      prisma.passwordPolicy.findUnique.mockResolvedValue(null);
      const result = await service.getPasswordPolicy(TENANT_ID);
      expect(result.min_length).toBe(8);
      expect(result.mfa_required).toBe(false);
    });
  });

  // ── sessions ────────────────────────────────────────────────────

  describe('revokeAllSessions', () => {
    it('revokes all active sessions', async () => {
      prisma.userSession.updateMany.mockResolvedValue({ count: 3 });

      const result = await service.revokeAllSessions(USER_ID, TENANT_ID);
      expect(result.revokedCount).toBe(3);
    });
  });
});
