/**
 * AuditSamplingService — generates representative samples for audit
 * fieldwork.
 *
 * Why deterministic random?
 * ─────────────────────────
 * External auditors require that the sample be reproducible. If the
 * audit team picks the seed at draw time and the seed is persisted,
 * anyone can re-run the exact same draw months later. A fresh
 * Math.random() draw would mean the working papers are non-replayable
 * — that's a finding from the auditor of the auditor.
 *
 * Sampling strategies (v1)
 * ────────────────────────
 *   RANDOM        Pure uniform draw without replacement, seeded with a
 *                 deterministic PRNG (mulberry32). Default seed is
 *                 SHA-256(audit_id) so re-running with no seed picks
 *                 the SAME sample. Caller can pass an explicit seed
 *                 to override.
 *   JUDGMENTAL    Returns the full population — auditor picks rows in
 *                 the UI. No algorithmic selection.
 *   STRATIFIED   Buckets the population by `strata.field` and draws
 *                 `strata.sizes[bucket]` from each bucket using the
 *                 seeded RNG. Falls back to a uniform random draw if
 *                 no `strata` block was supplied.
 *
 * Population is resolved by `populationType`:
 *   controls    — all non-deleted controls in the tenant
 *   evidence    — all non-deleted evidence items in the tenant
 *   users       — all users with a UserTenant row in this tenant
 *   findings    — all findings tied to the audit
 *
 * Cross-tenant safety
 * ───────────────────
 *   - `where: { tenant_id: tenantId }` on every population query.
 *   - The audit ownership check up-front (NotFoundException if the
 *     auditId doesn't belong to the request's tenantId) means a
 *     cross-tenant id never reaches the population query.
 *   - FORCE RLS on `audit_samples` is the final defence-in-depth.
 */

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateSampleDto,
  SamplingMethod,
  SamplingPopulationType,
} from './dto/sample-audit.dto';
import {
  PaginatedResponseDto,
  PaginationQueryDto,
} from '../../common/dto/pagination.dto';

/**
 * Hard ceiling on the population size loaded into memory for a single
 * sampling draw. Even with a sane `sampleSize` cap, an attacker could
 * still trigger a load of the entire `controls`/`evidence` table for a
 * tenant; this cap forces the caller to narrow the audit scope (and is
 * a backstop against future data-volume growth that would otherwise
 * silently OOM the API process).
 */
const MAX_POPULATION = 50_000;

