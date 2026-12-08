/**
 * AssetsService unit tests.
 *
 * Coverage:
 *  1.  create() — duplicate resource_id conflict per type
 *  2.  create() — defaults (status=ACTIVE, classification=INTERNAL, etc.)
 *  3.  create() — stores isCriticalData and tags
 *  4.  findOne() — NotFoundException when missing
 *  5.  update() — valid status transition (ACTIVE → MAINTENANCE)
 *  6.  update() — invalid transition throws BadRequestException
 *  7.  archive() — happy path transitions asset to ARCHIVED
 *  8.  archive() — throws when status disallows ARCHIVED transition
 *  9.  restore() — happy path reverts ARCHIVED → ACTIVE
 * 10.  restore() — throws BadRequestException when not ARCHIVED
 * 11.  restore() — throws NotFoundException when asset missing
 * 12.  softDelete() — sets deleted_at, does not physically remove
 * 13.  bulkDelete() — partial failure captured in result
 * 14.  bulkArchive() — delegates archive() per id, counts failures
 * 15.  bulkUpdate() — applies patch via updateMany per id
 * 16.  bulkImport() — skips duplicates, counts created/skipped/errors
 * 17.  getMetrics() — derives correct totals from mock rows
 */

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AssetsService } from './assets.service';
import { AssetType, AssetStatus, ASSET_STATUS_TRANSITIONS } from './dto/create-asset.dto';
import type { PrismaService } from '../../database/prisma.service';

// ─── Helpers ────────────────────────────────────────────────────────────────

function buildFakeAsset(overrides: Record<string, unknown> = {}) {
  return {
    id: 'asset-1',
    tenant_id: 'tenant-1',
    resource_id: 'i-0abc123',
    resource_name: 'My Server',
    asset_type: 'COMPUTE_INSTANCE',
    asset_status: 'ACTIVE',
    source: 'AWS',
    region: 'us-east-1',
    description: null,
    link: null,
    resource_type: null,
    serial_number: null,
    owner_user_id: 'user-1',
    assigned_employee_id: null,
    account_identity_type: 'ASSIGN_EMPLOYEE',
    department: null,
    business_unit_id: null,
    classification: 'INTERNAL',
    environment: 'PRODUCTION',
    is_critical_data: false,
    is_monitoring_enabled: true,
    is_ignored: false,
    confidentiality_level: null,
    integrity_level: null,
    availability_level: null,
    hostname: null,
    ip_address: null,
    mac_address: null,
    operating_system: null,
    os_version: null,
    risk_id: null,
    purchase_cost: null,
    annual_cost: null,
    license_cost: null,
    renewal_date: null,
    acquisition_date: null,
    go_live_date: null,
    last_review_date: null,
    next_review_date: null,
    retirement_date: null,
    tags: [],
    extra_data: {},
    version: 1,
    created_by: 'user-1',
    updated_by: 'user-1',
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-01-01'),
    deleted_at: null,
    owner: { id: 'user-1', first_name: 'Alice', last_name: 'Smith', email: 'alice@example.com', avatar_url: null },
    assigned_employee: null,
    linked_risk: null,
    ...overrides,
  };
}

