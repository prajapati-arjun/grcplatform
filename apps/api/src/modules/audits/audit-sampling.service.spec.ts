/**
 * Unit tests — AuditSamplingService.
 *
 * Why these specific cases?
 * ─────────────────────────
 *   - Reproducibility: same seed + same population ⇒ identical draw.
 *     This is the audit-trail property that justifies the whole
 *     deterministic-PRNG mechanism.
 *   - Different seeds ⇒ different draw with overwhelming probability.
 *     Catches regressions where someone accidentally fixes the seed
 *     to a constant.
 *   - Stratified: per-bucket sizes are honoured. We assert the
 *     counts per bucket, not specific ids — that lets the algorithm
 *     pick differently as long as the structural property holds.
 *   - Judgmental: returns the full population (UI narrows by user
 *     action). Caller of "method=judgmental, sampleSize=5" against a
 *     50-row population should receive all 50 candidates back.
 *   - Empty population ⇒ BadRequest, not silent empty.
 *   - Cross-tenant audit id ⇒ NotFound.
 *
 * The Prisma surface is mocked — these tests don't hit the DB.
 */

import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { PrismaService } from '../../database/prisma.service';
import { AuditSamplingService } from './audit-sampling.service';
import {
  CreateSampleDto,
  SamplingMethod,
  SamplingPopulationType,
} from './dto/sample-audit.dto';

const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';
const AUDIT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

interface PrismaHarness {
  audit: { findFirst: jest.Mock };
  control: { findMany: jest.Mock };
  evidenceItem: { findMany: jest.Mock };
  user: { findMany: jest.Mock };
  finding: { findMany: jest.Mock };
  auditSample: { create: jest.Mock; findMany: jest.Mock; count: jest.Mock };
}

