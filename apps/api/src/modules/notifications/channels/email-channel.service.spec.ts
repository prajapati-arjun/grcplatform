import { ConfigService } from '@nestjs/config';
import { EmailChannelService } from './email-channel.service';
import { EmailSuppressionService } from './email-suppression.service';
import { NotificationData, NotificationType } from '../templates/notification-templates';

/**
 * Mock the AWS SES SDK at the module boundary so the test never
 * touches the network. The mock exposes a captured `sendSpy` so we
 * can assert the SendEmailCommand argument shape.
 */
const sesSendSpy = jest.fn().mockResolvedValue({ MessageId: 'ses-msg-1' });
jest.mock(
  '@aws-sdk/client-sesv2',
  () => ({
    SESv2Client: jest.fn().mockImplementation(() => ({ send: sesSendSpy })),
    SendEmailCommand: jest.fn().mockImplementation((input: unknown) => ({
      __type: 'SendEmailCommand',
      input,
    })),
  }),
  { virtual: true },
);

/**
 * Mock nodemailer.createTransport so the SMTP path can be exercised
 * without a real server. We capture the `sendMail` calls.
 */
const smtpSendMail = jest.fn().mockResolvedValue({});
jest.mock('nodemailer', () => ({
  createTransport: jest.fn().mockImplementation(() => ({
    sendMail: smtpSendMail,
  })),
}));

function makeNotification(): NotificationData {
  return {
    title: 'Test',
    message: 'Body',
    type: NotificationType.SYSTEM,
  };
}

function buildHarness(envOverrides: Record<string, string | undefined> = {}) {
  const env = { ...envOverrides };
  const config = {
    get: jest.fn((key: string, fallback?: unknown) =>
      env[key] !== undefined ? env[key] : fallback,
    ),
  } as unknown as ConfigService;

  const isSuppressed = jest.fn().mockResolvedValue(false);
  const getReason = jest.fn().mockResolvedValue(null);
  const suppression = {
    isSuppressed,
    getReason,
  } as unknown as EmailSuppressionService;

  const service = new EmailChannelService(config, suppression);
  return { service, isSuppressed, getReason, config };
}

describe('EmailChannelService', () => {
  beforeEach(() => {
    sesSendSpy.mockClear();
    smtpSendMail.mockClear();
  });

  describe('suppression gate', () => {
    it('does NOT call any transport when the recipient is suppressed', async () => {
      const { service, isSuppressed, getReason } = buildHarness({
        SES_AWS_KEY: 'AKIAEXAMPLE',
        SES_AWS_SECRET: 'secret',
        SES_REGION: 'us-east-1',
      });
      isSuppressed.mockResolvedValue(true);
      getReason.mockResolvedValue('bounce');

      const result = await service.sendNotificationEmail(
        'Bounced@Example.COM',
        makeNotification(),
      );

      expect(result).toBe(false);
      expect(sesSendSpy).not.toHaveBeenCalled();
      expect(smtpSendMail).not.toHaveBeenCalled();
      // Suppression check should be lower-cased.
      expect(isSuppressed).toHaveBeenCalledWith('bounced@example.com');
    });
  });

  describe('SES path', () => {
    it('uses SES when SES_AWS_KEY is set', async () => {
      const { service } = buildHarness({
        SES_AWS_KEY: 'AKIAEXAMPLE',
        SES_AWS_SECRET: 'secret',
        SES_REGION: 'us-east-1',
        SES_FROM_ADDRESS: 'alerts@secureline.io',
      });

      const result = await service.sendNotificationEmail(
        'user@example.com',
        makeNotification(),
      );

      expect(result).toBe(true);
      expect(sesSendSpy).toHaveBeenCalledTimes(1);
      const cmd = (sesSendSpy.mock.calls[0][0] as { input: any }).input;
      expect(cmd.FromEmailAddress).toBe('alerts@secureline.io');
      expect(cmd.Destination.ToAddresses).toEqual(['user@example.com']);
      expect(cmd.Content.Simple.Subject.Data).toBeDefined();
      expect(cmd.Content.Simple.Body.Html.Data).toBeDefined();
      // SMTP path must not have run.
      expect(smtpSendMail).not.toHaveBeenCalled();
    });

    it('returns false when SES rejects the send', async () => {
      sesSendSpy.mockRejectedValueOnce(new Error('SES throttled'));
      const { service } = buildHarness({
        SES_AWS_KEY: 'AKIAEXAMPLE',
        SES_AWS_SECRET: 'secret',
        SES_REGION: 'us-east-1',
      });

      const result = await service.sendNotificationEmail(
        'user@example.com',
        makeNotification(),
      );

      expect(result).toBe(false);
    });
  });

  describe('SMTP path (existing behaviour preserved)', () => {
    it('uses SMTP when SMTP_HOST is set and SES is not', async () => {
      const { service } = buildHarness({
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: '587',
        SMTP_USER: 'user',
        SMTP_PASS: 'pass',
        SMTP_FROM: 'noreply@secureline.io',
      });

      const result = await service.sendNotificationEmail(
        'user@example.com',
        makeNotification(),
      );

      expect(result).toBe(true);
      expect(smtpSendMail).toHaveBeenCalledTimes(1);
      const args = smtpSendMail.mock.calls[0][0];
      expect(args).toMatchObject({
        from: 'noreply@secureline.io',
        to: 'user@example.com',
      });
      expect(typeof args.subject).toBe('string');
      expect(typeof args.html).toBe('string');
      // SES not used.
      expect(sesSendSpy).not.toHaveBeenCalled();
    });
  });

  describe('log-only fallback', () => {
    it('returns true and emits a log line when neither SES nor SMTP is configured', async () => {
      // No SES_AWS_KEY, no SMTP_HOST → log-only.
      const { service } = buildHarness({});

      const result = await service.sendNotificationEmail(
        'user@example.com',
        makeNotification(),
      );

      expect(result).toBe(true);
      expect(sesSendSpy).not.toHaveBeenCalled();
      expect(smtpSendMail).not.toHaveBeenCalled();
    });
  });

  describe('input validation', () => {
    it('returns false for empty recipient', async () => {
      const { service, isSuppressed } = buildHarness({});
      const result = await service.sendNotificationEmail(
        '',
        makeNotification(),
      );
      expect(result).toBe(false);
      expect(isSuppressed).not.toHaveBeenCalled();
    });
  });
});
