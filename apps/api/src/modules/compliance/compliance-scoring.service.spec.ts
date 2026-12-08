/**
 * ComplianceScoringService unit tests.
 *
 * Strategy: stub PrismaService at the method level (framework.findFirst,
 * framework.findMany, requirement.findMany, evidenceLink.findMany) and
 * a Redis stub. No real DB or Redis calls.
 *
 * Coverage:
 *   1. Zero requirements → score = 100 (empty framework treated as fully covered)
 *   2. Partial coverage (10 of 20 covered) → score reflects 50% coverage weight
 *   3. Stale evidence on covered requirements drops the evidence_pct
 *   4. Cross-tenant isolation → tenant_id pinned in every WHERE clause
 *   5. Cache hit → second call within 5 min hits cache, not Prisma
 */

import {
  ComplianceScoringService,
  COVERAGE_WEIGHT,
  EVIDENCE_WEIGHT,
  CACHE_TTL_SECONDS,
  DEFAULT_FRESHNESS_DAYS,
} from './compliance-scoring.service';
import type { PrismaService } from '../../database/prisma.service';
import type Redis from 'ioredis';

const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';
const FRAMEWORK_ID = '33333333-3333-3333-3333-333333333333';
const FRAMEWORK_ID_B = '44444444-4444-4444-4444-444444444444';

interface FakePrisma {
  framework: {
    findFirst: jest.Mock;
    findMany: jest.Mock;
  };
  requirement: {
    findMany: jest.Mock;
  };
  evidenceLink: {
    findMany: jest.Mock;
  };
}

interface FakeRedis {
  get: jest.Mock;
  setex: jest.Mock;
  del: jest.Mock;
  keys: jest.Mock;
}

interface RequirementFixture {
  id: string;
  code: string;
  domain?: string;
  mappings?: Array<{
    control_id: string;
    control: { id: string; status: string; deleted_at: Date | null };
  }>;
}

interface EvidenceLinkFixture {
  entity_id: string;
  evidence_item: { created_at: Date; deleted_at: Date | null };
}

function buildHarness(opts?: {
  framework?: { id: string; name?: string; code?: string } | null;
  requirements?: RequirementFixture[];
  evidenceLinks?: EvidenceLinkFixture[];
  cachedValue?: string | null;
}) {
  const prisma: FakePrisma = {
    framework: {
      findFirst: jest.fn().mockResolvedValue(
        opts?.framework === null
          ? null
          : {
              id: opts?.framework?.id ?? FRAMEWORK_ID,
              name: opts?.framework?.name ?? 'Test Framework',
              code: opts?.framework?.code ?? 'TEST',
            },
      ),
      findMany: jest.fn().mockResolvedValue([]),
    },
    requirement: {
      findMany: jest.fn().mockResolvedValue(
        (opts?.requirements ?? []).map((r) => ({
          id: r.id,
          code: r.code,
          domain: r.domain ?? 'general',
          requirement_mappings: (r.mappings ?? []).map((m) => ({
            control_id: m.control_id,
            control: m.control,
          })),
        })),
      ),
    },
    evidenceLink: {
      findMany: jest.fn().mockResolvedValue(opts?.evidenceLinks ?? []),
    },
  };

  const redis: FakeRedis = {
    get: jest.fn().mockResolvedValue(opts?.cachedValue ?? null),
    setex: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    keys: jest.fn().mockResolvedValue([]),
  };

  const service = new ComplianceScoringService(
    prisma as unknown as PrismaService,
    redis as unknown as Redis,
  );
  return { service, prisma, redis };
}

function activeControl(id = 'ctrl-1') {
  return { id, status: 'ACTIVE', deleted_at: null };
}

function freshEvidenceLink(controlId: string, daysOld = 5): EvidenceLinkFixture {
  const created = new Date();
  created.setDate(created.getDate() - daysOld);
  return {
    entity_id: controlId,
    evidence_item: { created_at: created, deleted_at: null },
  };
}