function buildHarness() {
  const prisma: PrismaHarness = {
    audit: {
      findFirst: jest.fn().mockResolvedValue({ id: AUDIT_ID }),
    },
    control: { findMany: jest.fn().mockResolvedValue([]) },
    evidenceItem: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    finding: { findMany: jest.fn().mockResolvedValue([]) },
    auditSample: {
      // Echo back the data; we only need the persisted shape for
      // toSummary to format.
      create: jest.fn().mockImplementation(async ({ data }) => ({
        id: 'sample-1',
        ...data,
        createdAt: new Date('2026-05-02T00:00:00Z'),
      })),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  };
  const service = new AuditSamplingService(prisma as unknown as PrismaService);
  return { service, prisma };
}

function controlPopulation(size: number, severity?: string) {
  return Array.from({ length: size }).map((_, i) => ({
    id: `ctl-${String(i).padStart(3, '0')}`,
    code: `C-${i}`,
    title: `Control ${i}`,
    category: i % 2 === 0 ? 'preventive' : 'detective',
    status: severity ?? 'ACTIVE',
  }));
}

describe('AuditSamplingService — reproducibility', () => {
  it('same seed + same population yields the same sample (RANDOM)', async () => {
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue(controlPopulation(50));

    const dto: CreateSampleDto = {
      method: SamplingMethod.RANDOM,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 10,
      seed: 'reproducible-seed-2026',
    };

    const a = await service.createSample(TENANT_A, AUDIT_ID, dto, 'user-1');
    const b = await service.createSample(TENANT_A, AUDIT_ID, dto, 'user-1');

    expect(a.samples.map((s: any) => s.id)).toEqual(
      b.samples.map((s: any) => s.id),
    );
    expect(a.samples).toHaveLength(10);
  });

  it('different seeds produce different samples (RANDOM)', async () => {
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue(controlPopulation(50));

    const baseDto: CreateSampleDto = {
      method: SamplingMethod.RANDOM,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 10,
      seed: 'seed-A',
    };
    const otherSeedDto: CreateSampleDto = { ...baseDto, seed: 'seed-B' };

    const a = await service.createSample(
      TENANT_A,
      AUDIT_ID,
      baseDto,
      'user-1',
    );
    const b = await service.createSample(
      TENANT_A,
      AUDIT_ID,
      otherSeedDto,
      'user-1',
    );

    // We don't compare every id — collisions are statistically
    // possible. We assert the sequences are not identical.
    expect(a.samples.map((s: any) => s.id)).not.toEqual(
      b.samples.map((s: any) => s.id),
    );
  });

  it('default seed (derived from audit id) is deterministic', async () => {
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue(controlPopulation(50));

    const dto: CreateSampleDto = {
      method: SamplingMethod.RANDOM,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 10,
      // no seed → derived from AUDIT_ID
    };

    const a = await service.createSample(TENANT_A, AUDIT_ID, dto, 'user-1');
    const b = await service.createSample(TENANT_A, AUDIT_ID, dto, 'user-1');

    expect(a.seed).toBe(b.seed);
    expect(a.samples.map((s: any) => s.id)).toEqual(
      b.samples.map((s: any) => s.id),
    );
  });
});

describe('AuditSamplingService — sampling strategies', () => {
  it('JUDGMENTAL returns the full population', async () => {
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue(controlPopulation(20));

    const dto: CreateSampleDto = {
      method: SamplingMethod.JUDGMENTAL,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 5, // ignored in JUDGMENTAL — UI narrows
    };

    const out = await service.createSample(TENANT_A, AUDIT_ID, dto, 'u');
    expect(out.samples).toHaveLength(20);
    expect(out.populationSize).toBe(20);
    expect(out.sampleSize).toBe(20);
  });

  it('STRATIFIED honours per-bucket sizes', async () => {
    const { service, prisma } = buildHarness();

    // Build a finding population with a `severity` field — 10 HIGH,
    // 10 MEDIUM, 10 LOW.
    const findings = [
      ...Array.from({ length: 10 }).map((_, i) => ({
        id: `h-${i}`,
        title: `H${i}`,
        severity: 'HIGH',
        status: 'OPEN',
      })),
      ...Array.from({ length: 10 }).map((_, i) => ({
        id: `m-${i}`,
        title: `M${i}`,
        severity: 'MEDIUM',
        status: 'OPEN',
      })),
      ...Array.from({ length: 10 }).map((_, i) => ({
        id: `l-${i}`,
        title: `L${i}`,
        severity: 'LOW',
        status: 'OPEN',
      })),
    ];
    prisma.finding.findMany.mockResolvedValue(findings);

    const dto: CreateSampleDto = {
      method: SamplingMethod.STRATIFIED,
      populationType: SamplingPopulationType.FINDINGS,
      sampleSize: 9, // sum of strata sizes
      seed: 'strata-seed',
      strata: { field: 'severity', sizes: { HIGH: 5, MEDIUM: 3, LOW: 1 } },
    };

    const out = await service.createSample(TENANT_A, AUDIT_ID, dto, 'u');

    const ids = out.samples.map((s: any) => s.id as string);
    expect(ids.filter((id) => id.startsWith('h-'))).toHaveLength(5);
    expect(ids.filter((id) => id.startsWith('m-'))).toHaveLength(3);
    expect(ids.filter((id) => id.startsWith('l-'))).toHaveLength(1);
    expect(out.samples).toHaveLength(9);
  });

  it('STRATIFIED clamps when a bucket has fewer items than requested', async () => {
    const { service, prisma } = buildHarness();
    // 2 HIGH findings, 1 MEDIUM, 1 LOW = 4 total. Caller asks for 5
    // HIGH (more than the bucket has) — service should clamp the
    // bucket draw without raising.
    prisma.finding.findMany.mockResolvedValue([
      { id: 'h-1', title: 'h1', severity: 'HIGH', status: 'OPEN' },
      { id: 'h-2', title: 'h2', severity: 'HIGH', status: 'OPEN' },
      { id: 'm-1', title: 'm1', severity: 'MEDIUM', status: 'OPEN' },
      { id: 'l-1', title: 'l1', severity: 'LOW', status: 'OPEN' },
    ]);

    const dto: CreateSampleDto = {
      method: SamplingMethod.STRATIFIED,
      populationType: SamplingPopulationType.FINDINGS,
      sampleSize: 4, // ≤ population (the algorithm will draw less)
      seed: 'small-bucket',
      strata: { field: 'severity', sizes: { HIGH: 5, MEDIUM: 1 } },
    };

    const out = await service.createSample(TENANT_A, AUDIT_ID, dto, 'u');
    // 2 HIGH (clamped from 5) + 1 MEDIUM = 3 total, no exception
    expect(out.samples).toHaveLength(3);
  });
});

describe('AuditSamplingService — guardrails', () => {
  it('cross-tenant audit id throws NotFound', async () => {
    const { service, prisma } = buildHarness();
    prisma.audit.findFirst.mockResolvedValueOnce(null); // not in tenant B

    const dto: CreateSampleDto = {
      method: SamplingMethod.RANDOM,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 5,
    };

    await expect(
      service.createSample(TENANT_B, AUDIT_ID, dto, 'u'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('empty population throws BadRequest (not a silent empty sample)', async () => {
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue([]);

    const dto: CreateSampleDto = {
      method: SamplingMethod.RANDOM,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 5,
    };

    await expect(
      service.createSample(TENANT_A, AUDIT_ID, dto, 'u'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sampleSize > population throws BadRequest (RANDOM)', async () => {
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue(controlPopulation(3));

    const dto: CreateSampleDto = {
      method: SamplingMethod.RANDOM,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 5,
    };

    await expect(
      service.createSample(TENANT_A, AUDIT_ID, dto, 'u'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('population over MAX_POPULATION (50000) throws UnprocessableEntity', async () => {
    // DoS guard: even if sampleSize is sane, refusing to materialise an
    // oversized population in memory bounds worst-case memory use. We
    // build a 50 001-row population so the cap fires.
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue(controlPopulation(50_001));

    const dto: CreateSampleDto = {
      method: SamplingMethod.RANDOM,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 100,
    };

    await expect(
      service.createSample(TENANT_A, AUDIT_ID, dto, 'u'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    // No row persisted when the cap fires.
    expect(prisma.auditSample.create).not.toHaveBeenCalled();
  });

  it('STRATIFIED with no strata block throws BadRequest (no silent fallback)', async () => {
    // Used to silently fall through to a uniform random draw with
    // sampleSize=0, surprising the auditor with an empty sample. Now
    // explicit: caller must supply strata.field + strata.sizes.
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue(controlPopulation(20));

    const dto: CreateSampleDto = {
      method: SamplingMethod.STRATIFIED,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 5,
      // strata: undefined — this is the misuse we now reject.
    };

    await expect(
      service.createSample(TENANT_A, AUDIT_ID, dto, 'u'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.auditSample.create).not.toHaveBeenCalled();
  });

  it('STRATIFIED with empty sizes throws BadRequest', async () => {
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue(controlPopulation(20));

    const dto: CreateSampleDto = {
      method: SamplingMethod.STRATIFIED,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 5,
      strata: { field: 'category', sizes: {} },
    };

    await expect(
      service.createSample(TENANT_A, AUDIT_ID, dto, 'u'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.auditSample.create).not.toHaveBeenCalled();
  });

  it('all population queries are tenant-scoped', async () => {
    const { service, prisma } = buildHarness();
    prisma.control.findMany.mockResolvedValue(controlPopulation(5));

    await service.createSample(
      TENANT_A,
      AUDIT_ID,
      {
        method: SamplingMethod.RANDOM,
        populationType: SamplingPopulationType.CONTROLS,
        sampleSize: 3,
      },
      'u',
    );

    expect(prisma.control.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenant_id: TENANT_A }),
      }),
    );
  });
});

describe('AuditSamplingService — listSamples', () => {
  it('queries scoped to tenant + audit', async () => {
    const { service, prisma } = buildHarness();
    prisma.auditSample.findMany.mockResolvedValue([]);
    prisma.auditSample.count.mockResolvedValue(0);

    await service.listSamples(TENANT_A, AUDIT_ID, {
      page: 1,
      limit: 20,
    } as any);

    expect(prisma.auditSample.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT_A, auditId: AUDIT_ID },
      }),
    );
  });
});
