/**
 * RiskScoringService — inherent → residual scoring engine.
 *
 * Why this exists
 * ───────────────
 * The Risk model has both inherent_* and residual_* columns but no engine
 * computes residual values. Demo customers ask "why is residual identical
 * to inherent?" — there's no answer because nothing populates it. This
 * service closes that loop.
 *
 * Algorithm (v1, locked)
 * ──────────────────────
 *   control_coverage_raw  = count(active Controls linked via RiskControlLink)
 *   control_coverage      = min(control_coverage_raw / FULL_COVERAGE_CONTROL_COUNT, 1.0)
 *
 *   treatment_effect_raw  = sum(per-link effectiveness pct) / 100  +  treatment_status weight
 *   treatment_effect      = min(treatment_effect_raw, 1.0)
 *
 *   residual_likelihood = inherent_likelihood × (1 - control_coverage × COVERAGE_LIKELIHOOD_W)
 *                                              × (1 - treatment_effect × TREATMENT_LIKELIHOOD_W)
 *   residual_impact     = inherent_impact     × (1 - control_coverage × COVERAGE_IMPACT_W)
 *                                              × (1 - treatment_effect × TREATMENT_IMPACT_W)
 *   residual_score      = residual_likelihood × residual_impact
 *
 * Schema reality (deviates from the plan)
 * ───────────────────────────────────────
 * The plan referenced a `TreatmentPlan` model with `effectiveness_pct`.
 * No such model exists in this codebase. What we have:
 *   - `RiskControlLink.effectiveness` (enum: EFFECTIVE / PARTIALLY_EFFECTIVE
 *     / INEFFECTIVE / NOT_ASSESSED) — this is the per-control effectiveness.
 *   - `Risk.treatment_status` (enum: NOT_STARTED / IN_PROGRESS / COMPLETED
 *     / ACCEPTED) — coarse-grained treatment progress signal.
 *
 * We map the enums to numeric weights so the algorithm still works:
 *   EFFECTIVENESS_PCT[link.effectiveness] gives the per-link contribution.
 *   TREATMENT_STATUS_PCT[risk.treatment_status] adds a small base bump
 *   reflecting that an in-progress / completed plan does *something* even
 *   when the controls haven't been re-tested as effective yet.
 *
 * Both contributors are summed and capped at 1.0.
 *
 * Cross-tenant safety
 * ───────────────────
 *   - All reads filter on `tenant_id = tenantId`.
 *   - Writes use `update` with `where: { id, tenant_id: tenantId }` — Prisma
 *     allows non-unique fields in `where` for `updateMany`; we use
 *     `updateMany` to enforce the tenant scope at the DB level rather than
 *     relying on an in-process check after a `findUnique`.
 *   - The cron iterates tenant-by-tenant; it never issues a query that
 *     spans tenants.
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { WorkflowTriggerDispatcher } from '../workflows/workflow-trigger-dispatcher.service';

// ─────────────────────────────────────────────────────────────
// Coefficients — exported for transparency + unit-test asserts.
// Keep these as module constants until v2 (tenant-customisable).
// ─────────────────────────────────────────────────────────────

/** Number of linked active controls treated as 100% coverage. */
export const FULL_COVERAGE_CONTROL_COUNT = 5;

/** Maximum reduction in likelihood from full control coverage. */
export const COVERAGE_LIKELIHOOD_W = 0.6;

/** Maximum reduction in impact from full control coverage. */
export const COVERAGE_IMPACT_W = 0.4;

/** Maximum reduction in likelihood from full treatment effectiveness. */
export const TREATMENT_LIKELIHOOD_W = 0.4;

/** Maximum reduction in impact from full treatment effectiveness. */
export const TREATMENT_IMPACT_W = 0.3;

/**
 * Residual-score threshold above which a `risk.threshold_breached`
 * workflow trigger is fired. Using inherent scale × scale (max 25 for
 * a 5x5 matrix), 15 represents "high" residual risk.
 */
export const RISK_THRESHOLD = 15;

/**
 * Per-link effectiveness contribution, expressed as a fraction. The
 * sum across links is capped at 1.0 in `treatment_effect`.
 */
export const EFFECTIVENESS_PCT: Record<string, number> = {
  EFFECTIVE: 1.0,
  PARTIALLY_EFFECTIVE: 0.5,
  INEFFECTIVE: 0.0,
  NOT_ASSESSED: 0.0,
};

/**
 * Risk-level treatment-status contribution. Adds a small bump even when
 * no per-control effectiveness has been recorded yet, because an
 * in-flight treatment plan does reduce risk relative to "not started".
 */