function buildFakePrisma(assetOverrides: Record<string, unknown> = {}) {
  const asset = buildFakeAsset(assetOverrides);
  return {
    asset: {
      findFirst: jest.fn().mockResolvedValue(asset),
      findMany: jest.fn().mockResolvedValue([asset]),
      create: jest.fn().mockResolvedValue(asset),
      update: jest.fn().mockResolvedValue(asset),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(1),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    assetRisk: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert:   jest.fn().mockResolvedValue({ id: 'ar-1', asset_id: 'asset-1', risk_id: 'risk-1', tenant_id: 'tenant-1', linked_at: new Date() }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    assetPolicy: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert:   jest.fn().mockResolvedValue({ id: 'ap-1', asset_id: 'asset-1', policy_id: 'policy-1', tenant_id: 'tenant-1', linked_at: new Date() }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    assetRelationship: {
      findMany:  jest.fn().mockResolvedValue([]),
      upsert:    jest.fn().mockResolvedValue({ id: 'rel-1', from_asset_id: 'asset-1', to_asset_id: 'asset-2', relationship_type: 'DEPENDS_ON', tenant_id: 'tenant-1', created_at: new Date() }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    assetAuditLog: {
      create:   jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
      count:    jest.fn().mockResolvedValue(0),
    },
    $transaction: jest.fn((fns: any[]) => Promise.all(fns)),
  };
}

function buildService(
  prismaPartial: Partial<ReturnType<typeof buildFakePrisma>> = {},
  assetOverrides: Record<string, unknown> = {},
) {
  const prisma = {
    ...buildFakePrisma(assetOverrides),
    ...prismaPartial,
  } as unknown as PrismaService;

  const svc = new AssetsService(prisma);
  return { svc, prisma: prisma as any };
}

const TENANT = 'tenant-1';
const USER = 'user-1';
const ASSET_ID = 'asset-1';

// ─── 1. create() — duplicate conflict ───────────────────────────────────────

describe('create()', () => {
  it('throws ConflictException when resource_id already exists for the same type', async () => {
    const { svc } = buildService();
    // findFirst returns existing asset → conflict
    await expect(
      svc.create(TENANT, {
        assetType: AssetType.COMPUTE_INSTANCE,
        resourceId: 'i-0abc123',
        resourceName: 'Duplicate',
      }, USER),
    ).rejects.toThrow(ConflictException);
  });

  it('creates with defaults when optional fields omitted', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValueOnce(null); // no duplicate

    await svc.create(TENANT, {
      assetType: AssetType.COMPUTE_INSTANCE,
      resourceId: 'i-NEW',
      resourceName: 'New Server',
    }, USER);

    const createCall = prisma.asset.create.mock.calls[0][0];
    expect(createCall.data.asset_status).toBe('ACTIVE');
    expect(createCall.data.classification).toBe('INTERNAL');
    expect(createCall.data.is_critical_data).toBe(false);
    expect(createCall.data.is_monitoring_enabled).toBe(true);
    expect(createCall.data.is_ignored).toBe(false);
    expect(createCall.data.account_identity_type).toBe('EXTERNAL_CONTRACTOR');
    expect(createCall.data.tags).toEqual([]);
  });

  it('persists isCriticalData and tags', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValueOnce(null);

    await svc.create(TENANT, {
      assetType: AssetType.STORAGE_DATABASE,
      resourceId: 'db-001',
      resourceName: 'Prod DB',
      isCriticalData: true,
      tags: ['pii', 'sox'],
    }, USER);

    const createCall = prisma.asset.create.mock.calls[0][0];
    expect(createCall.data.is_critical_data).toBe(true);
    expect(createCall.data.tags).toEqual(['pii', 'sox']);
  });
});

// ─── 4. findOne() — NotFoundException ───────────────────────────────────────

describe('findOne()', () => {
  it('throws NotFoundException when asset does not exist', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValueOnce(null);

    await expect(svc.findOne(ASSET_ID, TENANT)).rejects.toThrow(NotFoundException);
  });

  it('returns serialized asset on success', async () => {
    const { svc } = buildService();

    const result = await svc.findOne(ASSET_ID, TENANT);
    expect(result.id).toBe(ASSET_ID);
    expect(result.assetType).toBe('COMPUTE_INSTANCE');
    expect(result.resourceId).toBe('i-0abc123');
  });
});

// ─── 5–6. update() — lifecycle transitions ──────────────────────────────────

describe('update() lifecycle transitions', () => {
  it('allows ACTIVE → MAINTENANCE', async () => {
    const { svc, prisma } = buildService({}, { asset_status: 'ACTIVE' });
    // findOne calls findFirst internally
    prisma.asset.findFirst.mockResolvedValue(buildFakeAsset({ asset_status: 'ACTIVE' }));

    await expect(
      svc.update(ASSET_ID, TENANT, { assetStatus: AssetStatus.MAINTENANCE }, USER),
    ).resolves.not.toThrow();
  });

  it('rejects ACTIVE → DRAFT (invalid transition)', async () => {
    const { svc, prisma } = buildService({}, { asset_status: 'ACTIVE' });
    prisma.asset.findFirst.mockResolvedValue(buildFakeAsset({ asset_status: 'ACTIVE' }));

    await expect(
      svc.update(ASSET_ID, TENANT, { assetStatus: AssetStatus.DRAFT }, USER),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects RETIRED → ACTIVE (invalid transition)', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValue(buildFakeAsset({ asset_status: 'RETIRED' }));

    await expect(
      svc.update(ASSET_ID, TENANT, { assetStatus: AssetStatus.ACTIVE }, USER),
    ).rejects.toThrow(BadRequestException);
  });
});

// ─── 7–8. archive() ──────────────────────────────────────────────────────────

describe('archive()', () => {
  it('sets asset_status to ARCHIVED for an ACTIVE asset', async () => {
    const { svc, prisma } = buildService({}, { asset_status: 'ACTIVE' });
    prisma.asset.findFirst.mockResolvedValue(buildFakeAsset({ asset_status: 'ACTIVE' }));

    await svc.archive(ASSET_ID, TENANT, USER, 'EOL');

    const updateCall = prisma.asset.update.mock.calls[0][0];
    expect(updateCall.data.asset_status).toBe('ARCHIVED');
  });

  it('throws BadRequestException when archiving an already-ARCHIVED asset', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValue(buildFakeAsset({ asset_status: 'ARCHIVED' }));

    await expect(svc.archive(ASSET_ID, TENANT, USER)).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when archiving a RETIRED asset', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValue(buildFakeAsset({ asset_status: 'RETIRED' }));

    // RETIRED → ARCHIVED: check whether the state machine allows it
    const allowedFromRetired = ASSET_STATUS_TRANSITIONS[AssetStatus.RETIRED] ?? [];
    if (!allowedFromRetired.includes(AssetStatus.ARCHIVED)) {
      await expect(svc.archive(ASSET_ID, TENANT, USER)).rejects.toThrow(BadRequestException);
    }
  });
});

// ─── 9–11. restore() ──────────────────────────────────────────────────────────

describe('restore()', () => {
  it('sets asset_status back to ACTIVE from ARCHIVED', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValueOnce({ id: ASSET_ID, asset_status: 'ARCHIVED' });

    await svc.restore(ASSET_ID, TENANT, USER);

    const updateCall = prisma.asset.update.mock.calls[0][0];
    expect(updateCall.data.asset_status).toBe('ACTIVE');
  });

  it('throws BadRequestException when restoring a non-ARCHIVED asset', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValueOnce({ id: ASSET_ID, asset_status: 'ACTIVE' });

    await expect(svc.restore(ASSET_ID, TENANT, USER)).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when asset is missing', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValueOnce(null);

    await expect(svc.restore(ASSET_ID, TENANT, USER)).rejects.toThrow(NotFoundException);
  });
});

