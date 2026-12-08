import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { NotificationData, EMAIL_TEMPLATES, NotificationType } from '../templates/notification-templates';
import { EmailSuppressionService } from './email-suppression.service';

/**
 * Lazy SES client holder. Imported dynamically so the heavy AWS SDK
 * is not pulled into the bundle for log-only / SMTP setups.
 */
type SesClientLike = {
  send: (cmd: unknown) => Promise<unknown>;
};

/**
 * EmailChannelService — outgoing email transport for the
 * notification system. Picks a transport at send time based on
 * environment:
 *
 *   1. SES (`SES_AWS_KEY` is set)
 *   2. SMTP (`SMTP_HOST` is set; the historical default for nodemailer)
 *   3. Log-only fallback (no creds; we log the payload and return
 *      success so local dev / CI doesn't fail every email send)
 *
 * Every send is gated by EmailSuppressionService.isSuppressed first,
 * so a recipient on the bounce / complaint / manual_unsubscribe list
 * never reaches any transport.
 */
@Injectable()
export class EmailChannelService {
  private readonly logger = new Logger(EmailChannelService.name);
  private smtpTransporter: nodemailer.Transporter | null = null;
  private sesClient: SesClientLike | null = null;
  private sesInitFailed = false;

  constructor(
    private readonly configService: ConfigService,
    private readonly suppression: EmailSuppressionService,
  ) {
    this.initSmtpTransporter();
  }

  /**
   * Decide and run the right transport for this send.
   *
   * Returns `true` on a successful send (or log-only fallback).
   * Returns `false` only if a configured transport actually failed —
   * the caller (router) treats that as a per-channel failure but the
   * overall notification still persists in-app. Suppressed recipients
   * also return `false` so the caller's success counter doesn't
   * confuse a swallowed send with a delivered one — this matches the
   * pre-existing "no transporter" return.
   */
  async sendNotificationEmail(
    to: string,
    notification: NotificationData,
  ): Promise<boolean> {
    if (!to) {
      this.logger.warn('sendNotificationEmail called with empty recipient');
      return false;
    }

    const recipient = to.trim().toLowerCase();

    // Step 1 — suppression gate. Return WITHOUT throwing, so the
    // caller treats this as "delivered (no-op)" rather than a
    // crashed transport.
    if (await this.suppression.isSuppressed(recipient)) {
      const reason = (await this.suppression.getReason(recipient)) ?? 'unknown';
      this.logger.warn(
        `email_suppressed recipient=${recipient} reason=${reason} title="${notification.title}"`,
      );
      return false;
    }

    // Step 2 — pick the transport.
    const sesKey = this.configService.get<string>('SES_AWS_KEY');
    if (sesKey && sesKey.length > 0) {
      return this.sendViaSes(recipient, notification);
    }
    if (this.smtpTransporter) {
      return this.sendViaSmtp(recipient, notification);
    }
    return this.sendViaLogOnly(recipient, notification);
  }

  // ─── SES transport ───────────────────────────────────────────────────

