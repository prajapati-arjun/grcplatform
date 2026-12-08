/**
 * Unit tests — SignupService.
 *
 * Same mock-the-constructor pattern used in auth.service.spec.ts.
 * Covers the launch-critical behaviours:
 *   • happy path: tenant + user + UserTenant + token created in one txn
 *   • email enumeration defence: collision returns success-shape
 *   • reserved-slug blocklist
 *   • slug-availability verdicts (available / reserved / taken / bad)
 *   • verifyEmail: happy path, unknown token, consumed, expired
 *
 * Note (2026-05-20): the hCaptcha gate was removed. The signup bot-
 * defence model is now rate-limit + email-verification + unique
 * constraints. No captcha-specific assertions in this spec.
 *
 * Deeper happy-path with a real DB lives as an e2e spec at
 * test/integration/signup.e2e-spec.ts — covered out-of-scope here.
 */

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { SignupService } from './signup.service';

describe('SignupService', () => {
  const baseDto = {
    email: 'founder@acme.io',
    password: 'CorrectHorse9!',
    firstName: 'Ada',
    lastName: 'Lovelace',
    companyName: 'Acme',
    slug: 'acme-corp',
  } as const;

  function buildService(opts: {
    existingUser?: boolean;
    existingTenant?: boolean;
    txnThrows?: Error;
  } = {}) {
    const adminRole = { id: 'role-grcadmin', code: 'GRC_ADMIN' };

    const prisma: any = {
      user: {
        findUnique: jest.fn().mockResolvedValue(opts.existingUser ? { id: 'u-existing' } : null),
        update: jest.fn().mockResolvedValue(undefined),
      },
      tenant: {
        findUnique: jest
          .fn()
          .mockResolvedValue(opts.existingTenant ? { id: 't-existing' } : null),
      },
      role: {
        findFirst: jest.fn().mockResolvedValue(adminRole),
      },
      $transaction: jest.fn().mockImplementation(async (cb: any) => {
        if (opts.txnThrows) throw opts.txnThrows;
        const tx = {
          tenant: { create: jest.fn().mockResolvedValue({ id: 't-new' }) },
          user: { create: jest.fn().mockResolvedValue({ id: 'u-new' }) },
          userTenant: { create: jest.fn().mockResolvedValue({}) },
          verificationToken: { create: jest.fn().mockResolvedValue({}) },
        };
        return cb(tx);
      }),
    };

    const emailChannel = {
      sendNotificationEmail: jest.fn().mockResolvedValue(true),
    };

    const config = {
      get: jest.fn().mockReturnValue('http://localhost:3000'),
    };

    const authService = {
      loginAfterVerification: jest.fn().mockResolvedValue({ tokens: {}, user: {} }),
    };

    const service = new SignupService(
      prisma as any,
      config as any,
      authService as any,
      emailChannel as any,
    );
    return { service, prisma, emailChannel, authService };
  }

  // ────────────────────────────────────────────────────────
  // signup()
  // ────────────────────────────────────────────────────────

  describe('signup()', () => {
    it('creates a tenant + user + UserTenant + token and queues the email', async () => {
      const { service, prisma, emailChannel } = buildService();

      const result = await service.signup({ ...baseDto } as any, '1.2.3.4');

      expect(result).toEqual({
        status: 'verification_email_sent',
        email: 'founder@acme.io',
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);

      // The email send is fire-and-forget (post-commit). Flush microtasks
      // so the .catch handler attached to the unawaited promise has a
      // chance to run before the test exits.
      await new Promise((r) => setImmediate(r));
      expect(emailChannel.sendNotificationEmail).toHaveBeenCalledWith(
        'founder@acme.io',
        expect.objectContaining({
          type: 'EMAIL_VERIFY',
          actionUrl: expect.stringContaining('/verify-email?token='),
        }),
      );
    });

    it('returns success-shape (no enumeration) when the email is already registered', async () => {
      const { service, prisma, emailChannel } = buildService({ existingUser: true });

      const result = await service.signup({ ...baseDto } as any);

      expect(result.status).toBe('verification_email_sent');
      // Critically — no new rows were created and no email was sent.
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(emailChannel.sendNotificationEmail).not.toHaveBeenCalled();
    });

    it('throws ConflictException when the slug is already taken', async () => {
      const { service } = buildService({ existingTenant: true });
      await expect(service.signup({ ...baseDto } as any)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('throws ConflictException for reserved slugs (admin, support, …)', async () => {
      const { service } = buildService();
      await expect(
        service.signup({ ...baseDto, slug: 'admin' } as any),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        service.signup({ ...baseDto, slug: 'support' } as any),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('throws BadRequestException for an ill-formed slug (escapes the DTO check)', async () => {
      const { service } = buildService();
      await expect(
        service.signup({ ...baseDto, slug: 'AB' } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.signup({ ...baseDto, slug: '-acme' } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('translates a P2002 race in the txn to a friendly slug-taken error', async () => {
      const p2002 = Object.assign(new Error('Unique constraint'), { code: 'P2002' });
      const { service } = buildService({ txnThrows: p2002 });
      await expect(service.signup({ ...baseDto } as any)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  // ────────────────────────────────────────────────────────
  // verifyEmail()
  // ────────────────────────────────────────────────────────

  describe('verifyEmail()', () => {
    function buildVerify(opts: {
      token?: any;
    } = {}) {
      const prisma: any = {
        verificationToken: {
          findUnique: jest.fn().mockResolvedValue(opts.token ?? null),
          update: jest.fn().mockResolvedValue(undefined),
        },
        user: { update: jest.fn().mockResolvedValue(undefined) },
        $transaction: jest.fn().mockResolvedValue([undefined, undefined]),
      };
      const authService = {
        loginAfterVerification: jest
          .fn()
          .mockResolvedValue({ tokens: { accessToken: 'a' }, user: { id: 'u-new' } }),
      };

      const service = new SignupService(
        prisma as any,
        { get: jest.fn() } as any,
        authService as any,
        { sendNotificationEmail: jest.fn() } as any,
      );
      return { service, prisma, authService };
    }

    it('flips the user to ACTIVE and returns an auth envelope', async () => {
      const { service, prisma, authService } = buildVerify({
        token: {
          id: 'tok-1',
          user_id: 'u-new',
          kind: 'EMAIL_VERIFY',
          consumed_at: null,
          expires_at: new Date(Date.now() + 3600_000),
        },
      });

      const env = await service.verifyEmail({ token: 'a'.repeat(43) });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(authService.loginAfterVerification).toHaveBeenCalledWith('u-new');
      expect(env).toEqual({ tokens: { accessToken: 'a' }, user: { id: 'u-new' } });
    });

    it('throws NotFoundException when the token is unknown', async () => {
      const { service } = buildVerify({ token: null });
      await expect(
        service.verifyEmail({ token: 'a'.repeat(43) }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFoundException when the token has already been consumed', async () => {
      const { service } = buildVerify({
        token: {
          id: 'tok-1',
          user_id: 'u-new',
          kind: 'EMAIL_VERIFY',
          consumed_at: new Date(),
          expires_at: new Date(Date.now() + 3600_000),
        },
      });
      await expect(
        service.verifyEmail({ token: 'a'.repeat(43) }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws BadRequestException when the token is expired', async () => {
      const { service } = buildVerify({
        token: {
          id: 'tok-1',
          user_id: 'u-new',
          kind: 'EMAIL_VERIFY',
          consumed_at: null,
          expires_at: new Date(Date.now() - 1_000),
        },
      });
      await expect(
        service.verifyEmail({ token: 'a'.repeat(43) }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses tokens of the wrong kind (e.g. PASSWORD_RESET token used to verify)', async () => {
      const { service } = buildVerify({
        token: {
          id: 'tok-1',
          user_id: 'u-new',
          kind: 'PASSWORD_RESET',
          consumed_at: null,
          expires_at: new Date(Date.now() + 3600_000),
        },
      });
      await expect(
        service.verifyEmail({ token: 'a'.repeat(43) }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ────────────────────────────────────────────────────────
  // checkSlugAvailability()
  // ────────────────────────────────────────────────────────

  describe('checkSlugAvailability()', () => {
    it('returns available=true when the slug is well-formed and unclaimed', async () => {
      const { service } = buildService();
      expect(await service.checkSlugAvailability('acme-corp')).toEqual({ available: true });
    });

    it('flags reserved slugs', async () => {
      const { service } = buildService();
      expect(await service.checkSlugAvailability('admin')).toEqual({
        available: false,
        reason: 'reserved',
        message: 'That URL is reserved',
      });
    });

    it('flags slugs already taken in the tenants table', async () => {
      const { service } = buildService({ existingTenant: true });
      const result = await service.checkSlugAvailability('acme-corp');
      expect(result.available).toBe(false);
      expect(result.reason).toBe('taken');
    });

    it('flags malformed slugs', async () => {
      const { service } = buildService();
      const result = await service.checkSlugAvailability('AB');
      expect(result.available).toBe(false);
      expect(result.reason).toBe('bad_format');
    });
  });
});
