/**
 * Unit tests — SearchService Postgres fallback (LAUNCH_CHECKLIST A18).
 *
 * Asserts the fallback runs when OpenSearch is unhealthy and that
 * results from multiple entity tables are merged into one
 * SearchResultDto envelope.
 */
import { SearchService } from './search.service';
import { SearchSortBy } from './dto/search-query.dto';

function buildOpenSearchMock(healthy: boolean) {
  return {
    isHealthy: jest.fn().mockReturnValue(healthy),
    search: jest.fn(),
    index: jest.fn(),
    bulk: jest.fn(),
    deleteByQuery: jest.fn(),
    deleteIndex: jest.fn(),
    createIndex: jest.fn(),
  };
}

function buildPrismaMock(perEntity: Record<string, any[]>) {
  return {
    control: { findMany: jest.fn().mockResolvedValue(perEntity.controls ?? []) },
    risk: { findMany: jest.fn().mockResolvedValue(perEntity.risks ?? []) },
    finding: { findMany: jest.fn().mockResolvedValue(perEntity.findings ?? []) },
    evidenceItem: { findMany: jest.fn().mockResolvedValue(perEntity.evidence ?? []) },
    audit: { findMany: jest.fn().mockResolvedValue(perEntity.audits ?? []) },
    vendor: { findMany: jest.fn().mockResolvedValue(perEntity.vendors ?? []) },
    framework: { findMany: jest.fn().mockResolvedValue(perEntity.frameworks ?? []) },
  };
}

describe('SearchService — Postgres fallback', () => {
  const TENANT = 'tenant-1';

  function buildService(opts: { healthy: boolean; rows: Record<string, any[]> }) {
    const os = buildOpenSearchMock(opts.healthy);
    const prisma = buildPrismaMock(opts.rows);
    return { svc: new SearchService(os as any, prisma as any), os, prisma };
  }

  it('returns empty result when OpenSearch is up but search() returns null', async () => {
    const os = buildOpenSearchMock(true);
    os.search = jest.fn().mockResolvedValue(null);
    const prisma = buildPrismaMock({});
    const svc = new SearchService(os as any, prisma as any);

    const result = await svc.globalSearch(TENANT, { q: 'sox', sort: SearchSortBy.RELEVANCE } as any);
    // The fallback should have run (since OS returned null).
    expect(prisma.control.findMany).toHaveBeenCalled();
    expect(result.data).toEqual([]);
  });

  it('falls back to Postgres when OpenSearch is unhealthy and merges results across entities', async () => {
    const { svc, prisma } = buildService({
      healthy: false,
      rows: {
        controls: [
          { id: 'c-1', title: 'SOC 2 Access Review', description: 'q', status: 'ACTIVE', updated_at: new Date() },
        ],
        risks: [
          { id: 'r-1', title: 'SOC 2 cross-tenant leak risk', description: null, status: 'ACTIVE', updated_at: new Date() },
        ],
        findings: [],
        evidence: [],
        audits: [],
        vendors: [],
        frameworks: [],
      },
    });

    const result = await svc.globalSearch(TENANT, { q: 'soc 2', sort: SearchSortBy.RELEVANCE } as any);
    expect(result.data).toHaveLength(2);
    expect(result.data[0].entityType).toBe('controls');
    expect(result.data[1].entityType).toBe('risks');
    expect(result.meta.total).toBe(2);
    expect(prisma.control.findMany).toHaveBeenCalled();
    expect(prisma.risk.findMany).toHaveBeenCalled();
  });

  it('returns empty when the query string is blank (no DB call)', async () => {
    const { svc, prisma } = buildService({ healthy: false, rows: {} });
    const result = await svc.globalSearch(TENANT, { q: '   ', sort: SearchSortBy.RELEVANCE } as any);
    expect(result.data).toEqual([]);
    expect(result.meta.total).toBe(0);
    expect(prisma.control.findMany).not.toHaveBeenCalled();
  });

  it('continues across entities if one entity query throws', async () => {
    const os = buildOpenSearchMock(false);
    const prisma = buildPrismaMock({
      controls: [
        { id: 'c-1', title: 'X', description: null, status: 'ACTIVE', updated_at: new Date() },
      ],
    });
    prisma.risk.findMany = jest.fn().mockRejectedValue(new Error('table missing in test'));
    const svc = new SearchService(os as any, prisma as any);

    const result = await svc.globalSearch(TENANT, { q: 'x', sort: SearchSortBy.RELEVANCE } as any);
    // One entity blew up but we still got the control row back.
    expect(result.data).toHaveLength(1);
    expect(result.data[0].entityId).toBe('c-1');
  });

  it('only queries the targeted entity types when dto.type is set', async () => {
    const { svc, prisma } = buildService({
      healthy: false,
      rows: { vendors: [{ id: 'v-1', name: 'AcmeSec', description: null, status: 'ACTIVE', updated_at: new Date() }] },
    });
    const result = await svc.globalSearch(
      TENANT,
      { q: 'acme', type: ['vendors'], sort: SearchSortBy.RELEVANCE } as any,
    );
    expect(result.data).toHaveLength(1);
    expect(result.data[0].entityType).toBe('vendors');
    expect(prisma.vendor.findMany).toHaveBeenCalled();
    expect(prisma.control.findMany).not.toHaveBeenCalled();
    expect(prisma.framework.findMany).not.toHaveBeenCalled();
  });
});
