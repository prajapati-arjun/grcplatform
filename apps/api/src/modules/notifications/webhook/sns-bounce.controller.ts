import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createHmac, timingSafeEqual } from 'crypto';
import { Public } from '../../../common/decorators/public.decorator';
import {
  SesBouncePayload,
  SnsNotificationEnvelopeDto,
} from '../dto/sns-bounce.dto';
import {
  EmailSuppressionService,
  SUPPRESSION_REASONS,
} from '../channels/email-suppression.service';

/**
 * SNS bounce webhook for SES.
 *
 * Topology
 * ────────
 * SES is configured to publish bounce / complaint events to an SNS
 * topic. SNS is *not* allowed to call this endpoint directly with the
 * standard SHA1-RSA signed payload — that scheme requires us to fetch
 * a signing cert from `SigningCertURL`, which opens an SSRF angle.
 *
 * Instead, the operator points SNS at a thin Lambda (or API Gateway
 * with HMAC-injecting WAF rule) that re-signs the body using a shared
 * HMAC secret and forwards it to this endpoint with the
 * `X-Secureline-Sns-Signature: sha256=<hex>` header. We verify that
 * HMAC here. Set the secret via `SNS_BOUNCE_SHARED_SECRET`.
 *
 * For local development / integration tests set
 * `SNS_BOUNCE_DISABLE_SIG_VERIFY=1` to skip HMAC verification.
 *
 * Behaviour
 * ─────────
 * - `Type: SubscriptionConfirmation` → log SubscribeURL and 200 OK.
 *   Operator confirms manually unless `SNS_BOUNCE_AUTO_CONFIRM=1`.
 * - `Type: Notification`             → parse `Message`, add a
 *   suppression row per bounced / complained recipient. Always 200
 *   OK on a parsed payload (SNS retries on non-2xx; we don't want
 *   transient DB errors to blackhole future bounces).
 * - Invalid signature                → 401 + log.
 * - Malformed JSON in Message        → 400 + log (SNS won't retry).
 */
@ApiTags('internal-webhooks')
@Controller({ path: 'internal/sns-bounce', version: '1' })
export class SnsBounceController {
  private readonly logger = new Logger(SnsBounceController.name);

