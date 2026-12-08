/**
 * Unit tests — demo auth flag-gate (F2 regression).
 *
 * Before F2, `apps/web/src/lib/auth-config.ts`:
 *
 *   - resolved hardcoded JWT fallbacks at module-load time, so the
 *     literals `'secureline-grc-jwt-secret-2026-change-in-production'`
 *     and `'secureline-grc-refresh-secret-2026-change-in-production'`
 *     were baked into every production artifact;
 *   - exported three demo users with plaintext passwords
 *     (`Admin@2026`, `Compliance@2026`, `Auditor@2026`) that would log
 *     in successfully in any environment that happened to import the
 *     module;
 *   - had no kill-switch — the `/api/v1/auth/login`, `/refresh`, and
 *     `/me` routes served real tokens in every deployment.
 *
 * These tests lock in:
 *   1. The module loads without reading any JWT secret — so missing /
 *      placeholder secrets in production do NOT hard-fail the web app.
 *   2. Every exported auth function hard-errors unless
 *      `NEXT_PUBLIC_DEMO_MODE === 'true'`.
 *   3. When demo mode IS on, the secrets still have to be strong
 *      (same rules as `edge-jwt.ts` — F1) or the function throws.
 *   4. When demo mode is on with strong secrets, the full sign →
 *      verify round-trip works for both access and refresh tokens.
 *
 * Before the fix these tests fail because:
 *   - the module resolves `JWT_SECRET` at top-level (falling back to
 *     the hardcoded placeholder) — so `assertDemoMode()` does not
 *     exist and `findUserByEmail` returns a user regardless of the
 *     flag.
 */

import {
  MIN_EDGE_JWT_SECRET_LENGTH,
  PLACEHOLDER_SECRETS,
} from './edge-jwt';

// ── jose mock ──────────────────────────────────────────────
//
// `jose@6` ships ESM-only (its `exports` map has no `require`
// condition), so requiring it from CommonJS jest blows up with a
// parse error. F2 is about the demo-mode flag-gate and the strong-
// secret checks in `auth-config.ts` — the JWT crypto itself is
// already covered by F1's `edge-jwt.spec.ts`. So we swap jose for a
// deterministic stand-in here: sign returns a stable "signature" that
// embeds the payload + a per-key tag, verify reverses it and checks
// the key matches. That gives us enough fidelity to assert the
// happy-path round-trip without pulling in the real library.

jest.mock('jose', () => {
  // Serializer that survives JSON.stringify of a Uint8Array key.
  const keyTag = (key: Uint8Array): string =>
    Array.from(key)
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

  class SignJWT {
    private readonly payload: Record<string, unknown>;
    private header: Record<string, unknown> = {};
    private issuedAt = 0;
    private expiresAt: string | number = 0;
    private issuer = '';
    private audience = '';
    constructor(payload: Record<string, unknown>) {
      this.payload = { ...payload };
    }
    setProtectedHeader(h: Record<string, unknown>) {
      this.header = h;
      return this;
    }
    setIssuedAt(t: number) {
      this.issuedAt = t;
      return this;
    }
    setExpirationTime(t: string | number) {
      this.expiresAt = t;
      return this;
    }
    setIssuer(i: string) {
      this.issuer = i;
      return this;
    }
    setAudience(a: string) {
      this.audience = a;
      return this;
    }
    async sign(key: Uint8Array): Promise<string> {
      const body = {
        ...this.payload,
        iat: this.issuedAt,
        exp: this.expiresAt,
        iss: this.issuer,
        aud: this.audience,
      };
      return `mock.${Buffer.from(JSON.stringify(body)).toString('base64url')}.${keyTag(key)}`;
    }
  }

  async function jwtVerify(
    token: string,
    key: Uint8Array,
    opts: { issuer?: string; audience?: string } = {},
  ) {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'mock') {
      throw new Error('invalid mock token');
    }
    if (parts[2] !== keyTag(key)) {
      throw new Error('signature mismatch');
    }
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    );
    if (opts.issuer && payload.iss !== opts.issuer) {
      throw new Error('issuer mismatch');
    }
    if (opts.audience && payload.aud !== opts.audience) {
      throw new Error('audience mismatch');
    }
    return { payload, protectedHeader: { alg: 'HS256' } };
  }

  return { SignJWT, jwtVerify };
});

