import {
  Injectable,
  Logger,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../../../database/prisma.service';
import { AuthService, LoginResponseEnvelope } from '../auth.service';
import { EmailChannelService } from '../../notifications/channels/email-channel.service';
import { NotificationType } from '../../notifications/templates/notification-templates';
import { SignupDto } from './dto/signup.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import {
  SlugAvailabilityResponse,
} from './dto/slug-availability.dto';
import { isReservedSlug } from './reserved-slugs';

/**
 * SignupService — self-serve tenant creation.
 *
 * Flow
 *   1. POST /v1/auth/signup   → creates Tenant + User (PENDING)
 *                               + GRC_ADMIN UserTenant + verification
 *                               token; emails the link.
 *   2. POST /v1/auth/verify-email → consumes the token, flips user to
 *                               ACTIVE, mints access + refresh tokens
 *                               (auto-login, returns same shape as /login).
 *   3. GET  /v1/auth/slug-available?slug=… → uniqueness + reserved-word
 *                               check used by the live form on /signup.
 *
 * Why a single transaction for signup
 *   We never want a half-created state: a Tenant with no admin user is
 *   un-administrable; a User with no UserTenant can't log in. The DB
 *   transaction guarantees either everything lands or nothing does.
 *   Email send happens AFTER the commit on purpose — a failed email
 *   should not roll back a successful account creation (the user can
 *   request a resend; rolling back forces them to start over).
 */
@Injectable()
export class SignupService {
  private readonly logger = new Logger(SignupService.name);