  private async sendViaSes(
    to: string,
    notification: NotificationData,
  ): Promise<boolean> {
    try {
      const client = await this.getSesClient();
      if (!client) {
        // Init failed (e.g. SDK missing in this environment) — fall
        // back to SMTP if available, else log-only. This keeps a
        // single server able to handle SES outages without dropping
        // mail.
        if (this.smtpTransporter) {
          this.logger.warn('SES client unavailable — falling back to SMTP');
          return this.sendViaSmtp(to, notification);
        }
        this.logger.warn('SES client unavailable — falling back to log-only');
        return this.sendViaLogOnly(to, notification);
      }

      const { subject, html } = this.renderTemplate(notification);
      const fromAddress = this.configService.get<string>(
        'SES_FROM_ADDRESS',
        'noreply@secureline.io',
      );

      const { SendEmailCommand } = await import('@aws-sdk/client-sesv2');
      const command = new SendEmailCommand({
        FromEmailAddress: fromAddress,
        Destination: { ToAddresses: [to] },
        Content: {
          Simple: {
            Subject: { Data: subject, Charset: 'UTF-8' },
            Body: { Html: { Data: html, Charset: 'UTF-8' } },
          },
        },
      });

      await client.send(command);
      this.logger.log(
        `Email notification sent via SES to ${to} — subject: ${subject}`,
      );
      return true;
    } catch (error) {
      this.logger.error(
        `SES send failed to ${to}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      return false;
    }
  }

  /**
   * Lazy-initialise the SES v2 client. Returns `null` if the SDK
   * cannot be loaded — callers fall back to SMTP / log-only.
   */
  private async getSesClient(): Promise<SesClientLike | null> {
    if (this.sesClient) return this.sesClient;
    if (this.sesInitFailed) return null;

    try {
      const region = this.configService.get<string>('SES_REGION', 'us-east-1');
      const accessKeyId = this.configService.get<string>('SES_AWS_KEY');
      const secretAccessKey = this.configService.get<string>('SES_AWS_SECRET');

      const { SESv2Client } = await import('@aws-sdk/client-sesv2');
      this.sesClient = new SESv2Client({
        region,
        credentials:
          accessKeyId && secretAccessKey
            ? { accessKeyId, secretAccessKey }
            : undefined,
      }) as unknown as SesClientLike;
      this.logger.log(`SES email transport initialised (region: ${region})`);
      return this.sesClient;
    } catch (error) {
      this.sesInitFailed = true;
      this.logger.error(
        `Failed to initialise SES client: ${(error as Error).message}`,
      );
      return null;
    }
  }

  // ─── SMTP transport (existing behaviour) ─────────────────────────────

  private initSmtpTransporter(): void {
    const host = this.configService.get<string>('SMTP_HOST');
    const port = this.configService.get<number>('SMTP_PORT');
    const user = this.configService.get<string>('SMTP_USER');
    const pass = this.configService.get<string>('SMTP_PASS');

    if (!host) {
      this.logger.warn(
        'SMTP_HOST not configured — SMTP transport disabled (will use SES if configured, else log-only)',
      );
      return;
    }

    this.smtpTransporter = nodemailer.createTransport({
      host,
      port: port ?? 587,
      secure: (port ?? 587) === 465,
      auth: user && pass ? { user, pass } : undefined,
    });

    this.logger.log(
      `Email channel initialised (SMTP: ${host}:${port ?? 587})`,
    );
  }

  private async sendViaSmtp(
    to: string,
    notification: NotificationData,
  ): Promise<boolean> {
    if (!this.smtpTransporter) {
      this.logger.warn('SMTP transporter not initialised — using log-only fallback');
      return this.sendViaLogOnly(to, notification);
    }

    try {
      const { subject, html } = this.renderTemplate(notification);
      const from = this.configService.get<string>(
        'SMTP_FROM',
        'noreply@secureline.io',
      );

      await this.smtpTransporter.sendMail({ from, to, subject, html });

      this.logger.log(
        `Email notification sent via SMTP to ${to} — subject: ${subject}`,
      );
      return true;
    } catch (error) {
      this.logger.error(
        `SMTP send failed to ${to}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      return false;
    }
  }

  // ─── Log-only fallback ───────────────────────────────────────────────

  private sendViaLogOnly(
    to: string,
    notification: NotificationData,
  ): boolean {
    const { subject } = this.renderTemplate(notification);
    // Include actionUrl in the log line when present so dev / staging
    // can complete flows like email-verify and password-reset without
    // a real SMTP / SES transport — the developer follows the link
    // straight from the API stdout.
    const urlSegment = notification.actionUrl
      ? ` actionUrl=${notification.actionUrl}`
      : '';
    this.logger.log(
      `email_log_only to=${to} subject="${subject}" type=${
        notification.type ?? 'SYSTEM'
      }${urlSegment} — no transport configured, would have sent.`,
    );
    return true;
  }

  // ─── Helpers ─────────────────────────────────────────────────────────

  private renderTemplate(
    notification: NotificationData,
  ): { subject: string; html: string } {
    const templateKey = notification.type ?? NotificationType.SYSTEM;
    const templateFn =
      EMAIL_TEMPLATES[templateKey as NotificationType] ??
      EMAIL_TEMPLATES[NotificationType.SYSTEM];
    return templateFn(notification);
  }
}
