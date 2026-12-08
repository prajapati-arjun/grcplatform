/**
 * Role & Permission Management — Unit Tests
 *
 * Tests cover:
 *  - Permission catalogue helpers
 *  - Role CRUD (create, update, delete, archive, restore, clone)
 *  - Permission inheritance / effective permission resolution
 *  - SoD rule management
 *  - SoD violation detection
 *  - Role comparison
 *  - Permission matrix generation
 *  - Dashboard KPIs
 *  - Bulk role assignment
 */

import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { RolesService } from './roles.service';
import { PrismaService } from '../../database/prisma.service';
import {
  PERMISSIONS,
  filterValidPermissions,
  isValidPermission,
  getPermissionsByGroup,
  SYSTEM_ROLE_PERMISSIONS,
} from './permissions-catalog';

// ── Prisma mock factory ────────────────────────────────────────────────────────

const mockRole = (overrides: Partial<{
  id: string;
  tenant_id: string | null;
  code: string;
  name: string;
  display_name: string | null;
  description: string | null;
  category: string | null;
  role_type: string;
  status: string;
  is_system: boolean;
  permissions: string[];
  tags: string[];
  version: number;
  parent_id: string | null;
  parent: { name: string } | null;
  business_unit_id: string | null;
  department_id: string | null;
  owner_id: string | null;
  created_at: Date;
  updated_at: Date;
  published_at: Date | null;
  archived_at: Date | null;
  _count: { user_tenants: number };
}> = {}) => ({
  id: 'role-1',
  tenant_id: 'tenant-1',
  code: 'TEST_ROLE',
  name: 'Test Role',
  display_name: null,
  description: 'A test role',
  category: null,
  role_type: 'CUSTOM',
  status: 'ACTIVE',
  is_system: false,
  permissions: ['risks.read', 'controls.read'],
  tags: [],
  version: 1,
  parent_id: null,
  parent: null,
  business_unit_id: null,
  department_id: null,
  owner_id: null,
  created_at: new Date('2026-01-01'),
  updated_at: new Date('2026-01-01'),
  published_at: null,
  archived_at: null,
  _count: { user_tenants: 0 },
  ...overrides,
});

const makePrismaMock = () => ({
  role: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
  },
  sodRule: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
  },
  sodViolation: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    upsert: jest.fn(),
    update: jest.fn(),
    count: jest.fn(),
  },
  roleChangeLog: {
    create: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  userTenant: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    count: jest.fn(),
  },
  approvalRequest: { count: jest.fn() },
  delegation: { count: jest.fn() },
});

// ── Test setup ────────────────────────────────────────────────────────────────

