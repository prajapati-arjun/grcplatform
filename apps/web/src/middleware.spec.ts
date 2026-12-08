/**
 * Integration tests — edge middleware header contract (F4-nonce phase 1).
 *
 * These tests lock in the end-to-end wiring between `middleware.ts`
 * and `lib/csp.ts`: every `NextResponse` that leaves the middleware
 * — regardless of which auth branch produced it — must carry BOTH
 * `x-nonce` and `Content-Security-Policy-Report-Only` headers, and
 * the policy string must contain a `'nonce-<value>'` on `script-src`
 * that matches `x-nonce` on the same response.
 *
 * Why integration, not unit:
 *
 *   The pure CSP primitives (`generateNonce`, `buildNoncedCsp`,
 *   `resolveApiConnectOrigin`) are already covered 25 ways by
 *   `lib/csp.spec.ts`. The risk we are mitigating HERE is a
 *   middleware refactor that adds a new `return NextResponse.xxx(...)`
 *   without routing it through `attachCspReportOnly()` — the kind
 *   of bug unit-testing the helper cannot catch.
 *
 * `jose@6` ships ESM-only, so we use the same deterministic mock as
 * `lib/auth-config.spec.ts` (F2) — the JWT crypto itself is covered
 * by F1's `edge-jwt.spec.ts`, so the fidelity we need here is just
 * "a mock token + matching key verifies; a mismatched audience or
 * signature rejects".
 *
 * JWT_SECRET / JWT_AUDIENCE are set on `process.env` BEFORE the
 * middleware module is imported, because `middleware.ts` resolves
 * both at module-load time (fail-closed by design — F1/F3).
 */

/* eslint-disable @typescript-eslint/no-require-imports */

