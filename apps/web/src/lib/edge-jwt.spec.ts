/**
 * Unit tests — edge-jwt secret resolution (F1 regression).
 *
 * Before F1, `apps/web/src/middleware.ts` did:
 *
 *   const JWT_SECRET = new TextEncoder().encode(
 *     process.env.JWT_SECRET ??
 *       'secureline-grc-jwt-secret-2026-change-in-production'
 *   );
 *
 * Because Next.js bundles edge middleware at build time, that literal
 * was baked into every production artifact. Anyone with read access to
 * the shipped bundle could forge valid session tokens for the platform.
 *
 * These tests lock in:
 *   1. The resolver throws at module-import time when JWT_SECRET is
 *      missing, too short, or equal to the old hardcoded placeholder
 *      (or any other blocklisted value).
 *   2. The resolver returns the configured value verbatim when it is
 *      strong enough.
 *   3. The underlying validation rules mirror the API's (B3) so the
 *      two apps fail consistently on bad config.
 *
 * Before the fix, these tests fail because the edge middleware has no
 * resolver module — the fallback is inline in `middleware.ts`.
 */

import {
  MIN_EDGE_JWT_SECRET_LENGTH,
  PLACEHOLDER_SECRETS,
  resolveEdgeJwtAudience,
  resolveEdgeJwtSecret,
} from './edge-jwt';

const STRONG_SECRET = 'Z'.repeat(48);

describe('resolveEdgeJwtSecret() — F1', () => {
  it('returns the configured JWT_SECRET when strong', () => {
    expect(resolveEdgeJwtSecret({ JWT_SECRET: STRONG_SECRET })).toBe(
      STRONG_SECRET,
    );
  });

  it('throws when JWT_SECRET is missing', () => {
    expect(() => resolveEdgeJwtSecret({ JWT_SECRET: undefined })).toThrow(
      /JWT_SECRET is not set/,
    );
  });

  it('throws when JWT_SECRET is an empty string', () => {
    expect(() => resolveEdgeJwtSecret({ JWT_SECRET: '' })).toThrow(
      /JWT_SECRET is not set/,
    );
  });

  it('throws when JWT_SECRET is only whitespace', () => {
    expect(() => resolveEdgeJwtSecret({ JWT_SECRET: '   ' })).toThrow(
      /JWT_SECRET is not set/,
    );
  });

  it('throws when JWT_SECRET is shorter than the minimum length', () => {
    expect(() =>
      resolveEdgeJwtSecret({ JWT_SECRET: 'a'.repeat(MIN_EDGE_JWT_SECRET_LENGTH - 1) }),
    ).toThrow(/minimum is 32/);
  });

  it('throws when JWT_SECRET equals the old hardcoded edge-middleware literal', () => {
    expect(() =>
      resolveEdgeJwtSecret({
        JWT_SECRET: 'secureline-grc-jwt-secret-2026-change-in-production',
      }),
    ).toThrow(/placeholder/);
  });

  it('rejects every value in PLACEHOLDER_SECRETS', () => {
    for (const placeholder of PLACEHOLDER_SECRETS) {
      expect(() =>
        resolveEdgeJwtSecret({ JWT_SECRET: placeholder }),
      ).toThrow();
    }
  });

  it('blocklist includes the exact literal that was hardcoded before F1', () => {
    expect(
      PLACEHOLDER_SECRETS.has(
        'secureline-grc-jwt-secret-2026-change-in-production',
      ),
    ).toBe(true);
  });

  it('blocklist stays in sync with the API-side placeholders (B3)', () => {
    // A regression here means someone added a placeholder to the API's
    // `PLACEHOLDER_SECRETS` without mirroring it here — the apps would
    // then disagree on what counts as a safe secret.
    const expectedApiPlaceholders = [
      'change-me-in-production',
      'change-refresh-me-in-production',
      'change-session-secret-in-production',
      'your-super-secret-jwt-key-minimum-32-chars',
      'your-super-secret-refresh-key-minimum-32-chars',
      'your-session-secret-minimum-32-characters',
      'replace-me-with-openssl-rand-base64-48-output',
    ];
    for (const placeholder of expectedApiPlaceholders) {
      expect(PLACEHOLDER_SECRETS.has(placeholder)).toBe(true);
    }
  });
});

describe('resolveEdgeJwtAudience() — F3', () => {
  // F3 adds audience verification to the edge middleware. Unlike the
  // secret, the audience is NOT sensitive — it is an identifier that
  // scopes tokens to a specific consumer (e.g. "secureline-grc-web"
  // vs "secureline-grc-mobile"). The resolver only enforces
  // "present and non-empty" — fail-closed, same shape as
  // `resolveEdgeJwtSecret`.

  it('returns the configured JWT_AUDIENCE verbatim', () => {
    expect(
      resolveEdgeJwtAudience({ JWT_AUDIENCE: 'secureline-grc-web' }),
    ).toBe('secureline-grc-web');
  });

  it('throws when JWT_AUDIENCE is missing', () => {
    expect(() =>
      resolveEdgeJwtAudience({ JWT_AUDIENCE: undefined }),
    ).toThrow(/JWT_AUDIENCE is not set/);
  });

  it('throws when JWT_AUDIENCE is an empty string', () => {
    expect(() => resolveEdgeJwtAudience({ JWT_AUDIENCE: '' })).toThrow(
      /JWT_AUDIENCE is not set/,
    );
  });

  it('throws when JWT_AUDIENCE is whitespace only', () => {
    expect(() => resolveEdgeJwtAudience({ JWT_AUDIENCE: '   ' })).toThrow(
      /JWT_AUDIENCE is not set/,
    );
  });
});
