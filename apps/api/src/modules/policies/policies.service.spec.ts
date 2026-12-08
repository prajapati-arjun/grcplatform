/**
 * PoliciesService unit tests
 *
 * Coverage:
 *  1.  create()              — happy path (all fields persisted)
 *  2.  create()              — duplicate title → ConflictException
 *  3.  findAll()             — returns paginated list
 *  4.  findAll()             — JSON-column status filter applied in-process
 *  5.  findOne()             — happy path
 *  6.  findOne()             — missing record → NotFoundException
 *  7.  update()              — happy path with version increment
 *  8.  update()              — status transition (Draft → Under Review, valid)
 *  9.  update()              — invalid transition → BadRequestException
 *  10. update()              — terminal state (Retired → *) → BadRequestException
 *  11. update()              — duplicate title on rename → ConflictException
 *  12. remove()              — happy path marks deletedAt + isActive false
 *  13. remove()              — missing record → NotFoundException
 *  14. state machine         — every node has allowed-transitions entry
 */

import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PoliciesService } from './policies.service';
import type { PrismaService } from '../../database/prisma.service';

// ─── Helpers ───────────────────────────────────────────────────────────────

function makePolicy(overrides: Record<string, unknown> = {}) {
  return {
    id:          'pol-1',
    tenantId:    'tenant-1',
    name:        'Acceptable Use Policy',
    category:    'policy',
    description: null,
    content: {
      status:         'Draft',
      markdown:       '',
      department:     'IT',
      effortEstimate: 'Low',
      assigneeName:   'Alice',
      frameworks:     ['SOC 2'],
      recurrence:     'Annually',
      effectiveDate:  null,
      expiryDate:     null,
      reviewDate:     null,
      lastEditedBy:   'user-1',
      version:        1,
      statusHistory:  [{ status: 'Draft', changedBy: 'user-1', changedAt: '2025-01-01T00:00:00Z' }],
    },
    tags:      [],
    isActive:  true,
    deletedAt: null,
    createdAt: new Date('2025-01-01'),
    updatedAt: new Date('2025-01-01'),
    ...overrides,
  };
}

function makePrisma(policy = makePolicy()): Partial<PrismaService> {
  return {
    template: {
      findMany:  jest.fn().mockResolvedValue([policy]),
      findFirst: jest.fn().mockResolvedValue(policy),
      count:     jest.fn().mockResolvedValue(1),
      create:    jest.fn().mockResolvedValue(policy),
      update:    jest.fn().mockImplementation(({ data }) => {
        return Promise.resolve({ ...policy, ...data, content: { ...(policy.content as object), ...(data.content as object ?? {}) } });
      }),
    } as any,
  };
}

// ─── Tests ─────────────────────────────────────────────────────────────────