const STRONG_SECRET = 'Z'.repeat(48);
const STRONG_REFRESH = 'Y'.repeat(48);
const AUDIENCE = 'secureline-grc-web';

// Subject shape used by generateTokens() — F3 replaced the old
// `userId: string` signature with the full subject so aud + role +
// tid + permissions land in the JWT payload.
const SUBJECT = {
  id: 'usr-001',
  tenantId: 'tenant-001',
  role: 'super_admin',
  permissions: ['dashboard:view'] as readonly string[],
};

type AuthConfigModule = typeof import('./auth-config');

const TRACKED_ENV_KEYS = [
  'NEXT_PUBLIC_DEMO_MODE',
  'JWT_SECRET',
  'JWT_REFRESH_SECRET',
  'JWT_AUDIENCE',
] as const;

async function withEnv<T>(
  patch: Partial<Record<(typeof TRACKED_ENV_KEYS)[number], string | undefined>>,
  fn: (mod: AuthConfigModule) => T | Promise<T>,
): Promise<T> {
  const prev: Record<string, string | undefined> = {};
  for (const k of TRACKED_ENV_KEYS) {
    prev[k] = process.env[k];
    if (k in patch) {
      const v = patch[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    } else {
      delete process.env[k];
    }
  }
  let mod!: AuthConfigModule;
  try {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('./auth-config');
    });
    return await fn(mod);
  } finally {
    for (const k of TRACKED_ENV_KEYS) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

describe('auth-config — F2: demo-mode flag-gate', () => {
  describe('module loading', () => {
    it('imports cleanly with no env vars set (production-safe)', async () => {
      // Loading the module in production (demo mode off, no secrets)
      // must NOT read any JWT secret — otherwise it would hard-fail
      // the web app's boot even though production never calls these
      // functions.
      await expect(
        withEnv({}, (mod) => {
          expect(typeof mod.isDemoMode).toBe('function');
          expect(typeof mod.assertDemoMode).toBe('function');
        }),
      ).resolves.not.toThrow();
    });

    it('imports cleanly in demo mode without secrets set', async () => {
      // Module load must be inert even in demo mode — secrets are
      // resolved lazily when a function is actually invoked.
      await expect(
        withEnv({ NEXT_PUBLIC_DEMO_MODE: 'true' }, (mod) => {
          expect(mod.isDemoMode()).toBe(true);
        }),
      ).resolves.not.toThrow();
    });
  });

  describe('isDemoMode()', () => {
    it('returns false when NEXT_PUBLIC_DEMO_MODE is unset', async () => {
      await withEnv({}, (mod) => {
        expect(mod.isDemoMode()).toBe(false);
      });
    });

    it('returns false when NEXT_PUBLIC_DEMO_MODE is "false"', async () => {
      await withEnv({ NEXT_PUBLIC_DEMO_MODE: 'false' }, (mod) => {
        expect(mod.isDemoMode()).toBe(false);
      });
    });

    it('returns false for any non-exact-"true" value', async () => {
      for (const v of ['1', 'TRUE', 'yes', 'on', ' true ']) {
        await withEnv({ NEXT_PUBLIC_DEMO_MODE: v }, (mod) => {
          expect(mod.isDemoMode()).toBe(false);
        });
      }
    });

    it('returns true only for the exact literal "true"', async () => {
      await withEnv({ NEXT_PUBLIC_DEMO_MODE: 'true' }, (mod) => {
        expect(mod.isDemoMode()).toBe(true);
      });
    });
  });

  describe('gating: functions must fail when demo mode is off', () => {
    it('findUserByEmail throws', async () => {
      await withEnv({}, (mod) => {
        expect(() => mod.findUserByEmail('admin@secureline.in')).toThrow(
          /demo auth is disabled/i,
        );
      });
    });

    it('findUserById throws', async () => {
      await withEnv({}, (mod) => {
        expect(() => mod.findUserById('usr-001')).toThrow(
          /demo auth is disabled/i,
        );
      });
    });

    it('validatePassword throws', async () => {
      await withEnv({}, (mod) => {
        // Build a fake DemoUser shape — we never get past the gate.
        const fake = { passwordHash: 'x' } as unknown as Parameters<
          typeof mod.validatePassword
        >[0];
        expect(() => mod.validatePassword(fake, 'x')).toThrow(
          /demo auth is disabled/i,
        );
      });
    });

    it('generateTokens rejects', async () => {
      await withEnv({}, async (mod) => {
        await expect(mod.generateTokens(SUBJECT)).rejects.toThrow(
          /demo auth is disabled/i,
        );
      });
    });

    it('verifyAccessToken rejects', async () => {
      await withEnv({}, async (mod) => {
        await expect(mod.verifyAccessToken('anything')).rejects.toThrow(
          /demo auth is disabled/i,
        );
      });
    });

    it('verifyRefreshToken rejects', async () => {
      await withEnv({}, async (mod) => {
        await expect(mod.verifyRefreshToken('anything')).rejects.toThrow(
          /demo auth is disabled/i,
        );
      });
    });
  });

  describe('gating: even in demo mode, secrets must be strong', () => {
    it('generateTokens throws when JWT_SECRET is missing', async () => {
      await withEnv(
        { NEXT_PUBLIC_DEMO_MODE: 'true', JWT_REFRESH_SECRET: STRONG_REFRESH },
        async (mod) => {
          await expect(mod.generateTokens(SUBJECT)).rejects.toThrow(
            /JWT_SECRET is not set/,
          );
        },
      );
    });

    it('generateTokens throws when JWT_SECRET is too short', async () => {
      await withEnv(
        {
          NEXT_PUBLIC_DEMO_MODE: 'true',
          JWT_SECRET: 'a'.repeat(MIN_EDGE_JWT_SECRET_LENGTH - 1),
          JWT_REFRESH_SECRET: STRONG_REFRESH,
        },
        async (mod) => {
          await expect(mod.generateTokens(SUBJECT)).rejects.toThrow(
            /minimum is 32/,
          );
        },
      );
    });

    it('generateTokens throws when JWT_SECRET is a known placeholder', async () => {
      await withEnv(
        {
          NEXT_PUBLIC_DEMO_MODE: 'true',
          JWT_SECRET: 'secureline-grc-jwt-secret-2026-change-in-production',
          JWT_REFRESH_SECRET: STRONG_REFRESH,
        },
        async (mod) => {
          await expect(mod.generateTokens(SUBJECT)).rejects.toThrow(
            /placeholder/,
          );
        },
      );
    });

    it('generateTokens throws when JWT_REFRESH_SECRET is missing', async () => {
      await withEnv(
        { NEXT_PUBLIC_DEMO_MODE: 'true', JWT_SECRET: STRONG_SECRET },
        async (mod) => {
          await expect(mod.generateTokens(SUBJECT)).rejects.toThrow(
            /JWT_REFRESH_SECRET is not set/,
          );
        },
      );
    });

    it('generateTokens throws when JWT_REFRESH_SECRET is a known placeholder', async () => {
      for (const placeholder of PLACEHOLDER_SECRETS) {
        await withEnv(
          {
            NEXT_PUBLIC_DEMO_MODE: 'true',
            JWT_SECRET: STRONG_SECRET,
            JWT_REFRESH_SECRET: placeholder,
            JWT_AUDIENCE: AUDIENCE,
          },
          async (mod) => {
            await expect(mod.generateTokens(SUBJECT)).rejects.toThrow();
          },
        );
      }
    });

    it('generateTokens throws when JWT_AUDIENCE is missing (F3)', async () => {
      await withEnv(
        {
          NEXT_PUBLIC_DEMO_MODE: 'true',
          JWT_SECRET: STRONG_SECRET,
          JWT_REFRESH_SECRET: STRONG_REFRESH,
        },
        async (mod) => {
          await expect(mod.generateTokens(SUBJECT)).rejects.toThrow(
            /JWT_AUDIENCE is not set/,
          );
        },
      );
    });
  });

  describe('happy path: demo mode on, strong secrets', () => {
    it('findUserByEmail returns the seeded admin user', async () => {
      await withEnv(
        {
          NEXT_PUBLIC_DEMO_MODE: 'true',
          JWT_SECRET: STRONG_SECRET,
          JWT_REFRESH_SECRET: STRONG_REFRESH,
          JWT_AUDIENCE: AUDIENCE,
        },
        (mod) => {
          const found = mod.findUserByEmail('admin@secureline.in');
          expect(found).toBeDefined();
          expect(found?.user.id).toBe('usr-001');
          expect(found?.user.email).toBe('admin@secureline.in');
        },
      );
    });

    it('validatePassword accepts the correct password and rejects wrong', async () => {
      await withEnv(
        {
          NEXT_PUBLIC_DEMO_MODE: 'true',
          JWT_SECRET: STRONG_SECRET,
          JWT_REFRESH_SECRET: STRONG_REFRESH,
          JWT_AUDIENCE: AUDIENCE,
        },
        (mod) => {
          const user = mod.findUserByEmail('admin@secureline.in');
          expect(user).toBeDefined();
          expect(mod.validatePassword(user!, 'Admin@2026')).toBe(true);
          expect(mod.validatePassword(user!, 'wrong')).toBe(false);
        },
      );
    });

    it('sign → verify round-trip works for access tokens', async () => {
      await withEnv(
        {
          NEXT_PUBLIC_DEMO_MODE: 'true',
          JWT_SECRET: STRONG_SECRET,
          JWT_REFRESH_SECRET: STRONG_REFRESH,
          JWT_AUDIENCE: AUDIENCE,
        },
        async (mod) => {
          const tokens = await mod.generateTokens(SUBJECT);
          const payload = await mod.verifyAccessToken(tokens.accessToken);
          expect(payload?.sub).toBe('usr-001');
          expect(payload?.type).toBe('access');
        },
      );
    });

    it('sign → verify round-trip works for refresh tokens', async () => {
      await withEnv(
        {
          NEXT_PUBLIC_DEMO_MODE: 'true',
          JWT_SECRET: STRONG_SECRET,
          JWT_REFRESH_SECRET: STRONG_REFRESH,
          JWT_AUDIENCE: AUDIENCE,
        },
        async (mod) => {
          const tokens = await mod.generateTokens(SUBJECT);
          const payload = await mod.verifyRefreshToken(tokens.refreshToken);
          expect(payload?.sub).toBe('usr-001');
          expect(payload?.type).toBe('refresh');
        },
      );
    });

    it('verifyAccessToken rejects a refresh token (type mismatch)', async () => {
      await withEnv(
        {
          NEXT_PUBLIC_DEMO_MODE: 'true',
          JWT_SECRET: STRONG_SECRET,
          JWT_REFRESH_SECRET: STRONG_REFRESH,
          JWT_AUDIENCE: AUDIENCE,
        },
        async (mod) => {
          const tokens = await mod.generateTokens(SUBJECT);
          const result = await mod.verifyAccessToken(tokens.refreshToken);
          expect(result).toBeNull();
        },
      );
    });
  });
});