  constructor(private readonly suppression: EmailSuppressionService) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Receive SES bounce / complaint notifications via SNS',
  })
  async receive(
    @Headers('x-secureline-sns-signature') signatureHeader: string | undefined,
    @Body() body: SnsNotificationEnvelopeDto,
  ): Promise<{ ok: true }> {
    // 1. Signature verification — runs BEFORE any payload parsing so
    //    we don't waste compute on hostile input.
    this.verifySignature(signatureHeader, body);

    // 2. SNS subscription confirmation — log the URL and (optionally)
    //    auto-GET it. Always returns 200 so SNS doesn't retry.
    if (body.Type === 'SubscriptionConfirmation') {
      this.logger.log(
        `SNS SubscriptionConfirmation received — operator must visit SubscribeURL: ${
          body.SubscribeURL ?? '<missing>'
        }`,
      );
      if (
        process.env.SNS_BOUNCE_AUTO_CONFIRM === '1' &&
        body.SubscribeURL &&
        this.isAmazonHost(body.SubscribeURL)
      ) {
        // Best-effort auto-confirm — never throws (subscription is
        // expected to be confirmed manually as the default).
        try {
          const res = await fetch(body.SubscribeURL, { method: 'GET' });
          this.logger.log(
            `SNS SubscriptionConfirmation auto-GET returned ${res.status}`,
          );
        } catch (error) {
          this.logger.warn(
            `SNS SubscriptionConfirmation auto-GET failed: ${
              (error as Error).message
            }`,
          );
        }
      }
      return { ok: true };
    }

    if (body.Type === 'UnsubscribeConfirmation') {
      this.logger.warn(
        `SNS UnsubscribeConfirmation received — bounce processing will stop until re-subscribed: ${
          body.TopicArn ?? '<no topic>'
        }`,
      );
      return { ok: true };
    }

    // 3. Notification → parse Message body.
    let payload: SesBouncePayload;
    try {
      payload = JSON.parse(body.Message ?? '') as SesBouncePayload;
    } catch (error) {
      this.logger.error(
        `SNS Notification: failed to parse Message JSON: ${
          (error as Error).message
        }`,
      );
      throw new BadRequestException('Invalid SNS Message body');
    }

    if (!payload || typeof payload !== 'object') {
      throw new BadRequestException('Invalid SNS Message body');
    }

    const sesMessageId = payload.mail?.messageId ?? body.MessageId;

    if (payload.notificationType === 'Bounce' && payload.bounce) {
      for (const recipient of payload.bounce.bouncedRecipients ?? []) {
        if (!recipient?.emailAddress) continue;
        await this.suppression.addSuppression(
          recipient.emailAddress,
          SUPPRESSION_REASONS.BOUNCE,
          null,
          {
            ses_message_id: sesMessageId,
            bounce_type: payload.bounce.bounceType,
            bounce_sub_type: payload.bounce.bounceSubType,
            diagnostic_code: recipient.diagnosticCode,
            status: recipient.status,
          },
        );
      }
      this.logger.log(
        `SES bounce processed: ${
          payload.bounce.bouncedRecipients?.length ?? 0
        } recipient(s) suppressed`,
      );
    } else if (
      payload.notificationType === 'Complaint' &&
      payload.complaint
    ) {
      for (const recipient of payload.complaint.complainedRecipients ?? []) {
        if (!recipient?.emailAddress) continue;
        await this.suppression.addSuppression(
          recipient.emailAddress,
          SUPPRESSION_REASONS.COMPLAINT,
          null,
          {
            ses_message_id: sesMessageId,
            complaint_feedback_type: payload.complaint.complaintFeedbackType,
          },
        );
      }
      this.logger.log(
        `SES complaint processed: ${
          payload.complaint.complainedRecipients?.length ?? 0
        } recipient(s) suppressed`,
      );
    } else {
      // Delivery, etc. — acknowledge and move on.
      this.logger.debug(
        `SES notification ignored (type=${payload.notificationType ?? 'unknown'})`,
      );
    }

    return { ok: true };
  }

  /**
   * Verify the HMAC-SHA256 signature on the raw envelope body.
   * Throws UnauthorizedException on mismatch. Skipped when
   * SNS_BOUNCE_DISABLE_SIG_VERIFY=1 (test / local dev).
   *
   * The signed payload is the JSON-stringified envelope as we
   * received it. The forwarder Lambda is responsible for canonical
   * stringification — we re-stringify here using the parsed object
   * since Nest has already parsed JSON at the framework layer.
   * Practical effect: the forwarder MUST call
   * `JSON.stringify(envelope)` with the same field order as
   * `SnsNotificationEnvelopeDto`, which is the natural order for any
   * forwarder built from the SNS payload.
   */
  private verifySignature(
    signatureHeader: string | undefined,
    body: SnsNotificationEnvelopeDto,
  ): void {
    if (process.env.SNS_BOUNCE_DISABLE_SIG_VERIFY === '1') {
      return;
    }

    const secret = process.env.SNS_BOUNCE_SHARED_SECRET;
    if (!secret) {
      this.logger.error(
        'SNS_BOUNCE_SHARED_SECRET is not configured — refusing webhook',
      );
      throw new UnauthorizedException('Webhook signature verification disabled');
    }

    if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
      throw new UnauthorizedException('Missing or malformed signature header');
    }

    const provided = signatureHeader.slice('sha256='.length).trim();
    const expected = createHmac('sha256', secret)
      .update(this.canonicalString(body))
      .digest('hex');

    let ok = false;
    try {
      const a = Buffer.from(provided, 'hex');
      const b = Buffer.from(expected, 'hex');
      ok = a.length === b.length && timingSafeEqual(a, b);
    } catch {
      ok = false;
    }

    if (!ok) {
      this.logger.warn('SNS webhook: HMAC signature mismatch');
      throw new UnauthorizedException('Invalid signature');
    }
  }

  /**
   * Canonical string used for HMAC. Deterministic ordering of fields
   * — adding a field here is a wire-format change and must be
   * coordinated with the forwarder Lambda.
   */
  private canonicalString(body: SnsNotificationEnvelopeDto): string {
    return [
      body.Type ?? '',
      body.MessageId ?? '',
      body.TopicArn ?? '',
      body.Timestamp ?? '',
      body.Message ?? '',
    ].join('\n');
  }

  private isAmazonHost(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && parsed.hostname.endsWith('.amazonaws.com');
    } catch {
      return false;
    }
  }
}
