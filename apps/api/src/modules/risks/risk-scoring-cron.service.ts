/**
 * RiskScoringCronService — recompute residual risk scores for every
 * active tenant once an hour.
 *
 * Why hourly
 * ──────────
 * Risk-score inputs change at human cadence (a new control is linked,
 * a treatment plan moves to IN_PROGRESS, a control is retired). Hourly
 * is tight enough to feel "live" on a customer dashboard while keeping
 * DB cost negligible — even at 1k risks/tenant the recompute is a few
 * dozen indexed queries per tenant per tick.
 *
 * Cross-tenant safety
 * ───────────────────
 * The job iterates ACTIVE tenants one-by-one. For each tenant it calls
 * `recomputeAllForTenant`, which paginates risks scoped to that tenant
 * via `where: { tenant_id }`. There is no global cross-tenant query.
 *
 * Distributed correctness
 * ───────────────────────
 * If multiple ECS tasks run this service the recompute will run twice
 * per tick, but the operation is idempotent — the residual numbers
 * are deterministic given the same inputs, so a second run writes the
 * same values. We accept the duplicate work for now; once we scale
 * past one task we'll add a Redis lock around the tick.
 *
 * Manual override
 * ───────────────
 * `POST /v1/risks/recompute-all` calls the same `recomputeAllForTenant`
 * for the caller's tenant only — useful for support sessions and for
 * the customer-success demo flow.
 */

import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../database/prisma.service';
import { RiskScoringService } from './risk-scoring.service';

@Injectable()
export class RiskScoringCronService {
  private readonly logger = new Logger(RiskScoringCronService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scoring: RiskScoringService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, { name: 'risk-scoring-tick' })
  async tick(): Promise<void> {
    let tenants: Array<{ id: string }>;
    try {
      tenants = await this.prisma.tenant.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true },
      });
    } catch (err) {
      this.logger.error(
        `risk-scoring tick failed at tenant fetch: ${(err as Error).message}`,
      );
      return;
    }

    let totalUpdated = 0;
    let totalSkipped = 0;

    for (const t of tenants) {
      try {
        const out = await this.scoring.recomputeAllForTenant(t.id);
        totalUpdated += out.updated;
        totalSkipped += out.skipped;
      } catch (err) {
        // Per-tenant failure must not abort the rest of the run.
        this.logger.warn(
          `risk-scoring tick failed for tenant ${t.id}: ${(err as Error).message}`,
        );
      }
    }

    if (totalUpdated > 0 || totalSkipped > 0) {
      this.logger.log(
        `risk-scoring tick: tenants=${tenants.length} updated=${totalUpdated} skipped=${totalSkipped}`,
      );
    }
  }
}