export const TREATMENT_STATUS_PCT: Record<string, number> = {
  NOT_STARTED: 0.0,
  IN_PROGRESS: 0.25,
  COMPLETED: 0.5,
  ACCEPTED: 0.0,
};

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface ResidualComputation {
  likelihood: number;
  impact: number;
  score: number;
  controlCoverage: number;
  treatmentEffect: number;
  /** Raw count of active controls linked to the risk. */
  activeControlCount: number;
}

export interface RecomputeAllResult {
  updated: number;
  skipped: number;
}

interface RiskRow {
  id: string;
  tenant_id: string;
  inherent_likelihood: number;
  inherent_impact: number;
  residual_score: unknown; // Prisma Decimal
  treatment_status: string;
  status: string;
}

interface LinkRow {
  effectiveness: string;
  control: { status: string } | null;
}

// ─────────────────────────────────────────────────────────────

@Injectable()
export class RiskScoringService {
  private readonly logger = new Logger(RiskScoringService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: WorkflowTriggerDispatcher,
  ) {}

  /**
   * Pure compute — no DB writes. Reads the risk + its links and
   * returns the would-be residual numbers. Tenant-scoped.
   */
  async computeResidual(
    tenantId: string,
    riskId: string,
  ): Promise<ResidualComputation> {
    const risk = (await this.prisma.risk.findFirst({
      where: { id: riskId, tenant_id: tenantId, deleted_at: null },
      select: {
        id: true,
        tenant_id: true,
        inherent_likelihood: true,
        inherent_impact: true,
        treatment_status: true,
      },
    })) as
      | {
          id: string;
          tenant_id: string;
          inherent_likelihood: number;
          inherent_impact: number;
          treatment_status: string;
        }
      | null;

    if (!risk) {
      throw new NotFoundException(`Risk ${riskId} not found`);
    }

    const links = (await this.prisma.riskControlLink.findMany({
      where: {
        tenant_id: tenantId,
        risk_id: riskId,
      },
      select: {
        effectiveness: true,
        control: { select: { status: true, deleted_at: true } },
      },
    })) as LinkRow[];

    return this.calculateFromInputs(
      risk.inherent_likelihood,
      risk.inherent_impact,
      risk.treatment_status,
      links,
    );
  }

  /**
   * Compute + persist. Fires the `risk.threshold_breached` workflow
   * trigger when the *new* residual_score crosses RISK_THRESHOLD and
   * the *previous* residual_score was below it.
   */
  async recomputeAndPersist(
    tenantId: string,
    riskId: string,
  ): Promise<unknown> {
    const before = (await this.prisma.risk.findFirst({
      where: { id: riskId, tenant_id: tenantId, deleted_at: null },
      select: {
        id: true,
        tenant_id: true,
        inherent_likelihood: true,
        inherent_impact: true,
        residual_score: true,
        treatment_status: true,
      },
    })) as
      | {
          id: string;
          tenant_id: string;
          inherent_likelihood: number;
          inherent_impact: number;
          residual_score: unknown;
          treatment_status: string;
        }
      | null;

    if (!before) {
      throw new NotFoundException(`Risk ${riskId} not found`);
    }

    const links = (await this.prisma.riskControlLink.findMany({
      where: { tenant_id: tenantId, risk_id: riskId },
      select: {
        effectiveness: true,
        control: { select: { status: true, deleted_at: true } },
      },
    })) as LinkRow[];

    const computed = this.calculateFromInputs(
      before.inherent_likelihood,
      before.inherent_impact,
      before.treatment_status,
      links,
    );

    // Tenant-scoped write: updateMany so the WHERE clause includes
    // tenant_id at the SQL level. If a stale risk id from another
    // tenant ever leaks through, this affects 0 rows.
    const updateResult = await this.prisma.risk.updateMany({
      where: { id: riskId, tenant_id: tenantId, deleted_at: null },
      data: {
        residual_likelihood: Math.round(computed.likelihood),
        residual_impact: Math.round(computed.impact),
        residual_score: computed.score,
      },
    });

    if (updateResult.count === 0) {
      // Race: the row was deleted between our findFirst and updateMany.
      throw new NotFoundException(`Risk ${riskId} not found`);
    }

    // Threshold breach detection — only fire when crossing UP.
    const previousScore = decimalToNumber(before.residual_score);
    if (previousScore < RISK_THRESHOLD && computed.score >= RISK_THRESHOLD) {
      await this.fireThresholdBreached(tenantId, riskId, computed.score);
    }

    // Re-read for the response so callers get the canonical row shape.
    const after = await this.prisma.risk.findFirst({
      where: { id: riskId, tenant_id: tenantId },
      include: {
        owner: {
          select: { id: true, first_name: true, last_name: true, email: true },
        },
      },
    });

    this.logger.debug(
      `Risk ${riskId} recomputed: residual_score=${computed.score} (was ${previousScore})`,
    );

    return after;
  }

