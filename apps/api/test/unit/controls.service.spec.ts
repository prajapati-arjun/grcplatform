/**
 * Unit Tests — ControlsService
 *
 * Tests the ControlsService in isolation using mocked Prisma and dependencies.
 * Integration tests for the full HTTP layer live in test/integration/controls.e2e-spec.ts
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ControlsService } from '../../src/modules/controls/controls.service';
import { PrismaService } from '../../src/database/prisma.service';
import { CreateControlDto, ControlStatus } from '../../src/modules/controls/dto/create-control.dto';
import { UpdateControlDto } from '../../src/modules/controls/dto/update-control.dto';
import { PaginationQueryDto } from '../../src/common/dto/pagination.dto';

// ─────────────────────────────────────────────────────────────────────────────
// Test Fixtures & Factories
// ─────────────────────────────────────────────────────────────────────────────

const TENANT_ID = '11111111-1111-1111-1111-111111111111';
const USER_ID = '22222222-2222-2222-2222-222222222222';
const OTHER_TENANT_ID = '33333333-3333-3333-3333-333333333333';

function buildCreateControlDto(overrides: Partial<CreateControlDto> = {}): CreateControlDto {
  return {
    code: 'AC-001',
    title: 'Multi-Factor Authentication',
    description: 'All accounts must use MFA.',
    category: 'Access Control',
    ownerUserId: USER_ID,
    approverUserId: USER_ID,
    automationLevel: 'MANUAL',
    frequency: 'MONTHLY',
    status: ControlStatus.DRAFT,
    ...overrides,
  } as CreateControlDto;
}

function buildControl(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'aaaabbbb-cccc-dddd-eeee-ffffgggggggg',
    tenant_id: TENANT_ID,
    code: 'AC-001',
    title: 'Multi-Factor Authentication',
    description: 'All accounts must use MFA.',
    category: 'Access Control',
    automation_level: 'MANUAL',
    frequency: 'MONTHLY',
    status: 'DRAFT',
    health_score: null,
    owner_user_id: USER_ID,
    approver_user_id: USER_ID,
    created_by: USER_ID,
    updated_by: USER_ID,
    version: 1,
    deleted_at: null,
    created_at: new Date('2026-01-01T00:00:00Z'),
    updated_at: new Date('2026-01-01T00:00:00Z'),
    owner: { id: USER_ID, first_name: 'Test', last_name: 'User', email: 'test@example.com' },
    requirement_mappings: [],
    _count: { tests: 0, requirement_mappings: 0 },
    ...overrides,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Mock PrismaService
// ─────────────────────────────────────────────────────────────────────────────

const mockPrisma = {
  control: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite
// ─────────────────────────────────────────────────────────────────────────────

describe('ControlsService', () => {
  let service: ControlsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ControlsService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    service = module.get<ControlsService>(ControlsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ──────────────────────────────────────────────────────────────────────────
  // createControl
  // ──────────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('should create a control when provided valid data', async () => {
      const dto = buildCreateControlDto();
      const expectedControl = buildControl();

      mockPrisma.control.findFirst.mockResolvedValueOnce(null); // No existing
      mockPrisma.control.create.mockResolvedValueOnce(expectedControl);

      const result = await service.create(TENANT_ID, dto, USER_ID);

      expect(mockPrisma.control.findFirst).toHaveBeenCalledWith({
        where: { tenant_id: TENANT_ID, code: dto.code, deleted_at: null },
      });
      expect(mockPrisma.control.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenant_id: TENANT_ID,
            code: dto.code,
            title: dto.title,
            created_by: USER_ID,
            updated_by: USER_ID,
          }),
        }),
      );
      expect(result).toEqual(expectedControl);
    });

    it('should throw ConflictException when a control with the same code already exists', async () => {
      const dto = buildCreateControlDto({ code: 'AC-001' });
      const existingControl = buildControl();

      mockPrisma.control.findFirst.mockResolvedValueOnce(existingControl); // Duplicate found

      await expect(service.create(TENANT_ID, dto, USER_ID)).rejects.toThrow(ConflictException);
      await expect(service.create(TENANT_ID, dto, USER_ID)).rejects.toThrow(
        'Control with code "AC-001" already exists',
      );

      expect(mockPrisma.control.create).not.toHaveBeenCalled();
    });

    it('should allow the same control code in different tenants', async () => {
      const dto = buildCreateControlDto({ code: 'AC-001' });
      const controlInOtherTenant = buildControl({ tenant_id: OTHER_TENANT_ID });

      // findFirst called with THIS tenant's ID — returns null (no conflict)
      mockPrisma.control.findFirst.mockResolvedValueOnce(null);
      mockPrisma.control.create.mockResolvedValueOnce(buildControl());

      const result = await service.create(TENANT_ID, dto, USER_ID);

      expect(result).toBeDefined();
      expect(mockPrisma.control.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenant_id: TENANT_ID }),
        }),
      );
    });

    it('should map requirement IDs when provided in DTO', async () => {
      const requirementIds = ['req-001', 'req-002', 'req-003'];
      const dto = buildCreateControlDto({ requirementIds });

      mockPrisma.control.findFirst.mockResolvedValueOnce(null);
      mockPrisma.control.create.mockResolvedValueOnce(buildControl());

      await service.create(TENANT_ID, dto, USER_ID);

      expect(mockPrisma.control.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            requirements: expect.objectContaining({
              create: requirementIds.map((requirementId) =>
                expect.objectContaining({ requirementId, mappedById: USER_ID }),
              ),
            }),
          }),
        }),
      );
    });

    it('should create control without requirement mappings when requirementIds is empty', async () => {
      const dto = buildCreateControlDto({ requirementIds: [] });

      mockPrisma.control.findFirst.mockResolvedValueOnce(null);
      mockPrisma.control.create.mockResolvedValueOnce(buildControl());

      await service.create(TENANT_ID, dto, USER_ID);

      expect(mockPrisma.control.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.not.objectContaining({
            requirements: expect.anything(),
          }),
        }),
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // findAll (with pagination)
  // ──────────────────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('should return paginated controls with correct metadata', async () => {
      const controls = [buildControl(), buildControl({ code: 'AC-002', id: 'bbbb' })];
      const total = 25;

      mockPrisma.control.findMany.mockResolvedValueOnce(controls);
      mockPrisma.control.count.mockResolvedValueOnce(total);

      const query: PaginationQueryDto = { skip: 0, limit: 10, page: 1 };
      const result = await service.findAll(TENANT_ID, query, {});

      expect(result.data).toEqual(controls);
      expect(result.total).toBe(total);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
      expect(result.totalPages).toBe(3); // ceil(25 / 10)
    });

    it('should exclude soft-deleted controls from results', async () => {
      mockPrisma.control.findMany.mockResolvedValueOnce([]);
      mockPrisma.control.count.mockResolvedValueOnce(0);

      await service.findAll(TENANT_ID, { skip: 0, limit: 20, page: 1 }, {});

      expect(mockPrisma.control.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenant_id: TENANT_ID,
            deleted_at: null,
          }),
        }),
      );
    });

    it('should filter controls by status when status filter is provided', async () => {
      mockPrisma.control.findMany.mockResolvedValueOnce([]);
      mockPrisma.control.count.mockResolvedValueOnce(0);

      await service.findAll(TENANT_ID, { skip: 0, limit: 20, page: 1 }, { status: 'ACTIVE' as ControlStatus });

      expect(mockPrisma.control.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: 'ACTIVE',
          }),
        }),
      );
    });

    it('should apply full-text search across code, title, and description', async () => {
      mockPrisma.control.findMany.mockResolvedValueOnce([]);
      mockPrisma.control.count.mockResolvedValueOnce(0);

      const searchTerm = 'authentication';
      await service.findAll(TENANT_ID, { skip: 0, limit: 20, page: 1, search: searchTerm }, {});

      expect(mockPrisma.control.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({ title: expect.objectContaining({ contains: searchTerm }) }),
              expect.objectContaining({ description: expect.objectContaining({ contains: searchTerm }) }),
            ]),
          }),
        }),
      );
    });

    it('should not return controls belonging to other tenants', async () => {
      mockPrisma.control.findMany.mockResolvedValueOnce([]);
      mockPrisma.control.count.mockResolvedValueOnce(0);

      await service.findAll(TENANT_ID, { skip: 0, limit: 20, page: 1 }, {});

      const callArgs = mockPrisma.control.findMany.mock.calls[0][0];
      expect(callArgs.where.tenant_id).toBe(TENANT_ID);
      expect(callArgs.where.tenant_id).not.toBe(OTHER_TENANT_ID);
    });

    it('should return empty result set when no controls match filters', async () => {
      mockPrisma.control.findMany.mockResolvedValueOnce([]);
      mockPrisma.control.count.mockResolvedValueOnce(0);

      const result = await service.findAll(TENANT_ID, { skip: 0, limit: 20, page: 1 }, { status: 'RETIRED' as ControlStatus });

      expect(result.data).toEqual([]);
      expect(result.total).toBe(0);
      expect(result.totalPages).toBe(0);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // findOne
  // ──────────────────────────────────────────────────────────────────────────

  describe('findOne', () => {
    it('should return the control when it exists and belongs to the tenant', async () => {
      const control = buildControl();
      mockPrisma.control.findFirst.mockResolvedValueOnce(control);

      const result = await service.findOne(control.id as string, TENANT_ID);

      expect(result).toEqual(control);
      expect(mockPrisma.control.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: control.id,
            tenant_id: TENANT_ID,
            deleted_at: null,
          }),
        }),
      );
    });

    it('should throw NotFoundException when control does not exist', async () => {
      const nonExistentId = 'deadbeef-0000-0000-0000-000000000000';
      mockPrisma.control.findFirst.mockResolvedValueOnce(null);

      await expect(service.findOne(nonExistentId, TENANT_ID)).rejects.toThrow(NotFoundException);
      await expect(
        service.findOne(nonExistentId, TENANT_ID),
      ).rejects.toThrow(`Control ${nonExistentId} not found`);
    });

    it('should throw NotFoundException when control belongs to a different tenant (prevents cross-tenant data leak)', async () => {
      const controlFromOtherTenant = buildControl({ tenant_id: OTHER_TENANT_ID });
      // findFirst with TENANT_ID returns null — the control is not visible from this tenant
      mockPrisma.control.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.findOne(controlFromOtherTenant.id as string, TENANT_ID),
      ).rejects.toThrow(NotFoundException);
      // Critically: should NOT throw ForbiddenException — that would confirm existence
    });

    it('should throw NotFoundException for soft-deleted controls', async () => {
      const deletedControl = buildControl({ deleted_at: new Date('2026-01-01') });
      // findFirst with deleted_at: null condition means soft-deleted records are not found
      mockPrisma.control.findFirst.mockResolvedValueOnce(null);

      await expect(service.findOne(deletedControl.id as string, TENANT_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('should update a control and return the updated record', async () => {
      const original = buildControl();
      const updateDto: UpdateControlDto = { title: 'MFA — Updated Title' };
      const updated = buildControl({ title: 'MFA — Updated Title', version: 2 });

      mockPrisma.control.findFirst.mockResolvedValueOnce(original); // findOne check
      mockPrisma.control.update.mockResolvedValueOnce(updated);

      const result = await service.update(original.id as string, TENANT_ID, updateDto);

      expect(result).toEqual(updated);
      expect(mockPrisma.control.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: original.id },
          data: expect.objectContaining({ title: 'MFA — Updated Title' }),
        }),
      );
    });

    it('should throw NotFoundException when updating a non-existent control', async () => {
      mockPrisma.control.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.update('non-existent-id', TENANT_ID, { title: 'New Title' }),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.control.update).not.toHaveBeenCalled();
    });

    it('should set updatedAt timestamp on every update', async () => {
      const original = buildControl();
      mockPrisma.control.findFirst.mockResolvedValueOnce(original);
      mockPrisma.control.update.mockResolvedValueOnce(original);

      const beforeUpdate = new Date();
      await service.update(original.id as string, TENANT_ID, { title: 'Updated' });

      const updateCall = mockPrisma.control.update.mock.calls[0][0];
      expect(updateCall.data.updatedAt).toBeInstanceOf(Date);
      expect(updateCall.data.updatedAt.getTime()).toBeGreaterThanOrEqual(beforeUpdate.getTime());
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // softDelete
  // ──────────────────────────────────────────────────────────────────────────

  describe('softDelete', () => {
    it('should soft-delete a control by setting deleted_at and status to DEPRECATED', async () => {
      const control = buildControl({ status: 'ACTIVE' });
      mockPrisma.control.findFirst.mockResolvedValueOnce(control);
      mockPrisma.control.update.mockResolvedValueOnce({
        ...control,
        deleted_at: new Date(),
        status: 'DEPRECATED',
      });

      await service.softDelete(control.id as string, TENANT_ID);

      expect(mockPrisma.control.update).toHaveBeenCalledWith({
        where: { id: control.id },
        data: expect.objectContaining({
          deleted_at: expect.any(Date),
          status: ControlStatus.DEPRECATED,
        }),
      });
    });

    it('should throw NotFoundException when soft-deleting a non-existent control', async () => {
      mockPrisma.control.findFirst.mockResolvedValueOnce(null);

      await expect(service.softDelete('non-existent-id', TENANT_ID)).rejects.toThrow(NotFoundException);
      expect(mockPrisma.control.update).not.toHaveBeenCalled();
    });

    it('should not hard-delete the record from the database', async () => {
      const control = buildControl();
      mockPrisma.control.findFirst.mockResolvedValueOnce(control);
      mockPrisma.control.update.mockResolvedValueOnce(control);

      await service.softDelete(control.id as string, TENANT_ID);

      // Verify update was called, NOT delete
      expect(mockPrisma.control.update).toHaveBeenCalled();
      expect((mockPrisma.control as Record<string, jest.Mock>).delete).toBeUndefined();
    });

    it('should prevent access to soft-deleted controls via findOne', async () => {
      const control = buildControl({ deleted_at: new Date() });
      // After soft delete, findFirst (with deleted_at: null condition) returns null
      mockPrisma.control.findFirst.mockResolvedValueOnce(null);

      await expect(service.findOne(control.id as string, TENANT_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // mapRequirements
  // ──────────────────────────────────────────────────────────────────────────

  describe('mapRequirements', () => {
    it('should map requirements to a control and return the updated control', async () => {
      const control = buildControl();
      const requirementIds = ['req-a', 'req-b', 'req-c'];

      mockPrisma.control.findFirst.mockResolvedValue(control); // findOne + final fetch

      // Mock the upsert calls on controlRequirement
      const mockUpsert = jest.fn().mockResolvedValue({});
      (mockPrisma as Record<string, unknown>).controlRequirement = { upsert: mockUpsert };

      await service.mapRequirements(control.id as string, TENANT_ID, { requirementIds }, USER_ID);

      expect(mockUpsert).toHaveBeenCalledTimes(requirementIds.length);
      requirementIds.forEach((requirementId) => {
        expect(mockUpsert).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { controlId_requirementId: { controlId: control.id, requirementId } },
            create: expect.objectContaining({ requirementId, mappedById: USER_ID }),
          }),
        );
      });
    });
  });
});
