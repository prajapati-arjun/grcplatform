/**
 * AuthService — local email/password + JWT refresh flow (2026-04-24).
 *
 * History
 * ───────
 * This file was parked at 501-Not-Implemented for the entire B6 window
 * pending Keycloak federation. That plan shifts to post-launch: paying
 * clients start onboarding 2026-04-25 and need a real password path
 * they can rotate themselves, not an IdP sidecar that isn't built.
 *
 * Contract
 * ────────
 * - `login(dto)` — verifies bcrypt hash on `users.password_hash`,
 *   picks the user's default tenant (or the one in `dto.tenantId` if
 *   it's one they're a member of), mints an access + refresh pair
 *   with the same aud/iss claims as `DevAuthService` so the web
 *   edge middleware accepts both interchangeably during cutover.
 *
 * - `refreshTokens(dto)` — verifies the refresh token signature +
 *   type, rejects if blacklisted in Redis, looks up the user's
 *   current default membership (not the one baked into the token —
 *   permissions changes take effect on refresh), mints a fresh pair,
 *   blacklists the old refresh token to prevent replay.
 *
 * - `switchTenant(userId, dto)` — validates `userId` has a UserTenant
 *   row for `dto.tenantId`, mints new tokens scoped to that tenant,
 *   returns tokens + the target tenant (web store expects this exact
 *   envelope — see `apps/web/src/stores/auth-store.ts` switchTenant).
 *
 * - `getProfile(userId)` — real, unchanged. Powers `/auth/me`.
 *
 * - `logout(userId, refreshToken)` — real, unchanged. Redis blacklist.
 *
 * Response shape
 * ──────────────
 * Both login/refresh return the same `DevLoginResponse`-compatible
 * envelope so the web client's axios interceptor + store can ingest
 * either source without branching. The `user.tenant.*` sub-object is
 * populated from the default membership's tenant.
 *
 * Security posture (MVP — 2026-04-24)
 * ───────────────────────────────────
 * - bcrypt cost factor 12, constant-time comparison via bcrypt.compare
 * - Generic 401 on invalid credentials (no user-enumeration)
 * - JWT access token TTL 15m, refresh TTL 7d
 * - No rate limiting, no MFA, no account lockout — tracked in
 *   docs/CLIENT_ONBOARDING.md → "Known risks carried to launch"
 */

import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import Redis from 'ioredis';
import { PrismaService } from '../../database/prisma.service';
import { REDIS_CLIENT } from '../redis/redis.module';
import { LoginDto } from './dto/login.dto';
import {
  RefreshTokenDto,
  SwitchTenantDto,
} from './dto/auth-response.dto';
import { MfaService } from './mfa/mfa.service';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL = '7d';
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const MFA_CHALLENGE_TTL_SECONDS = 5 * 60;
const MFA_CHALLENGE_AUDIENCE = 'secureline-grc-mfa';

/** Response envelope the web auth-store consumes. Kept local + exported
 *  so tests can type against it without importing from the dev module. */
export interface LoginResponseEnvelope {
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    tokenType: 'Bearer';
  };
  user: {
    id: string;
    tenantId: string;
    email: string;
    firstName: string;
    lastName: string;
    fullName: string;
    avatar?: string;
    role: string;
    isActive: boolean;
    lastLoginAt?: string;
    mfaEnabled: boolean;
    departments: string[];
    permissions: string[];
    createdAt: string;
    updatedAt: string;
    tenant: {
      id: string;
      name: string;
      slug: string;
      logo?: string;
      primaryColor?: string;
      plan: 'starter' | 'professional' | 'enterprise';
      isActive: boolean;
      settings: Record<string, unknown>;
      createdAt: string;
      updatedAt: string;
    };
  };
}

export interface SwitchTenantResponseEnvelope {
  tokens: LoginResponseEnvelope['tokens'];
  tenant: LoginResponseEnvelope['user']['tenant'];
}

