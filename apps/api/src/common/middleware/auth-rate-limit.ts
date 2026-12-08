/**
 * Per-route rate limits for the surviving `/auth/*` endpoints.
 *
 * SECURITY (B5-scoped):
 *
 * Before B5, the only rate cap on the API was the bootstrap-level
 * `express-rate-limit` instance in `main.ts` — 500 requests per
 * 15 minutes *per IP across every endpoint*. That global cap is
 * easily satisfied by a refresh-token loop or a log-out flood:
 *
 *   - `/auth/refresh` is a token-exchange endpoint. An attacker who
 *     holds a stolen refresh token can keep the session alive
 *     indefinitely by hitting it at arbitrary frequency; tightening
 *     this specific route makes token theft noisier (prolonged
 *     high-rate attempts trip 429s) and limits the blast radius of
 *     any refresh-rotation logic bug.
 *   - `/auth/logout` blacklists the supplied refresh token in Redis.
 *     Without a per-route cap, an attacker can weaponise it as an
 *     inexpensive session-disruption primitive against any token
 *     they guess (the endpoint does not verify the refresh token's
 *     signature — it just writes to a Redis key named after it),
 *     or spike Redis writes to cause noisy-neighbour effects.
 *
 * `/auth/login` is NOT rate-limited here because B6 parked the
 * endpoint behind a `501 Not Implemented` — it does no work and
 * accepts no input that matters. The tighter cap will move back to
 * `login` when B4/Keycloak lights the endpoint up again.
 *
 * Keying:
 *   Default `express-rate-limit` keying is `req.ip`. That is correct
 *   for direct-to-node deploys. For deploys behind a trusted reverse
 *   proxy (Vercel / Railway / Cloudflare), the app must also call
 *   `app.set('trust proxy', ...)` so `req.ip` reflects the real
 *   client — that is a deployment-infrastructure concern (tracked in
 *   `docs/DEPLOY-PRODUCTION.md`) and OUT OF SCOPE for this module.
 *
 * Limits:
 *   - `refresh`: 30 requests / 15 min / IP. Sized for 10+ users
 *     behind a shared NAT at peak (each user refreshes ~once per
 *     access-token TTL, typically every 15 min), with headroom for
 *     transient on-401 retries.
 *   - `logout`: 20 requests / 15 min / IP. Logout is a terminal
 *     action per session — the legitimate peak is the total number
 *     of active sessions behind a single IP in a 15-minute window.
 *
 * The helper returns raw `express-rate-limit` middleware so it can
 * be mounted from `main.ts` at the exact path without pulling a new
 * dependency (`@nestjs/throttler`) into the project.
 */

import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';

export const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const AUTH_REFRESH_MAX = 30;
export const AUTH_LOGOUT_MAX = 20;

export interface AuthRateLimitOptions {
  /** Override the default 15-minute window. Only intended for tests. */
  windowMs?: number;
  /** Override the default refresh cap. Only intended for tests. */
  refreshMax?: number;
  /** Override the default logout cap. Only intended for tests. */
  logoutMax?: number;
}

export interface AuthRateLimiters {
  readonly refresh: RateLimitRequestHandler;
  readonly logout: RateLimitRequestHandler;
}

/**
 * Build the two per-route rate limiters. Each test creates its own
 * instance so internal counters are isolated between tests — the
 * real app wires the defaults once in `main.ts`.
 */
export function buildAuthRateLimiters(
  options: AuthRateLimitOptions = {},
): AuthRateLimiters {
  const windowMs = options.windowMs ?? AUTH_RATE_LIMIT_WINDOW_MS;
  const refreshMax = options.refreshMax ?? AUTH_REFRESH_MAX;
  const logoutMax = options.logoutMax ?? AUTH_LOGOUT_MAX;

  return {
    refresh: rateLimit({
      windowMs,
      max: refreshMax,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        error: 'Too many refresh attempts, please try again later.',
        code: 'auth_refresh_rate_limited',
      },
    }),
    logout: rateLimit({
      windowMs,
      max: logoutMax,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        error: 'Too many logout attempts, please try again later.',
        code: 'auth_logout_rate_limited',
      },
    }),
  };
}
