import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ExceptionsService } from './exceptions.service';
import { PrismaService } from '../../database/prisma.service';
import { ExceptionStatus, ExceptionType } from './dto/create-exception.dto';
import { ApproveExceptionDto } from './dto/approve-exception.dto';
import { RejectExceptionDto } from './dto/reject-exception.dto';
import { CloseExceptionDto } from './dto/close-exception.dto';
import { RevokeExceptionDto } from './dto/revoke-exception.dto';

// ── Fixtures ──────────────────────────────────────────────────

const TENANT_ID    = 'aaaaaaaa-0000-4000-a000-000000000001';
const USER_ID      = 'bbbbbbbb-0000-4000-a000-000000000002';
const APPROVER_ID  = 'cccccccc-0000-4000-a000-000000000003';
const EXCEPTION_ID = 'dddddddd-0000-4000-a000-000000000004';

function makeException(overrides: Partial<any> = {}): any {
  return {
    id:                  EXCEPTION_ID,
    tenant_id:           TENANT_ID,
    title:               'Test Exception',
    description:         'Description',
    exception_type:      ExceptionType.POLICY,
    category:            null,
    justification:       'This is a valid business justification',
    compensating_control: null,
    risk_impact:         null,
    rejection_reason:    null,
    closure_reason:      null,
    status:              ExceptionStatus.DRAFT,
    requested_by_id:     USER_ID,
    approved_by_id:      null,
    approved_at:         null,
    valid_from:          new Date('2026-01-01'),
    valid_until:         new Date('2027-01-01'),
    renewal_date:        null,
    archived_at:         null,
    deleted_at:          null,
    metadata:            {},
    created_at:          new Date('2026-06-20'),
    updated_at:          new Date('2026-06-20'),
    version:             1,
    requested_by:        { id: USER_ID, first_name: 'Alice', last_name: 'Smith', email: 'alice@test.com' },
    approved_by:         null,
    control:             null,
    requirement:         null,
    ...overrides,
  };
}

function buildPrismaMock() {
  return {
    exception: {
      findMany:    jest.fn(),
      findFirst:   jest.fn(),
      findUniqueOrThrow: jest.fn(),
      count:       jest.fn(),
      groupBy:     jest.fn(),
      create:      jest.fn(),
      update:      jest.fn(),
      updateMany:  jest.fn(),
      delete:      jest.fn(),
    },
  };
}