describe('RolesService', () => {
  let service: RolesService;
  let prisma: ReturnType<typeof makePrismaMock>;

  beforeEach(async () => {
    prisma = makePrismaMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<RolesService>(RolesService);
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // PERMISSIONS CATALOGUE
  // ══════════════════════════════════════════════════════════════════════════════

  describe('getPermissionsCatalogue()', () => {
    it('returns the full PERMISSIONS array', () => {
      const catalogue = service.getPermissionsCatalogue();
      expect(catalogue).toBe(PERMISSIONS);
      expect(catalogue.length).toBeGreaterThan(50);
    });

    it('all permissions have required fields', () => {
      for (const p of PERMISSIONS) {
        expect(p.key).toBeDefined();
        expect(p.label).toBeDefined();
        expect(p.description).toBeDefined();
        expect(p.group).toBeDefined();
      }
    });
  });

  describe('filterValidPermissions()', () => {
    it('keeps valid keys, drops invalid', () => {
      const result = filterValidPermissions(['risks.read', 'NOT_A_PERM', 'controls.write']);
      expect(result).toEqual(['risks.read', 'controls.write']);
    });

    it('returns empty array when all keys are invalid', () => {
      expect(filterValidPermissions(['foo', 'bar'])).toEqual([]);
    });

    it('handles empty input', () => {
      expect(filterValidPermissions([])).toEqual([]);
    });
  });

  describe('isValidPermission()', () => {
    it('returns true for valid permission key', () => {
      expect(isValidPermission('risks.read')).toBe(true);
    });

    it('returns false for invalid key', () => {
      expect(isValidPermission('not.a.real.perm')).toBe(false);
    });
  });

  describe('getPermissionsByGroup()', () => {
    it('returns only permissions for the given group', () => {
      const riskPerms = getPermissionsByGroup('Risk Management');
      expect(riskPerms.length).toBeGreaterThan(0);
      expect(riskPerms.every((p) => p.group === 'Risk Management')).toBe(true);
    });
  });

  describe('SYSTEM_ROLE_PERMISSIONS', () => {
    it('SUPER_ADMIN has all permissions', () => {
      const superPerms = SYSTEM_ROLE_PERMISSIONS['SUPER_ADMIN'];
      for (const p of PERMISSIONS) {
        expect(superPerms).toContain(p.key);
      }
    });

    it('AUDITOR is read-only (no write/delete/approve keys except audit_logs)', () => {
      const auditorPerms = SYSTEM_ROLE_PERMISSIONS['AUDITOR'];
      const writePerms = auditorPerms.filter(
        (p) => p.endsWith('.write') || p.endsWith('.delete'),
      );
      expect(writePerms).toHaveLength(0);
    });

    it('VIEWER has fewer permissions than GRC_ADMIN', () => {
      expect(SYSTEM_ROLE_PERMISSIONS['VIEWER'].length).toBeLessThan(
        SYSTEM_ROLE_PERMISSIONS['GRC_ADMIN'].length,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // FIND ALL
  // ══════════════════════════════════════════════════════════════════════════════

  describe('findAll()', () => {
    it('returns mapped role summaries', async () => {
      const rows = [mockRole()];
      prisma.role.findMany.mockResolvedValue(rows);
      prisma.role.findUnique.mockResolvedValue(rows[0]); // for resolveEffectivePermissions

      const result = await service.findAll('tenant-1');
      expect(Array.isArray(result)).toBe(true);
      expect(result[0].code).toBe('TEST_ROLE');
      expect(result[0].isSystem).toBe(false);
    });

    it('calls findMany with tenant-scoped OR system filter', async () => {
      prisma.role.findMany.mockResolvedValue([]);
      await service.findAll('tenant-x');
      expect(prisma.role.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [{ tenant_id: null }, { tenant_id: 'tenant-x' }],
          }),
        }),
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // FIND ONE
  // ══════════════════════════════════════════════════════════════════════════════

  describe('findOne()', () => {
    it('returns role when found', async () => {
      const row = mockRole();
      prisma.role.findFirst.mockResolvedValue(row);
      prisma.role.findUnique.mockResolvedValue(row);

      const result = await service.findOne('tenant-1', 'role-1');
      expect(result.id).toBe('role-1');
    });

    it('throws NotFoundException when role does not exist', async () => {
      prisma.role.findFirst.mockResolvedValue(null);
      await expect(service.findOne('tenant-1', 'missing-id')).rejects.toThrow(NotFoundException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // CREATE
  // ══════════════════════════════════════════════════════════════════════════════

  describe('create()', () => {
    const dto = {
      code: 'NEW_ROLE',
      name: 'New Role',
      permissions: ['risks.read', 'controls.read'],
    };

    it('creates role when code is unique', async () => {
      prisma.role.findFirst.mockResolvedValueOnce(null); // collision check
      const created = mockRole({ id: 'new-id', code: 'NEW_ROLE', name: 'New Role' });
      prisma.role.create.mockResolvedValue(created);
      prisma.roleChangeLog.create.mockResolvedValue({});
      prisma.role.findUnique.mockResolvedValue(created);

      const result = await service.create('tenant-1', dto);
      expect(result.code).toBe('NEW_ROLE');
      expect(prisma.role.create).toHaveBeenCalledOnce();
    });

    it('throws ConflictException when code is taken', async () => {
      prisma.role.findFirst.mockResolvedValueOnce(mockRole()); // collision found
      await expect(service.create('tenant-1', dto)).rejects.toThrow(ConflictException);
    });

    it('filters invalid permissions before saving', async () => {
      const dtoWithBadPerms = { ...dto, permissions: ['risks.read', 'NOT_VALID', 'controls.read'] };
      prisma.role.findFirst.mockResolvedValueOnce(null);
      const created = mockRole({ permissions: ['risks.read', 'controls.read'] });
      prisma.role.create.mockResolvedValue(created);
      prisma.roleChangeLog.create.mockResolvedValue({});
      prisma.role.findUnique.mockResolvedValue(created);

      await service.create('tenant-1', dtoWithBadPerms);

      const createCall = prisma.role.create.mock.calls[0][0];
      expect(createCall.data.permissions).not.toContain('NOT_VALID');
    });

    it('clones permissions from source role when cloneFromId provided', async () => {
      prisma.role.findFirst
        .mockResolvedValueOnce(null) // collision check
        .mockResolvedValueOnce(mockRole({ permissions: ['admin.roles', 'admin.users'] })); // clone source
      const created = mockRole({ code: 'CLONED', permissions: ['admin.roles', 'admin.users'] });
      prisma.role.create.mockResolvedValue(created);
      prisma.roleChangeLog.create.mockResolvedValue({});
      prisma.role.findUnique.mockResolvedValue(created);

      const dtoWithClone = { ...dto, code: 'CLONED', permissions: [], cloneFromId: 'source-id' };
      const result = await service.create('tenant-1', dtoWithClone);
      expect(result.permissions).toContain('admin.roles');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // UPDATE
  // ══════════════════════════════════════════════════════════════════════════════

  describe('update()', () => {
    it('updates allowed fields', async () => {
      const existing = mockRole();
      prisma.role.findFirst.mockResolvedValue(existing);
      const updated = mockRole({ name: 'Updated Name', version: 2 });
      prisma.role.update.mockResolvedValue(updated);
      prisma.roleChangeLog.create.mockResolvedValue({});
      prisma.role.findUnique.mockResolvedValue(updated);

      const result = await service.update('tenant-1', 'role-1', { name: 'Updated Name' });
      expect(result.name).toBe('Updated Name');
    });

    it('throws ForbiddenException for system roles', async () => {
      prisma.role.findFirst.mockResolvedValue(mockRole({ is_system: true }));
      await expect(service.update('tenant-1', 'role-1', { name: 'Hacked' })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws NotFoundException when role missing', async () => {
      prisma.role.findFirst.mockResolvedValue(null);
      await expect(service.update('tenant-1', 'missing', {})).rejects.toThrow(NotFoundException);
    });

    it('sets published_at when status changes to PUBLISHED', async () => {
      const existing = mockRole();
      prisma.role.findFirst.mockResolvedValue(existing);
      const updated = mockRole({ status: 'PUBLISHED', published_at: new Date() });
      prisma.role.update.mockResolvedValue(updated);
      prisma.roleChangeLog.create.mockResolvedValue({});
      prisma.role.findUnique.mockResolvedValue(updated);

      await service.update('tenant-1', 'role-1', { status: 'PUBLISHED' });
      const updateArgs = prisma.role.update.mock.calls[0][0];
      expect(updateArgs.data.published_at).toBeDefined();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // DELETE
  // ══════════════════════════════════════════════════════════════════════════════

  describe('remove()', () => {
    it('deletes custom role with 0 users', async () => {
      prisma.role.findFirst.mockResolvedValue(mockRole({ _count: { user_tenants: 0 } }));
      prisma.roleChangeLog.create.mockResolvedValue({});
      prisma.role.delete.mockResolvedValue({});

      await service.remove('tenant-1', 'role-1');
      expect(prisma.role.delete).toHaveBeenCalledOnce();
    });

    it('throws BadRequestException when role has assigned users', async () => {
      prisma.role.findFirst.mockResolvedValue(mockRole({ _count: { user_tenants: 5 } }));
      await expect(service.remove('tenant-1', 'role-1')).rejects.toThrow(BadRequestException);
    });

    it('throws ForbiddenException for system roles', async () => {
      prisma.role.findFirst.mockResolvedValue(mockRole({ is_system: true }));
      await expect(service.remove('tenant-1', 'role-1')).rejects.toThrow(ForbiddenException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // PERMISSION INHERITANCE
  // ══════════════════════════════════════════════════════════════════════════════

  describe('resolveEffectivePermissions()', () => {
    it('returns own permissions when no parent', async () => {
      prisma.role.findUnique.mockResolvedValue({
        permissions: ['risks.read'],
        parent_id: null,
        is_system: false,
        code: 'CUSTOM',
      });
      const result = await service.resolveEffectivePermissions('role-1');
      expect(result).toContain('risks.read');
    });

    it('merges parent permissions into effective set', async () => {
      // parent → child call
      prisma.role.findUnique
        .mockResolvedValueOnce({
          permissions: ['controls.read'],
          parent_id: 'parent-id',
          is_system: false,
          code: 'CHILD',
        })
        .mockResolvedValueOnce({
          permissions: ['risks.read'],
          parent_id: null,
          is_system: false,
          code: 'PARENT',
        });

      const result = await service.resolveEffectivePermissions('child-id');
      expect(result).toContain('risks.read');
      expect(result).toContain('controls.read');
    });

    it('deduplicates overlapping permissions', async () => {
      prisma.role.findUnique
        .mockResolvedValueOnce({
          permissions: ['risks.read', 'controls.read'],
          parent_id: 'parent-id',
          is_system: false,
          code: 'CHILD',
        })
        .mockResolvedValueOnce({
          permissions: ['risks.read'],
          parent_id: null,
          is_system: false,
          code: 'PARENT',
        });

      const result = await service.resolveEffectivePermissions('child-id');
      const riskReadCount = result.filter((p) => p === 'risks.read').length;
      expect(riskReadCount).toBe(1);
    });

    it('handles circular inheritance (cycle guard)', async () => {
      // A → B → A (cycle) — should not infinite loop
      prisma.role.findUnique.mockImplementation(({ where }: { where: { id: string } }) => {
        if (where.id === 'role-a') {
          return Promise.resolve({ permissions: ['risks.read'], parent_id: 'role-b', is_system: false, code: 'A' });
        }
        return Promise.resolve({ permissions: ['controls.read'], parent_id: 'role-a', is_system: false, code: 'B' });
      });

      const result = await service.resolveEffectivePermissions('role-a');
      expect(Array.isArray(result)).toBe(true);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // ROLE COMPARISON
  // ══════════════════════════════════════════════════════════════════════════════

  describe('compareRoles()', () => {
    it('produces correct diff between two roles', async () => {
      const roleA = mockRole({ id: 'a', code: 'ROLE_A', permissions: ['risks.read', 'controls.read'] });
      const roleB = mockRole({ id: 'b', code: 'ROLE_B', permissions: ['risks.read', 'audits.read'] });

      prisma.role.findFirst
        .mockResolvedValueOnce(roleA)
        .mockResolvedValueOnce(roleB);
      prisma.role.findUnique
        .mockResolvedValueOnce({ ...roleA, parent_id: null })
        .mockResolvedValueOnce({ ...roleB, parent_id: null });

      const result = await service.compareRoles('tenant-1', 'a', 'b');
      expect(result.shared).toContain('risks.read');
      expect(result.onlyInA).toContain('controls.read');
      expect(result.onlyInB).toContain('audits.read');
      expect(result.similarity).toBeGreaterThan(0);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // SOD RULES
  // ══════════════════════════════════════════════════════════════════════════════

  describe('createSodRule()', () => {
    it('creates a SoD rule and triggers scan', async () => {
      const newRule = {
        id: 'sod-1',
        name: 'No Create + Approve',
        description: null,
        role_a_id: 'role-a',
        role_b_id: 'role-b',
        perm_a: null,
        perm_b: null,
        rule_type: 'ROLE_CONFLICT',
        severity: 'HIGH',
        is_active: true,
        created_at: new Date(),
        role_a: { id: 'role-a', name: 'Creator Role' },
        role_b: { id: 'role-b', name: 'Approver Role' },
        _count: { violations: 0 },
      };
      prisma.sodRule.create.mockResolvedValue(newRule);
      // For scanSodViolationsForRule
      prisma.sodRule.findUnique.mockResolvedValue({
        role_a_id: 'role-a',
        role_b_id: 'role-b',
        perm_a: null,
        perm_b: null,
      });
      prisma.userTenant.findMany.mockResolvedValue([]);

      const result = await service.createSodRule('tenant-1', {
        name: 'No Create + Approve',
        roleAId: 'role-a',
        roleBId: 'role-b',
        severity: 'HIGH',
      });
      expect(result.name).toBe('No Create + Approve');
    });

    it('throws BadRequestException when neither roleAId nor permA is provided', async () => {
      await expect(
        service.createSodRule('tenant-1', {
          name: 'Bad Rule',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getSodRules()', () => {
    it('returns mapped SoD rule detail objects', async () => {
      prisma.sodRule.findMany.mockResolvedValue([
        {
          id: 'sod-1',
          name: 'Test SoD',
          description: null,
          role_a_id: null,
          role_a: null,
          role_b_id: null,
          role_b: null,
          perm_a: 'risks.write',
          perm_b: 'risks.approve',
          rule_type: 'PERM_CONFLICT',
          severity: 'HIGH',
          is_active: true,
          created_at: new Date(),
          _count: { violations: 2 },
        },
      ]);
      const result = await service.getSodRules('tenant-1');
      expect(result[0].violationCount).toBe(2);
    });
  });

  describe('resolveSodViolation()', () => {
    it('updates violation status', async () => {
      prisma.sodViolation.findFirst.mockResolvedValue({ id: 'v-1', tenant_id: 'tenant-1' });
      prisma.sodViolation.update.mockResolvedValue({ id: 'v-1', status: 'ACKNOWLEDGED' });

      const result = await service.resolveSodViolation('tenant-1', 'v-1', {
        status: 'ACKNOWLEDGED',
      });
      expect(result.status).toBe('ACKNOWLEDGED');
    });

    it('throws NotFoundException for unknown violation', async () => {
      prisma.sodViolation.findFirst.mockResolvedValue(null);
      await expect(
        service.resolveSodViolation('tenant-1', 'bad-id', { status: 'WAIVED' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // PERMISSION MATRIX
  // ══════════════════════════════════════════════════════════════════════════════

  describe('getPermissionMatrix()', () => {
    it('builds a complete matrix object', async () => {
      prisma.role.findMany.mockResolvedValue([
        mockRole({ code: 'VIEWER', permissions: ['dashboard.read'] }),
      ]);

      const matrix = await service.getPermissionMatrix('tenant-1');
      expect(matrix.roles).toHaveLength(1);
      expect(matrix.permissions).toBeDefined();
      expect(matrix.groups).toBeDefined();
      expect(matrix.matrix['VIEWER']['dashboard.read']).toBe(true);
      expect(matrix.matrix['VIEWER']['risks.write']).toBe(false);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // CLONE
  // ══════════════════════════════════════════════════════════════════════════════

  describe('clone()', () => {
    it('creates a new role with source role permissions', async () => {
      const src = mockRole({
        id: 'src-id',
        code: 'SOURCE',
        permissions: ['risks.read', 'controls.read'],
      });
      // findFirst for source in clone(), then for collision check in create()
      prisma.role.findFirst
        .mockResolvedValueOnce(src)   // source lookup in clone()
        .mockResolvedValueOnce(null); // collision check in create()
      const created = mockRole({ code: 'SOURCE_COPY', name: 'Source (Copy)' });
      prisma.role.create.mockResolvedValue(created);
      prisma.roleChangeLog.create.mockResolvedValue({});
      prisma.role.findUnique.mockResolvedValue(created);

      const result = await service.clone('tenant-1', 'src-id', { code: 'SOURCE_COPY', name: 'Source (Copy)', permissions: [] });
      expect(result.code).toBe('SOURCE_COPY');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // BULK ROLE ASSIGNMENT
  // ══════════════════════════════════════════════════════════════════════════════

  describe('bulkAssignRole()', () => {
    it('assigns role to multiple users, returning per-user results', async () => {
      prisma.role.findFirst.mockResolvedValue(mockRole({ status: 'ACTIVE' }));
      prisma.sodRule.findMany.mockResolvedValue([]);
      prisma.userTenant.findUnique.mockResolvedValue({ role_id: 'old-role' });
      prisma.userTenant.updateMany.mockResolvedValue({ count: 1 });
      prisma.roleChangeLog.create.mockResolvedValue({});

      const result = await service.bulkAssignRole('tenant-1', 'role-1', {
        userIds: ['user-a', 'user-b'],
      });
      expect(result).toHaveLength(2);
      expect(result.every((r) => r.success)).toBe(true);
    });

    it('throws BadRequestException when assigning archived role', async () => {
      prisma.role.findFirst.mockResolvedValue(mockRole({ status: 'ARCHIVED' }));
      await expect(
        service.bulkAssignRole('tenant-1', 'role-1', { userIds: ['u-1'] }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // DASHBOARD STATS
  // ══════════════════════════════════════════════════════════════════════════════

  describe('getDashboardStats()', () => {
    it('returns a complete stats object', async () => {
      prisma.role.findMany.mockResolvedValue([
        mockRole({ is_system: true, status: 'ACTIVE', _count: { user_tenants: 10 } }),
        mockRole({ id: 'c1', code: 'CUSTOM_1', is_system: false, status: 'ACTIVE', _count: { user_tenants: 3 } }),
        mockRole({ id: 'c2', code: 'CUSTOM_2', is_system: false, status: 'DRAFT', _count: { user_tenants: 0 } }),
      ]);
      prisma.approvalRequest.count.mockResolvedValue(2);
      prisma.sodViolation.count.mockResolvedValue(1);
      prisma.delegation.count.mockResolvedValue(3);
      prisma.roleChangeLog.count.mockResolvedValue(5);

      const stats = await service.getDashboardStats('tenant-1');
      expect(stats.total).toBe(3);
      expect(stats.system).toBe(1);
      expect(stats.custom).toBe(2);
      expect(stats.draft).toBe(1);
      expect(stats.totalSeats).toBe(13);
      expect(stats.pendingApprovals).toBe(2);
      expect(stats.sodViolations).toBe(1);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // ROLE LIFECYCLE HELPERS
  // ══════════════════════════════════════════════════════════════════════════════

  describe('archive() / restore()', () => {
    it('archive sets status to ARCHIVED', async () => {
      const existing = mockRole();
      prisma.role.findFirst.mockResolvedValue(existing);
      const archived = mockRole({ status: 'ARCHIVED', archived_at: new Date() });
      prisma.role.update.mockResolvedValue(archived);
      prisma.roleChangeLog.create.mockResolvedValue({});
      prisma.role.findUnique.mockResolvedValue(archived);

      const result = await service.archive('tenant-1', 'role-1');
      expect(result.status).toBe('ARCHIVED');
    });

    it('restore sets status to ACTIVE', async () => {
      const existing = mockRole({ status: 'ARCHIVED' });
      prisma.role.findFirst.mockResolvedValue(existing);
      const restored = mockRole({ status: 'ACTIVE' });
      prisma.role.update.mockResolvedValue(restored);
      prisma.roleChangeLog.create.mockResolvedValue({});
      prisma.role.findUnique.mockResolvedValue(restored);

      const result = await service.restore('tenant-1', 'role-1');
      expect(result.status).toBe('ACTIVE');
    });
  });
});
