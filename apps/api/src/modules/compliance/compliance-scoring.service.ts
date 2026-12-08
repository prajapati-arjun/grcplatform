/**
 * ComplianceScoringService — per-framework readiness score generator.
 *
 * Why this exists
 * ───────────────
 * The dashboard shows "Compliance score" today as an ad-hoc per-framework
 * coverage ratio in DashboardService. Customers want a defensible
 * methodology that combines (a) requirement coverage and (b) evidence
 * freshness into a single 0–100 readiness number per framework.
 *
 * Algorithm (v1, locked)
 * ──────────────────────
 *   coverage_pct  = covered_requirements / total_requirements
 *                   (1.0 if total_requirements == 0 — empty framework
 *                   is treated as fully covered, no divide-by-zero)
 *
 *   evidence_pct  = fresh_requirements / covered_requirements
 *                   (1.0 if covered_requirements == 0)
 *
 *   score         = round(100 * (coverage_pct * 0.6 + evidence_pct * 0.4))
 *
 * "Covered" = at least one ACTIVE non-deleted control mapped to the
 * requirement.
 *
 * "Fresh" = at least one EvidenceItem linked to a mapped control whose
 * created_at is within DEFAULT_FRESHNESS_DAYS (90) of now.
 *
 * Schema reality
 * ──────────────
 * The current Prisma schema has no `freshness_days` column on Control or
 * Framework, and no `last_collected_at` on EvidenceItem. So we use:
 *   - EvidenceItem.created_at as the "last collected" timestamp.
 *   - DEFAULT_FRESHNESS_DAYS (90) as the framework-wide window.
 * TODO(v2): per-framework / per-control freshness windows when the schema
 * gains a `freshness_days` column. The existing ComplianceService uses the
 * same 90-day default for STALE_EVIDENCE gap analysis, so this is
 * consistent across the codebase.
 *
 * Caching
 * ───────
 *   - Redis key: `compliance:score:{tenantId}:{frameworkId}` (no Redis
 *     prefix — RedisModule already adds `grc:`).
 *   - TTL: 300 seconds (5 minutes) per spec.
 *   - Tenant ID is part of the key → no cross-tenant cache leakage.
 *   - Redis failures are non-fatal: cache miss + Prisma compute is the
 *     fallback path. We log at debug, not warn — Redis is best-effort.
 *
 * Cross-tenant safety
 * ───────────────────
 *   - All requirement_mappings reads filter on tenant_id = tenantId.
 *   - All evidence_link reads filter on tenant_id = tenantId.
 *   - Frameworks are global OR tenant-owned (is_global / tenant_id columns).
 *     The lookup accepts both forms.
 *   - Cache keys include tenant_id; invalidateCache scopes its KEYS scan
 *     to a tenant-prefixed pattern.
 */

import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../../database/prisma.service';
import { REDIS_CLIENT } from '../redis/redis.module';

// ─────────────────────────────────────────────────────────────
// Coefficients & constants — exported for transparency + tests.
// ─────────────────────────────────────────────────────────────

/** Weight of coverage_pct in the final score formula. */
export const COVERAGE_WEIGHT = 0.6;

/** Weight of evidence_pct in the final score formula. */
export const EVIDENCE_WEIGHT = 0.4;

/** Cache TTL (seconds). 5 minutes per the T7 spec. */
export const CACHE_TTL_SECONDS = 300;

/**
 * Default evidence freshness window (days). An EvidenceItem whose
 * created_at is within this many days of "now" counts as fresh. This
 * matches the existing STALE_EVIDENCE_DAYS used in ComplianceService for
 * gap analysis so the two surfaces don't disagree on what "stale" means.
 */
export const DEFAULT_FRESHNESS_DAYS = 90;

/** Cache key prefix (after the global RedisModule keyPrefix). */
const CACHE_PREFIX = 'compliance:score';

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface FrameworkScoreBreakdownItem {
  category: string;
  total: number;
  covered: number;
  fresh: number;
}

export interface FrameworkScore {
  frameworkId: string;
  frameworkCode?: string;
  frameworkName?: string;
  score: number;
  coverage_pct: number;
  evidence_pct: number;
  total_requirements: number;
  covered_requirements: number;
  fresh_requirements: number;
  computed_at: string;
  breakdown?: FrameworkScoreBreakdownItem[];
}

export interface ScoreSummary {
  overallScore: number;
  perFramework: FrameworkScore[];
  computedAt: Date;
}

// ─────────────────────────────────────────────────────────────

interface RequirementRow {
  id: string;
  code: string;
  domain: string;
  requirement_mappings: Array<{
    control_id: string;
    control: {
      id: string;
      status: string;
      deleted_at: Date | null;
    } | null;
  }>;
}