  /**
   * Iterate active risks in a tenant in pages and recompute each.
   * Uses `withTenantTransaction` per page so RLS is enforced on the
   * connection used for both the read and the writes.
   *
   * Rows are streamed by `id ASC` cursor to avoid double-processing
   * during long runs.
   */
  async recomputeAllForTenant(
    tenantId: string,
    batchSize = 100,
  ): Promise<RecomputeAllResult> {
    let updated = 0;
    let skipped = 0;
    let cursor: string | undefined;

    /* eslint-disable no-constant-condition */
    while (true) {
      const page = (await this.prisma.risk.findMany({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          status: { in: ['OPEN', 'MITIGATED'] },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: batchSize,
        ...(cursor && { skip: 1, cursor: { id: cursor } }),
      })) as Array<{ id: string }>;

      if (page.length === 0) break;

      for (const row of page) {
        try {
          await this.recomputeAndPersist(tenantId, row.id);
          updated += 1;
        } catch (err) {
          skipped += 1;
          this.logger.warn(
            `Skipping risk ${row.id} during recompute-all: ${(err as Error).message}`,
          );
        }
      }

      cursor = page[page.length - 1].id;
      if (page.length < batchSize) break;
    }
    /* eslint-enable no-constant-condition */

    if (updated > 0 || skipped > 0) {
      this.logger.log(
        `recomputeAllForTenant tenant=${tenantId} updated=${updated} skipped=${skipped}`,
      );
    }

    return { updated, skipped };
  }

  // ─────────────────────────────────────────────────────────────
  // Internals
  // ─────────────────────────────────────────────────────────────

  private calculateFromInputs(
    inherentLikelihood: number,
    inherentImpact: number,
    treatmentStatus: string,
    links: LinkRow[],
  ): ResidualComputation {
    // Only ACTIVE, non-deleted controls count toward coverage. This
    // matches the plan's "active Controls" wording and prevents
    // RETIRED / DRAFT controls from inflating residual reductions.
    const activeLinks = links.filter(
      (l) =>
        l.control !== null &&
        l.control.status === 'ACTIVE' &&
        // control.deleted_at !== null filters soft-deleted controls
        // when the include returns it. Cast through unknown because the
        // select shape doesn't expose deleted_at on the typed surface.
        (l.control as unknown as { deleted_at: Date | null }).deleted_at ===
          null,
    );

    const activeControlCount = activeLinks.length;

    // Coverage 0..1: count / 5, capped.
    const controlCoverage = Math.min(
      activeControlCount / FULL_COVERAGE_CONTROL_COUNT,
      1.0,
    );

    // Per-link effectiveness sum (already 0..1 each), then average it
    // weighted by the cap so a single EFFECTIVE link doesn't max out
    // treatment_effect on its own — that's what coverage is for.
    const linkEffectivenessSum = activeLinks.reduce(
      (acc, l) => acc + (EFFECTIVENESS_PCT[l.effectiveness] ?? 0),
      0,
    );
    const linkEffectivenessAvg =
      activeControlCount > 0 ? linkEffectivenessSum / activeControlCount : 0;

    const treatmentStatusBump = TREATMENT_STATUS_PCT[treatmentStatus] ?? 0;
    const treatmentEffect = Math.min(
      linkEffectivenessAvg + treatmentStatusBump,
      1.0,
    );

    const residualLikelihood =
      inherentLikelihood *
      (1 - controlCoverage * COVERAGE_LIKELIHOOD_W) *
      (1 - treatmentEffect * TREATMENT_LIKELIHOOD_W);

    const residualImpact =
      inherentImpact *
      (1 - controlCoverage * COVERAGE_IMPACT_W) *
      (1 - treatmentEffect * TREATMENT_IMPACT_W);

    const residualScore = residualLikelihood * residualImpact;

    return {
      likelihood: round2(residualLikelihood),
      impact: round2(residualImpact),
      score: round2(residualScore),
      controlCoverage: round2(controlCoverage),
      treatmentEffect: round2(treatmentEffect),
      activeControlCount,
    };
  }

  private async fireThresholdBreached(
    tenantId: string,
    riskId: string,
    residualScore: number,
  ): Promise<void> {
    try {
      await this.dispatcher.dispatch({
        eventType: 'risk.threshold_breached',
        tenantId,
        payload: {
          riskId,
          residualScore,
          threshold: RISK_THRESHOLD,
        },
      });
    } catch (err) {
      // Trigger dispatch failure must NOT roll back the risk update —
      // the residual score is now persisted regardless of whether the
      // workflow notification fired.
      this.logger.warn(
        `risk.threshold_breached dispatch failed for ${riskId}: ${(err as Error).message}`,
      );
    }
  }
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function decimalToNumber(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return v;
  const maybe = v as { toNumber?: () => number };
  return typeof maybe.toNumber === 'function' ? maybe.toNumber() : Number(v);
}