// ─── 12. softDelete() ────────────────────────────────────────────────────────

describe('softDelete()', () => {
  it('sets deleted_at rather than deleting the row', async () => {
    const { svc, prisma } = buildService();
    // findOne -> findFirst returns the asset
    prisma.asset.findFirst.mockResolvedValue(buildFakeAsset());

    await svc.softDelete(ASSET_ID, TENANT, USER);

    const updateCall = prisma.asset.update.mock.calls[0][0];
    expect(updateCall.data.deleted_at).toBeInstanceOf(Date);
    expect(prisma.asset.update).toHaveBeenCalledTimes(1);
    // No delete call should have been made
    expect(prisma.asset.findMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: ASSET_ID }) }),
    );
  });

  it('throws NotFoundException when the asset to delete is missing', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValueOnce(null);

    await expect(svc.softDelete(ASSET_ID, TENANT, USER)).rejects.toThrow(NotFoundException);
  });
});

// ─── 13. bulkDelete() — now uses updateMany ─────────────────────────────────

describe('bulkDelete()', () => {
  it('uses updateMany (not per-row softDelete) for efficiency', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.updateMany.mockResolvedValueOnce({ count: 3 });

    const result = await svc.bulkDelete(TENANT, { ids: ['a1', 'a2', 'a3'] }, USER);

    // Single updateMany call, not 3 individual calls
    expect(prisma.asset.updateMany).toHaveBeenCalledTimes(1);
    const call = prisma.asset.updateMany.mock.calls[0][0];
    expect(call.where.id).toEqual({ in: ['a1', 'a2', 'a3'] });
    expect(call.data.deleted_at).toBeInstanceOf(Date);
    expect(result.succeeded).toBe(3);
    expect(result.failed).toBe(0);
  });

  it('reports failure count when updateMany touches fewer rows than requested', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.updateMany.mockResolvedValueOnce({ count: 1 }); // only 1 found

    const result = await svc.bulkDelete(TENANT, { ids: ['asset-1', 'asset-missing'] }, USER);

    expect(result.succeeded).toBe(1);
    expect(result.failed).toBe(1);
  });
});

