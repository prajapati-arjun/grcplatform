import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';

/**
 * Reason values that can appear in `email_suppressions.reason`.
 *
 * - `bounce` and `complaint` are written by the SNS bounce webhook
 *   when SES tells us a recipient is undeliverable. These rows are
 *   stored with `tenant_id = NULL` so a hard bounce protects sender
 *   reputation across every tenant — they are never returned to
 *   tenant code.
 * - `manual_unsubscribe` is written when a user opts out via a tenant
 *   product surface; these rows are tenant-scoped (so a user opting
 *   out of tenant A's mail is still reachable from tenant B), and
 *   the public listing / removal API only operates on these rows.
 */
export const SUPPRESSION_REASONS = {
  BOUNCE: 'bounce',
  COMPLAINT: 'complaint',
  MANUAL_UNSUBSCRIBE: 'manual_unsubscribe',
} as const;

export type SuppressionReason =
  (typeof SUPPRESSION_REASONS)[keyof typeof SUPPRESSION_REASONS];

export interface PaginateOptions {
  page: number;
  pageSize: number;
}

export interface EmailSuppressionRow {
  id: string;
  tenant_id: string | null;
  email: string;
  reason: string;
  details: unknown;
  created_at: Date;
}

/**
 * EmailSuppressionService — gates outgoing email against the
 * platform-wide suppression list and lets tenants manage their own
 * `manual_unsubscribe` rows.
 *
 * Cross-tenant safety
 * ───────────────────
 * The `email_suppressions` table is intentionally GLOBAL — there is
 * no RLS attached. Tenant boundaries are enforced here, in service
 * code:
 *   - `isSuppressed` is a global lookup: a bounce on tenant A blocks
 *     sends from any tenant. This protects sender reputation.
 *   - `listForTenant` and `removeSuppression` only touch
 *     `manual_unsubscribe` rows that are tagged with the calling
 *     tenant's id. They can never read or delete bounce / complaint
 *     rows, nor manual_unsubscribe rows belonging to another tenant.
 *   - `addSuppression` is callable for any reason; the SNS webhook
 *     uses it for bounce / complaint with `tenant_id = null`, and
 *     tenant-product code uses it for manual_unsubscribe with the
 *     caller's tenantId.
 *
 * Case handling
 * ─────────────
 * SES emits recipient addresses in the case the sender used; users
 * type their addresses in arbitrary case. The unique index in
 * Postgres is on `LOWER(email)`, and every write here goes through
 * `normaliseEmail` so equality lookups match regardless of input
 * case.
 */
@Injectable()
export class EmailSuppressionService {
  private readonly logger = new Logger(EmailSuppressionService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Whether `email` is on the suppression list for any reason.
   * Case-insensitive — input is lower-cased before lookup.
   */
  async isSuppressed(email: string): Promise<boolean> {
    if (!email) return false;
    const lowered = this.normaliseEmail(email);
    const row = await (this.prisma as any).emailSuppression.findUnique({
      where: { email: lowered },
      select: { id: true },
    });
    return row !== null;
  }

  /**
   * Add a suppression entry. Idempotent — if a row already exists for
   * this email, the existing row is preserved (we never want to
   * silently overwrite the original reason / details, and re-throwing
   * on a duplicate would make bounce processing flaky).
   *
   * @param email — recipient address (case-insensitive; lower-cased on write)
   * @param reason — `bounce` | `complaint` | `manual_unsubscribe`
   * @param tenantId — tenant scope; `null` for platform-wide rows
   *                   (always null for bounce / complaint)
   * @param details — opaque diagnostics (SES message id, code, …)
   */
  async addSuppression(
    email: string,
    reason: string,
    tenantId: string | null = null,
    details?: unknown,
  ): Promise<void> {
    if (!email) {
      this.logger.warn('addSuppression called with empty email — skipping');
      return;
    }
    const lowered = this.normaliseEmail(email);
    const data: Record<string, unknown> = {
      email: lowered,
      reason,
      tenant_id: tenantId,
      details: details ?? null,
    };
    try {
      // Use upsert with `update: {}` — on conflict on the unique
      // `email` index, do nothing. This preserves the original row
      // (including its tenant_id and reason).
      await (this.prisma as any).emailSuppression.upsert({
        where: { email: lowered },
        create: data,
        update: {},
      });
    } catch (error) {
      // Defensive: if upsert raises a duplicate constraint despite
      // the conflict target, log + swallow rather than throw —
      // suppression must be best-effort so a single bounce can never
      // crash the bounce-handling webhook (which would cause SNS to
      // retry and amplify the failure).
      this.logger.error(
        `addSuppression failed for ${lowered}: ${(error as Error).message}`,
        (error as Error).stack,
      );
    }
  }

  /**
   * List a tenant's `manual_unsubscribe` suppressions. Bounce /
   * complaint rows are NEVER returned through this method, even when
   * tenant_id matches — that is enforced via the `reason` filter so a
   * tenant cannot enumerate platform-wide bounces.
   */
  async listForTenant(
    tenantId: string,
    paginate?: PaginateOptions,
  ): Promise<{ data: EmailSuppressionRow[]; total: number }> {
    const where = {
      tenant_id: tenantId,
      reason: SUPPRESSION_REASONS.MANUAL_UNSUBSCRIBE,
    };

    const skip =
      paginate && paginate.page > 0
        ? (paginate.page - 1) * paginate.pageSize
        : 0;
    const take = paginate?.pageSize;

    const [data, total] = await Promise.all([
      (this.prisma as any).emailSuppression.findMany({
        where,
        ...(typeof take === 'number' ? { skip, take } : {}),
        orderBy: { created_at: 'desc' },
      }),
      (this.prisma as any).emailSuppression.count({ where }),
    ]);

    return { data: data as EmailSuppressionRow[], total: total as number };
  }

  /**
   * Remove a tenant's `manual_unsubscribe` row. Throws NotFound if
   * no matching row exists. Tenant cannot delete:
   *   - bounce / complaint rows (reason filter)
   *   - manual_unsubscribe rows from another tenant (tenant_id filter)
   */
  async removeSuppression(email: string, tenantId: string): Promise<void> {
    if (!tenantId) {
      throw new NotFoundException('Email suppression not found');
    }
    const lowered = this.normaliseEmail(email);
    const result = await (this.prisma as any).emailSuppression.deleteMany({
      where: {
        email: lowered,
        tenant_id: tenantId,
        reason: SUPPRESSION_REASONS.MANUAL_UNSUBSCRIBE,
      },
    });
    if (!result || result.count === 0) {
      throw new NotFoundException('Email suppression not found');
    }
  }

  /**
   * Look up the reason for a current suppression, primarily used by
   * the email channel to log WHY a send was skipped without leaking
   * details. Returns `null` if no suppression exists.
   */
  async getReason(email: string): Promise<string | null> {
    if (!email) return null;
    const lowered = this.normaliseEmail(email);
    const row = await (this.prisma as any).emailSuppression.findUnique({
      where: { email: lowered },
      select: { reason: true },
    });
    return row?.reason ?? null;
  }

  private normaliseEmail(email: string): string {
    return email.trim().toLowerCase();
  }
}