// ── jose mock ──────────────────────────────────────────────
// Mirrors the mock in `lib/auth-config.spec.ts`. The mock must be
// registered before any `require('./middleware')` call so middleware's
// top-level `import { jwtVerify } from 'jose'` picks it up.
jest.mock('jose', () => {
  const keyTag = (key: Uint8Array): string =>
    Array.from(key)
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

  class SignJWT {
    private readonly payload: Record<string, unknown>;
    private issuer = '';
    private audience = '';
    private expiresAt: string | number = 0;
    constructor(payload: Record<string, unknown>) {
      this.payload = { ...payload };
    }
    setProtectedHeader() {
      return this;
    }
    setIssuedAt() {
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

import type { NextRequest, NextResponse } from 'next/server';

const STRONG_SECRET = 'Z'.repeat(48);
const AUDIENCE = 'secureline-grc-web';
const ISSUER = 'secureline-grc';

process.env.JWT_SECRET = STRONG_SECRET;
process.env.JWT_AUDIENCE = AUDIENCE;

// Import AFTER env is primed and jose is mocked, to avoid the
// module-load guards throwing and to make sure middleware sees the
// mock.
const { middleware } = require('./middleware') as {
  middleware: (req: NextRequest) => Promise<NextResponse>;
};
const { NextRequest: NextRequestCtor } = require('next/server') as {
  NextRequest: typeof import('next/server').NextRequest;
};
const { SignJWT } = require('jose') as {
  SignJWT: new (payload: Record<string, unknown>) => {
    setProtectedHeader: (h: Record<string, unknown>) => {
      setIssuer: (i: string) => {
        setAudience: (a: string) => {
          setExpirationTime: (t: string | number) => {
            sign: (key: Uint8Array) => Promise<string>;
          };
        };
      };
    };
  };
};

async function signToken(
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const key = new TextEncoder().encode(STRONG_SECRET);
  const payload: Record<string, unknown> = {
    sub: 'user-1',
    role: 'super_admin',
    ...overrides,
  };
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setExpirationTime('1h')
    .sign(key);
}

function makeRequest(
  pathname: string,
  init: { accept?: string; cookie?: string } = {},
): NextRequest {
  const url = `http://localhost:3000${pathname}`;
  const headers = new Headers();
  if (init.accept) headers.set('accept', init.accept);
  if (init.cookie) headers.set('cookie', init.cookie);
  return new NextRequestCtor(url, { headers });
}

function assertCspHeadersPresent(response: NextResponse): void {
  const nonce = response.headers.get('x-nonce');
  const csp = response.headers.get('Content-Security-Policy-Report-Only');

  expect(nonce).toBeTruthy();
  expect(nonce).toMatch(/^[A-Za-z0-9+/]+=*$/);
  expect(csp).toBeTruthy();
  // The nonce on `script-src` must match the `x-nonce` header exactly —
  // otherwise server-components cannot reconcile the two when they
  // stamp `<script nonce="…">` in phase 2.
  expect(csp).toContain(`'nonce-${nonce}'`);
  expect(csp).toMatch(/(^|;\s*)script-src [^;]*'strict-dynamic'/);
  // Still Report-Only during burn-in — the enforced header must NOT
  // be set by the middleware yet.
  expect(response.headers.get('Content-Security-Policy')).toBeNull();
}

describe('middleware — F4-nonce Report-Only CSP header contract', () => {
  it('attaches x-nonce + Report-Only CSP on public paths (no auth)', async () => {
    const res = await middleware(makeRequest('/login'));
    assertCspHeadersPresent(res);
  });

  it('attaches headers on /api/ passthrough (public prefix)', async () => {
    const res = await middleware(makeRequest('/api/v1/health'));
    assertCspHeadersPresent(res);
  });

  it('attaches headers on the redirect when a page-request has no cookie', async () => {
    const res = await middleware(
      makeRequest('/dashboard', { accept: 'text/html,*/*' }),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toMatch(/\/login\?redirect=/);
    assertCspHeadersPresent(res);
  });

  it('attaches headers on non-page passthrough when no cookie is set', async () => {
    // No `accept: text/html` → non-page request; middleware calls
    // next() so the client can surface its own 401.
    const res = await middleware(makeRequest('/api/something'));
    assertCspHeadersPresent(res);
  });

  it('attaches headers on the redirect when the token is invalid', async () => {
    const res = await middleware(
      makeRequest('/dashboard', {
        accept: 'text/html,*/*',
        cookie: 'grc_access_token=not-a-real-jwt',
      }),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toMatch(/\/login$/);
    assertCspHeadersPresent(res);
  });

  it('attaches headers on the /403 redirect when ACL denies', async () => {
    const token = await signToken({ role: 'auditor' });
    const res = await middleware(
      makeRequest('/admin', {
        accept: 'text/html,*/*',
        cookie: `grc_access_token=${token}`,
      }),
    );
    expect(res.status).toBe(307);
    // ACL-deny redirects to /403 carrying the blocked path as ?from=
    // so the 403 page can show what was denied (see middleware.ts).
    expect(res.headers.get('location')).toMatch(/\/403\?from=/);
    assertCspHeadersPresent(res);
  });

  it('attaches headers on the success passthrough when ACL allows', async () => {
    const token = await signToken({ role: 'super_admin' });
    const res = await middleware(
      makeRequest('/admin', {
        accept: 'text/html,*/*',
        cookie: `grc_access_token=${token}`,
      }),
    );
    expect(res.headers.get('location')).toBeNull();
    assertCspHeadersPresent(res);
  });

  it('produces a distinct nonce on every invocation (crypto-random)', async () => {
    const nonces = new Set<string>();
    for (let i = 0; i < 16; i++) {
      const res = await middleware(makeRequest('/login'));
      nonces.add(res.headers.get('x-nonce') ?? '');
    }
    expect(nonces.size).toBe(16);
  });

  it('omits report-uri when NEXT_PUBLIC_CSP_REPORT_URI is unset', async () => {
    delete process.env.NEXT_PUBLIC_CSP_REPORT_URI;
    const res = await middleware(makeRequest('/login'));
    expect(
      res.headers.get('Content-Security-Policy-Report-Only'),
    ).not.toMatch(/report-uri/);
  });

  it('appends report-uri when NEXT_PUBLIC_CSP_REPORT_URI is configured', async () => {
    process.env.NEXT_PUBLIC_CSP_REPORT_URI = 'https://reports.example.com/csp';
    try {
      const res = await middleware(makeRequest('/login'));
      expect(
        res.headers.get('Content-Security-Policy-Report-Only'),
      ).toMatch(/report-uri https:\/\/reports\.example\.com\/csp$/);
    } finally {
      delete process.env.NEXT_PUBLIC_CSP_REPORT_URI;
    }
  });
});