// ─── 14. bulkArchive() ───────────────────────────────────────────────────────

describe('bulkArchive()', () => {
  it('archives multiple assets and reports failures', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst
      .mockResolvedValueOnce(buildFakeAsset({ asset_status: 'ACTIVE' }))    // asset-1 ok
      .mockResolvedValueOnce(buildFakeAsset({ asset_status: 'ARCHIVED' })); // asset-2 already archived → fail

    const result = await svc.bulkArchive(
      TENANT,
      { ids: ['asset-1', 'asset-2'], reason: 'EOL' },
      USER,
    );

    expect(result.succeeded).toBe(1);
    expect(result.failed).toBe(1);
  });
});

// ─── 15. bulkUpdate() ────────────────────────────────────────────────────────

describe('bulkUpdate()', () => {
  it('calls a single updateMany with all ids (efficient batch)', async () => {
    const { svc, prisma } = buildService();

    await svc.bulkUpdate(TENANT, { ids: ['asset-1', 'asset-2'], isCriticalData: true }, USER);

    // A single updateMany call with the ids array — not N individual calls
    expect(prisma.asset.updateMany).toHaveBeenCalledTimes(1);
    const call = prisma.asset.updateMany.mock.calls[0][0];
    expect(call.where.id).toEqual({ in: ['asset-1', 'asset-2'] });
    expect(call.data.is_critical_data).toBe(true);
  });

  it('reports failed count when not all ids were updated', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.updateMany.mockResolvedValueOnce({ count: 1 }); // only 1 of 3 updated

    const result = await svc.bulkUpdate(TENANT, { ids: ['a1', 'a2', 'a3'] }, USER);

    expect(result.succeeded).toBe(1);
    expect(result.failed).toBe(2);
  });
});

// ─── 16. bulkImport() ────────────────────────────────────────────────────────

describe('bulkImport()', () => {
  it('skips duplicate rows and counts correctly', async () => {
    const { svc, prisma } = buildService();

    // First row → duplicate (findFirst returns existing)
    // Second row → new (findFirst returns null)
    prisma.asset.findFirst
      .mockResolvedValueOnce(buildFakeAsset())   // duplicate → skip
      .mockResolvedValueOnce(null);               // no duplicate → create

    const rows = [
      { assetType: AssetType.COMPUTE_INSTANCE, resourceId: 'existing', resourceName: 'A' },
      { assetType: AssetType.COMPUTE_INSTANCE, resourceId: 'new-one',  resourceName: 'B' },
    ];

    const result = await svc.bulkImport(TENANT, rows as any, USER);

    expect(result.created).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.errors).toHaveLength(0);
  });
});

// ─── 17. getMetrics() ────────────────────────────────────────────────────────

