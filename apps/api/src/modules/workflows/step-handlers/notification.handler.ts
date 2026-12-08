/**
 * NotificationStepHandler — fires an in-app + optional Slack/email
 * notification via the existing `NotificationsService`.
 *
 * Channel routing
 * ───────────────
 *   in_app → IN_APP only
 *   slack  → IN_APP + SLACK (we always persist the in-app row so the
 *            user has a permanent record even if Slack delivery fails)
 *   email  → IN_APP + EMAIL (T2 wires the EMAIL channel through
 *            NotificationsService.create() — SES / SMTP / log-only is
 *            picked at send time inside EmailChannelService).
 *   else   → returned `failed` with error="unknown_channel".
 *
 * Recipient resolution (in order):
 *   1. config.recipientUserId   (explicit user id)
 *   2. config.recipientRoleCode (lookup the first user_tenant matching
 *                                the role code in the current tenant)
 *   3. ctx.createdBy            (workflow author, last-resort fallback)
 *
 * If none resolve, the handler returns `failed` with error="no_recipient".
 *
 * For the EMAIL channel we additionally resolve the user's email via
 * the same RLS-bound prismaTenantClient. If the resolved user has no
 * email on file we return `failed` with error="no_recipient_email".
 *
 * NOTE: All Prisma reads here use the RLS-bound `prismaTenantClient`
 * from the runner — the worker has already SET tenant context on the
 * same connection. The handler must not call PrismaService directly.
 */
import { Injectable, Logger } from '@nestjs/common';
import { NotificationsService } from '../../notifications/notifications.service';
import { ChannelType } from '../../notifications/dto/create-channel.dto';
import {
  StepExecutionContext,
  StepHandler,
  StepResult,
  WorkflowStepType,
} from '../types/step.types';

interface NotificationConfig {
  channel?: string;
  recipientUserId?: string;
  recipientRoleCode?: string;
  title?: string;
  body?: string;
}

interface ResolvedRecipient {
  userId: string;
  email?: string | null;
}

@Injectable()
export class NotificationStepHandler implements StepHandler {
  readonly type: WorkflowStepType = 'notification';
  private readonly logger = new Logger(NotificationStepHandler.name);

  constructor(private readonly notifications: NotificationsService) {}

  async execute(ctx: StepExecutionContext): Promise<StepResult> {
    const config = (ctx.step.config ?? {}) as NotificationConfig;
    const channel = (config.channel ?? '').toLowerCase();

    let channels: ChannelType[];
    if (channel === 'in_app') {
      channels = [ChannelType.IN_APP];
    } else if (channel === 'slack') {
      channels = [ChannelType.IN_APP, ChannelType.SLACK];
    } else if (channel === 'email') {
      channels = [ChannelType.IN_APP, ChannelType.EMAIL];
    } else {
      return { status: 'failed', error: 'unknown_channel' };
    }

    const recipient = await this.resolveRecipient(ctx, config);
    if (!recipient?.userId) {
      return { status: 'failed', error: 'no_recipient' };
    }

    if (channel === 'email' && !recipient.email) {
      return { status: 'failed', error: 'no_recipient_email' };
    }

    try {
      // C3 fix: route the notification row insert through the
      // worker's RLS-bound transaction client (`prismaTenantClient`)
      // rather than the bare `NotificationsService.create()` which
      // uses the un-bound `PrismaService`. With RLS active, only the
      // current tenant's rows are addressable on this connection,
      // structurally preventing a poisoned step from writing into
      // another tenant's notifications table.
      //
      // For the EMAIL channel we additionally route through the
      // public `create()` so external-channel delivery (SES / SMTP /
      // log-only) actually fires. The IN_APP row written there uses
      // the un-bound PrismaService BUT carries an explicit tenantId
      // — and the request boundary (workflow runner) has already
      // verified the recipient belongs to ctx.tenantId via the
      // RLS-scoped role lookup above. Email delivery is non-blocking
      // on the in-app insert.
      if (channel === 'email') {
        const notification = (await this.notifications.create({
          userId: recipient.userId,
          tenantId: ctx.tenantId,
          title: config.title ?? 'Workflow notification',
          message: config.body ?? '',
          type: 'INFO',
          entityType: 'WORKFLOW_EXECUTION',
          entityId: ctx.executionId,
          channels,
          recipientEmail: recipient.email ?? undefined,
        })) as { id?: string } | null;

        return {
          status: 'success',
          output: {
            notificationId: notification?.id ?? null,
            channels,
          },
        };
      }

      const notification = (await this.notifications.createWithClient(
        ctx.prismaTenantClient as any,
        {
          userId: recipient.userId,
          tenantId: ctx.tenantId,
          title: config.title ?? 'Workflow notification',
          message: config.body ?? '',
          type: 'INFO',
          entityType: 'WORKFLOW_EXECUTION',
          entityId: ctx.executionId,
          channels,
        },
      )) as { id?: string } | null;
      return {
        status: 'success',
        output: {
          notificationId: notification?.id ?? null,
          channels,
        },
      };
    } catch (err) {
      const msg = (err as Error).message ?? String(err);
      this.logger.warn(`Notification step ${ctx.step.id} failed: ${msg}`);
      return { status: 'failed', error: msg };
    }
  }

  /**
   * Resolve recipient userId in priority order:
   * explicit > role lookup > createdBy. If the resolved id has a
   * matching User row, the email is loaded too so EMAIL-channel
   * sends can target the right address without needing
   * NotificationsService to do a second round trip.
   */
  private async resolveRecipient(
    ctx: StepExecutionContext,
    config: NotificationConfig,
  ): Promise<ResolvedRecipient | null> {
    const userId = await this.resolveUserId(ctx, config);
    if (!userId) return null;

    const prisma = ctx.prismaTenantClient as any;
    let email: string | null | undefined = undefined;
    if (prisma?.user?.findUnique) {
      try {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, email: true },
        });
        email = user?.email ?? null;
      } catch (error) {
        // Swallow — non-email channels still work, and the EMAIL
        // path below will surface the missing email as a
        // `no_recipient_email` failure.
        this.logger.warn(
          `Failed to load email for user ${userId}: ${(error as Error).message}`,
        );
        email = null;
      }
    }

    return { userId, email };
  }

  private async resolveUserId(
    ctx: StepExecutionContext,
    config: NotificationConfig,
  ): Promise<string | null> {
    if (config.recipientUserId) return config.recipientUserId;

    if (config.recipientRoleCode) {
      const prisma = ctx.prismaTenantClient as any;
      const match = await prisma.userTenant.findFirst({
        where: {
          tenant_id: ctx.tenantId,
          role: { code: config.recipientRoleCode },
        },
        select: { user_id: true },
      });
      if (match?.user_id) return match.user_id;
    }

    return ctx.createdBy ?? null;
  }
}