describe('ExceptionsService', () => {
  let service: ExceptionsService;
  let prisma: ReturnType<typeof buildPrismaMock>;

  beforeEach(async () => {
    prisma = buildPrismaMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExceptionsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ExceptionsService>(ExceptionsService);
  });

  // ── findAll ───────────────────────────────────────────────

  describe('findAll', () => {
    it('returns paginated exceptions scoped to tenant', async () => {
      const row = makeException();
      prisma.exception.findMany.mockResolvedValue([row]);
      prisma.exception.count.mockResolvedValue(1);

      const result = await service.findAll(TENANT_ID, { limit: 20 } as any);

      expect(prisma.exception.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tenant_id: TENANT_ID, deleted_at: null }) }),
      );
      expect(result.total).toBe(1);
      expect(result.data[0].id).toBe(EXCEPTION_ID);
    });

    it('excludes soft-deleted rows by default', async () => {
      prisma.exception.findMany.mockResolvedValue([]);
      prisma.exception.count.mockResolvedValue(0);

      await service.findAll(TENANT_ID, {} as any);

      const where = prisma.exception.findMany.mock.calls[0][0].where;
      expect(where.deleted_at).toBe(null);
    });

    it('includes deleted rows when includeDeleted = true', async () => {
      prisma.exception.findMany.mockResolvedValue([]);
      prisma.exception.count.mockResolvedValue(0);

      await service.findAll(TENANT_ID, { includeDeleted: true } as any);

      const where = prisma.exception.findMany.mock.calls[0][0].where;
      expect(where.deleted_at).toBeUndefined();
    });

    it('applies status filter', async () => {
      prisma.exception.findMany.mockResolvedValue([]);
      prisma.exception.count.mockResolvedValue(0);

      await service.findAll(TENANT_ID, { status: ExceptionStatus.APPROVED } as any);

      const where = prisma.exception.findMany.mock.calls[0][0].where;
      expect(where.status).toBe(ExceptionStatus.APPROVED);
    });

    it('applies full-text search across title, description, justification, and category', async () => {
      prisma.exception.findMany.mockResolvedValue([]);
      prisma.exception.count.mockResolvedValue(0);

      await service.findAll(TENANT_ID, { search: 'legacy' } as any);

      const where = prisma.exception.findMany.mock.calls[0][0].where;
      expect(where.OR).toHaveLength(4); // title, description, justification, category
    });

    it('FIX: uses AND[] for metadata JSON filters so department+riskLevel can coexist', async () => {
      prisma.exception.findMany.mockResolvedValue([]);
      prisma.exception.count.mockResolvedValue(0);

      await service.findAll(TENANT_ID, { department: 'Engineering', riskLevel: 'HIGH' } as any);

      const where = prisma.exception.findMany.mock.calls[0][0].where;
      // Both filters must appear in AND[], not as two sequential assignments
      expect(Array.isArray(where.AND)).toBe(true);
      expect(where.AND).toHaveLength(2);
      expect(where.AND[0]).toEqual({ metadata: { path: ['department'], equals: 'Engineering' } });
      expect(where.AND[1]).toEqual({ metadata: { path: ['riskLevel'],  equals: 'HIGH'        } });
      // The root metadata property must NOT be set (it was being overwritten before)
      expect(where.metadata).toBeUndefined();
    });

    it('uses single AND entry when only department filter is present', async () => {
      prisma.exception.findMany.mockResolvedValue([]);
      prisma.exception.count.mockResolvedValue(0);

      await service.findAll(TENANT_ID, { department: 'Engineering' } as any);

      const where = prisma.exception.findMany.mock.calls[0][0].where;
      expect(where.AND).toHaveLength(1);
    });
  });

  // ── findOne ───────────────────────────────────────────────

  describe('findOne', () => {
    it('returns serialized exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException());
      const result = await service.findOne(EXCEPTION_ID, TENANT_ID);
      expect(result.id).toBe(EXCEPTION_ID);
      expect(result.exceptionType).toBe(ExceptionType.POLICY);
    });

    it('throws NotFoundException when not found', async () => {
      prisma.exception.findFirst.mockResolvedValue(null);
      await expect(service.findOne('non-existent', TENANT_ID)).rejects.toThrow(NotFoundException);
    });

    it('scopes lookup to tenant', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException());
      await service.findOne(EXCEPTION_ID, TENANT_ID);
      expect(prisma.exception.findFirst.mock.calls[0][0].where.tenant_id).toBe(TENANT_ID);
    });

    it('surfaces assetId from metadata', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ metadata: { assetId: 'asset-uuid-1' } }));
      const result = await service.findOne(EXCEPTION_ID, TENANT_ID);
      expect(result.assetId).toBe('asset-uuid-1');
    });
  });

  // ── create ────────────────────────────────────────────────

  describe('create', () => {
    it('creates exception in DRAFT status', async () => {
      const row = makeException();
      prisma.exception.create.mockResolvedValue(row);

      const result = await service.create(TENANT_ID, {
        title:         'My Exception',
        justification: 'Business reason here for this exception',
        exceptionType: ExceptionType.POLICY,
        expiresAt:     '2027-12-31',
      } as any, USER_ID);

      expect(prisma.exception.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status:          ExceptionStatus.DRAFT,
            tenant_id:       TENANT_ID,
            requested_by_id: USER_ID,
          }),
        }),
      );
      expect(result.id).toBe(EXCEPTION_ID);
    });

    it('throws BadRequestException for invalid expiresAt', async () => {
      await expect(service.create(TENANT_ID, {
        title:         'X',
        justification: 'Y',
        exceptionType: ExceptionType.POLICY,
        expiresAt:     'not-a-date',
      } as any, USER_ID)).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when expiresAt is before validFrom', async () => {
      await expect(service.create(TENANT_ID, {
        title:         'X',
        justification: 'Y',
        exceptionType: ExceptionType.POLICY,
        validFrom:     '2027-01-01',
        expiresAt:     '2026-01-01',
      } as any, USER_ID)).rejects.toThrow(BadRequestException);
    });

    it('stores cross-module IDs in metadata', async () => {
      const row = makeException({ metadata: { riskId: 'risk-001', policyId: 'pol-001' } });
      prisma.exception.create.mockResolvedValue(row);

      await service.create(TENANT_ID, {
        title:         'X',
        justification: 'Business justification text',
        exceptionType: ExceptionType.POLICY,
        expiresAt:     '2027-01-01',
        riskId:        'risk-001',
        policyId:      'pol-001',
      } as any, USER_ID);

      const createData = prisma.exception.create.mock.calls[0][0].data;
      expect(createData.metadata.riskId).toBe('risk-001');
      expect(createData.metadata.policyId).toBe('pol-001');
    });

    it('stores assetId in metadata', async () => {
      const row = makeException({ metadata: { assetId: 'asset-001' } });
      prisma.exception.create.mockResolvedValue(row);

      await service.create(TENANT_ID, {
        title:         'Asset Exception',
        justification: 'Asset requires an exception',
        exceptionType: ExceptionType.TECHNICAL,
        expiresAt:     '2027-01-01',
        assetId:       'asset-001',
      } as any, USER_ID);

      const createData = prisma.exception.create.mock.calls[0][0].data;
      expect(createData.metadata.assetId).toBe('asset-001');
    });
  });

  // ── update ────────────────────────────────────────────────

  describe('update', () => {
    it('updates title and version-increments', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));
      const updated = makeException({ title: 'Updated', version: 2 });
      prisma.exception.update.mockResolvedValue(updated);

      const result = await service.update(EXCEPTION_ID, TENANT_ID, { title: 'Updated' } as any, USER_ID);
      expect(result.title).toBe('Updated');
      expect(prisma.exception.update.mock.calls[0][0].data.version).toEqual({ increment: 1 });
    });

    it('uses tenant_id in update where clause (tenant isolation)', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));
      prisma.exception.update.mockResolvedValue(makeException());

      await service.update(EXCEPTION_ID, TENANT_ID, { title: 'X' } as any, USER_ID);

      const updateWhere = prisma.exception.update.mock.calls[0][0].where;
      expect(updateWhere.tenant_id).toBe(TENANT_ID);
    });

    it('throws BadRequestException for APPROVED status', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      await expect(service.update(EXCEPTION_ID, TENANT_ID, { title: 'X' } as any, USER_ID))
        .rejects.toThrow(BadRequestException);
    });

    it('merges metadata patch without overwriting unrelated fields', async () => {
      const existingMeta = { riskId: 'r1', policyId: 'p1' };
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT, metadata: existingMeta }));
      prisma.exception.update.mockResolvedValue(makeException({ metadata: { riskId: 'r1', policyId: 'p2', updatedById: USER_ID } }));

      await service.update(EXCEPTION_ID, TENANT_ID, { policyId: 'p2' } as any, USER_ID);

      const newMeta = prisma.exception.update.mock.calls[0][0].data.metadata;
      expect(newMeta.riskId).toBe('r1');
      expect(newMeta.policyId).toBe('p2');
    });
  });

  // ── softDelete ────────────────────────────────────────────

  describe('softDelete', () => {
    it('sets deleted_at instead of hard-deleting', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));
      prisma.exception.update.mockResolvedValue(makeException());

      await service.softDelete(EXCEPTION_ID, TENANT_ID);

      expect(prisma.exception.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ deleted_at: expect.any(Date) }),
        }),
      );
      expect(prisma.exception.delete).not.toHaveBeenCalled();
    });

    it('throws BadRequestException for APPROVED exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      await expect(service.softDelete(EXCEPTION_ID, TENANT_ID)).rejects.toThrow(BadRequestException);
    });

    it('FIX: throws BadRequestException for CLOSED exception (audit trail protection)', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.CLOSED }));
      await expect(service.softDelete(EXCEPTION_ID, TENANT_ID)).rejects.toThrow(BadRequestException);
    });

    it('FIX: throws BadRequestException for REVOKED exception (audit trail protection)', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.REVOKED }));
      await expect(service.softDelete(EXCEPTION_ID, TENANT_ID)).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when not found', async () => {
      prisma.exception.findFirst.mockResolvedValue(null);
      await expect(service.softDelete(EXCEPTION_ID, TENANT_ID)).rejects.toThrow(NotFoundException);
    });

    it('allows deleting REJECTED exceptions', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.REJECTED }));
      prisma.exception.update.mockResolvedValue(makeException());

      await service.softDelete(EXCEPTION_ID, TENANT_ID);
      expect(prisma.exception.update).toHaveBeenCalled();
    });
  });

  // ── submit ────────────────────────────────────────────────

  describe('submit', () => {
    it('transitions DRAFT → SUBMITTED', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.SUBMITTED }));

      await service.submit(EXCEPTION_ID, TENANT_ID, USER_ID);
      expect(prisma.exception.update.mock.calls[0][0].data.status).toBe(ExceptionStatus.SUBMITTED);
    });

    it('throws ForbiddenException if non-requestor submits', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT, requested_by_id: 'someone-else' }));
      await expect(service.submit(EXCEPTION_ID, TENANT_ID, USER_ID)).rejects.toThrow(ForbiddenException);
    });

    it('throws BadRequestException for invalid transition (APPROVED → SUBMITTED)', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      await expect(service.submit(EXCEPTION_ID, TENANT_ID, USER_ID)).rejects.toThrow(BadRequestException);
    });
  });

  // ── withdraw ──────────────────────────────────────────────

  describe('withdraw', () => {
    it('transitions SUBMITTED → DRAFT', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.SUBMITTED }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));

      await service.withdraw(EXCEPTION_ID, TENANT_ID, USER_ID);
      expect(prisma.exception.update.mock.calls[0][0].data.status).toBe(ExceptionStatus.DRAFT);
    });

    it('transitions UNDER_REVIEW → DRAFT', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.UNDER_REVIEW }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));

      await service.withdraw(EXCEPTION_ID, TENANT_ID, USER_ID);
      expect(prisma.exception.update.mock.calls[0][0].data.status).toBe(ExceptionStatus.DRAFT);
    });

    it('throws ForbiddenException if non-requestor attempts withdrawal', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.SUBMITTED, requested_by_id: 'other-user' }));
      await expect(service.withdraw(EXCEPTION_ID, TENANT_ID, USER_ID)).rejects.toThrow(ForbiddenException);
    });

    it('throws BadRequestException for APPROVED exceptions (cannot withdraw once approved)', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      await expect(service.withdraw(EXCEPTION_ID, TENANT_ID, USER_ID)).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException for DRAFT exceptions (nothing to withdraw)', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));
      await expect(service.withdraw(EXCEPTION_ID, TENANT_ID, USER_ID)).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when exception does not exist', async () => {
      prisma.exception.findFirst.mockResolvedValue(null);
      await expect(service.withdraw(EXCEPTION_ID, TENANT_ID, USER_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // ── approve ───────────────────────────────────────────────

  describe('approve', () => {
    it('approves a submitted exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.SUBMITTED }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));

      await service.approve(EXCEPTION_ID, TENANT_ID, APPROVER_ID, {} as ApproveExceptionDto);
      expect(prisma.exception.update.mock.calls[0][0].data.status).toBe(ExceptionStatus.APPROVED);
      expect(prisma.exception.update.mock.calls[0][0].data.approved_by_id).toBe(APPROVER_ID);
    });

    it('prevents self-approval', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.SUBMITTED, requested_by_id: APPROVER_ID }));
      await expect(service.approve(EXCEPTION_ID, TENANT_ID, APPROVER_ID, {} as ApproveExceptionDto))
        .rejects.toThrow(ForbiddenException);
    });

    it('throws BadRequestException for non-approvable status', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));
      await expect(service.approve(EXCEPTION_ID, TENANT_ID, APPROVER_ID, {} as ApproveExceptionDto))
        .rejects.toThrow(BadRequestException);
    });

    it('approves RENEWAL_REQUESTED with RENEWED status', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.RENEWAL_REQUESTED }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.RENEWED }));

      await service.approve(EXCEPTION_ID, TENANT_ID, APPROVER_ID, {} as ApproveExceptionDto);
      expect(prisma.exception.update.mock.calls[0][0].data.status).toBe(ExceptionStatus.RENEWED);
    });
  });

  // ── reject ────────────────────────────────────────────────

  describe('reject', () => {
    it('rejects a submitted exception with reason', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.SUBMITTED }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.REJECTED, rejection_reason: 'Insufficient justification' }));

      await service.reject(EXCEPTION_ID, TENANT_ID, APPROVER_ID, { reason: 'Insufficient justification' } as RejectExceptionDto);

      const updateData = prisma.exception.update.mock.calls[0][0].data;
      expect(updateData.status).toBe(ExceptionStatus.REJECTED);
      expect(updateData.rejection_reason).toBe('Insufficient justification');
    });

    it('throws BadRequestException for non-rejectable status', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.CLOSED }));
      await expect(service.reject(EXCEPTION_ID, TENANT_ID, APPROVER_ID, { reason: 'x' } as any))
        .rejects.toThrow(BadRequestException);
    });
  });

  // ── close ─────────────────────────────────────────────────

  describe('close', () => {
    it('closes an approved exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.CLOSED }));

      await service.close(EXCEPTION_ID, TENANT_ID, { reason: 'Risk addressed' }, APPROVER_ID);

      const updateData = prisma.exception.update.mock.calls[0][0].data;
      expect(updateData.status).toBe(ExceptionStatus.CLOSED);
      expect(updateData.closure_reason).toBe('Risk addressed');
    });

    it('closes an active exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.ACTIVE }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.CLOSED }));

      await service.close(EXCEPTION_ID, TENANT_ID, {}, APPROVER_ID);
      expect(prisma.exception.update.mock.calls[0][0].data.status).toBe(ExceptionStatus.CLOSED);
    });

    it('records closedById and closedAt in metadata', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED, metadata: { existingKey: 'value' } }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.CLOSED }));

      await service.close(EXCEPTION_ID, TENANT_ID, { reason: 'Done' }, APPROVER_ID);

      const metadata = prisma.exception.update.mock.calls[0][0].data.metadata;
      expect(metadata.closedById).toBe(APPROVER_ID);
      expect(metadata.closedAt).toBeDefined();
      expect(metadata.existingKey).toBe('value'); // must not lose existing metadata
    });

    it('throws BadRequestException for non-closable status (DRAFT)', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));
      await expect(service.close(EXCEPTION_ID, TENANT_ID, {}, APPROVER_ID)).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException for already CLOSED exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.CLOSED }));
      await expect(service.close(EXCEPTION_ID, TENANT_ID, {}, APPROVER_ID)).rejects.toThrow(BadRequestException);
    });
  });

  // ── revoke ────────────────────────────────────────────────

  describe('revoke', () => {
    it('revokes an approved exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.REVOKED }));

      await service.revoke(EXCEPTION_ID, TENANT_ID, { reason: 'Policy changed' } as RevokeExceptionDto, APPROVER_ID);

      const updateData = prisma.exception.update.mock.calls[0][0].data;
      expect(updateData.status).toBe(ExceptionStatus.REVOKED);
      expect(updateData.closure_reason).toBe('Policy changed');
    });

    it('revokes an active exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.ACTIVE }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.REVOKED }));

      await service.revoke(EXCEPTION_ID, TENANT_ID, { reason: 'Security incident' } as RevokeExceptionDto, APPROVER_ID);
      expect(prisma.exception.update.mock.calls[0][0].data.status).toBe(ExceptionStatus.REVOKED);
    });

    it('records revocationReason and revokedById in metadata', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED, metadata: {} }));
      prisma.exception.update.mockResolvedValue(makeException());

      await service.revoke(EXCEPTION_ID, TENANT_ID, { reason: 'Control failed', notes: 'Audit finding' } as RevokeExceptionDto, APPROVER_ID);

      const metadata = prisma.exception.update.mock.calls[0][0].data.metadata;
      expect(metadata.revokedById).toBe(APPROVER_ID);
      expect(metadata.revocationReason).toBe('Control failed');
      expect(metadata.revocationNotes).toBe('Audit finding');
    });

    it('throws BadRequestException for non-revokable status (EXPIRED)', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.EXPIRED }));
      await expect(service.revoke(EXCEPTION_ID, TENANT_ID, { reason: 'x' } as any, APPROVER_ID))
        .rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException for DRAFT exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));
      await expect(service.revoke(EXCEPTION_ID, TENANT_ID, { reason: 'x' } as any, APPROVER_ID))
        .rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when exception not found', async () => {
      prisma.exception.findFirst.mockResolvedValue(null);
      await expect(service.revoke(EXCEPTION_ID, TENANT_ID, { reason: 'x' } as any, APPROVER_ID))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ── archive ───────────────────────────────────────────────

  describe('archive', () => {
    it('sets ARCHIVED status and archived_at', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.ARCHIVED }));

      await service.archive(EXCEPTION_ID, TENANT_ID, {});

      const updateData = prisma.exception.update.mock.calls[0][0].data;
      expect(updateData.status).toBe(ExceptionStatus.ARCHIVED);
      expect(updateData.archived_at).toBeInstanceOf(Date);
    });

    it('records previousStatus in metadata', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.ARCHIVED }));

      await service.archive(EXCEPTION_ID, TENANT_ID, { reason: 'Superseded' });

      const metadata = prisma.exception.update.mock.calls[0][0].data.metadata;
      expect(metadata.previousStatus).toBe(ExceptionStatus.APPROVED);
      expect(metadata.archiveReason).toBe('Superseded');
    });

    it('throws ConflictException if already archived', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.ARCHIVED }));
      await expect(service.archive(EXCEPTION_ID, TENANT_ID, {})).rejects.toThrow(ConflictException);
    });
  });

  // ── restore ───────────────────────────────────────────────

  describe('restore', () => {
    it('restores to previousStatus', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({
        status: ExceptionStatus.ARCHIVED,
        metadata: { previousStatus: ExceptionStatus.APPROVED },
      }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));

      await service.restore(EXCEPTION_ID, TENANT_ID);

      const updateData = prisma.exception.update.mock.calls[0][0].data;
      expect(updateData.status).toBe(ExceptionStatus.APPROVED);
      expect(updateData.archived_at).toBeNull();
    });

    it('defaults to DRAFT if previousStatus is missing', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.ARCHIVED, metadata: {} }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));

      await service.restore(EXCEPTION_ID, TENANT_ID);
      expect(prisma.exception.update.mock.calls[0][0].data.status).toBe(ExceptionStatus.DRAFT);
    });

    it('throws BadRequestException for non-archived exception', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      await expect(service.restore(EXCEPTION_ID, TENANT_ID)).rejects.toThrow(BadRequestException);
    });
  });

  // ── duplicate ─────────────────────────────────────────────

  describe('duplicate', () => {
    it('creates copy with DRAFT status and "(Copy)" suffix', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException());
      const copy = makeException({ id: 'copy-id', title: 'Test Exception (Copy)', status: ExceptionStatus.DRAFT });
      prisma.exception.create.mockResolvedValue(copy);

      const result = await service.duplicate(EXCEPTION_ID, TENANT_ID, USER_ID);

      expect(result.id).toBe('copy-id');
      const createData = prisma.exception.create.mock.calls[0][0].data;
      expect(createData.title).toBe('Test Exception (Copy)');
      expect(createData.status).toBe(ExceptionStatus.DRAFT);
      expect(createData.metadata.duplicatedFrom).toBe(EXCEPTION_ID);
    });
  });

  // ── renew ─────────────────────────────────────────────────

  describe('renew', () => {
    it('transitions APPROVED → RENEWAL_REQUESTED', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.RENEWAL_REQUESTED }));

      await service.renew(EXCEPTION_ID, TENANT_ID, { expiresAt: '2028-12-31' } as any, USER_ID);

      expect(prisma.exception.update.mock.calls[0][0].data.status).toBe(ExceptionStatus.RENEWAL_REQUESTED);
    });

    it('appends renewal history to metadata', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.APPROVED, metadata: { renewalHistory: [] } }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.RENEWAL_REQUESTED }));

      await service.renew(EXCEPTION_ID, TENANT_ID, { expiresAt: '2028-01-01', justification: 'Need more time' } as any, USER_ID);

      const metadata = prisma.exception.update.mock.calls[0][0].data.metadata;
      expect(metadata.renewalHistory).toHaveLength(1);
      expect(metadata.renewalHistory[0].justification).toBe('Need more time');
    });

    it('FIX: does NOT reset requested_by_id when renewing', async () => {
      const ORIGINAL_OWNER = 'original-owner-id';
      prisma.exception.findFirst.mockResolvedValue(makeException({
        status: ExceptionStatus.APPROVED,
        requested_by_id: ORIGINAL_OWNER,
        metadata: {},
      }));
      prisma.exception.update.mockResolvedValue(makeException({ status: ExceptionStatus.RENEWAL_REQUESTED }));

      await service.renew(EXCEPTION_ID, TENANT_ID, { expiresAt: '2028-01-01' } as any, USER_ID);

      const updateData = prisma.exception.update.mock.calls[0][0].data;
      // requested_by_id must NOT appear in the update — original owner is preserved
      expect(updateData.requested_by_id).toBeUndefined();
    });

    it('throws BadRequestException for non-renewable status (DRAFT)', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ status: ExceptionStatus.DRAFT }));
      await expect(service.renew(EXCEPTION_ID, TENANT_ID, { expiresAt: '2028-01-01' } as any, USER_ID))
        .rejects.toThrow(BadRequestException);
    });
  });

  // ── getMetrics ────────────────────────────────────────────

  describe('getMetrics', () => {
    it('returns aggregated metrics object', async () => {
      prisma.exception.count.mockResolvedValue(10);
      prisma.exception.groupBy.mockResolvedValue([
        { status: ExceptionStatus.APPROVED, _count: { id: 4 } },
        { status: ExceptionStatus.DRAFT,    _count: { id: 6 } },
      ]);

      const metrics = await service.getMetrics(TENANT_ID);

      expect(metrics.total).toBe(10);
      expect(metrics.approved).toBe(4);
      expect(metrics.draft).toBe(6);
    });

    it('includes byType breakdown', async () => {
      prisma.exception.count.mockResolvedValue(5);
      prisma.exception.groupBy
        .mockResolvedValueOnce([{ status: ExceptionStatus.APPROVED, _count: { id: 5 } }])
        .mockResolvedValueOnce([{ exception_type: ExceptionType.POLICY, _count: { id: 3 } }]);

      const metrics = await service.getMetrics(TENANT_ID);
      expect(metrics.byType).toBeDefined();
      expect((metrics.byType as any)['POLICY']).toBe(3);
    });

    it('FIX: highRisk counts query uses OR for HIGH and CRITICAL risk levels', async () => {
      prisma.exception.count
        .mockResolvedValueOnce(50) // total
        .mockResolvedValueOnce(5)  // expiringSoon
        .mockResolvedValueOnce(3)  // expired
        .mockResolvedValueOnce(8); // highRisk (HIGH + CRITICAL combined)
      prisma.exception.groupBy.mockResolvedValue([]);

      const metrics = await service.getMetrics(TENANT_ID);

      // Find the highRisk count call — it should use OR with both HIGH and CRITICAL
      const countCalls = prisma.exception.count.mock.calls;
      const highRiskCall = countCalls.find((call: any) =>
        call[0]?.where?.OR?.some((c: any) =>
          c?.metadata?.path?.[0] === 'riskLevel',
        ),
      );
      expect(highRiskCall).toBeDefined();
      const orConditions = highRiskCall[0].where.OR;
      expect(orConditions).toHaveLength(2);
      expect(orConditions[0]).toEqual({ metadata: { path: ['riskLevel'], equals: 'HIGH' } });
      expect(orConditions[1]).toEqual({ metadata: { path: ['riskLevel'], equals: 'CRITICAL' } });
    });

    it('includes revoked count in returned metrics', async () => {
      prisma.exception.count.mockResolvedValue(0);
      prisma.exception.groupBy.mockResolvedValue([
        { status: ExceptionStatus.REVOKED, _count: { id: 2 } },
      ]);

      const metrics = await service.getMetrics(TENANT_ID);
      expect(metrics.revoked).toBe(2);
    });
  });

  // ── bulkUpdate ────────────────────────────────────────────

  describe('bulkUpdate', () => {
    it('returns succeeded/failed counts', async () => {
      prisma.exception.findFirst.mockResolvedValue(makeException({ metadata: {} }));
      prisma.exception.update.mockResolvedValue(makeException());

      const result = await service.bulkUpdate(
        TENANT_ID,
        { ids: [EXCEPTION_ID, 'other-id'], data: { status: ExceptionStatus.UNDER_REVIEW } } as any,
        USER_ID,
      );

      expect(result.succeeded).toBe(2);
      expect(result.failed).toBe(0);
    });

    it('FIX: merges metadata instead of overwriting when updating department', async () => {
      const existingMeta = { riskId: 'r1', policyId: 'p1' };
      prisma.exception.findFirst.mockResolvedValue(makeException({ metadata: existingMeta }));
      prisma.exception.update.mockResolvedValue(makeException());

      await service.bulkUpdate(
        TENANT_ID,
        { ids: [EXCEPTION_ID], data: { department: 'Finance' } } as any,
        USER_ID,
      );

      const updateData = prisma.exception.update.mock.calls[0][0].data;
      // Must retain existing keys and add department
      expect(updateData.metadata.riskId).toBe('r1');
      expect(updateData.metadata.policyId).toBe('p1');
      expect(updateData.metadata.department).toBe('Finance');
    });

    it('records failures gracefully without throwing', async () => {
      prisma.exception.findFirst
        .mockResolvedValueOnce(makeException({ metadata: {} }))
        .mockResolvedValueOnce(null); // second id not found

      prisma.exception.update.mockResolvedValue(makeException());

      const result = await service.bulkUpdate(
        TENANT_ID,
        { ids: [EXCEPTION_ID, 'bad-id'], data: { status: ExceptionStatus.UNDER_REVIEW } } as any,
        USER_ID,
      );

      expect(result.succeeded).toBe(1);
      expect(result.failed).toBe(1);
      expect(result.errors).toHaveLength(1);
    });
  });
});