  private static readonly SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
  private static readonly BCRYPT_COST = 12;
  private static readonly VERIFY_TOKEN_TTL_HOURS = 24;
  private static readonly TENANT_ADMIN_ROLE_CODE = 'GRC_ADMIN';

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly authService: AuthService,
    private readonly emailChannel: EmailChannelService,
  ) {}

  /**
   * Step 1 of self-serve onboarding. Validates inputs, atomically
   * creates {Tenant, User (PENDING), UserTenant, VerificationToken},
   * then fires the verification email AFTER commit.
   */
  async signup(
    dto: SignupDto,
    _remoteIp?: string,
  ): Promise<{ status: 'verification_email_sent'; email: string }> {
    // Bot-defence model (no captcha — removed 2026-05-20):
    //   1. express-rate-limit per IP on /auth/* endpoints (main.ts).
    //   2. Email verification gate — PENDING accounts that never click
    //      the link expire to the purge job and never become tenants.
    //   3. Unique email + unique slug constraints — duplicates can't
    //      pile up as ACTIVE accounts.
    // A bad actor flooding the endpoint creates PENDING rows that
    // get purged; they don't represent a security incident, just a
    // cleanup load. Acceptable trade-off for removing the captcha
    // friction in the signup flow.

    // 1. Slug must pass format + reserved checks (DTO already checked
    //    format but reserved list is dynamic — recheck here so the
    //    rule lives next to the persistence logic).
    if (!SignupService.SLUG_REGEX.test(dto.slug)) {
      throw new BadRequestException({
        code: 'invalid_slug',
        message: 'Slug must be 3-40 lowercase letters/digits/dashes',
      });
    }
    if (isReservedSlug(dto.slug)) {
      throw new ConflictException({
        code: 'reserved_slug',
        message: 'That URL is reserved — please choose another',
      });
    }

    // 2. Email uniqueness + slug uniqueness — pre-check so we can return
    //    structured errors. The DB unique constraints are still the
    //    source of truth (race-safe), caught in the txn below.
    const [existingUser, existingTenant] = await Promise.all([
      this.prisma.user.findUnique({ where: { email: dto.email } }),
      this.prisma.tenant.findUnique({ where: { slug: dto.slug } }),
    ]);
    if (existingUser) {
      // To avoid email enumeration, we return success-shape but log
      // the collision and DON'T issue a token. The frontend always
      // says "check your inbox" — only the operator sees the truth.
      this.logger.warn(`signup: email collision for ${dto.email}`);
      return { status: 'verification_email_sent', email: dto.email };
    }
    if (existingTenant) {
      throw new ConflictException({
        code: 'slug_taken',
        message: 'That URL is already in use — please choose another',
      });
    }

    // 3. Locate the GRC_ADMIN role (tenant-admin equivalent). Seeded
    //    by prisma/seed.ts as a system role with tenant_id = null.
    const adminRole = await this.prisma.role.findFirst({
      where: { code: SignupService.TENANT_ADMIN_ROLE_CODE, is_system: true },
    });
    if (!adminRole) {
      this.logger.error(
        `signup: GRC_ADMIN system role is missing — DB seed has not been applied`,
      );
      throw new ForbiddenException({
        code: 'platform_not_initialised',
        message: 'Signup is temporarily unavailable. Please retry shortly.',
      });
    }

    // 4. Hash the password BEFORE the txn (CPU work outside the
    //    transaction keeps the txn window tight).
    const passwordHash = await bcrypt.hash(dto.password, SignupService.BCRYPT_COST);

    // 5. Generate the verification token. Raw value is what we email;
    //    the DB only ever sees SHA-256(raw). 32 bytes → 43 chars b64url.
    const rawToken = SignupService.generateRawToken();
    const tokenHash = SignupService.hashToken(rawToken);
    const expiresAt = new Date(
      Date.now() + SignupService.VERIFY_TOKEN_TTL_HOURS * 60 * 60 * 1000,
    );

    // 6. Transactional create — tenant, user, membership, token row.
    let createdUserId: string;
    let createdTenantId: string;
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const tenant = await tx.tenant.create({
          data: {
            name: dto.companyName,
            slug: dto.slug,
            status: 'TRIAL',
            settings: dto.source
              ? { signupSource: dto.source }
              : {},
          },
        });

        const user = await tx.user.create({
          data: {
            external_id: `local-${randomUUID()}`,
            email: dto.email,
            password_hash: passwordHash,
            first_name: dto.firstName,
            last_name: dto.lastName,
            status: 'PENDING',
          },
        });

        await tx.userTenant.create({
          data: {
            user_id: user.id,
            tenant_id: tenant.id,
            role_id: adminRole.id,
            is_default: true,
          },
        });

        await tx.verificationToken.create({
          data: {
            user_id: user.id,
            kind: 'EMAIL_VERIFY',
            token_hash: tokenHash,
            expires_at: expiresAt,
          },
        });

        return { userId: user.id, tenantId: tenant.id };
      });
      createdUserId = result.userId;
      createdTenantId = result.tenantId;
    } catch (err) {
      // Prisma raises P2002 on a unique-constraint race. The pre-check
      // above already filtered the common cases; treat anything that
      // slips through as a slug race (most likely path).
      const code = (err as { code?: string }).code;
      if (code === 'P2002') {
        throw new ConflictException({
          code: 'slug_taken',
          message: 'That URL was claimed a moment ago — please choose another',
        });
      }
      throw err;
    }

    this.logger.log(
      `signup: tenant=${createdTenantId} user=${createdUserId} email=${dto.email}`,
    );

    // 7. Send the verification email AFTER commit. A failure here is
    //    logged but does NOT fail the signup — the user can request a
    //    resend. We intentionally don't await the result longer than
    //    the channel's own timeout.
    void this.sendVerificationEmail(dto.email, rawToken).catch((e) => {
      this.logger.error(
        `signup: verification email send failed for ${dto.email}: ${
          (e as Error).message
        }`,
      );
    });

    return { status: 'verification_email_sent', email: dto.email };
  }

  /**
   * Step 2 — consume the token, flip the user to ACTIVE, mint tokens.
   * The same access+refresh envelope as a normal /auth/login response,
   * so the web client can drop the user straight into the dashboard.
   */
  async verifyEmail(dto: VerifyEmailDto): Promise<LoginResponseEnvelope> {
    const tokenHash = SignupService.hashToken(dto.token);

    const record = await this.prisma.verificationToken.findUnique({
      where: { token_hash: tokenHash },
    });

    if (!record || record.kind !== 'EMAIL_VERIFY') {
      throw new NotFoundException({
        code: 'token_invalid',
        message: 'This verification link is invalid or has been used already',
      });
    }
    if (record.consumed_at) {
      throw new NotFoundException({
        code: 'token_consumed',
        message: 'This verification link has already been used',
      });
    }
    if (record.expires_at < new Date()) {
      throw new BadRequestException({
        code: 'token_expired',
        message: 'This verification link has expired — please request a new one',
      });
    }

    // Mark consumed + flip user status in a single txn so a partial
    // failure can't leave a "verified user still PENDING" state.
    await this.prisma.$transaction([
      this.prisma.verificationToken.update({
        where: { id: record.id },
        data: { consumed_at: new Date() },
      }),
      this.prisma.user.update({
        where: { id: record.user_id },
        data: { status: 'ACTIVE' },
      }),
    ]);

    this.logger.log(`verifyEmail: user=${record.user_id} consumed token=${record.id}`);

    return this.authService.loginAfterVerification(record.user_id);
  }

  /**
   * Resend a verification email for a PENDING user. Used by the
   * /verify-email page's "send a new link" button when the original
   * token has expired or been mislaid.
   *
   * Behaviour
   *   • Always returns a success-shape envelope, even when the email
     does not exist OR the account is already ACTIVE. This prevents
     account enumeration via the resend endpoint.
   *   • Marks any prior unconsumed EMAIL_VERIFY tokens for the user
     as consumed (so a leaked old link can't outlive a re-issue).
   *   • Issues a fresh single-use token, 24h TTL.
   *   • Fires the email asynchronously; failure is logged but does
     not surface to the caller.
   *
   * Rate-limiting is enforced at the express-rate-limit middleware
   * layer (see main.ts authLimiters). We additionally guard here by
   * silently no-op'ing when the user is already ACTIVE — a verified
   * user pressing resend gets no email and no row churn.
   */
  async resendVerification(
    email: string,
  ): Promise<{ status: 'verification_email_sent'; email: string }> {
    const normalised = email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email: normalised },
      select: { id: true, status: true, email: true },
    });

    if (!user) {
      // Email enumeration defence — pretend success.
      this.logger.warn(`resendVerification: no user for ${normalised}`);
      return { status: 'verification_email_sent', email: normalised };
    }

    if (user.status !== 'PENDING') {
      // ACTIVE / LOCKED / INACTIVE — silently no-op. The user can
      // sign in directly (ACTIVE) or contact support (LOCKED/INACTIVE).
      this.logger.log(
        `resendVerification: user ${normalised} status=${user.status} — no email sent`,
      );
      return { status: 'verification_email_sent', email: normalised };
    }

    // Generate the new token + consume any prior unconsumed ones in
    // a single txn so an attacker who grabbed the old link via
    // shoulder-surfing can't use it after the user clicks "resend".
    const rawToken = SignupService.generateRawToken();
    const tokenHash = SignupService.hashToken(rawToken);
    const expiresAt = new Date(
      Date.now() + SignupService.VERIFY_TOKEN_TTL_HOURS * 60 * 60 * 1000,
    );

    await this.prisma.$transaction([
      this.prisma.verificationToken.updateMany({
        where: {
          user_id: user.id,
          kind: 'EMAIL_VERIFY',
          consumed_at: null,
        },
        data: { consumed_at: new Date() },
      }),
      this.prisma.verificationToken.create({
        data: {
          user_id: user.id,
          kind: 'EMAIL_VERIFY',
          token_hash: tokenHash,
          expires_at: expiresAt,
        },
      }),
    ]);

    this.logger.log(`resendVerification: re-issued token for ${normalised}`);

    void this.sendVerificationEmail(normalised, rawToken).catch((e) => {
      this.logger.error(
        `resendVerification: email send failed for ${normalised}: ${(e as Error).message}`,
      );
    });

    return { status: 'verification_email_sent', email: normalised };
  }

  /**
   * Cheap pre-flight uniqueness + reserved-word check used by the
   * signup form to provide live feedback as the user types.
   */
  async checkSlugAvailability(slug: string): Promise<SlugAvailabilityResponse> {
    const normalised = slug.toLowerCase().trim();

    if (!SignupService.SLUG_REGEX.test(normalised)) {
      return {
        available: false,
        reason: 'bad_format',
        message: 'Use 3-40 lowercase letters, digits, or dashes',
      };
    }
    if (isReservedSlug(normalised)) {
      return {
        available: false,
        reason: 'reserved',
        message: 'That URL is reserved',
      };
    }

    const existing = await this.prisma.tenant.findUnique({
      where: { slug: normalised },
      select: { id: true },
    });
    if (existing) {
      return {
        available: false,
        reason: 'taken',
        message: 'That URL is already in use',
      };
    }

    return { available: true };
  }

  // ─── Internals ─────────────────────────────────────────────────

  private async sendVerificationEmail(email: string, rawToken: string): Promise<void> {
    const webBase = this.config.get<string>(
      'WEB_BASE_URL',
      'http://localhost:3000',
    );
    const actionUrl = `${webBase.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(rawToken)}`;

    await this.emailChannel.sendNotificationEmail(email, {
      title: 'Confirm your email',
      message:
        'You created a Secureline GRC account. Click the link below to verify your email and set up your workspace.',
      type: NotificationType.EMAIL_VERIFY,
      actionUrl,
    });
  }

  /**
   * 32 random bytes → URL-safe base64 (43 chars, no padding).
   * Equivalent entropy to a UUIDv4 × 2 — overwhelmingly collision-free.
   */
  private static generateRawToken(): string {
    return randomBytes(32)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  /** Constant-time SHA-256 hex — what we persist in `token_hash`. */
  private static hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }
}