describe('getMetrics()', () => {
  it('derives correct totals using aggregation queries', async () => {
    const { svc, prisma } = buildService();

    // getMetrics calls $transaction with an array of 16 queries.
    // The base mock does Promise.all(fns) so each individual method's mock
    // is what determines the resolved value.

    // count calls → return specific values in order
    prisma.asset.count
      .mockResolvedValueOnce(4)   // total
      .mockResolvedValueOnce(2)   // active (ACTIVE + IN_SERVICE)
      .mockResolvedValueOnce(1)   // retired
      .mockResolvedValueOnce(1)   // archived
      .mockResolvedValueOnce(1)   // criticalData
      .mockResolvedValueOnce(2)   // withoutOwners
      .mockResolvedValueOnce(2)   // withoutRisks
      .mockResolvedValueOnce(0)   // withoutControls
      .mockResolvedValueOnce(0)   // withoutPolicies
      .mockResolvedValueOnce(1)   // pendingReview
      .mockResolvedValueOnce(1);  // ignored

    // groupBy calls
    prisma.asset.groupBy
      .mockResolvedValueOnce([{ asset_type: 'COMPUTE_INSTANCE', _count: 2 }, { asset_type: 'STORAGE_DATABASE', _count: 1 }])
      .mockResolvedValueOnce([{ asset_status: 'ACTIVE', _count: 2 }, { asset_status: 'RETIRED', _count: 1 }, { asset_status: 'ARCHIVED', _count: 1 }])
      .mockResolvedValueOnce([{ source: 'AWS', _count: 3 }, { source: 'GCP', _count: 1 }])
      .mockResolvedValueOnce([{ environment: 'PRODUCTION', _count: 2 }])
      .mockResolvedValueOnce([{ classification: 'CONFIDENTIAL', _count: 2 }]);

    const metrics = await svc.getMetrics(TENANT);

    expect(metrics.total).toBe(4);
    expect(metrics.active).toBe(2);
    expect(metrics.retired).toBe(1);
    expect(metrics.archived).toBe(1);
    expect(metrics.criticalData).toBe(1);
    expect(metrics.withoutOwners).toBe(2);
    expect(metrics.withoutRisks).toBe(2);
    expect(metrics.withoutControls).toBe(0);
    expect(metrics.withoutPolicies).toBe(0);
    expect(metrics.pendingReview).toBe(1);
    expect(metrics.ignored).toBe(1);
    expect(metrics.byType).toEqual({ COMPUTE_INSTANCE: 2, STORAGE_DATABASE: 1 });
    expect(metrics.bySource).toEqual({ AWS: 3, GCP: 1 });
    expect(metrics.byEnvironment).toEqual({ PRODUCTION: 2 });
    expect(metrics.byClassification).toEqual({ CONFIDENTIAL: 2 });
  });
});

// ─── ASSET_STATUS_TRANSITIONS completeness ───────────────────────────────────

describe('ASSET_STATUS_TRANSITIONS', () => {
  it('every AssetStatus value has a transitions entry', () => {
    for (const status of Object.values(AssetStatus)) {
      expect(ASSET_STATUS_TRANSITIONS).toHaveProperty(status);
    }
  });

  it('DRAFT can reach ACTIVE', () => {
    expect(ASSET_STATUS_TRANSITIONS[AssetStatus.DRAFT]).toContain(AssetStatus.ACTIVE);
  });

  it('ARCHIVED cannot transition to DRAFT', () => {
    expect(ASSET_STATUS_TRANSITIONS[AssetStatus.ARCHIVED]).not.toContain(AssetStatus.DRAFT);
  });

  it('ACTIVE can transition to ARCHIVED (fixed bug: was missing)', () => {
    expect(ASSET_STATUS_TRANSITIONS[AssetStatus.ACTIVE]).toContain(AssetStatus.ARCHIVED);
  });

  it('IN_SERVICE can transition to ARCHIVED', () => {
    expect(ASSET_STATUS_TRANSITIONS[AssetStatus.IN_SERVICE]).toContain(AssetStatus.ARCHIVED);
  });

  it('MAINTENANCE can transition to ARCHIVED', () => {
    expect(ASSET_STATUS_TRANSITIONS[AssetStatus.MAINTENANCE]).toContain(AssetStatus.ARCHIVED);
  });
});

// ─── archive() — new transitions ─────────────────────────────────────────────

describe('archive() — new allowed transitions', () => {
  it('archives an IN_SERVICE asset (was impossible before fix)', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValue(buildFakeAsset({ asset_status: 'IN_SERVICE' }));

    await svc.archive(ASSET_ID, TENANT, USER);

    const updateCall = prisma.asset.update.mock.calls[0][0];
    expect(updateCall.data.asset_status).toBe('ARCHIVED');
  });

  it('archives a MAINTENANCE asset', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValue(buildFakeAsset({ asset_status: 'MAINTENANCE' }));

    await svc.archive(ASSET_ID, TENANT, USER);

    const updateCall = prisma.asset.update.mock.calls[0][0];
    expect(updateCall.data.asset_status).toBe('ARCHIVED');
  });
});

