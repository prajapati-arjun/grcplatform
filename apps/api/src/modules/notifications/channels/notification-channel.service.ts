import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { ChannelType } from '../dto/create-channel.dto';
import { NotificationData } from '../templates/notification-templates';
import { EmailChannelService } from './email-channel.service';
import { SlackChannelService } from './slack-channel.service';
import { WebhookChannelService } from './webhook-channel.service';
import { TeamsChannelService } from './teams-channel.service';

export interface ChannelDeliveryResult {
  channel: ChannelType;
  success: boolean;
  error?: string;
}

@Injectable()
export class NotificationChannelService {
  private readonly logger = new Logger(NotificationChannelService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailChannel: EmailChannelService,
    private readonly slackChannel: SlackChannelService,
    private readonly webhookChannel: WebhookChannelService,
    private readonly teamsChannel: TeamsChannelService,
  ) {}

  /**
   * Send a notification through the specified channels.
   * IN_APP is handled separately (already persisted). This method routes to
   * external channel handlers.
   *
   * @param notification - Notification data payload
   * @param channels - Array of channel types to deliver through
   * @param tenantId - Tenant ID for fetching channel configurations
   * @param recipientEmail - Email address for EMAIL channel (optional)
   */
  async send(
    notification: NotificationData,
    channels: ChannelType[],
    tenantId: string,
    recipientEmail?: string,
  ): Promise<ChannelDeliveryResult[]> {
    const results: ChannelDeliveryResult[] = [];

    const deliveryTasks = channels.map(async (channel) => {
      try {
        const success = await this.deliverToChannel(channel, notification, tenantId, recipientEmail);
        results.push({ channel, success });
      } catch (error) {
        const message = (error as Error).message;
        this.logger.error(`Channel ${channel} delivery failed: ${message}`);
        results.push({ channel, success: false, error: message });
      }
    });

    await Promise.allSettled(deliveryTasks);

    return results;
  }

  private async deliverToChannel(
    channel: ChannelType,
    notification: NotificationData,
    tenantId: string,
    recipientEmail?: string,
  ): Promise<boolean> {
    switch (channel) {
      case ChannelType.IN_APP:
        // IN_APP notifications are persisted by NotificationsService directly.
        return true;

      case ChannelType.EMAIL:
        if (!recipientEmail) {
          this.logger.warn('No recipient email for EMAIL channel — skipping');
          return false;
        }
        return this.emailChannel.sendNotificationEmail(recipientEmail, notification);

      case ChannelType.SLACK: {
        const slackConfig = await this.getChannelConfig(tenantId, ChannelType.SLACK);
        if (!slackConfig?.webhookUrl) {
          this.logger.warn(`No Slack config for tenant ${tenantId} — skipping`);
          return false;
        }
        return this.slackChannel.sendSlackNotification(
          slackConfig.webhookUrl as string,
          notification,
        );
      }

      case ChannelType.WEBHOOK: {
        const webhookConfig = await this.getChannelConfig(tenantId, ChannelType.WEBHOOK);
        if (!webhookConfig?.webhookUrl || !webhookConfig?.secret) {
          this.logger.warn(`No webhook config for tenant ${tenantId} — skipping`);
          return false;
        }
        return this.webhookChannel.sendWebhook(
          webhookConfig.webhookUrl as string,
          webhookConfig.secret as string,
          notification,
        );
      }

      case ChannelType.TEAMS: {
        const teamsConfig = await this.getChannelConfig(tenantId, ChannelType.TEAMS);
        if (!teamsConfig?.webhookUrl) {
          this.logger.warn(`No Teams config for tenant ${tenantId} — skipping`);
          return false;
        }
        return this.teamsChannel.sendTeamsNotification(
          teamsConfig.webhookUrl as string,
          notification,
        );
      }

      default:
        this.logger.warn(`Unknown channel type: ${channel}`);
        return false;
    }
  }

  /**
   * Fetch the first enabled channel configuration for a tenant and channel type.
   */
  private async getChannelConfig(
    tenantId: string,
    channelType: ChannelType,
  ): Promise<Record<string, unknown> | null> {
    const channel = await (this.prisma as any).notificationChannel.findFirst({
      where: { tenant_id: tenantId, channel_type: channelType, is_active: true },
    });

    return (channel?.config as Record<string, unknown>) ?? null;
  }
}
