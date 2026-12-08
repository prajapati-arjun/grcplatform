import { Injectable, Logger } from '@nestjs/common';
import { NotificationData, buildSlackBlocks } from '../templates/notification-templates';

@Injectable()
export class SlackChannelService {
  private readonly logger = new Logger(SlackChannelService.name);

  /**
   * Send a notification to a Slack channel via Incoming Webhook.
   *
   * @param webhookUrl - Slack Incoming Webhook URL
   * @param notification - Notification payload
   * @returns true if sent successfully
   */
  async sendSlackNotification(webhookUrl: string, notification: NotificationData): Promise<boolean> {
    if (!webhookUrl) {
      this.logger.warn('No Slack webhook URL provided — skipping Slack delivery');
      return false;
    }

    try {
      const payload = buildSlackBlocks(notification);

      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = await response.text();
        this.logger.error(`Slack webhook returned ${response.status}: ${body}`);
        return false;
      }

      this.logger.log(`Slack notification sent: ${notification.title}`);
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to send Slack notification: ${(error as Error).message}`,
        (error as Error).stack,
      );
      return false;
    }
  }
}