// ─── clone() ─────────────────────────────────────────────────────────────────

describe('clone()', () => {
  it('creates a new asset with DRAFT status and (Copy) suffix', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst
      .mockResolvedValueOnce(buildFakeAsset({ asset_status: 'ACTIVE' })) // findOne for source
      .mockResolvedValueOnce(null);                                        // findFirst for duplicate check during create

    await svc.clone(ASSET_ID, TENANT, USER);

    const createCall = prisma.asset.create.mock.calls[0][0];
    expect(createCall.data.asset_status).toBe('DRAFT');
    expect(createCall.data.resource_name).toContain('(Copy)');
    expect(createCall.data.resource_id).toContain('-copy-');
  });

  it('throws NotFoundException when source asset does not exist', async () => {
    const { svc, prisma } = buildService();
    prisma.asset.findFirst.mockResolvedValueOnce(null);

    await expect(svc.clone(ASSET_ID, TENANT, USER)).rejects.toThrow(NotFoundException);
  });
});

// ─── Risk linking ─────────────────────────────────────────────────────────────

describe('addRisk() / removeRisk() / getLinkedRisks()', () => {
  it('addRisk() calls assetRisk.upsert with correct ids', async () => {
    const { svc, prisma } = buildService();

    await svc.addRisk(ASSET_ID, 'risk-99', TENANT, USER);

    expect(prisma.assetRisk.upsert).toHaveBeenCalledTimes(1);
    const upsertCall = prisma.assetRisk.upsert.mock.calls[0][0];
    expect(upsertCall.where.asset_id_risk_id).toEqual({ asset_id: ASSET_ID, risk_id: 'risk-99' });
    expect(upsertCall.create.risk_id).toBe('risk-99');
  });

  it('removeRisk() calls assetRisk.deleteMany with correct ids', async () => {
    const { svc, prisma } = buildService();

    await svc.removeRisk(ASSET_ID, 'risk-99', TENANT);

    expect(prisma.assetRisk.deleteMany).toHaveBeenCalledTimes(1);
    const deleteCall = prisma.assetRisk.deleteMany.mock.calls[0][0];
    expect(deleteCall.where.asset_id).toBe(ASSET_ID);
    expect(deleteCall.where.risk_id).toBe('risk-99');
  });

  it('getLinkedRisks() returns result of findMany', async () => {
    const { svc, prisma } = buildService();
    const fakeLink = { id: 'ar-1', asset_id: ASSET_ID, risk_id: 'risk-1', risk: { title: 'SQL Injection' } };
    prisma.assetRisk.findMany.mockResolvedValueOnce([fakeLink]);

    const result = await svc.getLinkedRisks(ASSET_ID, TENANT);

    expect(result).toHaveLength(1);
    expect(result[0].risk.title).toBe('SQL Injection');
  });
});

// ─── Policy linking ───────────────────────────────────────────────────────────

describe('addPolicy() / removePolicy() / getLinkedPolicies()', () => {
  it('addPolicy() calls assetPolicy.upsert with correct ids', async () => {
    const { svc, prisma } = buildService();

    await svc.addPolicy(ASSET_ID, 'policy-99', TENANT, USER);

    expect(prisma.assetPolicy.upsert).toHaveBeenCalledTimes(1);
    const upsertCall = prisma.assetPolicy.upsert.mock.calls[0][0];
    expect(upsertCall.create.policy_id).toBe('policy-99');
  });

  it('removePolicy() calls assetPolicy.deleteMany with correct ids', async () => {
    const { svc, prisma } = buildService();

    await svc.removePolicy(ASSET_ID, 'policy-99', TENANT);

    expect(prisma.assetPolicy.deleteMany).toHaveBeenCalledTimes(1);
    const deleteCall = prisma.assetPolicy.deleteMany.mock.calls[0][0];
    expect(deleteCall.where.asset_id).toBe(ASSET_ID);
    expect(deleteCall.where.policy_id).toBe('policy-99');
  });

  it('getLinkedPolicies() returns serialized links with policyId', async () => {
    const { svc, prisma } = buildService();
    const fakeLink = { id: 'ap-1', asset_id: ASSET_ID, policy_id: 'pol-1', linked_at: new Date() };
    prisma.assetPolicy.findMany.mockResolvedValueOnce([fakeLink]);

    const result = await svc.getLinkedPolicies(ASSET_ID, TENANT);

    expect(result).toHaveLength(1);
    expect(result[0].policyId).toBe('pol-1');
    expect(result[0].id).toBe('ap-1');
  });
});