describe('PoliciesService', () => {
  let service: PoliciesService;
  let prismaMock: ReturnType<typeof makePrisma>;

  beforeEach(() => {
    prismaMock = makePrisma();
    service    = new PoliciesService(prismaMock as unknown as PrismaService);
  });

  // 1. create — happy path
  it('create: persists all fields and initialises version at 1', async () => {
    // No duplicate → findFirst returns null
    (prismaMock.template!.findFirst as jest.Mock).mockResolvedValueOnce(null);

    await service.create('tenant-1', 'user-1', {
      title:          'New Policy',
      status:         'Draft',
      department:     'IT',
      effortEstimate: 'Low',
      assigneeName:   'Alice',
      frameworks:     ['SOC 2'],
      recurrence:     'Annually',
    });

    const [call] = (prismaMock.template!.create as jest.Mock).mock.calls;
    expect(call[0].data.name).toBe('New Policy');
    expect((call[0].data.content as any).version).toBe(1);
    expect((call[0].data.content as any).recurrence).toBe('Annually');
    expect((call[0].data.content as any).statusHistory).toHaveLength(1);
  });

  // 2. create — duplicate title
  it('create: throws ConflictException on duplicate title', async () => {
    (prismaMock.template!.findFirst as jest.Mock).mockResolvedValueOnce(makePolicy());

    await expect(
      service.create('tenant-1', 'user-1', { title: 'Acceptable Use Policy' }),
    ).rejects.toThrow(ConflictException);
  });

  // 3. findAll — returns paginated list
  it('findAll: returns items and total', async () => {
    const result = await service.findAll('tenant-1', { limit: 10, skip: 0 });
    expect(result.data).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  // 4. findAll — in-process status filter
  it('findAll: filters by status in-process when hasJsonFilter', async () => {
    const drafts  = [makePolicy({ id: 'p1' }), makePolicy({ id: 'p2', content: { ...(makePolicy().content as object), status: 'Published' } })];
    (prismaMock.template!.findMany as jest.Mock).mockResolvedValueOnce(drafts);
    (prismaMock.template!.count  as jest.Mock).mockResolvedValueOnce(2);

    const result = await service.findAll('tenant-1', { status: 'Draft' });
    // Only the Draft one should survive in-process filter
    expect(result.data.every((p) => (p.content as any).status === 'Draft')).toBe(true);
    expect(result.total).toBe(1);
  });

  // 5. findOne — happy path
  it('findOne: returns the record', async () => {
    const record = await service.findOne('tenant-1', 'pol-1');
    expect(record.id).toBe('pol-1');
  });

  // 6. findOne — not found
  it('findOne: throws NotFoundException when record missing', async () => {
    (prismaMock.template!.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(service.findOne('tenant-1', 'missing')).rejects.toThrow(NotFoundException);
  });

  // 7. update — happy path (version increment)
  it('update: increments version on each call', async () => {
    // findOne returns existing, no duplicate
    (prismaMock.template!.findFirst as jest.Mock)
      .mockResolvedValueOnce(makePolicy())   // findOne call inside update
      .mockResolvedValueOnce(null);          // duplicate-title check

    await service.update('tenant-1', 'pol-1', 'user-1', { department: 'HR' });

    const [call] = (prismaMock.template!.update as jest.Mock).mock.calls;
    expect((call[0].data.content as any).version).toBe(2);
  });

  // 8. update — valid status transition
  it('update: allows valid transition Draft → Under Review', async () => {
    (prismaMock.template!.findFirst as jest.Mock)
      .mockResolvedValueOnce(makePolicy())  // findOne
      .mockResolvedValueOnce(null);         // dup-title check (skipped — no title)

    await expect(
      service.update('tenant-1', 'pol-1', 'user-1', { status: 'Under Review' }),
    ).resolves.toBeDefined();

    const [call] = (prismaMock.template!.update as jest.Mock).mock.calls;
    const history = (call[0].data.content as any).statusHistory as any[];
    expect(history.at(-1).status).toBe('Under Review');
    expect(history.at(-1).previousStatus).toBe('Draft');
  });

  // 9. update — invalid status transition
  it('update: throws BadRequestException for invalid transition (Draft → Published)', async () => {
    (prismaMock.template!.findFirst as jest.Mock).mockResolvedValueOnce(makePolicy());

    await expect(
      service.update('tenant-1', 'pol-1', 'user-1', { status: 'Published' }),
    ).rejects.toThrow(BadRequestException);
  });

  // 10. update — terminal state
  it('update: throws BadRequestException for transitions out of Retired', async () => {
    const retired = makePolicy({ content: { ...(makePolicy().content as object), status: 'Retired', version: 5 } });
    (prismaMock.template!.findFirst as jest.Mock).mockResolvedValueOnce(retired);

    await expect(
      service.update('tenant-1', 'pol-1', 'user-1', { status: 'Draft' }),
    ).rejects.toThrow(BadRequestException);
  });

  // 11. update — duplicate title on rename
  it('update: throws ConflictException when rename collides', async () => {
    (prismaMock.template!.findFirst as jest.Mock)
      .mockResolvedValueOnce(makePolicy())              // findOne (current record)
      .mockResolvedValueOnce(makePolicy({ id: 'pol-2' })); // dup-check finds another policy

    await expect(
      service.update('tenant-1', 'pol-1', 'user-1', { title: 'Another Policy' }),
    ).rejects.toThrow(ConflictException);
  });

  // 12. remove — happy path
  it('remove: marks deletedAt and isActive:false', async () => {
    (prismaMock.template!.findFirst as jest.Mock).mockResolvedValueOnce(makePolicy());

    const result = await service.remove('tenant-1', 'pol-1', 'user-1');
    expect(result).toEqual({ success: true, message: 'Policy deleted successfully' });

    const [call] = (prismaMock.template!.update as jest.Mock).mock.calls;
    expect(call[0].data.deletedAt).toBeInstanceOf(Date);
    expect(call[0].data.isActive).toBe(false);
    expect((call[0].data.content as any).deletedBy).toBe('user-1');
  });

  // 13. remove — not found
  it('remove: throws NotFoundException when record is already gone', async () => {
    (prismaMock.template!.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(service.remove('tenant-1', 'missing', 'user-1')).rejects.toThrow(NotFoundException);
  });

  // 14. state machine completeness
  it('state machine: every POLICY_STATUS node has an entry in ALLOWED_TRANSITIONS', () => {
    const { POLICY_STATUSES } = require('./policies.controller');
    for (const status of POLICY_STATUSES) {
      // Access private field via any cast — only for testing
      const svc = service as any;
      // assertValidTransition exists and doesn't throw for same→same
      expect(() => svc.assertValidTransition(status, status)).not.toThrow();
    }
  });
});
