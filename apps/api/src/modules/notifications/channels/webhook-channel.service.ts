import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { NotificationData, buildWebhookPayload } from '../templates/notification-templates';

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000; // 1 second base for exponential backoff

@Injectable()
export class WebhookChannelService {
  private readonly logger = new Logger(WebhookChannelService.name);

  /**
   * Send a notification payload to a generic webhook URL with HMAC signature.
   *
   * @param url - Destination webhook URL
   * @param secret - Shared secret for HMAC-SHA256 signature
   * @param notification - Notification data
   * @returns true if delivered successfully (within retry budget)
   */
  async sendWebhook(url: string, secret: string, notification: NotificationData): Promise<boolean> {
    if (!url) {
      this.logger.warn('No webhook URL provided — skipping webhook delivery');
      return false;
    }

    const payload = JSON.stringify(buildWebhookPayload(notification));
    const signature = this.computeSignature(payload, secret);

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Signature-256': `sha256=${signature}`,
            'X-Webhook-Timestamp': new Date().toISOString(),
          },
          body: payload,
        });

        if (response.ok) {
          this.logger.log(`Webhook delivered to ${url} (attempt ${attempt})`);
          return true;
        }

        const body = await response.text();
        this.logger.warn(
          `Webhook to ${url} returned ${response.status} (attempt ${attempt}/${MAX_RETRIES}): ${body}`,
        );
      } catch (error) {
        this.logger.warn(
          `Webhook to ${url} failed (attempt ${attempt}/${MAX_RETRIES}): ${(error as Error).message}`,
        );
      }

      // Exponential backoff before retry
      if (attempt < MAX_RETRIES) {
        const delay = BASE_DELAY_MS * Math.pow(2, attempt - 1);
        await this.sleep(delay);
      }
    }

    this.logger.error(`Webhook delivery to ${url} failed after ${MAX_RETRIES} attempts`);
    return false;
  }

  /**
   * Compute HMAC-SHA256 signature for a payload.
   */
  private computeSignature(payload: string, secret: string): string {
    return crypto
      .createHmac('sha256', secret)
      .update(payload, 'utf-8')
      .digest('hex');
  }

  /**
   * Verify an incoming webhook signature.
   */
  verifySignature(payload: string, secret: string, receivedSignature: string): boolean {
    if (!secret || !receivedSignature) return false;
    if (!receivedSignature.startsWith('sha256=')) return false;
    try {
      const expected = this.computeSignature(payload, secret);
      const received = receivedSignature.slice('sha256='.length);
      const expectedBuf = Buffer.from(expected, 'hex');
      const receivedBuf = Buffer.from(received, 'hex');
      if (expectedBuf.length !== receivedBuf.length) return false;
      return crypto.timingSafeEqual(expectedBuf, receivedBuf);
    } catch {
      return false;
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
