import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { FrameworksService } from './frameworks.service';
import { PrismaService } from '../../database/prisma.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

// ── Helpers ───────────────────────────────────────────────────

const TENANT_ID = 'tenant-001';
const USER_ID = 'user-001';
const FW_ID = 'fw-001';
const REQ_ID = 'req-001';

function buildPaginationQuery(overrides: Partial<PaginationQueryDto> = {}): PaginationQueryDto {
  // `skip` is a getter on PaginationQueryDto — never assign it here.
  return Object.assign(new PaginationQueryDto(), { page: 1, limit: 20, ...overrides });
}

// ── Prisma Mock Factory ───────────────────────────────────────

function makePrismaMock() {
  // Memoize per-model and per-method jest.fns so mockResolvedValue set in a
  // test is the same fn the service invokes. (A fresh fn per access would
  // silently drop every mock value.)
  const models = new Map<string, any>();
  return new Proxy(
    {},
    {
      get: (_target, model: string) => {
        if (!models.has(model)) {
          const methods = new Map<string, jest.Mock>();
          models.set(
            model,
            new Proxy(
              {},
              {
                get: (_t, method: string) => {
                  if (!methods.has(method)) methods.set(method, jest.fn());
                  return methods.get(method);
                },
              },
            ),
          );
        }
        return models.get(model);
      },
    },
  ) as any;
}

// ── Test Suite ────────────────────────────────────────────────

