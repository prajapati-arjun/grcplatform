import { Injectable, Logger } from '@nestjs/common';
import { NotificationData, buildTeamsAdaptiveCard } from '../templates/notification-templates';

@Injectable()
export class TeamsChannelService {
  private readonly logger = new Logger(TeamsChannelService.name);

  /**
   * Send a notification to Microsoft Teams via Incoming Webhook (Adaptive Cards).
   *
   * @param webhookUrl - Teams Incoming Webhook URL
   * @param notification - Notification payload
   * @returns true if sent successfully
   */
  async sendTeamsNotification(webhookUrl: string, notification: NotificationData): Promise<boolean> {
    if (!webhookUrl) {
      this.logger.warn('No Teams webhook URL provided — skipping Teams delivery');
      return false;
    }

    try {
      const card = buildTeamsAdaptiveCard(notification);

      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(card),
      });

      if (!response.ok) {
        const body = await response.text();
        this.logger.error(`Teams webhook returned ${response.status}: ${body}`);
        return false;
      }

      this.logger.log(`Teams notification sent: ${notification.title}`);
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to send Teams notification: ${(error as Error).message}`,
        (error as Error).stack,
      );
      return false;
    }
  }
}
