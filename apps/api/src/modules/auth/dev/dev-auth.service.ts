import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../database/prisma.service';
import { isDevAuthGated } from './dev-auth.module';

/**
 * Seconds in 15 minutes — matches the default `jwt.expiresIn` on
 * JwtModule. Kept as a constant (rather than parsing the env string)
 * because this service only mints the short-lived access token with
 * the module's default and needs the numeric value for the response
 * body's `expiresIn` field.
 */
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL = '7d';

/**
 * Response shape the web auth-store expects. Mirrors
 * `apps/web/src/types/api.ts#LoginResponse` (which nests
 * `UserWithTenant` on `user`). We do not reuse the backend's
 * `AuthResponseDto` here because that one was built for the
 * B6-parked password login flow and carries only scalar
 * tenantId / tenantIds fields — the web store reads
 * `response.data.data.user.tenant.*` directly.
 */
export interface DevLoginResponse {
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

/**
 * DevAuthService — backs DevAuthController.
 *
 * Two layers of production lockout:
 *   1. DevAuthModule.register() skips instantiation in prod.
 *   2. onModuleInit() here throws if NODE_ENV=production, so even a
 *      misconfigured test harness cannot accidentally load it.
 */
@Injectable()
export class DevAuthService implements OnModuleInit {
  private readonly logger = new Logger(DevAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    if (isDevAuthGated()) {
      // Defense-in-depth — should be unreachable because the module
      // factory returns an empty shell when gated. If we ever get here
      // something upstream is broken; fail loud.
      throw new ForbiddenException(
        'DevAuthService must not be instantiated when dev auth is gated',
      );
    }
    if (process.env.NODE_ENV === 'production') {
      this.logger.warn(
        'DevAuthService is ACTIVE in PRODUCTION (ALLOW_DEV_AUTH_IN_PROD=true) — POST /api/v1/auth/dev/login is LIVE',
      );
    } else {
      this.logger.warn(
        'DevAuthService is active — POST /api/v1/auth/dev/login is LIVE (dev-only)',
      );
    }
  }

  async loginByEmail(email: string): Promise<DevLoginResponse> {
    if (isDevAuthGated()) {
      throw new ForbiddenException(
        'Dev login disabled (production without ALLOW_DEV_AUTH_IN_PROD)',
      );
    }

    const normalisedEmail = email.trim().toLowerCase();

    // Pull the user + their tenant memberships + role in one round-trip.
    // We also pull the full Tenant record on the default membership so
    // we can populate the nested `user.tenant` the web store reads.
    const user = await this.prisma.user.findUnique({
      where: { email: normalisedEmail },
      include: {
        user_tenants: {
          include: {
            role: true,
            tenant: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(`No user found for email ${normalisedEmail}`);
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException(`User ${normalisedEmail} is not active`);
    }

    if (user.user_tenants.length === 0) {
      throw new ForbiddenException(
        `User ${normalisedEmail} has no tenant memberships`,
      );
    }

    const defaultMembership =
      user.user_tenants.find((ut) => ut.is_default) ?? user.user_tenants[0];

    const activeTenantId = defaultMembership.tenant_id;
    const role = defaultMembership.role.code;

    // Role.permissions is a Prisma `Json` column — treat defensively.
    // It's seeded as a string[] but could in theory be anything.
    const permissions = this.coerceStringArray(
      defaultMembership.role.permissions,
    );

    // Tenant.settings is a Prisma `Json` column; surface it as an
    // object (may be empty) and pull `plan` out of it if present.
    const settings = this.coerceSettingsObject(
      defaultMembership.tenant.settings,
    );
    const plan = this.coercePlan(settings.plan);

    // Mint tokens. `type` in the payload distinguishes access vs
    // refresh for JwtStrategy's `validate()` check.
    const accessPayload = {
      sub: user.id,
      email: user.email,
      type: 'access' as const,
      tenantId: activeTenantId,
      role,
    };
    const refreshPayload = {
      sub: user.id,
      email: user.email,
      type: 'refresh' as const,
    };

    // F3 contract: the web edge middleware enforces `iss` + `aud`
    // claims on every access token. Without matching both, the user
    // gets redirected to /login on the first protected navigation.
    // Pulling from config (not hardcoding) so the deployment-time
    // override in `.env` flows through cleanly.
    const audience = this.configService.getOrThrow<string>('jwt.audience');
    const issuer = this.configService.getOrThrow<string>('jwt.issuer');

    const accessToken = await this.jwtService.signAsync(accessPayload, {
      audience,
      issuer,
    });
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      expiresIn: REFRESH_TOKEN_TTL,
      audience,
      issuer,
    });

    // Update last_login_at best-effort — missing column or DB blip
    // must not fail the login.
    const loginTime = new Date();
    try {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { last_login_at: loginTime },
      });
    } catch (err) {
      this.logger.warn(
        `Failed to update last_login_at for ${user.email}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    this.logger.log(
      `Dev login: ${user.email} (tenant=${activeTenantId}, role=${role})`,
    );

    const tenant = defaultMembership.tenant;
    return {
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        tokenType: 'Bearer',
      },
      user: {
        id: user.id,
        tenantId: activeTenantId,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        fullName: `${user.first_name} ${user.last_name}`.trim(),
        avatar: user.avatar_url ?? undefined,
        role,
        isActive: user.status === 'ACTIVE',
        lastLoginAt: loginTime.toISOString(),
        mfaEnabled: false,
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

  // ──────────────────────────────────────────────────────────────
  // Private helpers — defensive JSON-column coercion
  // ──────────────────────────────────────────────────────────────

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
}
