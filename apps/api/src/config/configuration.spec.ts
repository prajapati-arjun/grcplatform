/**
 * Unit tests — configuration.ts secret safety (B3 regression).
 *
 * These tests lock in that the API's configuration factory:
 *
 *   - Fails fast if JWT_SECRET, JWT_REFRESH_SECRET, or SESSION_SECRET
 *     is missing, shorter than 32 characters, or matches a known
 *     placeholder string. This is the belt to Joi's braces: even if a
 *     future caller bootstraps config without the Joi validation
 *     schema wired up, the fallback path can no longer yield a
 *     known-weak literal.
 *
 *   - Never yields one of the literals that used to be hardcoded as a
 *     `??` fallback (`change-me-in-production`,
 *     `change-refresh-me-in-production`,
 *     `change-session-secret-in-production`). A secret like that
 *     reaching a running environment would let anyone forge valid
 *     tokens for the platform.
 *
 * Before the B3 fix these tests fail because the three fallbacks are
 * still in place — requesting config without the env vars set returns
 * the placeholder literal instead of throwing.
 */

import configuration from './configuration';

const VALID_SECRET = 'A'.repeat(48); // 48 chars of A — passes length + placeholder checks
const OTHER_VALID_SECRET = 'B'.repeat(48);
const THIRD_VALID_SECRET = 'C'.repeat(48);

function withEnv<T>(patch: NodeJS.ProcessEnv, fn: () => T): T {
  const original = { ...process.env };
  Object.assign(process.env, patch);
  // Actively unset any keys whose patch value is undefined.
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      delete process.env[key];
    }
  }
  try {
    return fn();
  } finally {
    // Fully restore — including removing keys the test added.
    for (const key of Object.keys(patch)) {
      delete process.env[key];
    }
    Object.assign(process.env, original);
  }
}

describe('configuration() — secret fail-fast (B3)', () => {
  it('returns the configured JWT secrets when all three are set to strong values', () => {
    const cfg = withEnv(
      {
        JWT_SECRET: VALID_SECRET,
        JWT_REFRESH_SECRET: OTHER_VALID_SECRET,
        SESSION_SECRET: THIRD_VALID_SECRET,
      },
      () => configuration(),
    );

    expect(cfg.jwt.secret).toBe(VALID_SECRET);
    expect(cfg.jwt.refreshSecret).toBe(OTHER_VALID_SECRET);
    expect(cfg.security.sessionSecret).toBe(THIRD_VALID_SECRET);
  });

  describe('JWT_SECRET', () => {
    it('throws when missing', () => {
      expect(() =>
        withEnv(
          {
            JWT_SECRET: undefined,
            JWT_REFRESH_SECRET: OTHER_VALID_SECRET,
            SESSION_SECRET: THIRD_VALID_SECRET,
          },
          () => configuration(),
        ),
      ).toThrow(/JWT_SECRET/);
    });

    it('throws when shorter than 32 characters', () => {
      expect(() =>
        withEnv(
          {
            JWT_SECRET: 'too-short',
            JWT_REFRESH_SECRET: OTHER_VALID_SECRET,
            SESSION_SECRET: THIRD_VALID_SECRET,
          },
          () => configuration(),
        ),
      ).toThrow(/JWT_SECRET.*32/);
    });

    it('throws when set to the old hardcoded placeholder', () => {
      expect(() =>
        withEnv(
          {
            JWT_SECRET: 'change-me-in-production',
            JWT_REFRESH_SECRET: OTHER_VALID_SECRET,
            SESSION_SECRET: THIRD_VALID_SECRET,
          },
          () => configuration(),
        ),
      ).toThrow(/placeholder/);
    });
  });

  describe('JWT_REFRESH_SECRET', () => {
    it('throws when missing', () => {
      expect(() =>
        withEnv(
          {
            JWT_SECRET: VALID_SECRET,
            JWT_REFRESH_SECRET: undefined,
            SESSION_SECRET: THIRD_VALID_SECRET,
          },
          () => configuration(),
        ),
      ).toThrow(/JWT_REFRESH_SECRET/);
    });

    it('throws when set to the old hardcoded placeholder', () => {
      expect(() =>
        withEnv(
          {
            JWT_SECRET: VALID_SECRET,
            JWT_REFRESH_SECRET: 'change-refresh-me-in-production',
            SESSION_SECRET: THIRD_VALID_SECRET,
          },
          () => configuration(),
        ),
      ).toThrow(/placeholder/);
    });
  });

  describe('SESSION_SECRET', () => {
    it('throws when missing', () => {
      expect(() =>
        withEnv(
          {
            JWT_SECRET: VALID_SECRET,
            JWT_REFRESH_SECRET: OTHER_VALID_SECRET,
            SESSION_SECRET: undefined,
          },
          () => configuration(),
        ),
      ).toThrow(/SESSION_SECRET/);
    });

    it('throws when set to the old hardcoded placeholder', () => {
      expect(() =>
        withEnv(
          {
            JWT_SECRET: VALID_SECRET,
            JWT_REFRESH_SECRET: OTHER_VALID_SECRET,
            SESSION_SECRET: 'change-session-secret-in-production',
          },
          () => configuration(),
        ),
      ).toThrow(/placeholder/);
    });
  });

  describe('no literal hardcoded fallbacks', () => {
    it.each([
      ['change-me-in-production'],
      ['change-refresh-me-in-production'],
      ['change-session-secret-in-production'],
      ['changeme'],
      ['secret'],
      ['password'],
    ])('rejects %p for every required secret', (placeholder) => {
      // JWT_SECRET
      expect(() =>
        withEnv(
          {
            JWT_SECRET: placeholder,
            JWT_REFRESH_SECRET: OTHER_VALID_SECRET,
            SESSION_SECRET: THIRD_VALID_SECRET,
          },
          () => configuration(),
        ),
      ).toThrow();

      // JWT_REFRESH_SECRET
      expect(() =>
        withEnv(
          {
            JWT_SECRET: VALID_SECRET,
            JWT_REFRESH_SECRET: placeholder,
            SESSION_SECRET: THIRD_VALID_SECRET,
          },
          () => configuration(),
        ),
      ).toThrow();

      // SESSION_SECRET
      expect(() =>
        withEnv(
          {
            JWT_SECRET: VALID_SECRET,
            JWT_REFRESH_SECRET: OTHER_VALID_SECRET,
            SESSION_SECRET: placeholder,
          },
          () => configuration(),
        ),
      ).toThrow();
    });
  });
});