/**
 * Returned from `login(dto)` when the user has MFA enabled. The web
 * client trades the `mfaToken` + a TOTP/recovery code for a real
 * token pair via `POST /auth/mfa/login`.
 */
export interface MfaChallengeEnvelope {
  mfaRequired: true;
  /**
   * Short-lived (5 min) JWT carrying { sub, type: 'mfa-challenge',
   * tenantId, role }. Cannot be used as an access or refresh token.
   * The aud claim is `secureline-grc-mfa` so a leaked challenge can't
   * be replayed against the main API.
   */
  mfaToken: string;
  expiresIn: number;
}

export type LoginEnvelope = LoginResponseEnvelope | MfaChallengeEnvelope;

/** Type guard — true when the response carries the MFA challenge. */
export function isMfaChallenge(env: LoginEnvelope): env is MfaChallengeEnvelope {
  return (env as MfaChallengeEnvelope).mfaRequired === true;
}

/** Refresh token payload after JwtService.verifyAsync. */
interface RefreshTokenPayload {
  sub: string;
  email: string;
  type: 'refresh';
  iat?: number;
  exp?: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly configService: ConfigService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly mfaService: MfaService,
  ) {}

  // ──────────────────────────────────────────────────────────────
  // login — email + password → { tokens, user }
  // ──────────────────────────────────────────────────────────────

  async login(dto: LoginDto): Promise<LoginEnvelope> {
    const normalisedEmail = dto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email: normalisedEmail },
      include: {
        user_tenants: {
          include: { role: true, tenant: true },
        },
      },
    });

    // Generic 401 for "user not found" + "wrong password" + "no local
    // password" to prevent email enumeration. The logged message
    // distinguishes them for operators.
    if (!user) {
      this.logger.warn(`login: no user for ${normalisedEmail}`);
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid email or password',
      });
    }

    if (!user.password_hash) {
      this.logger.warn(
        `login: user ${normalisedEmail} has no local password (SSO-only account?)`,
      );
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid email or password',
      });
    }

    const passwordValid = await bcrypt.compare(dto.password, user.password_hash);
    if (!passwordValid) {
      this.logger.warn(`login: bad password for ${normalisedEmail}`);
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid email or password',
      });
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'account_inactive',
        message: `Account is ${user.status.toLowerCase()}. Contact your administrator.`,
      });
    }

    if (user.user_tenants.length === 0) {
      throw new ForbiddenException({
        code: 'no_tenant_membership',
        message: 'Your account has no tenant access. Contact your administrator.',
      });
    }

    // If dto.tenantId is provided, require the user to be a member of it.
    // Otherwise fall back to their default (or first) membership.
    let membership = user.user_tenants.find((ut) => ut.is_default) ?? user.user_tenants[0];
    if (dto.tenantId) {
      const match = user.user_tenants.find((ut) => ut.tenant_id === dto.tenantId);
      if (!match) {
        throw new ForbiddenException({
          code: 'tenant_access_denied',
          message: 'You do not have access to that tenant.',
        });
      }
      membership = match;
    }

    // ── MFA gate ──────────────────────────────────────────────────
    // If the user has activated MFA, we DO NOT mint full tokens here.
    // We mint a short-lived "mfa-challenge" token that only the
    // /auth/mfa/login endpoint accepts. The web client takes that
    // token, prompts for a code, and POSTs both back. Only then do
    // we issue the real access + refresh pair.
    //
    // mfa_enabled_at NOT NULL ⇒ MFA is fully set up (verified once at
    // enrollment). mfa_secret may be present without mfa_enabled_at
    // when a setup was started but never confirmed — in that case
    // login proceeds normally without MFA, since the user hasn't
    // demonstrated they can produce a code yet.
    if (user.mfa_enabled_at) {
      const mfaToken = await this.jwtService.signAsync(
        {
          sub: user.id,
          email: user.email,
          type: 'mfa-challenge',
          tenantId: membership.tenant_id,
          role: membership.role.code,
        },
        {
          expiresIn: MFA_CHALLENGE_TTL_SECONDS,
          audience: MFA_CHALLENGE_AUDIENCE,
          issuer: this.configService.getOrThrow<string>('jwt.issuer'),
        },
      );
      this.logger.log(`login: ${user.email} → MFA challenge issued`);
      return {
        mfaRequired: true,
        mfaToken,
        expiresIn: MFA_CHALLENGE_TTL_SECONDS,
      };
    }

    const tokens = await this.mintTokens({
      userId: user.id,
      email: user.email,
      tenantId: membership.tenant_id,
      role: membership.role.code,
    });

    // Best-effort last_login_at bump — a Postgres blip must not fail auth.
    const loginTime = new Date();
    try {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { last_login_at: loginTime },
      });
    } catch (err) {
      this.logger.warn(
        `login: last_login_at update failed for ${user.email}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    this.logger.log(
      `login: ${user.email} tenant=${membership.tenant_id} role=${membership.role.code}`,
    );

    return this.buildEnvelope(user, membership, tokens, loginTime);
  }

  // ──────────────────────────────────────────────────────────────
  // loginWithMfa — exchange mfaToken + code → { tokens, user }
  // ──────────────────────────────────────────────────────────────
  //
  // Called as step 2 of the 2-step MFA login. The mfaToken was issued
  // in `login()` after a successful password check; it carries the
  // resolved tenantId + role so we don't have to re-do the membership
  // lookup. We verify the challenge token, validate the code via
  // MfaService (TOTP first, recovery code fallback), then mint the
  // real access + refresh pair.

  async loginWithMfa(
    mfaToken: string,
    code: string,
  ): Promise<LoginResponseEnvelope> {
    const issuer = this.configService.getOrThrow<string>('jwt.issuer');

    let payload: {
      sub: string;
      email: string;
      type: string;
      tenantId: string;
      role: string;
    };
    try {
      payload = await this.jwtService.verifyAsync(mfaToken, {
        audience: MFA_CHALLENGE_AUDIENCE,
        issuer,
      });
    } catch (err) {
      this.logger.warn(
        `loginWithMfa: challenge verify failed — ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new UnauthorizedException({
        code: 'mfa_challenge_invalid',
        message: 'MFA challenge token is invalid or expired',
      });
    }

    if (payload.type !== 'mfa-challenge') {
      throw new UnauthorizedException({
        code: 'mfa_challenge_invalid',
        message: 'Token is not an MFA challenge',
      });
    }

    // Validate code (throws UnauthorizedException on failure;
    // MfaService also handles single-use consumption of recovery codes).
    await this.mfaService.verifyForLogin(payload.sub, code);

    // Re-load user + membership for the resolved tenant.
    //
    // SECURITY (LAUNCH_CHECKLIST A4): the audience-pinned challenge
    // token issued at step 1 carries the user's identity but no
    // liveness signal. A user whose status flips ACTIVE → INACTIVE
    // / LOCKED / PENDING between steps 1 and 2 must not complete
    // login. Re-check status === 'ACTIVE' here, before token
    // minting, mirroring the same guard `refreshTokens()` applies
    // for refresh-token rotation.
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        user_tenants: {
          where: { tenant_id: payload.tenantId },
          include: { role: true, tenant: true },
        },
      },
    });
    if (!user || user.user_tenants.length === 0) {
      throw new UnauthorizedException({
        code: 'mfa_user_invalid',
        message: 'User no longer has access to this tenant',
      });
    }

    if (user.status !== 'ACTIVE') {
      this.logger.warn(
        `loginWithMfa: blocked non-ACTIVE user ${user.email} (status=${user.status})`,
      );
      throw new UnauthorizedException({
        code: 'account_inactive',
        message: 'Account is not active',
      });
    }

    const membership = user.user_tenants[0];

    const tokens = await this.mintTokens({
      userId: user.id,
      email: user.email,
      tenantId: membership.tenant_id,
      role: membership.role.code,
    });

    const loginTime = new Date();
    try {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { last_login_at: loginTime },
      });
    } catch (err) {
      this.logger.warn(
        `loginWithMfa: last_login_at update failed for ${user.email}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    this.logger.log(
      `loginWithMfa: ${user.email} authenticated via MFA, tenant=${membership.tenant_id}`,
    );

    return this.buildEnvelope(user, membership, tokens, loginTime);
  }

  // ──────────────────────────────────────────────────────────────
  // refreshTokens — refresh JWT → { tokens, user }
  // ──────────────────────────────────────────────────────────────

  async refreshTokens(dto: RefreshTokenDto): Promise<LoginResponseEnvelope> {
    // Blacklist check first — cheap Redis GET, avoids a JWT verify
    // round-trip on known-bad tokens.
    const blacklisted = await this.redis.get(`blacklist:${dto.refreshToken}`);
    if (blacklisted) {
      throw new UnauthorizedException({
        code: 'refresh_blacklisted',
        message: 'Refresh token has been revoked',
      });
    }

    const audience = this.configService.getOrThrow<string>('jwt.audience');
    const issuer = this.configService.getOrThrow<string>('jwt.issuer');

    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        dto.refreshToken,
        { audience, issuer },
      );
    } catch (err) {
      this.logger.warn(
        `refresh: verify failed — ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new UnauthorizedException({
        code: 'refresh_invalid',
        message: 'Refresh token is invalid or expired',
      });
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException({
        code: 'refresh_invalid',
        message: 'Not a refresh token',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        user_tenants: {
          include: { role: true, tenant: true },
        },
      },
    });

    if (!user || user.status !== 'ACTIVE' || user.user_tenants.length === 0) {
      throw new UnauthorizedException({
        code: 'refresh_user_invalid',
        message: 'User no longer has access',
      });
    }

    // Re-read default membership on every refresh so permission changes
    // take effect without forcing a fresh login.
    const membership = user.user_tenants.find((ut) => ut.is_default) ?? user.user_tenants[0];

    const tokens = await this.mintTokens({
      userId: user.id,
      email: user.email,
      tenantId: membership.tenant_id,
      role: membership.role.code,
    });

    // Rotate — blacklist the old refresh token so it can't be replayed.
    // TTL matches the remaining life of the old token (max 7d).
    const remainingSeconds = this.refreshTokenRemainingSeconds(payload);
    if (remainingSeconds > 0) {
      await this.redis.setex(
        `blacklist:${dto.refreshToken}`,
        remainingSeconds,
        '1',
      );
    }

    return this.buildEnvelope(user, membership, tokens, new Date());
  }

  // ──────────────────────────────────────────────────────────────
  // switchTenant — { tokens, tenant }
  // ──────────────────────────────────────────────────────────────

  async switchTenant(
    userId: string,
    dto: SwitchTenantDto,
  ): Promise<SwitchTenantResponseEnvelope> {
    const membership = await this.prisma.userTenant.findFirst({
      where: { user_id: userId, tenant_id: dto.tenantId },
      include: { role: true, tenant: true },
    });

    if (!membership) {
      throw new ForbiddenException({
        code: 'tenant_access_denied',
        message: 'You do not have access to that tenant.',
      });
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'account_inactive',
        message: 'Account is not active',
      });
    }

    const tokens = await this.mintTokens({
      userId: user.id,
      email: user.email,
      tenantId: membership.tenant_id,
      role: membership.role.code,
    });

    const tenant = membership.tenant;
    const settings = this.coerceSettingsObject(tenant.settings);
    const plan = this.coercePlan(settings.plan);

    return {
      tokens,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        logo: tenant.logo_url ?? undefined,
        primaryColor: undefined,
        plan,
        isActive: tenant.status === 'ACTIVE',
        settings,
        createdAt: tenant.created_at.toISOString(),
        updatedAt: tenant.updated_at.toISOString(),
      },
    };
  }

  // ──────────────────────────────────────────────────────────────
  // getProfile — /auth/me (unchanged from parked revision)
  // ──────────────────────────────────────────────────────────────

  async getProfile(userId: string): Promise<unknown> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        user_tenants: {
          include: { role: true, tenant: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(`User ${userId} not found`);
    }

    if (user.user_tenants.length === 0) {
      throw new NotFoundException(`User ${userId} has no tenant memberships`);
    }

    const defaultMembership =
      user.user_tenants.find((ut) => ut.is_default) ?? user.user_tenants[0];
    const tenant = defaultMembership.tenant;
    const role = defaultMembership.role.code;
    const permissions = this.coerceStringArray(defaultMembership.role.permissions);
    const settings = this.coerceSettingsObject(tenant.settings);
    const plan = this.coercePlan(settings.plan);

    return {
      id: user.id,
      tenantId: defaultMembership.tenant_id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      fullName: `${user.first_name} ${user.last_name}`.trim(),
      avatar: user.avatar_url ?? undefined,
      role,
      isActive: user.status === 'ACTIVE',
      lastLoginAt: user.last_login_at?.toISOString(),
      // mfa_enabled_at is the source of truth — `mfa_enabled` boolean
      // is just a denormalised flag set by MfaService.verifyAndActivate.
      // Use the timestamp so a partially-completed setup (secret saved
      // but never verified) doesn't show the user as MFA-protected.
      mfaEnabled: Boolean(user.mfa_enabled_at),
      departments: [],
      permissions,
      createdAt: user.created_at.toISOString(),
      updatedAt: user.updated_at.toISOString(),
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        logo: tenant.logo_url ?? undefined,
        primaryColor: undefined,
        plan,
        isActive: tenant.status === 'ACTIVE',
        settings,
        createdAt: tenant.created_at.toISOString(),
        updatedAt: tenant.updated_at.toISOString(),
      },
    };
  }

  // ──────────────────────────────────────────────────────────────
  // logout — Redis blacklist (unchanged)
  // ──────────────────────────────────────────────────────────────

  async logout(userId: string, refreshToken: string): Promise<void> {
    const refreshExpiresIn = this.configService.get<string>(
      'jwt.refreshExpiresIn',
      REFRESH_TOKEN_TTL,
    );
    const expirySeconds = this.parseDurationToSeconds(refreshExpiresIn);
    await this.redis.setex(`blacklist:${refreshToken}`, expirySeconds, '1');
    this.logger.log(`User ${userId} logged out`);
  }

  // ──────────────────────────────────────────────────────────────
  // Private helpers
  // ──────────────────────────────────────────────────────────────

  /**
   * Issues an access + refresh token pair for a user that has just
   * completed email verification (signup). Mirrors the lower half of
   * `login()` but skips password + MFA gates: the caller is trusted
   * because they presented a single-use, server-issued verification
   * token (validated by SignupService).
   *
   * Throws ForbiddenException if the user is not ACTIVE or has no
   * tenant membership — both indicate a corrupt signup state and we
   * refuse to issue tokens silently.
   */
  async loginAfterVerification(userId: string): Promise<LoginResponseEnvelope> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        user_tenants: {
          include: { role: true, tenant: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException({
        code: 'user_not_found',
        message: 'Verified user could not be loaded',
      });
    }

    if (user.status !== 'ACTIVE') {
      this.logger.error(
        `loginAfterVerification: user ${user.id} status=${user.status} — refusing to mint tokens`,
      );
      throw new ForbiddenException({
        code: 'account_inactive',
        message: 'Account is not active',
      });
    }

    if (user.user_tenants.length === 0) {
      this.logger.error(
        `loginAfterVerification: user ${user.id} has no tenant membership — refusing to mint tokens`,
      );
      throw new ForbiddenException({
        code: 'no_tenant_membership',
        message: 'Account has no tenant access',
      });
    }

    const membership =
      user.user_tenants.find((ut) => ut.is_default) ?? user.user_tenants[0];

    const tokens = await this.mintTokens({
      userId: user.id,
      email: user.email,
      tenantId: membership.tenant_id,
      role: membership.role.code,
    });

    const loginTime = new Date();
    try {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { last_login_at: loginTime },
      });
    } catch (err) {
      this.logger.warn(
        `loginAfterVerification: last_login_at update failed for ${user.email}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    this.logger.log(
      `loginAfterVerification: ${user.email} tenant=${membership.tenant_id}`,
    );

    return this.buildEnvelope(user, membership, tokens, loginTime);
  }

  private async mintTokens(args: {
    userId: string;
    email: string;
    tenantId: string;
    role: string;
  }): Promise<LoginResponseEnvelope['tokens']> {
    const audience = this.configService.getOrThrow<string>('jwt.audience');
    const issuer = this.configService.getOrThrow<string>('jwt.issuer');

    const accessToken = await this.jwtService.signAsync(
      {
        sub: args.userId,
        email: args.email,
        type: 'access' as const,
        tenantId: args.tenantId,
        role: args.role,
      },
      { audience, issuer },
    );

    const refreshToken = await this.jwtService.signAsync(
      {
        sub: args.userId,
        email: args.email,
        type: 'refresh' as const,
      },
      { expiresIn: REFRESH_TOKEN_TTL, audience, issuer },
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      tokenType: 'Bearer',
    };
  }

  private buildEnvelope(
    user: {
      id: string;
      email: string;
      first_name: string;
      last_name: string;
      avatar_url: string | null;
      status: string;
      last_login_at?: Date | null;
      mfa_enabled_at?: Date | null;
      created_at: Date;
      updated_at: Date;
    },
    membership: {
      tenant_id: string;
      role: { code: string; permissions: unknown };
      tenant: {
        id: string;
        name: string;
        slug: string;
        logo_url: string | null;
        status: string;
        settings: unknown;
        created_at: Date;
        updated_at: Date;
      };
    },
    tokens: LoginResponseEnvelope['tokens'],
    lastLoginAt: Date,
  ): LoginResponseEnvelope {
    const tenant = membership.tenant;
    const settings = this.coerceSettingsObject(tenant.settings);
    const plan = this.coercePlan(settings.plan);
    const permissions = this.coerceStringArray(membership.role.permissions);

    return {
      tokens,
      user: {
        id: user.id,
        tenantId: membership.tenant_id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        fullName: `${user.first_name} ${user.last_name}`.trim(),
        avatar: user.avatar_url ?? undefined,
        role: membership.role.code,
        isActive: user.status === 'ACTIVE',
        lastLoginAt: lastLoginAt.toISOString(),
        mfaEnabled: Boolean(user.mfa_enabled_at),
        departments: [],
        permissions,
        createdAt: user.created_at.toISOString(),
        updatedAt: user.updated_at.toISOString(),
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          logo: tenant.logo_url ?? undefined,
          primaryColor: undefined,
          plan,
          isActive: tenant.status === 'ACTIVE',
          settings,
          createdAt: tenant.created_at.toISOString(),
          updatedAt: tenant.updated_at.toISOString(),
        },
      },
    };
  }

  private refreshTokenRemainingSeconds(payload: RefreshTokenPayload): number {
    if (!payload.exp) return REFRESH_TOKEN_TTL_SECONDS;
    const nowSeconds = Math.floor(Date.now() / 1000);
    return Math.max(0, payload.exp - nowSeconds);
  }

  private coerceStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === 'string');
  }

  private coerceSettingsObject(value: unknown): Record<string, unknown> {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }

  private coercePlan(
    value: unknown,
  ): 'starter' | 'professional' | 'enterprise' {
    if (value === 'starter' || value === 'enterprise') return value;
    return 'professional';
  }

  private parseDurationToSeconds(duration: string): number {
    const match = duration.match(/^(\d+)(s|m|h|d)$/);
    if (!match) return 900;
    const value = parseInt(match[1], 10);
    const unit = match[2];
    const multipliers: Record<string, number> = {
      s: 1,
      m: 60,
      h: 3600,
      d: 86400,
    };
    return value * (multipliers[unit] ?? 1);
  }
}
