/**
 * Proving tests — per-route auth rate limits (B5-scoped).
 *
 * Spins up a minimal Express app, mounts the two limiters the way
 * `main.ts` does (scoped to `/api/v1/auth/refresh` and
 * `/api/v1/auth/logout`), and drives it with `supertest` — the same
 * request framework already bundled for NestJS e2e tests.
 *
 * The limits are deliberately lowered here (refreshMax: 3,
 * logoutMax: 2) so the tests stay fast and deterministic. The
 * default production values (30 / 20) are asserted separately.
 *
 * Regression guards:
 *   1. Burst below the cap returns 200.
 *   2. The first request past the cap returns 429.
 *   3. The 429 response body carries the stable `code`
 *      (`auth_refresh_rate_limited` / `auth_logout_rate_limited`)
 *      so clients can distinguish per-route throttling from the
 *      global 500 req/15 min cap.
 *   4. The limiter is path-scoped — traffic to an UNRELATED
 *      endpoint does not consume the auth budget, and a burst on
 *      one auth route does not starve the other.
 *   5. Standard `RateLimit-*` headers are emitted so clients can
 *      back off gracefully.
 */

import express, { type Express, type Request, type Response } from 'express';
import request from 'supertest';
import {
  AUTH_LOGOUT_MAX,
  AUTH_RATE_LIMIT_WINDOW_MS,
  AUTH_REFRESH_MAX,
  buildAuthRateLimiters,
} from './auth-rate-limit';

function buildApp(
  options: Parameters<typeof buildAuthRateLimiters>[0] = {},
): Express {
  const app = express();
  app.use(express.json());
  const limiters = buildAuthRateLimiters(options);

  // Match the production wiring: limiter first, then handler.
  app.post('/api/v1/auth/refresh', limiters.refresh, (_req: Request, res: Response) =>
    res.status(200).json({ ok: true }),
  );
  app.post('/api/v1/auth/logout', limiters.logout, (_req: Request, res: Response) =>
    res.status(204).end(),
  );
  // Unrelated endpoint — NOT rate-limited, proves the limiters are
  // path-scoped.
  app.get('/api/v1/health', (_req: Request, res: Response) =>
    res.status(200).json({ ok: true }),
  );
  return app;
}

describe('buildAuthRateLimiters() — default constants', () => {
  it('exposes the 15-minute window as the default', () => {
    expect(AUTH_RATE_LIMIT_WINDOW_MS).toBe(15 * 60 * 1000);
  });

  it('keeps the refresh cap at 30 per window', () => {
    // A change here should move in lockstep with the rationale comment
    // in `auth-rate-limit.ts` — blocklist-of-one to catch an unreviewed
    // loosening of the cap.
    expect(AUTH_REFRESH_MAX).toBe(30);
  });

  it('keeps the logout cap at 20 per window', () => {
    expect(AUTH_LOGOUT_MAX).toBe(20);
  });
});

describe('auth rate limit — /auth/refresh', () => {
  const REFRESH_MAX = 3;

  it('allows requests up to the cap', async () => {
    const app = buildApp({ refreshMax: REFRESH_MAX });
    for (let i = 0; i < REFRESH_MAX; i++) {
      const res = await request(app).post('/api/v1/auth/refresh').send({});
      expect(res.status).toBe(200);
    }
  });

  it('returns 429 on the first request past the cap', async () => {
    const app = buildApp({ refreshMax: REFRESH_MAX });
    for (let i = 0; i < REFRESH_MAX; i++) {
      await request(app).post('/api/v1/auth/refresh').send({});
    }
    const res = await request(app).post('/api/v1/auth/refresh').send({});
    expect(res.status).toBe(429);
  });

  it('returns the stable error code on 429', async () => {
    const app = buildApp({ refreshMax: REFRESH_MAX });
    for (let i = 0; i < REFRESH_MAX; i++) {
      await request(app).post('/api/v1/auth/refresh').send({});
    }
    const res = await request(app).post('/api/v1/auth/refresh').send({});
    expect(res.body).toEqual(
      expect.objectContaining({ code: 'auth_refresh_rate_limited' }),
    );
  });

  it('emits standard RateLimit-* headers', async () => {
    const app = buildApp({ refreshMax: REFRESH_MAX });
    const res = await request(app).post('/api/v1/auth/refresh').send({});
    // `standardHeaders: true` in the limiter config.
    expect(res.headers['ratelimit-limit']).toBe(String(REFRESH_MAX));
    expect(res.headers['ratelimit-remaining']).toBe(String(REFRESH_MAX - 1));
  });
});

describe('auth rate limit — /auth/logout', () => {
  const LOGOUT_MAX = 2;

  it('allows requests up to the cap', async () => {
    const app = buildApp({ logoutMax: LOGOUT_MAX });
    for (let i = 0; i < LOGOUT_MAX; i++) {
      const res = await request(app).post('/api/v1/auth/logout').send({});
      expect(res.status).toBe(204);
    }
  });

  it('returns 429 on the first request past the cap', async () => {
    const app = buildApp({ logoutMax: LOGOUT_MAX });
    for (let i = 0; i < LOGOUT_MAX; i++) {
      await request(app).post('/api/v1/auth/logout').send({});
    }
    const res = await request(app).post('/api/v1/auth/logout').send({});
    expect(res.status).toBe(429);
  });

  it('returns the stable error code on 429', async () => {
    const app = buildApp({ logoutMax: LOGOUT_MAX });
    for (let i = 0; i < LOGOUT_MAX; i++) {
      await request(app).post('/api/v1/auth/logout').send({});
    }
    const res = await request(app).post('/api/v1/auth/logout').send({});
    expect(res.body).toEqual(
      expect.objectContaining({ code: 'auth_logout_rate_limited' }),
    );
  });
});

describe('auth rate limit — scoping', () => {
  it('does not consume the auth budget on unrelated endpoints', async () => {
    const app = buildApp({ refreshMax: 1, logoutMax: 1 });
    // Hammer /health far past both caps — still never throttled.
    for (let i = 0; i < 10; i++) {
      const res = await request(app).get('/api/v1/health');
      expect(res.status).toBe(200);
    }
    // Refresh budget is still intact.
    const refresh = await request(app).post('/api/v1/auth/refresh').send({});
    expect(refresh.status).toBe(200);
  });

  it('keeps the refresh and logout buckets independent', async () => {
    const app = buildApp({ refreshMax: 1, logoutMax: 1 });
    // Burn the refresh bucket.
    await request(app).post('/api/v1/auth/refresh').send({});
    const refreshBlocked = await request(app)
      .post('/api/v1/auth/refresh')
      .send({});
    expect(refreshBlocked.status).toBe(429);
    // Logout bucket must still have its one request.
    const logoutAllowed = await request(app)
      .post('/api/v1/auth/logout')
      .send({});
    expect(logoutAllowed.status).toBe(204);
  });
});