interface EvidenceLinkRow {
  entity_id: string;
  evidence_item: {
    created_at: Date;
    deleted_at: Date | null;
  } | null;
}

// ─────────────────────────────────────────────────────────────

@Injectable()
export class ComplianceScoringService {
  private readonly logger = new Logger(ComplianceScoringService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  // ===========================================================
  // PUBLIC API
  // ===========================================================

  /**
   * Compute the readiness score for a single framework. Reads from the
   * cache first; on miss, computes from Prisma and writes the cache.
   */
  async computeForFramework(
    tenantId: string,
    frameworkId: string,
  ): Promise<FrameworkScore> {
    const cached = await this.getCachedScore(tenantId, frameworkId);
    if (cached) {
      return cached;
    }

    const framework = (await this.prisma.framework.findFirst({
      where: {
        id: frameworkId,
        // Global framework OR owned by this tenant
        OR: [{ is_global: true }, { tenant_id: tenantId }],
        deleted_at: null,
      },
      select: {
        id: true,
        name: true,
        code: true,
      },
    })) as { id: string; name: string; code: string } | null;

    if (!framework) {
      throw new NotFoundException(
        `Framework ${frameworkId} not found for tenant ${tenantId}`,
      );
    }

    // Pull requirements + tenant-scoped mappings + control health.
    const requirements = (await this.prisma.requirement.findMany({
      where: { framework_id: frameworkId },
      select: {
        id: true,
        code: true,
        domain: true,
        requirement_mappings: {
          where: { tenant_id: tenantId },
          select: {
            control_id: true,
            control: {
              select: {
                id: true,
                status: true,
                deleted_at: true,
              },
            },
          },
        },
      },
    })) as unknown as RequirementRow[];

    const totalRequirements = requirements.length;

    // Empty framework → treat as fully covered, fully fresh.
    if (totalRequirements === 0) {
      const score: FrameworkScore = {
        frameworkId: framework.id,
        frameworkCode: framework.code,
        frameworkName: framework.name,
        score: 100,
        coverage_pct: 1.0,
        evidence_pct: 1.0,
        total_requirements: 0,
        covered_requirements: 0,
        fresh_requirements: 0,
        computed_at: new Date().toISOString(),
      };
      await this.setCachedScore(tenantId, frameworkId, score);
      return score;
    }

    // Determine "covered" requirements: ≥1 ACTIVE non-deleted control mapped.
    const coveredControlIds = new Set<string>();
    const coveredRequirements: RequirementRow[] = [];
    for (const req of requirements) {
      const activeMappings = req.requirement_mappings.filter(
        (m) =>
          m.control &&
          m.control.status === 'ACTIVE' &&
          m.control.deleted_at === null,
      );
      if (activeMappings.length > 0) {
        coveredRequirements.push(req);
        for (const m of activeMappings) {
          if (m.control?.id) coveredControlIds.add(m.control.id);
        }
      }
    }

    const coveredCount = coveredRequirements.length;
    const coveragePct = coveredCount / totalRequirements;

    // Pull fresh evidence links per covered control.
    let evidencePct: number;
    let freshCount: number;

    if (coveredCount === 0) {
      // No covered requirements → evidence_pct = 1.0 by spec
      evidencePct = 1.0;
      freshCount = 0;
    } else {
      const freshThreshold = new Date();
      freshThreshold.setDate(
        freshThreshold.getDate() - DEFAULT_FRESHNESS_DAYS,
      );

      const links = (await this.prisma.evidenceLink.findMany({
        where: {
          tenant_id: tenantId,
          entity_type: 'CONTROL',
          entity_id: { in: Array.from(coveredControlIds) },
          evidence_item: {
            deleted_at: null,
            created_at: { gte: freshThreshold },
          },
        },
        select: {
          entity_id: true,
          evidence_item: {
            select: {
              created_at: true,
              deleted_at: true,
            },
          },
        },
      })) as unknown as EvidenceLinkRow[];

      // Map control_id → has at least one fresh, non-deleted evidence.
      // We verify freshness in code as well (defense-in-depth: the SQL
      // filter should already exclude stale rows, but we don't want a
      // missing index or a stale Prisma client to silently inflate scores).
      const controlsWithFreshEvidence = new Set<string>();
      for (const link of links) {
        const ev = link.evidence_item;
        if (!ev || ev.deleted_at !== null) continue;
        if (ev.created_at < freshThreshold) continue;
        controlsWithFreshEvidence.add(link.entity_id);
      }

      // A covered requirement is "fresh" if any of its mapped active
      // controls has a fresh evidence link.
      freshCount = 0;
      for (const req of coveredRequirements) {
        const hasFresh = req.requirement_mappings.some(
          (m) =>
            m.control?.id &&
            controlsWithFreshEvidence.has(m.control.id),
        );
        if (hasFresh) freshCount += 1;
      }

      evidencePct = freshCount / coveredCount;
    }

    const rawScore =
      100 * (coveragePct * COVERAGE_WEIGHT + evidencePct * EVIDENCE_WEIGHT);
    const score = Math.round(rawScore);

    const result: FrameworkScore = {
      frameworkId: framework.id,
      frameworkCode: framework.code,
      frameworkName: framework.name,
      score,
      coverage_pct: coveragePct,
      evidence_pct: evidencePct,
      total_requirements: totalRequirements,
      covered_requirements: coveredCount,
      fresh_requirements: freshCount,
      computed_at: new Date().toISOString(),
    };

    await this.setCachedScore(tenantId, frameworkId, result);
    return result;
  }

  /**
   * Compute readiness for every active framework adopted by the tenant
   * and average them. v1 weights all frameworks equally (no `weight`
   * column on Framework yet) — TODO(v2): tenant-configurable weighting.
   */
  async computeSummary(tenantId: string): Promise<ScoreSummary> {
    // Active frameworks = either tenant-adopted via TenantFramework.is_active=true,
    // or owned directly by tenant. Mirroring DashboardService's pattern.
    const frameworks = (await this.prisma.framework.findMany({
      where: {
        deleted_at: null,
        tenantFrameworks: {
          some: { tenant_id: tenantId, is_active: true },
        },
      },
      select: {
        id: true,
        name: true,
        code: true,
      },
    })) as Array<{ id: string; name: string; code: string }>;

    const perFramework: FrameworkScore[] = [];
    for (const fw of frameworks) {
      try {
        const score = await this.computeForFramework(tenantId, fw.id);
        perFramework.push(score);
      } catch (err) {
        // Don't let a single bad framework wipe out the summary.
        this.logger.warn(
          `Failed to compute score for framework ${fw.id} (tenant ${tenantId}): ${
            (err as Error).message
          }`,
        );
      }
    }

    // Equal-weight average. v1 has no `framework.weight`; default = 1.0.
    const overallScore =
      perFramework.length > 0
        ? Math.round(
            perFramework.reduce((acc, f) => acc + f.score, 0) /
              perFramework.length,
          )
        : 0;

    return {
      overallScore,
      perFramework,
      computedAt: new Date(),
    };
  }

  // ===========================================================
  // CACHE
  // ===========================================================

  /**
   * Redis cache lookup. Returns null on miss or any Redis failure —
   * cache is best-effort, never blocks compute.
   */
  async getCachedScore(
    tenantId: string,
    frameworkId: string,
  ): Promise<FrameworkScore | null> {
    const key = this.cacheKey(tenantId, frameworkId);
    try {
      const cached = await this.redis.get(key);
      if (!cached) return null;
      return JSON.parse(cached) as FrameworkScore;
    } catch (err) {
      this.logger.debug(
        `Cache GET failed for ${key}: ${(err as Error).message}`,
      );
      return null;
    }
  }

  /**
   * Write the score to Redis with the configured TTL. Best-effort —
   * a write failure does not propagate.
   */
  async setCachedScore(
    tenantId: string,
    frameworkId: string,
    score: FrameworkScore,
  ): Promise<void> {
    const key = this.cacheKey(tenantId, frameworkId);
    try {
      await this.redis.setex(key, CACHE_TTL_SECONDS, JSON.stringify(score));
    } catch (err) {
      this.logger.debug(
        `Cache SET failed for ${key}: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Invalidate every cached score for a tenant. Called after mutations
   * on controls, evidence, frameworks, or mappings — wire this in T7+
   * follow-ups; not strictly required for v1 since the 5-min TTL
   * eventually washes everything out.
   *
   * Uses KEYS with a tenant-scoped pattern. KEYS is O(N) over the
   * keyspace but our deployments have small key counts; if this proves
   * a hotspot, swap to SCAN.
   */
  async invalidateCache(tenantId: string): Promise<void> {
    const pattern = `${CACHE_PREFIX}:${tenantId}:*`;
    try {
      const keys = await this.redis.keys(pattern);
      if (keys.length === 0) return;
      // Strip the global keyPrefix that Redis adds back; keys() returns
      // keys WITH the prefix, but del() also expects the same. ioredis
      // handles this round-tripping automatically when keyPrefix is set.
      await this.redis.del(...keys);
    } catch (err) {
      this.logger.debug(
        `Cache invalidation failed for tenant ${tenantId}: ${
          (err as Error).message
        }`,
      );
    }
  }

  // ===========================================================
  // INTERNAL
  // ===========================================================

  private cacheKey(tenantId: string, frameworkId: string): string {
    return `${CACHE_PREFIX}:${tenantId}:${frameworkId}`;
  }
}