describe('FrameworksService', () => {
  let service: FrameworksService;
  let prisma: any;

  beforeEach(async () => {
    prisma = makePrismaMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FrameworksService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<FrameworksService>(FrameworksService);
  });

  // ── findMyFrameworks ──────────────────────────────────────────

  describe('findMyFrameworks', () => {
    it('returns empty paginated result when tenant has no adopted frameworks', async () => {
      prisma.tenantFramework.findMany.mockResolvedValue([]);
      prisma.tenantFramework.count.mockResolvedValue(0);

      const result = await service.findMyFrameworks(TENANT_ID, buildPaginationQuery());

      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(0);
    });

    it('defaults to active adoptions only and exposes isActive', async () => {
      const fw = {
        id: FW_ID,
        name: 'SOC 2',
        short_name: 'SOC2',
        category: 'SECURITY',
        description: null,
        is_custom: false,
        _count: { requirements: 0 },
      };
      prisma.tenantFramework.findMany.mockResolvedValue([
        { id: 'tf-1', framework: fw, is_active: true, entities: [], next_audit_date: null, adopted_at: new Date() },
      ]);
      prisma.tenantFramework.count.mockResolvedValue(1);
      prisma.requirementMapping.findMany.mockResolvedValue([]);

      const result = await service.findMyFrameworks(TENANT_ID, buildPaginationQuery());

      expect(prisma.tenantFramework.findMany.mock.calls[0][0].where).toEqual(
        expect.objectContaining({ tenant_id: TENANT_ID, is_active: true }),
      );
      expect(result.data[0].isActive).toBe(true);
    });

    it('returns only disabled adoptions when status=inactive', async () => {
      prisma.tenantFramework.findMany.mockResolvedValue([]);
      prisma.tenantFramework.count.mockResolvedValue(0);

      await service.findMyFrameworks(TENANT_ID, buildPaginationQuery({ status: 'inactive' } as any));

      expect(prisma.tenantFramework.findMany.mock.calls[0][0].where).toEqual(
        expect.objectContaining({ tenant_id: TENANT_ID, is_active: false }),
      );
    });

    it('does not filter on is_active when status=all', async () => {
      prisma.tenantFramework.findMany.mockResolvedValue([]);
      prisma.tenantFramework.count.mockResolvedValue(0);

      await service.findMyFrameworks(TENANT_ID, buildPaginationQuery({ status: 'all' } as any));

      const whereArg = prisma.tenantFramework.findMany.mock.calls[0][0].where;
      expect(whereArg.is_active).toBeUndefined();
      expect(whereArg.tenant_id).toBe(TENANT_ID);
    });

    it('computes compliancePct from batch mapping query', async () => {
      const fw = {
        id: FW_ID,
        name: 'ISO 27001',
        short_name: 'ISO27001',
        category: 'INFORMATION_SECURITY',
        description: null,
        is_custom: false,
        _count: { requirements: 4 },
      };
      prisma.tenantFramework.findMany.mockResolvedValue([
        { id: 'tf-1', framework: fw, entities: ['Org Wide'], next_audit_date: null, adopted_at: new Date() },
      ]);
      prisma.tenantFramework.count.mockResolvedValue(1);

      // 2 out of 4 requirements are mapped → 50%
      prisma.requirementMapping.findMany.mockResolvedValue([
        { requirement_id: 'r-1', requirement: { framework_id: FW_ID } },
        { requirement_id: 'r-2', requirement: { framework_id: FW_ID } },
      ]);

      const result = await service.findMyFrameworks(TENANT_ID, buildPaginationQuery());

      expect(result.data).toHaveLength(1);
      expect(result.data[0].compliancePct).toBe(50);
    });

    it('deduplicates requirement mappings when computing percentage', async () => {
      const fw = {
        id: FW_ID,
        name: 'NIST CSF',
        short_name: 'NIST',
        category: 'CYBERSECURITY',
        description: null,
        is_custom: false,
        _count: { requirements: 2 },
      };
      prisma.tenantFramework.findMany.mockResolvedValue([
        { id: 'tf-1', framework: fw, entities: [], next_audit_date: null, adopted_at: new Date() },
      ]);
      prisma.tenantFramework.count.mockResolvedValue(1);

      // Same requirement_id appears twice (two controls mapped to same req)
      prisma.requirementMapping.findMany.mockResolvedValue([
        { requirement_id: 'r-1', requirement: { framework_id: FW_ID } },
        { requirement_id: 'r-1', requirement: { framework_id: FW_ID } },
        { requirement_id: 'r-2', requirement: { framework_id: FW_ID } },
      ]);

      const result = await service.findMyFrameworks(TENANT_ID, buildPaginationQuery());

      // Set deduplication: 2 unique req ids / 2 total = 100%
      expect(result.data[0].compliancePct).toBe(100);
    });
  });

  // ── findLibrary ───────────────────────────────────────────────

  describe('findLibrary', () => {
    it('excludes already-adopted frameworks', async () => {
      prisma.tenantFramework.findMany.mockResolvedValue([{ framework_id: 'fw-adopted' }]);
      prisma.framework.findMany.mockResolvedValue([]);
      prisma.framework.count.mockResolvedValue(0);

      await service.findLibrary(TENANT_ID, buildPaginationQuery());

      const whereArg = prisma.framework.findMany.mock.calls[0][0].where;
      expect(whereArg.id).toEqual({ notIn: ['fw-adopted'] });
    });

    it('applies search filter to name and short_name', async () => {
      prisma.tenantFramework.findMany.mockResolvedValue([]);
      prisma.framework.findMany.mockResolvedValue([]);
      prisma.framework.count.mockResolvedValue(0);

      await service.findLibrary(TENANT_ID, buildPaginationQuery({ search: 'nist' } as any));

      const whereArg = prisma.framework.findMany.mock.calls[0][0].where;
      expect(whereArg.OR).toBeDefined();
      expect(whereArg.OR.some((c: any) => c.name?.contains === 'nist')).toBe(true);
    });

    it('applies category filter', async () => {
      prisma.tenantFramework.findMany.mockResolvedValue([]);
      prisma.framework.findMany.mockResolvedValue([]);
      prisma.framework.count.mockResolvedValue(0);

      await service.findLibrary(TENANT_ID, buildPaginationQuery({ category: 'PRIVACY' } as any));

      const whereArg = prisma.framework.findMany.mock.calls[0][0].where;
      expect(whereArg.category).toBe('PRIVACY');
    });
  });

  // ── adoptFramework ────────────────────────────────────────────

  describe('adoptFramework', () => {
    it('throws NotFoundException when framework not in library', async () => {
      prisma.framework.findFirst.mockResolvedValue(null);

      await expect(service.adoptFramework(FW_ID, TENANT_ID)).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when already adopted and active', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_global: true });
      prisma.tenantFramework.findUnique.mockResolvedValue({ id: 'tf-1', is_active: true });

      await expect(service.adoptFramework(FW_ID, TENANT_ID)).rejects.toThrow(ConflictException);
    });

    it('reactivates an inactive adoption', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_global: true });
      prisma.tenantFramework.findUnique.mockResolvedValue({ id: 'tf-1', is_active: false });
      prisma.tenantFramework.update.mockResolvedValue({ id: 'tf-1', is_active: true });

      const result = await service.adoptFramework(FW_ID, TENANT_ID);

      expect(prisma.tenantFramework.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ is_active: true }) }),
      );
      expect(result.is_active).toBe(true);
    });

    it('creates a new adoption when none exists', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_global: true });
      prisma.tenantFramework.findUnique.mockResolvedValue(null);
      prisma.tenantFramework.create.mockResolvedValue({ id: 'tf-new', tenant_id: TENANT_ID });

      await service.adoptFramework(FW_ID, TENANT_ID);

      expect(prisma.tenantFramework.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tenant_id: TENANT_ID, framework_id: FW_ID }),
        }),
      );
    });
  });

  // ── getFrameworkDetail ────────────────────────────────────────

  describe('getFrameworkDetail', () => {
    it('throws NotFoundException when framework missing', async () => {
      prisma.framework.findFirst.mockResolvedValue(null);

      await expect(service.getFrameworkDetail(FW_ID, TENANT_ID)).rejects.toThrow(NotFoundException);
    });

    it('returns isArchived: true when archived_at is set', async () => {
      prisma.framework.findFirst.mockResolvedValue({
        id: FW_ID,
        name: 'Test FW',
        short_name: 'TFW',
        category: 'CUSTOM',
        is_custom: true,
        archived_at: new Date(),
        _count: { requirements: 0 },
        metadata: null,
      });
      prisma.tenantFramework.findUnique.mockResolvedValue({
        entities: ['Org Wide'],
        next_audit_date: null,
        adopted_at: new Date(),
      });
      prisma.frameworkAudit.findFirst.mockResolvedValue(null);

      const result = await service.getFrameworkDetail(FW_ID, TENANT_ID);

      expect(result.isArchived).toBe(true);
    });

    it('returns isArchived: false when archived_at is null', async () => {
      prisma.framework.findFirst.mockResolvedValue({
        id: FW_ID,
        name: 'Test FW',
        short_name: 'TFW',
        category: 'CUSTOM',
        is_custom: true,
        archived_at: null,
        _count: { requirements: 0 },
        metadata: null,
      });
      prisma.tenantFramework.findUnique.mockResolvedValue(null);
      prisma.frameworkAudit.findFirst.mockResolvedValue(null);

      const result = await service.getFrameworkDetail(FW_ID, TENANT_ID);

      expect(result.isArchived).toBe(false);
    });
  });

  // ── addRequirement ────────────────────────────────────────────

  describe('addRequirement', () => {
    const dto = { title: 'New Req', category: 'Access Control', code: 'AC-001' };

    it('throws ForbiddenException for global framework', async () => {
      prisma.framework.findFirst.mockResolvedValue(null); // is_custom: true check fails

      await expect(service.addRequirement(FW_ID, TENANT_ID, dto as any)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws ForbiddenException for other tenants custom framework', async () => {
      // findFirst with is_custom:true AND tenant_id:TENANT_ID returns null
      prisma.framework.findFirst.mockResolvedValue(null);

      await expect(service.addRequirement(FW_ID, TENANT_ID, dto as any)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws ConflictException on duplicate code', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID }); // ownership check
      prisma.requirement.findFirst.mockResolvedValue({ id: REQ_ID, code: 'AC-001' }); // code collision check

      await expect(service.addRequirement(FW_ID, TENANT_ID, dto as any)).rejects.toThrow(
        ConflictException,
      );
    });

    it('throws BadRequestException when parentCode does not exist', async () => {
      prisma.framework.findFirst
        .mockResolvedValueOnce({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID })
        .mockResolvedValueOnce(null) // code collision — none
        .mockResolvedValueOnce(null); // parent lookup — not found
      // The actual sequence: first findFirst is ownership, second is code-exists check
      // Third is parent lookup
      prisma.requirement.findFirst
        .mockResolvedValueOnce(null) // code collision
        .mockResolvedValueOnce(null); // parent not found

      await expect(
        service.addRequirement(FW_ID, TENANT_ID, { ...dto, parentCode: 'MISSING' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates requirement with null parent when no parentCode', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst.mockResolvedValue(null); // no code collision
      prisma.requirement.create.mockResolvedValue({ id: 'new-req', code: 'AC-001' });

      await service.addRequirement(FW_ID, TENANT_ID, dto as any);

      expect(prisma.requirement.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ code: 'AC-001', parent_id: null }),
        }),
      );
    });
  });

  // ── updateRequirement ─────────────────────────────────────────

  describe('updateRequirement', () => {
    it('throws ForbiddenException for non-owned or global framework', async () => {
      prisma.framework.findFirst.mockResolvedValue(null);

      await expect(
        service.updateRequirement(FW_ID, REQ_ID, TENANT_ID, { title: 'X' } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws NotFoundException when requirement not found', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst.mockResolvedValue(null);

      await expect(
        service.updateRequirement(FW_ID, REQ_ID, TENANT_ID, { title: 'X' } as any),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException on code collision with another requirement', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst
        .mockResolvedValueOnce({ id: REQ_ID, code: 'OLD-01' }) // the requirement being updated
        .mockResolvedValueOnce({ id: 'other-req', code: 'NEW-01' }); // code collision

      await expect(
        service.updateRequirement(FW_ID, REQ_ID, TENANT_ID, { code: 'NEW-01' } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('allows updating to the same code as current (no collision)', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst.mockResolvedValueOnce({ id: REQ_ID, code: 'AC-001' });
      prisma.requirement.update.mockResolvedValue({ id: REQ_ID, code: 'AC-001' });

      await service.updateRequirement(FW_ID, REQ_ID, TENANT_ID, { code: 'AC-001' } as any);

      // Should not query for code collision when code unchanged
      expect(prisma.requirement.update).toHaveBeenCalled();
    });
  });

  // ── deleteRequirement ─────────────────────────────────────────

  describe('deleteRequirement', () => {
    it('throws ForbiddenException for global framework', async () => {
      prisma.framework.findFirst.mockResolvedValue(null);

      await expect(service.deleteRequirement(FW_ID, REQ_ID, TENANT_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws NotFoundException when requirement not found', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst.mockResolvedValue(null);

      await expect(service.deleteRequirement(FW_ID, REQ_ID, TENANT_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('cascades: deletes tenant scopes and mappings before the requirements', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst.mockResolvedValue({ id: REQ_ID, framework_id: FW_ID });
      prisma.requirement.findMany.mockResolvedValue([{ id: REQ_ID, parent_id: null }]);
      prisma.tenantRequirementScope.deleteMany.mockResolvedValue({ count: 1 });
      prisma.requirementMapping.deleteMany.mockResolvedValue({ count: 2 });
      prisma.requirement.deleteMany.mockResolvedValue({ count: 1 });

      await service.deleteRequirement(FW_ID, REQ_ID, TENANT_ID);

      const scopeCall = prisma.tenantRequirementScope.deleteMany.mock.invocationCallOrder[0];
      const mappingCall = prisma.requirementMapping.deleteMany.mock.invocationCallOrder[0];
      const deleteCall = prisma.requirement.deleteMany.mock.invocationCallOrder[0];

      expect(scopeCall).toBeLessThan(deleteCall);
      expect(mappingCall).toBeLessThan(deleteCall);
    });

    it('deletes the whole sub-tree (requirement plus its descendants)', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst.mockResolvedValue({ id: 'root', framework_id: FW_ID });
      // root → child → grandchild hierarchy
      prisma.requirement.findMany.mockResolvedValue([
        { id: 'root', parent_id: null },
        { id: 'child', parent_id: 'root' },
        { id: 'grandchild', parent_id: 'child' },
        { id: 'unrelated', parent_id: null },
      ]);
      prisma.tenantRequirementScope.deleteMany.mockResolvedValue({ count: 0 });
      prisma.requirementMapping.deleteMany.mockResolvedValue({ count: 0 });
      prisma.requirement.deleteMany.mockResolvedValue({ count: 3 });

      await service.deleteRequirement(FW_ID, 'root', TENANT_ID);

      const deletedIds = prisma.requirement.deleteMany.mock.calls[0][0].where.id.in;
      expect(deletedIds.sort()).toEqual(['child', 'grandchild', 'root']);
      expect(deletedIds).not.toContain('unrelated');
    });
  });

  // ── updateRequirement re-parenting ────────────────────────────

  describe('updateRequirement re-parenting', () => {
    it('re-parents under an existing requirement', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst
        .mockResolvedValueOnce({ id: REQ_ID, code: 'AC-002' }) // the requirement being updated
        .mockResolvedValueOnce({ id: 'parent-req', code: 'AC-001' }); // parent lookup
      prisma.requirement.findMany.mockResolvedValue([
        { id: REQ_ID, parent_id: null },
        { id: 'parent-req', parent_id: null },
      ]);
      prisma.requirement.update.mockResolvedValue({ id: REQ_ID, parent_id: 'parent-req' });

      await service.updateRequirement(FW_ID, REQ_ID, TENANT_ID, { parentCode: 'AC-001' } as any);

      expect(prisma.requirement.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ parent_id: 'parent-req' }) }),
      );
    });

    it('detaches to top-level when parentCode is empty', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst.mockResolvedValue({ id: REQ_ID, code: 'AC-002', parent_id: 'p' });
      prisma.requirement.update.mockResolvedValue({ id: REQ_ID, parent_id: null });

      await service.updateRequirement(FW_ID, REQ_ID, TENANT_ID, { parentCode: '' } as any);

      expect(prisma.requirement.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ parent_id: null }) }),
      );
    });

    it('rejects making a requirement its own parent', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst
        .mockResolvedValueOnce({ id: REQ_ID, code: 'AC-002' })
        .mockResolvedValueOnce({ id: REQ_ID, code: 'AC-002' }); // parent resolves to itself

      await expect(
        service.updateRequirement(FW_ID, REQ_ID, TENANT_ID, { parentCode: 'AC-002' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects moving a requirement under its own descendant (cycle)', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, is_custom: true, tenant_id: TENANT_ID });
      prisma.requirement.findFirst
        .mockResolvedValueOnce({ id: 'root', code: 'AC-001' }) // requirement being updated
        .mockResolvedValueOnce({ id: 'child', code: 'AC-001.1' }); // parent lookup → a descendant
      prisma.requirement.findMany.mockResolvedValue([
        { id: 'root', parent_id: null },
        { id: 'child', parent_id: 'root' },
      ]);

      await expect(
        service.updateRequirement(FW_ID, 'root', TENANT_ID, { parentCode: 'AC-001.1' } as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── archiveFramework ──────────────────────────────────────────

  describe('archiveFramework', () => {
    it('throws ForbiddenException for non-custom or other-tenant framework', async () => {
      prisma.framework.findFirst.mockResolvedValue(null);

      await expect(service.archiveFramework(FW_ID, TENANT_ID)).rejects.toThrow(ForbiddenException);
    });

    it('throws ConflictException if already archived', async () => {
      prisma.framework.findFirst.mockResolvedValue({
        id: FW_ID,
        is_custom: true,
        tenant_id: TENANT_ID,
        archived_at: new Date(),
        metadata: null,
        name: 'Archived FW',
      });

      await expect(service.archiveFramework(FW_ID, TENANT_ID)).rejects.toThrow(ConflictException);
    });

    it('sets archived_at on the framework', async () => {
      prisma.framework.findFirst.mockResolvedValue({
        id: FW_ID,
        is_custom: true,
        tenant_id: TENANT_ID,
        archived_at: null,
        metadata: {},
        name: 'Active FW',
      });
      prisma.framework.update.mockResolvedValue({ id: FW_ID, archived_at: new Date() });

      await service.archiveFramework(FW_ID, TENANT_ID);

      expect(prisma.framework.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ archived_at: expect.any(Date) }),
        }),
      );
    });
  });

  // ── restoreFramework ──────────────────────────────────────────

  describe('restoreFramework', () => {
    it('throws ForbiddenException when framework not found or not custom', async () => {
      prisma.framework.findFirst.mockResolvedValue(null);

      await expect(service.restoreFramework(FW_ID, TENANT_ID)).rejects.toThrow(ForbiddenException);
    });

    it('throws BadRequestException when not archived', async () => {
      prisma.framework.findFirst.mockResolvedValue({
        id: FW_ID,
        is_custom: true,
        tenant_id: TENANT_ID,
        archived_at: null,
        name: 'Active FW',
      });

      await expect(service.restoreFramework(FW_ID, TENANT_ID)).rejects.toThrow(BadRequestException);
    });

    it('clears archived_at on restore', async () => {
      prisma.framework.findFirst.mockResolvedValue({
        id: FW_ID,
        is_custom: true,
        tenant_id: TENANT_ID,
        archived_at: new Date('2024-01-01'),
        name: 'Archived FW',
      });
      prisma.framework.update.mockResolvedValue({ id: FW_ID, archived_at: null });

      await service.restoreFramework(FW_ID, TENANT_ID);

      expect(prisma.framework.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { archived_at: null } }),
      );
    });
  });

  // ── duplicateFramework ────────────────────────────────────────

  describe('duplicateFramework', () => {
    it('throws NotFoundException when source framework not found', async () => {
      prisma.framework.findFirst.mockResolvedValue(null);

      await expect(service.duplicateFramework(FW_ID, TENANT_ID, USER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('copies all requirements from the source', async () => {
      prisma.framework.findFirst.mockResolvedValue({
        id: FW_ID,
        name: 'NIST CSF',
        short_name: 'NIST',
        category: 'CYBERSECURITY',
        version: '2.0',
        description: null,
        is_custom: false,
        tenant_id: null,
        metadata: null,
        requirements: [
          { id: 'r-1', code: 'ID.AM-1', title: 'Asset Mgmt', domain: 'IDENTIFY', parent_id: null, sort_order: 1 },
          { id: 'r-2', code: 'ID.AM-2', title: 'Sub-req', domain: 'IDENTIFY', parent_id: 'r-1', sort_order: 2 },
        ],
      });
      prisma.framework.create.mockResolvedValue({ id: 'new-fw', name: 'NIST CSF (Copy)' });
      prisma.tenantFramework.create.mockResolvedValue({});
      prisma.requirement.create.mockResolvedValue({ id: 'new-r' });

      // getFrameworkDetail calls
      prisma.framework.findFirst
        .mockResolvedValueOnce({
          id: FW_ID,
          name: 'NIST CSF',
          short_name: 'NIST',
          category: 'CYBERSECURITY',
          version: '2.0',
          description: null,
          is_custom: false,
          tenant_id: null,
          metadata: null,
          requirements: [
            { id: 'r-1', code: 'ID.AM-1', title: 'Asset Mgmt', domain: 'IDENTIFY', parent_id: null, sort_order: 1 },
            { id: 'r-2', code: 'ID.AM-2', title: 'Sub-req', domain: 'IDENTIFY', parent_id: 'r-1', sort_order: 2 },
          ],
        })
        .mockResolvedValueOnce({
          id: 'new-fw',
          name: 'NIST CSF (Copy)',
          short_name: 'NIST-CP',
          category: 'CYBERSECURITY',
          is_custom: true,
          archived_at: null,
          _count: { requirements: 2 },
          metadata: null,
        });
      prisma.tenantFramework.findUnique.mockResolvedValue(null);
      prisma.frameworkAudit.findFirst.mockResolvedValue(null);

      await service.duplicateFramework(FW_ID, TENANT_ID, USER_ID);

      // 2 requirements should have been created
      expect(prisma.requirement.create).toHaveBeenCalledTimes(2);
    });

    it('uses custom name when provided', async () => {
      prisma.framework.findFirst
        .mockResolvedValueOnce({
          id: FW_ID,
          name: 'ISO 27001',
          short_name: 'ISO27K',
          category: 'INFORMATION_SECURITY',
          version: '2022',
          description: null,
          metadata: null,
          requirements: [],
        })
        .mockResolvedValueOnce({
          id: 'new-fw',
          name: 'My Custom ISO',
          short_name: 'ISO27K-CP',
          category: 'INFORMATION_SECURITY',
          is_custom: true,
          archived_at: null,
          _count: { requirements: 0 },
          metadata: null,
        });
      prisma.framework.create.mockResolvedValue({ id: 'new-fw', name: 'My Custom ISO' });
      prisma.tenantFramework.create.mockResolvedValue({});
      prisma.tenantFramework.findUnique.mockResolvedValue(null);
      prisma.frameworkAudit.findFirst.mockResolvedValue(null);

      await service.duplicateFramework(FW_ID, TENANT_ID, USER_ID, 'My Custom ISO');

      expect(prisma.framework.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ name: 'My Custom ISO' }),
        }),
      );
    });
  });

  // ── exportRequirementsCsv ─────────────────────────────────────

  describe('exportRequirementsCsv', () => {
    beforeEach(() => {
      // getFrameworkDetail stub
      prisma.framework.findFirst.mockResolvedValue({
        id: FW_ID,
        name: 'Test FW',
        short_name: 'TFW',
        category: 'CUSTOM',
        is_custom: true,
        archived_at: null,
        _count: { requirements: 1 },
        metadata: null,
      });
      prisma.tenantFramework.findUnique.mockResolvedValue({ entities: [], next_audit_date: null });
      prisma.frameworkAudit.findFirst.mockResolvedValue(null);
    });

    it('returns CSV string with header row', async () => {
      prisma.requirement.findMany.mockResolvedValue([]);

      const csv = await service.exportRequirementsCsv(FW_ID, TENANT_ID);

      expect(csv).toContain('Code,Title,Domain,Parent Code,Description,In Scope,Mapped Controls');
    });

    it('includes one row per requirement', async () => {
      prisma.requirement.findMany.mockResolvedValue([
        {
          id: REQ_ID,
          code: 'AC-001',
          title: 'Access Control Policy',
          domain: 'Access Control',
          description: 'Desc',
          parent: null,
          requirement_mappings: [],
          tenant_scopes: [{ is_in_scope: true }],
        },
      ]);

      const csv = await service.exportRequirementsCsv(FW_ID, TENANT_ID);
      const lines = csv.split('\n');

      expect(lines).toHaveLength(2); // header + 1 row
      expect(lines[1]).toContain('AC-001');
      expect(lines[1]).toContain('Access Control Policy');
    });

    it('escapes commas in values with double-quotes', async () => {
      prisma.requirement.findMany.mockResolvedValue([
        {
          id: REQ_ID,
          code: 'A-01',
          title: 'Policy, Procedures',
          domain: null,
          description: null,
          parent: null,
          requirement_mappings: [],
          tenant_scopes: [],
        },
      ]);

      const csv = await service.exportRequirementsCsv(FW_ID, TENANT_ID);

      expect(csv).toContain('"Policy, Procedures"');
    });

    it('marks out-of-scope requirements as No', async () => {
      prisma.requirement.findMany.mockResolvedValue([
        {
          id: REQ_ID,
          code: 'A-01',
          title: 'Some Req',
          domain: null,
          description: null,
          parent: null,
          requirement_mappings: [],
          tenant_scopes: [{ is_in_scope: false }],
        },
      ]);

      const csv = await service.exportRequirementsCsv(FW_ID, TENANT_ID);

      expect(csv).toContain(',No,');
    });

    it('shows parent code when requirement has a parent', async () => {
      prisma.requirement.findMany.mockResolvedValue([
        {
          id: REQ_ID,
          code: 'A-01.1',
          title: 'Sub-req',
          domain: null,
          description: null,
          parent: { code: 'A-01' },
          requirement_mappings: [],
          tenant_scopes: [],
        },
      ]);

      const csv = await service.exportRequirementsCsv(FW_ID, TENANT_ID);

      expect(csv).toContain('A-01.1');
      expect(csv).toContain('A-01');
    });
  });

  // ── importFramework ───────────────────────────────────────────

  describe('importFramework', () => {
    const baseDto: any = {
      name: 'GDPR',
      shortName: 'GDPR',
      version: '2018',
      description: 'EU Data Protection',
      requirements: [],
    };

    it('throws BadRequestException on duplicate requirement code in payload', async () => {
      const dto = {
        ...baseDto,
        requirements: [
          { code: 'ART-5', title: 'Principles', parentCode: null },
          { code: 'ART-5', title: 'Duplicate', parentCode: null },
        ],
      };

      await expect(service.importFramework(dto, TENANT_ID, USER_ID)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws BadRequestException when parentCode does not exist in payload', async () => {
      const dto = {
        ...baseDto,
        requirements: [
          { code: 'ART-6', title: 'Lawfulness', parentCode: 'ART-MISSING' },
        ],
      };

      await expect(service.importFramework(dto, TENANT_ID, USER_ID)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws ConflictException if framework shortName+version already exists', async () => {
      const dto = { ...baseDto, requirements: [] };
      prisma.framework.findFirst.mockResolvedValue({ id: 'existing-fw' });

      await expect(service.importFramework(dto, TENANT_ID, USER_ID)).rejects.toThrow(
        ConflictException,
      );
    });

    it('creates framework and requirements when payload is valid', async () => {
      const dto = {
        ...baseDto,
        requirements: [
          { code: 'ART-5', title: 'Principles', parentCode: null },
          { code: 'ART-5.1', title: 'Sub-principle', parentCode: 'ART-5' },
        ],
      };

      prisma.framework.findFirst.mockResolvedValue(null); // no conflict
      prisma.framework.create.mockResolvedValue({ id: 'new-fw', name: 'GDPR' });
      prisma.requirement.create.mockResolvedValue({ id: 'new-req' });
      // findOne() at the end of importFramework reads via findUnique
      prisma.framework.findUnique.mockResolvedValue({ id: 'new-fw', name: 'GDPR', _count: { requirements: 2 } });

      await service.importFramework(dto, TENANT_ID, USER_ID);

      expect(prisma.framework.create).toHaveBeenCalledTimes(1);
      expect(prisma.requirement.create).toHaveBeenCalledTimes(2);
    });
  });

  // ── setFrameworkEnabled ───────────────────────────────────────

  describe('setFrameworkEnabled', () => {
    it('throws NotFoundException when framework missing', async () => {
      prisma.framework.findFirst.mockResolvedValue(null);

      await expect(service.setFrameworkEnabled(FW_ID, TENANT_ID, false)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws NotFoundException when not adopted by tenant', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, name: 'ISO' });
      prisma.tenantFramework.findUnique.mockResolvedValue(null);

      await expect(service.setFrameworkEnabled(FW_ID, TENANT_ID, false)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('disables an adopted framework', async () => {
      prisma.framework.findFirst.mockResolvedValue({ id: FW_ID, name: 'ISO' });
      prisma.tenantFramework.findUnique.mockResolvedValue({ id: 'tf-1', is_active: true });
      prisma.tenantFramework.update.mockResolvedValue({ id: 'tf-1', is_active: false });

      const result = await service.setFrameworkEnabled(FW_ID, TENANT_ID, false);

      expect(prisma.tenantFramework.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'tf-1' }, data: { is_active: false } }),
      );
      expect(result).toEqual({ id: FW_ID, tenantFrameworkId: 'tf-1', isActive: false });
    });
  });

  // ── getRequirementsGrouped (nesting) ──────────────────────────

  describe('getRequirementsGrouped', () => {
    beforeEach(() => {
      // getFrameworkDetail access check
      prisma.framework.findFirst.mockResolvedValue({
        id: FW_ID,
        name: 'Test FW',
        short_name: 'TFW',
        category: 'CUSTOM',
        is_custom: true,
        archived_at: null,
        _count: { requirements: 2 },
        metadata: null,
      });
      prisma.tenantFramework.findUnique.mockResolvedValue({ entities: [], next_audit_date: null, adopted_at: new Date() });
      prisma.frameworkAudit.findFirst.mockResolvedValue(null);
    });

    it('nests sub-requirements under their parent and counts them', async () => {
      prisma.requirement.findMany.mockResolvedValue([
        {
          id: 'root', code: 'AC-1', title: 'Access Control', domain: 'Access', parent_id: null,
          sort_order: 1, tenant_scopes: [], requirement_mappings: [], _count: { requirement_mappings: 0 },
        },
        {
          id: 'child', code: 'AC-1.1', title: 'Sub Access', domain: 'Access', parent_id: 'root',
          sort_order: 2, tenant_scopes: [], requirement_mappings: [], _count: { requirement_mappings: 0 },
        },
      ]);

      const groups = await service.getRequirementsGrouped(FW_ID, TENANT_ID, {} as any);

      expect(groups).toHaveLength(1);
      expect(groups[0].domain).toBe('Access');
      // root + nested child counted
      expect(groups[0].count).toBe(2);
      // only the root is top-level; the child is nested under it
      expect(groups[0].requirements).toHaveLength(1);
      expect(groups[0].requirements[0].children).toHaveLength(1);
      expect(groups[0].requirements[0].children[0].code).toBe('AC-1.1');
    });

    it('keeps a parent visible when only a child matches the search', async () => {
      prisma.requirement.findMany.mockResolvedValue([
        {
          id: 'root', code: 'AC-1', title: 'Access Control', domain: 'Access', parent_id: null,
          sort_order: 1, tenant_scopes: [], requirement_mappings: [], _count: { requirement_mappings: 0 },
        },
        {
          id: 'child', code: 'AC-1.1', title: 'Encryption at rest', domain: 'Access', parent_id: 'root',
          sort_order: 2, tenant_scopes: [], requirement_mappings: [], _count: { requirement_mappings: 0 },
        },
      ]);

      const groups = await service.getRequirementsGrouped(FW_ID, TENANT_ID, { search: 'encryption' } as any);

      expect(groups).toHaveLength(1);
      expect(groups[0].requirements).toHaveLength(1);
      expect(groups[0].requirements[0].children).toHaveLength(1);
    });
  });

  // ── topologicalSort ───────────────────────────────────────────

  describe('topologicalSort (via duplicateFramework)', () => {
    it('sorts root nodes before their children', async () => {
      // We test topologicalSort indirectly via duplicateFramework's requirement ordering.
      // The source has A→B→C hierarchy (A is root, B depends on A, C depends on B).
      const sourceReqs = [
        { id: 'r-c', code: 'C', title: 'C', parent_id: 'r-b', sort_order: 3, domain: null, description: null, guidance: null },
        { id: 'r-b', code: 'B', title: 'B', parent_id: 'r-a', sort_order: 2, domain: null, description: null, guidance: null },
        { id: 'r-a', code: 'A', title: 'A', parent_id: null, sort_order: 1, domain: null, description: null, guidance: null },
      ];

      prisma.framework.findFirst
        .mockResolvedValueOnce({
          id: FW_ID,
          name: 'Test',
          short_name: 'T',
          category: 'CUSTOM',
          version: '1.0',
          description: null,
          metadata: null,
          requirements: sourceReqs,
        })
        .mockResolvedValueOnce({
          id: 'new-fw',
          name: 'Test (Copy)',
          short_name: 'T-CP',
          category: 'CUSTOM',
          is_custom: true,
          archived_at: null,
          _count: { requirements: 3 },
          metadata: null,
        });

      prisma.framework.create.mockResolvedValue({ id: 'new-fw', name: 'Test (Copy)' });
      prisma.tenantFramework.create.mockResolvedValue({});
      prisma.tenantFramework.findUnique.mockResolvedValue(null);
      prisma.frameworkAudit.findFirst.mockResolvedValue(null);

      const createdCodes: string[] = [];
      prisma.requirement.create.mockImplementation((args: any) => {
        const code = args.data.code;
        createdCodes.push(code);
        return Promise.resolve({ id: `new-${code}` });
      });

      await service.duplicateFramework(FW_ID, TENANT_ID, USER_ID);

      // A must come before B, B must come before C
      expect(createdCodes.indexOf('A')).toBeLessThan(createdCodes.indexOf('B'));
      expect(createdCodes.indexOf('B')).toBeLessThan(createdCodes.indexOf('C'));
    });
  });
});
