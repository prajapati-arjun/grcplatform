import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

/**
 * Minimal shape of the SNS notification envelope we accept on the
 * SES bounce webhook. The full SNS payload has many fields we don't
 * use; this DTO captures only what we need for processing and
 * (optionally) for SNS-side signature verification.
 *
 * The `Type` field controls dispatch:
 *   - `Notification`              → bounce / complaint event
 *   - `SubscriptionConfirmation`  → SNS asks us to confirm by GET to
 *                                   `SubscribeURL`
 *   - `UnsubscribeConfirmation`   → operator unsubscribed
 *
 * The `Message` field is itself JSON-stringified — see
 * `SesBouncePayload` for its parsed shape.
 */
export class SnsNotificationEnvelopeDto {
  @ApiProperty({
    description: 'SNS notification type',
    enum: ['Notification', 'SubscriptionConfirmation', 'UnsubscribeConfirmation'],
  })
  @IsString()
  @IsIn(['Notification', 'SubscriptionConfirmation', 'UnsubscribeConfirmation'])
  Type: 'Notification' | 'SubscriptionConfirmation' | 'UnsubscribeConfirmation';

  @ApiProperty({ description: 'SNS message id' })
  @IsString()
  MessageId: string;

  @ApiPropertyOptional({ description: 'SNS topic ARN' })
  @IsOptional()
  @IsString()
  TopicArn?: string;

  @ApiPropertyOptional({ description: 'Token for SubscriptionConfirmation' })
  @IsOptional()
  @IsString()
  Token?: string;

  @ApiPropertyOptional({
    description: 'URL to GET to confirm SNS subscription',
  })
  @IsOptional()
  @IsString()
  SubscribeURL?: string;

  @ApiProperty({
    description:
      'Inner SNS message — JSON-stringified SES Bounce/Complaint payload',
  })
  @IsString()
  Message: string;

  @ApiProperty({ description: 'SNS message timestamp (ISO 8601)' })
  @IsString()
  Timestamp: string;

  @ApiPropertyOptional({ description: 'SNS signature version (`1` or `2`)' })
  @IsOptional()
  @IsString()
  SignatureVersion?: string;

  @ApiPropertyOptional({ description: 'SNS signature' })
  @IsOptional()
  @IsString()
  Signature?: string;

  @ApiPropertyOptional({ description: 'SNS signing certificate URL' })
  @IsOptional()
  @IsString()
  SigningCertURL?: string;
}

/**
 * Parsed shape of `SnsNotificationEnvelopeDto.Message` for an SES
 * bounce / complaint notification. Other notification types (e.g.
 * Delivery) are accepted but ignored.
 */
export interface SesBouncedRecipient {
  emailAddress: string;
  status?: string;
  diagnosticCode?: string;
}

export interface SesComplainedRecipient {
  emailAddress: string;
}

export interface SesBouncePayload {
  notificationType: 'Bounce' | 'Complaint' | 'Delivery' | string;
  mail?: { messageId?: string };
  bounce?: {
    bounceType: string;
    bounceSubType?: string;
    bouncedRecipients: SesBouncedRecipient[];
    timestamp: string;
  };
  complaint?: {
    complainedRecipients: SesComplainedRecipient[];
    timestamp: string;
    complaintFeedbackType?: string;
  };
}