interface PopulationItem {
  id: string;
  label?: string;
  /** Free-form bag of fields — used by stratified bucketing. */
  bucket?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditSamplingService {
  private readonly logger = new Logger(AuditSamplingService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ── Public API ───────────────────────────────────────────────────

  async createSample(
    tenantId: string,
    auditId: string,
    dto: CreateSampleDto,
    createdBy: string,
  ) {
    if (dto.sampleSize < 1) {
      throw new BadRequestException('sampleSize must be at least 1');
    }

    // Verify audit ownership FIRST so a cross-tenant auditId never
    // touches a population query.
    const audit = await (this.prisma as any).audit.findFirst({
      where: { id: auditId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!audit) throw new NotFoundException(`Audit ${auditId} not found`);

    // Resolve population. Tenant-scoped reads — every query carries a
    // `tenant_id: tenantId` filter (the audit ownership check above
    // means we never get here with a cross-tenant id).
    const population = await this.buildPopulation(
      tenantId,
      auditId,
      dto.populationType,
      dto.strata?.field,
    );

    if (population.length === 0) {
      throw new BadRequestException(
        `Population is empty for populationType=${dto.populationType}.`,
      );
    }

    // DoS guard: refuse to materialise an oversized population in
    // memory. Combined with the DTO's `@Max(10000)` on sampleSize this
    // bounds the worst-case per-request memory footprint.
    if (population.length > MAX_POPULATION) {
      throw new UnprocessableEntityException({
        code: 'population_too_large',
        message: `Population exceeds ${MAX_POPULATION} — narrow the audit scope`,
      });
    }

    // For non-judgmental methods, sampleSize must not exceed population.
    if (
      dto.method !== SamplingMethod.JUDGMENTAL &&
      dto.sampleSize > population.length
    ) {
      throw new BadRequestException(
        `sampleSize (${dto.sampleSize}) cannot exceed populationSize (${population.length})`,
      );
    }

    // Seed: explicit, or deterministic from the audit id.
    const seed = dto.seed ?? this.deriveSeedFromAuditId(auditId);

    let chosen: PopulationItem[];
    switch (dto.method) {
      case SamplingMethod.JUDGMENTAL:
        // Auditor picks rows in the UI — return the full population
        // as the candidate set. The persisted "sample" is the entire
        // population; the UI narrows it down by user action.
        chosen = population;
        break;
      case SamplingMethod.STRATIFIED:
        chosen = this.stratifiedSample(population, dto.strata, seed);
        break;
      case SamplingMethod.RANDOM:
      default:
        chosen = this.randomSample(population, dto.sampleSize, seed);
        break;
    }

    // Tenant safety: this write is safe because (1) the audit ownership
    // check at the top of this method already verified tenantId matches
    // the audit's tenant, (2) we explicitly set tenantId in the payload,
    // and (3) the audit_samples table has FORCE RLS enabled at the
    // migration layer (20260427200000_add_audit_samples) — any bypass
    // attempt at the application layer will still be blocked at the DB.
    const row = await (this.prisma as any).auditSample.create({
      data: {
        tenantId,
        auditId,
        populationSize: population.length,
        sampleSize: chosen.length,
        samplingMethod: dto.method,
        entityType: dto.populationType,
        seed,
        samples: chosen.map((c) => ({
          id: c.id,
          type: dto.populationType,
          label: c.label,
          metadata: c.metadata ?? {},
        })),
        notes: dto.notes ?? null,
        createdBy,
      },
    });

    this.logger.log(
      `Audit sample created: tenant=${tenantId} audit=${auditId} sample=${row.id} method=${dto.method} draw=${chosen.length}/${population.length}`,
    );

    return this.toSummary(row);
  }

  async listSamples(
    tenantId: string,
    auditId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    // Tenant-scoped on both axes — auditId membership AND tenant_id
    // filter. Prevents tenant-A from listing the samples of an
    // auditId they don't own (the row simply isn't returned).
    const { skip, limit = 20 } = query;
    const where = { tenantId, auditId };

    const [rows, total] = await Promise.all([
      (this.prisma as any).auditSample.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      (this.prisma as any).auditSample.count({ where }),
    ]);

    return PaginatedResponseDto.of(
      rows.map((r: any) => this.toSummary(r)),
      total,
      query,
    );
  }

  // ── Population builder ───────────────────────────────────────────

  private async buildPopulation(
    tenantId: string,
    auditId: string,
    populationType: SamplingPopulationType,
    bucketField?: string,
  ): Promise<PopulationItem[]> {
    switch (populationType) {
      case SamplingPopulationType.CONTROLS: {
        const rows = await (this.prisma as any).control.findMany({
          where: { tenant_id: tenantId, deleted_at: null },
          select: {
            id: true,
            code: true,
            title: true,
            category: true,
            status: true,
          },
          orderBy: { id: 'asc' },
        });
        return rows.map((r: any) => ({
          id: r.id,
          label: r.title ?? r.code,
          bucket: bucketField ? this.pickField(r, bucketField) : null,
          metadata: { code: r.code, category: r.category, status: r.status },
        }));
      }

      case SamplingPopulationType.EVIDENCE: {
        const rows = await (this.prisma as any).evidenceItem.findMany({
          where: { tenant_id: tenantId, deleted_at: null },
          select: {
            id: true,
            name: true,
            classification: true,
            review_status: true,
          },
          orderBy: { id: 'asc' },
        });
        return rows.map((r: any) => ({
          id: r.id,
          label: r.name,
          bucket: bucketField ? this.pickField(r, bucketField) : null,
          metadata: {
            classification: r.classification,
            reviewStatus: r.review_status,
          },
        }));
      }

      case SamplingPopulationType.USERS: {
        // Users in this tenant — join via UserTenant. Filter ACTIVE
        // status so departed users don't show up in an access review.
        const rows = await (this.prisma as any).user.findMany({
          where: {
            status: 'ACTIVE',
            user_tenants: { some: { tenant_id: tenantId } },
          },
          select: {
            id: true,
            email: true,
            first_name: true,
            last_name: true,
            status: true,
          },
          orderBy: { id: 'asc' },
        });
        return rows.map((r: any) => ({
          id: r.id,
          label: r.email,
          bucket: bucketField ? this.pickField(r, bucketField) : null,
          metadata: {
            firstName: r.first_name,
            lastName: r.last_name,
            status: r.status,
          },
        }));
      }

      case SamplingPopulationType.FINDINGS: {
        const rows = await (this.prisma as any).finding.findMany({
          where: { tenant_id: tenantId, audit_id: auditId },
          select: {
            id: true,
            title: true,
            severity: true,
            status: true,
          },
          orderBy: { id: 'asc' },
        });
        return rows.map((r: any) => ({
          id: r.id,
          label: r.title,
          bucket: bucketField ? this.pickField(r, bucketField) : null,
          metadata: { severity: r.severity, status: r.status },
        }));
      }

      default:
        throw new BadRequestException(
          `Unsupported populationType: ${populationType}`,
        );
    }
  }

  // ── Sampling algorithms ──────────────────────────────────────────

  /**
   * Fisher-Yates shuffle seeded with mulberry32.
   * Same seed + same population (in the same order) ⇒ same draw.
   */
  private randomSample<T>(pop: T[], n: number, seed: string): T[] {
    const arr = [...pop];
    const rng = mulberry32(seedToInt(seed));
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr.slice(0, n);
  }

  /**
   * Buckets the population by `strata.field` and draws
   * `strata.sizes[bucket]` from each bucket using a seeded RNG.
   *
   * If `strata.field` / `strata.sizes` is missing or empty we refuse to
   * silently fall back to a uniform draw — that surprised an auditor
   * (T3 review M-class). STRATIFIED with no strata is a caller error,
   * not a soft-defaultable case.
   */
  private stratifiedSample(
    pop: PopulationItem[],
    strata: { field: string; sizes: Record<string, number> } | undefined,
    seed: string,
  ): PopulationItem[] {
    if (
      !strata?.field ||
      !strata?.sizes ||
      Object.keys(strata.sizes).length === 0
    ) {
      throw new BadRequestException({
        code: 'stratified_requires_strata',
        message: 'STRATIFIED sampling requires strata.field and strata.sizes',
      });
    }

    const buckets = new Map<string, PopulationItem[]>();
    for (const item of pop) {
      const key = String(item.bucket ?? '');
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(item);
    }

    const out: PopulationItem[] = [];
    for (const [bucketKey, requestedSize] of Object.entries(strata.sizes)) {
      const bucket = buckets.get(bucketKey) ?? [];
      const draw = Math.min(requestedSize, bucket.length);
      out.push(...this.randomSample(bucket, draw, `${seed}:${bucketKey}`));
    }

    return out;
  }

  // ── Helpers ──────────────────────────────────────────────────────

  /**
   * Deterministic seed from the audit id — first 8 hex chars of
   * SHA-256(audit_id). Means a re-run with the same audit + same
   * (sorted) population yields the SAME sample, which is the
   * audit-trail reproducibility property.
   */
  private deriveSeedFromAuditId(auditId: string): string {
    return createHash('sha256').update(auditId).digest('hex').slice(0, 8);
  }

  private pickField(
    row: Record<string, unknown>,
    field: string,
  ): string | null {
    const v = row[field];
    if (v === null || v === undefined) return null;
    return String(v);
  }

  private toSummary(row: any) {
    return {
      id: row.id,
      tenantId: row.tenantId,
      auditId: row.auditId,
      populationSize: row.populationSize,
      sampleSize: row.sampleSize,
      samplingMethod: row.samplingMethod,
      populationType: row.entityType,
      seed: row.seed,
      samples: Array.isArray(row.samples) ? row.samples : [],
      notes: row.notes,
      createdBy: row.createdBy,
      createdAt: row.createdAt?.toISOString?.() ?? row.createdAt,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────
// Deterministic PRNG — mulberry32. ~1 ns per call, 32-bit period
// (4 G calls before repeat). Plenty for sample populations < 100 k.
// ─────────────────────────────────────────────────────────────────────

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedToInt(seed: string): number {
  // SHA-256 → first 4 bytes → uint32. Means non-hex seeds (e.g.
  // "secret-string-2026") still hash to a stable int.
  const h = createHash('sha256').update(seed).digest();
  return h.readUInt32BE(0);
}
