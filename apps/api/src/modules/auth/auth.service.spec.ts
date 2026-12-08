/**
 * Unit tests — AuthService (post-B6 launch, 2026-04-24).
 *
 * The B6 "parked until Keycloak" contract was replaced on 2026-04-24
 * with a real bcrypt + JWT email/password flow so that paying clients
 * can log in on launch day. The earlier spec asserted that every
 * method throws `NotImplementedException` — those assertions are no
 * longer true and the spec has been rewritten to lock in the new
 * contract at a surface level.
 *
 * Deeper behavior coverage (happy path, invalid password, locked
 * account, refresh rotation) lives as integration tests against a
 * real Prisma + Redis pair — see `test/integration/auth.e2e-spec.ts`.
 * Keeping this file intentionally narrow so the fast unit lane
 * doesn't need to spin up the full DI graph.
 */

import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

describe('AuthService — launch contract', () => {
  it('exports the class so it can be constructed by the Nest DI container', () => {
    expect(typeof AuthService).toBe('function');
    expect(AuthService.name).toBe('AuthService');
  });

  it('declares login / refreshTokens / switchTenant / getProfile / logout on the prototype', () => {
    const proto = AuthService.prototype as unknown as Record<string, unknown>;
    expect(typeof proto.login).toBe('function');
    expect(typeof proto.refreshTokens).toBe('function');
    expect(typeof proto.switchTenant).toBe('function');
    expect(typeof proto.getProfile).toBe('function');
    expect(typeof proto.logout).toBe('function');
  });
});

// ─────────────────────────────────────────────────────────────────
// loginWithMfa — non-ACTIVE user guard (LAUNCH_CHECKLIST A4)
// ─────────────────────────────────────────────────────────────────
//
// The audience-pinned MFA challenge token issued at step 1 carries
// the user's identity but does NOT carry liveness — a user whose
// status flips ACTIVE → INACTIVE/LOCKED between challenge issuance
// and code submission must not be able to complete login. This is
// the same guard applied by `login()` (password path) and
// `refreshTokens()`. The error class is `UnauthorizedException` to
// match `refreshTokens()` — frontend distinguishes 401 (re-auth)
// from 403 (permissions).

describe('AuthService.loginWithMfa — non-ACTIVE user guard', () => {
  type LoginResponseEnvelope = Awaited<
    ReturnType<AuthService['loginWithMfa']>
  >;

  function buildService(opts: {
    userStatus: 'ACTIVE' | 'INACTIVE' | 'PENDING' | 'LOCKED';
  }) {
    const tenant = {
      id: 'tenant-1',
      name: 'Acme',
      slug: 'acme',
      logo_url: null,
      status: 'ACTIVE',
      settings: {},
      created_at: new Date('2026-01-01T00:00:00Z'),
      updated_at: new Date('2026-01-01T00:00:00Z'),
    };
    const role = { code: 'admin', permissions: [] };
    const user = {
      id: 'user-1',
      email: 'alice@example.com',
      first_name: 'Alice',
      last_name: 'Liddell',
      avatar_url: null,
      status: opts.userStatus,
      last_login_at: null as Date | null,
      mfa_enabled_at: new Date('2026-04-01T00:00:00Z'),
      created_at: new Date('2026-01-01T00:00:00Z'),
      updated_at: new Date('2026-01-01T00:00:00Z'),
      user_tenants: [
        {
          tenant_id: tenant.id,
          role,
          tenant,
        },
      ],
    };

    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(user),
        update: jest.fn().mockResolvedValue(user),
      },
    };

    const configService = {
      getOrThrow: jest.fn((key: string) => {
        if (key === 'jwt.issuer') return 'secureline-grc';
        if (key === 'jwt.audience') return 'secureline-grc-api';
        return 'unknown';
      }),
      get: jest.fn(),
    };

    const jwtService = {
      verifyAsync: jest.fn().mockResolvedValue({
        sub: user.id,
        email: user.email,
        type: 'mfa-challenge',
        tenantId: tenant.id,
        role: role.code,
      }),
      signAsync: jest.fn(async () => 'signed-token'),
    };

    const mfaService = {
      verifyForLogin: jest.fn().mockResolvedValue(undefined),
    };

    const redis = {
      get: jest.fn(),
      setex: jest.fn(),
    };

    const service = new AuthService(
      configService as never,
      redis as never,
      prisma as never,
      jwtService as never,
      mfaService as never,
    );

    return { service, prisma, jwtService, mfaService };
  }

  it('mints tokens when status === ACTIVE (happy path)', async () => {
    const { service, mfaService } = buildService({ userStatus: 'ACTIVE' });
    const result = (await service.loginWithMfa(
      'mfa-token',
      '123456',
    )) as LoginResponseEnvelope;
    expect(mfaService.verifyForLogin).toHaveBeenCalledWith('user-1', '123456');
    expect(result.tokens.accessToken).toBe('signed-token');
    expect(result.user.isActive).toBe(true);
  });

  it('throws UnauthorizedException when status === INACTIVE', async () => {
    const { service } = buildService({ userStatus: 'INACTIVE' });
    await expect(
      service.loginWithMfa('mfa-token', '123456'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws UnauthorizedException when status === LOCKED', async () => {
    const { service } = buildService({ userStatus: 'LOCKED' });
    await expect(
      service.loginWithMfa('mfa-token', '123456'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws UnauthorizedException when status === PENDING', async () => {
    const { service } = buildService({ userStatus: 'PENDING' });
    await expect(
      service.loginWithMfa('mfa-token', '123456'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('does not mint tokens when the user is non-ACTIVE', async () => {
    const { service, jwtService } = buildService({ userStatus: 'LOCKED' });
    await expect(
      service.loginWithMfa('mfa-token', '123456'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    // signAsync was used once for verifyAsync prep — make sure no
    // access/refresh tokens were minted (those require signAsync calls
    // beyond the challenge verify path).
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });
});
