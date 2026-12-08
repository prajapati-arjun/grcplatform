import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { SnsBounceController } from './sns-bounce.controller';
import {
  EmailSuppressionService,
  SUPPRESSION_REASONS,
} from '../channels/email-suppression.service';
import { SnsNotificationEnvelopeDto } from '../dto/sns-bounce.dto';

/**
 * Unit tests for SnsBounceController.
 *
 * The controller is treated as a closed unit — the
 * EmailSuppressionService dependency is mocked, but we exercise the
 * real request flow (sig verify → dispatch → suppression call) end
 * to end. The fetch path used for SubscribeURL auto-confirm is left
 * unmocked because we never enable that flag in these tests.
 */
describe('SnsBounceController', () => {
  const SHARED_SECRET = 'test-shared-secret';

  let originalEnv: NodeJS.ProcessEnv;
  beforeEach(() => {
    originalEnv = { ...process.env };
    delete process.env.SNS_BOUNCE_DISABLE_SIG_VERIFY;
    process.env.SNS_BOUNCE_SHARED_SECRET = SHARED_SECRET;
  });
  afterEach(() => {
    process.env = originalEnv;
  });

  function buildHarness() {
    const addSuppression = jest.fn().mockResolvedValue(undefined);
    const suppression = { addSuppression } as unknown as EmailSuppressionService;
    const controller = new SnsBounceController(suppression);
    return { controller, addSuppression };
  }

  function sign(body: SnsNotificationEnvelopeDto, secret = SHARED_SECRET) {
    const canonical = [
      body.Type ?? '',
      body.MessageId ?? '',
      body.TopicArn ?? '',
      body.Timestamp ?? '',
      body.Message ?? '',
    ].join('\n');
    return (
      'sha256=' + createHmac('sha256', secret).update(canonical).digest('hex')
    );
  }

  function bounceEnvelope(): SnsNotificationEnvelopeDto {
    const inner = {
      notificationType: 'Bounce',
      mail: { messageId: 'ses-msg-1' },
      bounce: {
        bounceType: 'Permanent',
        bounceSubType: 'General',
        bouncedRecipients: [
          {
            emailAddress: 'Bounced@Example.COM',
            status: '5.1.1',
            diagnosticCode: 'smtp; 550 user unknown',
          },
        ],
        timestamp: '2026-05-03T00:00:00.000Z',
      },
    };
    return {
      Type: 'Notification',
      MessageId: 'sns-msg-1',
      TopicArn: 'arn:aws:sns:us-east-1:000:bounces',
      Message: JSON.stringify(inner),
      Timestamp: '2026-05-03T00:00:00.000Z',
    };
  }

  function complaintEnvelope(): SnsNotificationEnvelopeDto {
    const inner = {
      notificationType: 'Complaint',
      mail: { messageId: 'ses-msg-2' },
      complaint: {
        complainedRecipients: [{ emailAddress: 'spammed@example.com' }],
        timestamp: '2026-05-03T00:00:00.000Z',
        complaintFeedbackType: 'abuse',
      },
    };
    return {
      Type: 'Notification',
      MessageId: 'sns-msg-2',
      TopicArn: 'arn:aws:sns:us-east-1:000:bounces',
      Message: JSON.stringify(inner),
      Timestamp: '2026-05-03T00:00:00.000Z',
    };
  }

  it('processes a bounce notification → adds a global bounce suppression', async () => {
    const { controller, addSuppression } = buildHarness();
    const env = bounceEnvelope();
    const sig = sign(env);

    const result = await controller.receive(sig, env);

    expect(result).toEqual({ ok: true });
    expect(addSuppression).toHaveBeenCalledTimes(1);
    expect(addSuppression).toHaveBeenCalledWith(
      'Bounced@Example.COM',
      SUPPRESSION_REASONS.BOUNCE,
      null,
      expect.objectContaining({
        ses_message_id: 'ses-msg-1',
        bounce_type: 'Permanent',
        diagnostic_code: 'smtp; 550 user unknown',
      }),
    );
  });

  it('processes a complaint notification → adds a global complaint suppression', async () => {
    const { controller, addSuppression } = buildHarness();
    const env = complaintEnvelope();
    const sig = sign(env);

    const result = await controller.receive(sig, env);

    expect(result).toEqual({ ok: true });
    expect(addSuppression).toHaveBeenCalledWith(
      'spammed@example.com',
      SUPPRESSION_REASONS.COMPLAINT,
      null,
      expect.objectContaining({ complaint_feedback_type: 'abuse' }),
    );
  });

  it('logs SubscriptionConfirmation and returns 200 without suppressing anything', async () => {
    const { controller, addSuppression } = buildHarness();
    const env: SnsNotificationEnvelopeDto = {
      Type: 'SubscriptionConfirmation',
      MessageId: 'sns-msg-3',
      TopicArn: 'arn:aws:sns:us-east-1:000:bounces',
      SubscribeURL:
        'https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription&Token=foo',
      Message: 'You have chosen to subscribe…',
      Timestamp: '2026-05-03T00:00:00.000Z',
    };
    const sig = sign(env);

    const result = await controller.receive(sig, env);

    expect(result).toEqual({ ok: true });
    expect(addSuppression).not.toHaveBeenCalled();
  });

  it('rejects requests with an invalid signature with 401', async () => {
    const { controller, addSuppression } = buildHarness();
    const env = bounceEnvelope();
    const badSig = 'sha256=' + 'a'.repeat(64);

    await expect(controller.receive(badSig, env)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(addSuppression).not.toHaveBeenCalled();
  });

  it('rejects requests with a missing signature header with 401', async () => {
    const { controller } = buildHarness();
    const env = bounceEnvelope();

    await expect(controller.receive(undefined, env)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects requests with malformed Message JSON with 400', async () => {
    const { controller } = buildHarness();
    const env: SnsNotificationEnvelopeDto = {
      Type: 'Notification',
      MessageId: 'sns-msg-4',
      Message: '{"not":"valid"', // truncated → JSON.parse throws
      Timestamp: '2026-05-03T00:00:00.000Z',
    };
    const sig = sign(env);

    await expect(controller.receive(sig, env)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('skips signature verification when SNS_BOUNCE_DISABLE_SIG_VERIFY=1', async () => {
    process.env.SNS_BOUNCE_DISABLE_SIG_VERIFY = '1';
    delete process.env.SNS_BOUNCE_SHARED_SECRET;

    const { controller, addSuppression } = buildHarness();
    const env = bounceEnvelope();

    const result = await controller.receive(undefined, env);

    expect(result).toEqual({ ok: true });
    expect(addSuppression).toHaveBeenCalledTimes(1);
  });

  it('refuses webhook when SNS_BOUNCE_SHARED_SECRET is unconfigured (sig verify on)', async () => {
    delete process.env.SNS_BOUNCE_SHARED_SECRET;
    delete process.env.SNS_BOUNCE_DISABLE_SIG_VERIFY;

    const { controller } = buildHarness();
    const env = bounceEnvelope();

    await expect(controller.receive('sha256=ff', env)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('handles bounce events with multiple recipients', async () => {
    const { controller, addSuppression } = buildHarness();
    const inner = {
      notificationType: 'Bounce',
      mail: { messageId: 'ses-msg-5' },
      bounce: {
        bounceType: 'Permanent',
        bouncedRecipients: [
          { emailAddress: 'a@example.com' },
          { emailAddress: 'b@example.com' },
        ],
        timestamp: '2026-05-03T00:00:00.000Z',
      },
    };
    const env: SnsNotificationEnvelopeDto = {
      Type: 'Notification',
      MessageId: 'sns-msg-5',
      Message: JSON.stringify(inner),
      Timestamp: '2026-05-03T00:00:00.000Z',
    };
    const sig = sign(env);

    await controller.receive(sig, env);

    expect(addSuppression).toHaveBeenCalledTimes(2);
    expect(addSuppression.mock.calls[0][0]).toBe('a@example.com');
    expect(addSuppression.mock.calls[1][0]).toBe('b@example.com');
  });
});