function staleEvidenceLink(
  controlId: string,
  daysOld = DEFAULT_FRESHNESS_DAYS + 30,
): EvidenceLinkFixture {
  const created = new Date();
  created.setDate(created.getDate() - daysOld);
  return {
    entity_id: controlId,
    evidence_item: { created_at: created, deleted_at: null },
  };
}

describe('ComplianceScoringService', () => {
  describe('computeForFramework', () => {
    it('returns score=100 for an empty framework (no requirements)', async () => {
      const { service } = buildHarness({ requirements: [] });

      const out = await service.computeForFramework(TENANT_A, FRAMEWORK_ID);

      expect(out.score).toBe(100);
      expect(out.coverage_pct).toBe(1.0);
      expect(out.evidence_pct).toBe(1.0);
      expect(out.total_requirements).toBe(0);
      expect(out.covered_requirements).toBe(0);
      expect(out.fresh_requirements).toBe(0);
    });

    it('returns score reflecting 50% coverage with no evidence', async () => {
      // 20 requirements, 10 with active mapped controls
      const requirements: RequirementFixture[] = [];
      for (let i = 0; i < 10; i++) {
        requirements.push({
          id: `req-covered-${i}`,
          code: `REQ-C-${i}`,
          mappings: [
            {
              control_id: `ctrl-${i}`,
              control: activeControl(`ctrl-${i}`),
            },
          ],
        });
      }
      for (let i = 0; i < 10; i++) {
        requirements.push({
          id: `req-uncovered-${i}`,
          code: `REQ-U-${i}`,
          mappings: [],
        });
      }

      const { service } = buildHarness({
        requirements,
        evidenceLinks: [], // no evidence anywhere
      });

      const out = await service.computeForFramework(TENANT_A, FRAMEWORK_ID);

      expect(out.total_requirements).toBe(20);
      expect(out.covered_requirements).toBe(10);
      expect(out.coverage_pct).toBeCloseTo(0.5, 4);
      // No evidence on any covered requirement → evidence_pct = 0
      expect(out.evidence_pct).toBeCloseTo(0, 4);
      // score = round(100 * (0.5 * 0.6 + 0 * 0.4)) = 30
      const expected = Math.round(
        100 * (0.5 * COVERAGE_WEIGHT + 0 * EVIDENCE_WEIGHT),
      );
      expect(out.score).toBe(expected);
    });

    it('drops evidence_pct when all evidence on covered requirements is stale', async () => {
      // 4 covered requirements, all with ACTIVE controls, but evidence is stale
      const requirements: RequirementFixture[] = [];
      const staleLinks: EvidenceLinkFixture[] = [];
      for (let i = 0; i < 4; i++) {
        const ctrlId = `ctrl-${i}`;
        requirements.push({
          id: `req-${i}`,
          code: `REQ-${i}`,
          mappings: [{ control_id: ctrlId, control: activeControl(ctrlId) }],
        });
        staleLinks.push(staleEvidenceLink(ctrlId));
      }

      const { service } = buildHarness({
        requirements,
        evidenceLinks: staleLinks,
      });

      const out = await service.computeForFramework(TENANT_A, FRAMEWORK_ID);

      expect(out.total_requirements).toBe(4);
      expect(out.covered_requirements).toBe(4);
      expect(out.fresh_requirements).toBe(0);
      expect(out.coverage_pct).toBe(1.0);
      expect(out.evidence_pct).toBe(0);
      // score = round(100 * (1.0 * 0.6 + 0 * 0.4)) = 60
      expect(out.score).toBe(60);
    });

    it('full coverage + all fresh evidence → score 100', async () => {
      const requirements: RequirementFixture[] = [];
      const links: EvidenceLinkFixture[] = [];
      for (let i = 0; i < 4; i++) {
        const ctrlId = `ctrl-${i}`;
        requirements.push({
          id: `req-${i}`,
          code: `REQ-${i}`,
          mappings: [{ control_id: ctrlId, control: activeControl(ctrlId) }],
        });
        links.push(freshEvidenceLink(ctrlId));
      }

      const { service } = buildHarness({
        requirements,
        evidenceLinks: links,
      });

      const out = await service.computeForFramework(TENANT_A, FRAMEWORK_ID);

      expect(out.coverage_pct).toBe(1.0);
      expect(out.evidence_pct).toBe(1.0);
      expect(out.score).toBe(100);
    });

    it('cross-tenant isolation: every read pins tenant_id', async () => {
      const { service, prisma } = buildHarness({
        requirements: [
          {
            id: 'req-1',
            code: 'REQ-1',
            mappings: [
              { control_id: 'ctrl-1', control: activeControl('ctrl-1') },
            ],
          },
        ],
        evidenceLinks: [freshEvidenceLink('ctrl-1')],
      });

      await service.computeForFramework(TENANT_B, FRAMEWORK_ID);

      // framework.findFirst should NOT scope by tenant for global frameworks,
      // but if filtering by tenant_id it must be tenant_id=B (or null for
      // global). Real call uses OR clause; assert the framework lookup happened.
      expect(prisma.framework.findFirst).toHaveBeenCalled();

      // requirement.findMany filters by framework_id only — requirements
      // belong to a framework, not a tenant. Mappings within the include are
      // tenant-scoped.
      const reqCallArg = prisma.requirement.findMany.mock.calls[0]?.[0];
      const mappingsFilter =
        reqCallArg?.include?.requirement_mappings?.where ??
        reqCallArg?.select?.requirement_mappings?.where;
      expect(mappingsFilter).toMatchObject({ tenant_id: TENANT_B });

      // evidenceLink.findMany must filter by tenant_id=B
      expect(prisma.evidenceLink.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenant_id: TENANT_B }),
        }),
      );
    });

    it("does not count tenant A's controls toward tenant B's coverage", async () => {
      // Requirement has a mapping but if the harness returns mappings keyed
      // by tenant filter, an empty mapping array means "no controls for tenant B".
      const { service, prisma } = buildHarness({
        requirements: [
          {
            id: 'req-only-tenant-a',
            code: 'REQ-1',
            // Tenant B sees no mappings (Prisma where clause filtered them out)
            mappings: [],
          },
        ],
        evidenceLinks: [],
      });

      const out = await service.computeForFramework(TENANT_B, FRAMEWORK_ID);

      expect(out.covered_requirements).toBe(0);
      expect(out.coverage_pct).toBe(0);
      expect(prisma.requirement.findMany).toHaveBeenCalled();
    });

    it('throws NotFoundException when the framework does not exist', async () => {
      const { service } = buildHarness({ framework: null });

      await expect(
        service.computeForFramework(TENANT_A, FRAMEWORK_ID),
      ).rejects.toThrow(/not found/i);
    });
  });

  describe('cache', () => {
    it('writes the score to cache with the configured TTL', async () => {
      const { service, redis } = buildHarness({ requirements: [] });

      await service.computeForFramework(TENANT_A, FRAMEWORK_ID);

      // After compute, the service caches the result.
      expect(redis.setex).toHaveBeenCalledWith(
        expect.stringContaining(TENANT_A),
        CACHE_TTL_SECONDS,
        expect.any(String),
      );
      const key = (redis.setex.mock.calls[0]?.[0] as string) ?? '';
      expect(key).toContain(FRAMEWORK_ID);
    });

    it('cache hit: second call within TTL returns cached value, no Prisma read', async () => {
      // First call: build the cached payload from real compute.
      const harness = buildHarness({ requirements: [] });
      const first = await harness.service.computeForFramework(
        TENANT_A,
        FRAMEWORK_ID,
      );
      const cachedPayload = JSON.stringify(first);

      // Second call: redis returns the cached payload, prisma should NOT be hit.
      const second = buildHarness({
        requirements: [],
        cachedValue: cachedPayload,
      });
      const out = await second.service.computeForFramework(
        TENANT_A,
        FRAMEWORK_ID,
      );

      expect(out.score).toBe(first.score);
      expect(second.prisma.framework.findFirst).not.toHaveBeenCalled();
      expect(second.prisma.requirement.findMany).not.toHaveBeenCalled();
    });

    it('cache key includes tenant_id so tenants do not see each other', async () => {
      const { service, redis } = buildHarness({ requirements: [] });

      await service.computeForFramework(TENANT_A, FRAMEWORK_ID);
      const keyA = redis.setex.mock.calls[0]?.[0] as string;

      redis.setex.mockClear();
      await service.computeForFramework(TENANT_B, FRAMEWORK_ID);
      const keyB = redis.setex.mock.calls[0]?.[0] as string;

      expect(keyA).not.toBe(keyB);
      expect(keyA).toContain(TENANT_A);
      expect(keyB).toContain(TENANT_B);
    });

    it('invalidateCache deletes only the tenant-scoped keys', async () => {
      const { service, redis } = buildHarness();

      redis.keys.mockResolvedValueOnce([
        `compliance:score:${TENANT_A}:fw1`,
        `compliance:score:${TENANT_A}:fw2`,
      ]);

      await service.invalidateCache(TENANT_A);

      expect(redis.keys).toHaveBeenCalledWith(
        expect.stringContaining(TENANT_A),
      );
      expect(redis.del).toHaveBeenCalled();
      // The keys passed to del should all contain TENANT_A.
      const delArgs = redis.del.mock.calls.flat();
      for (const k of delArgs) {
        expect(k).toContain(TENANT_A);
      }
    });
  });

  describe('computeSummary', () => {
    it('averages framework scores (defaults to weight=1.0 each)', async () => {
      const { service, prisma } = buildHarness();
      // Two active frameworks for the tenant.
      prisma.framework.findMany.mockResolvedValueOnce([
        { id: FRAMEWORK_ID, name: 'FW A', code: 'A' },
        { id: FRAMEWORK_ID_B, name: 'FW B', code: 'B' },
      ]);
      prisma.framework.findFirst
        .mockResolvedValueOnce({ id: FRAMEWORK_ID, name: 'FW A', code: 'A' })
        .mockResolvedValueOnce({ id: FRAMEWORK_ID_B, name: 'FW B', code: 'B' });
      // FW A: 2 reqs, 1 covered+fresh, 1 uncovered → coverage 0.5, evidence
      //   1.0 (1 covered, 1 fresh) → score = 100*(0.5*0.6 + 1.0*0.4) = 70
      // FW B: 2 reqs, 0 covered → coverage 0, evidence 1.0 (no covered) →
      //   score = 100*(0*0.6 + 1.0*0.4) = 40
      // Avg = (70 + 40) / 2 = 55
      prisma.requirement.findMany
        .mockResolvedValueOnce([
          {
            id: 'r1',
            code: 'R1',
            domain: 'g',
            requirement_mappings: [
              { control_id: 'c1', control: activeControl('c1') },
            ],
          },
          { id: 'r2', code: 'R2', domain: 'g', requirement_mappings: [] },
        ])
        .mockResolvedValueOnce([
          { id: 'r3', code: 'R3', domain: 'g', requirement_mappings: [] },
          { id: 'r4', code: 'R4', domain: 'g', requirement_mappings: [] },
        ]);
      prisma.evidenceLink.findMany.mockResolvedValueOnce([
        freshEvidenceLink('c1'),
      ]);

      const out = await service.computeSummary(TENANT_A);

      expect(out.perFramework).toHaveLength(2);
      expect(out.perFramework[0].score).toBe(70);
      expect(out.perFramework[1].score).toBe(40);
      expect(out.overallScore).toBe(55);
      expect(out.computedAt).toBeInstanceOf(Date);
    });

    it('returns 0 overall when there are no active frameworks', async () => {
      const { service, prisma } = buildHarness();
      prisma.framework.findMany.mockResolvedValueOnce([]);

      const out = await service.computeSummary(TENANT_A);

      expect(out.perFramework).toHaveLength(0);
      expect(out.overallScore).toBe(0);
    });
  });
});
