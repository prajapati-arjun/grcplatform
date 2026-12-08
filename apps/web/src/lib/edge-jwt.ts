/**
 * Secret resolution for the Next.js edge middleware.
 *
 * SECURITY (F1):
 *
 * Before this module existed, `apps/web/src/middleware.ts` read
 * `process.env.JWT_SECRET ?? 'secureline-grc-jwt-secret-2026-change-in-production'`
 * at module-load time. Because Next.js bundles the edge middleware at
 * build time, that literal was baked into every production artifact —
 * anyone with read access to the shipped bundle could forge valid
 * session tokens for the platform.
 *
 * The fix removes the fallback. Boot now hard-errors at module load
 * if `JWT_SECRET`:
 *   - is missing / empty / whitespace,
 *   - is shorter than {@link MIN_EDGE_JWT_SECRET_LENGTH},
 *   - or matches any known placeholder in {@link PLACEHOLDER_SECRETS}.
 *
 * The rules mirror the API's `requireSecret` helper in
 * `apps/api/src/config/configuration.ts` (B3) so the web and API share
 * a single secret-handling contract.
 */

/**
 * Known-placeholder / default secret strings that MUST NEVER be used
 * for `JWT_SECRET` in any environment. Kept in sync with the API-side
 * list in `apps/api/src/config/configuration.ts` plus the literal that
 * used to be hardcoded in the edge middleware.
 */
export const PLACEHOLDER_SECRETS: ReadonlySet<string> = new Set([
  // Literal removed by F1:
  'secureline-grc-jwt-secret-2026-change-in-production',
  // API-side placeholders — reused because some operators will set the
  // same value in both apps and we want to fail-fast consistently:
  'change-me-in-production',
  'change-refresh-me-in-production',
  'change-session-secret-in-production',
  'your-super-secret-jwt-key-minimum-32-chars',
  'your-super-secret-refresh-key-minimum-32-chars',
  'your-session-secret-minimum-32-characters',
  'replace-me-with-openssl-rand-base64-48-output',
  // Trivial defaults:
  'changeme',
  'secret',
  'password',
]);

export const MIN_EDGE_JWT_SECRET_LENGTH = 32;

/**
 * Resolves the JWT secret for edge-runtime verification, or throws.
 *
 * Exported separately from the `TextEncoder`-encoded key below so it
 * can be unit-tested without pulling in the edge runtime.
 */
export function resolveEdgeJwtSecret(
  source?: { JWT_SECRET?: string },
): string {
  const resolved = source ?? (process.env as unknown as { JWT_SECRET?: string });
  const value = resolved.JWT_SECRET;

  if (!value || value.trim().length === 0) {
    throw new Error(
      '[middleware] JWT_SECRET is not set. Generate one with ' +
        '`openssl rand -base64 48` and configure it in the web app ' +
        'environment (and the API, matching exactly) before booting.',
    );
  }
  // Check placeholder before length so short known-placeholders get the
  // precise error message rather than the length one.
  if (PLACEHOLDER_SECRETS.has(value)) {
    throw new Error(
      '[middleware] JWT_SECRET is set to a known placeholder value. ' +
        'Rotate it immediately — this literal never belongs in any ' +
        'running environment.',
    );
  }
  if (value.length < MIN_EDGE_JWT_SECRET_LENGTH) {
    throw new Error(
      `[middleware] JWT_SECRET is only ${value.length} characters — ` +
        `minimum is ${MIN_EDGE_JWT_SECRET_LENGTH}. Rotate it with a ` +
        'longer value.',
    );
  }

  return value;
}

/**
 * Convenience wrapper that returns the secret already encoded as a
 * `Uint8Array` for `jose.jwtVerify`.
 */
export function getEdgeJwtKey(): Uint8Array {
  return new TextEncoder().encode(resolveEdgeJwtSecret());
}

/**
 * Resolves the expected JWT audience for edge-runtime verification,
 * or throws.
 *
 * SECURITY (F3): The audience is not a secret — it is an identifier
 * that scopes tokens to a specific consumer (`secureline-grc-web`).
 * The edge middleware passes this to `jose.jwtVerify({ audience })`
 * so that a token minted for a different consumer (mobile app, API-
 * to-API machine token) is rejected even if it is signed with the
 * same shared secret.
 *
 * The resolver is fail-closed: unlike length/placeholder checks for
 * the secret, an audience only needs to be present and non-empty.
 */
export function resolveEdgeJwtAudience(
  source?: { JWT_AUDIENCE?: string },
): string {
  const resolved =
    source ?? (process.env as unknown as { JWT_AUDIENCE?: string });
  const value = resolved.JWT_AUDIENCE;
  if (!value || value.trim().length === 0) {
    throw new Error(
      '[middleware] JWT_AUDIENCE is not set. Configure it in the ' +
        'web app environment (and the token issuers — the NestJS ' +
        'API and any demo-auth provider — must call `.setAudience()` ' +
        'with the exact same value). Example: `secureline-grc-web`.',
    );
  }
  return value;
}