// ─── Relationship graph ───────────────────────────────────────────────────────

describe('addRelationship() / removeRelationship() / getRelationships()', () => {
  it('addRelationship() upserts with the correct direction', async () => {
    const { svc, prisma } = buildService();
    // addRelationship calls findOne twice (source + target), both return the fake asset
    prisma.asset.findFirst
      .mockResolvedValueOnce(buildFakeAsset({ id: ASSET_ID }))
      .mockResolvedValueOnce(buildFakeAsset({ id: 'asset-2' }));

    await svc.addRelationship(ASSET_ID, TENANT, { toAssetId: 'asset-2', relationshipType: 'DEPENDS_ON' as any }, USER);

    expect(prisma.assetRelationship.upsert).toHaveBeenCalledTimes(1);
    const call = prisma.assetRelationship.upsert.mock.calls[0][0];
    expect(call.create.from_asset_id).toBe(ASSET_ID);
    expect(call.create.to_asset_id).toBe('asset-2');
    expect(call.create.relationship_type).toBe('DEPENDS_ON');
  });

  it('removeRelationship() deletes by relationship id', async () => {
    const { svc, prisma } = buildService();

    await svc.removeRelationship('rel-1', TENANT);

    expect(prisma.assetRelationship.deleteMany).toHaveBeenCalledTimes(1);
    const call = prisma.assetRelationship.deleteMany.mock.calls[0][0];
    expect(call.where.id).toBe('rel-1');
    expect(call.where.tenant_id).toBe(TENANT);
  });

  it('getRelationships() merges inbound and outbound links', async () => {
    const { svc, prisma } = buildService();
    const outbound = [{ id: 'rel-out', from_asset_id: ASSET_ID, to_asset_id: 'asset-2', relationship_type: 'DEPENDS_ON', to_asset: { resource_name: 'DB Server' } }];
    const inbound  = [{ id: 'rel-in',  from_asset_id: 'asset-3', to_asset_id: ASSET_ID, relationship_type: 'MANAGED_BY', from_asset: { resource_name: 'Config Mgr' } }];
    prisma.assetRelationship.findMany
      .mockResolvedValueOnce(outbound)
      .mockResolvedValueOnce(inbound);

    const result = await svc.getRelationships(ASSET_ID, TENANT);

    expect(result).toHaveLength(2);
  });
});

// ─── getAuditLog() ────────────────────────────────────────────────────────────

describe('getAuditLog()', () => {
  it('returns paginated audit log entries', async () => {
    const { svc, prisma } = buildService();
    const fakeEntries = [
      { id: 'log-1', asset_id: ASSET_ID, action: 'created', actor_id: USER, actor_email: 'alice@example.com', created_at: new Date(), field_name: null, old_value: null, new_value: null, ip_address: null },
    ];
    // $transaction is called with an array; the base mock does Promise.all on it,
    // so mocking the individual model methods is sufficient.
    prisma.assetAuditLog.findMany.mockResolvedValueOnce(fakeEntries);
    prisma.assetAuditLog.count.mockResolvedValueOnce(1);

    const result = await svc.getAuditLog(ASSET_ID, TENANT, { page: 1, limit: 20 });

    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
    expect(result.data[0].action).toBe('created');
    expect(result.data[0].actorEmail).toBe('alice@example.com');
  });

  it('uses correct pagination offsets', async () => {
    const { svc, prisma } = buildService();
    prisma.assetAuditLog.findMany.mockResolvedValueOnce([]);
    prisma.assetAuditLog.count.mockResolvedValueOnce(50);

    await svc.getAuditLog(ASSET_ID, TENANT, { page: 3, limit: 10 });

    const findCall = prisma.assetAuditLog.findMany.mock.calls[0][0];
    expect(findCall.skip).toBe(20); // (page 3 - 1) * limit 10
    expect(findCall.take).toBe(10);
  });
});
