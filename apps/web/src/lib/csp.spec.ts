/**
 * Unit tests — Content-Security-Policy helpers (F4-nonce phase 1).
 *
 * These tests lock in three properties:
 *
 *   1. `generateNonce` uses crypto-random bytes (NOT `Math.random()`)
 *      and produces CSP-compatible base64 output.
 *   2. `buildNoncedCsp` emits the exact directive shape the policy
 *      contract promises — every directive that mattered in the
 *      static `next.config.ts` CSP is still present, and the
 *      `script-src` directive carries the per-request nonce plus
 *      `'strict-dynamic'`.
 *   3. `report-uri` is included only when an endpoint is configured
 *      (optional, for the Report-Only burn-in window).
 *
 * Tests run under jest + node — they do NOT import `next/server`
 * or any edge-runtime symbol, which is why the CSP primitives live
 * in their own module.
 */

import {
  NONCE_BYTE_LENGTH,
  buildNoncedCsp,
  generateNonce,
  resolveApiConnectOrigin,
} from './csp';

describe('generateNonce()', () => {
  it('returns a non-empty string', () => {
    const nonce = generateNonce();
    expect(typeof nonce).toBe('string');
    expect(nonce.length).toBeGreaterThan(0);
  });

  it('produces a 16-byte payload encoded as standard base64 (~24 chars)', () => {
    const nonce = generateNonce();
    // 16 bytes → 24 base64 chars (including two `=` pad chars).
    expect(nonce).toHaveLength(24);
    // Only the standard-base64 alphabet is CSP-compatible.
    expect(nonce).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });

  it('returns a different value on every call (crypto-random)', () => {
    const samples = new Set<string>();
    for (let i = 0; i < 64; i++) samples.add(generateNonce());
    expect(samples.size).toBe(64);
  });

  it('propagates the configured byte length constant', () => {
    // Sanity: if a future refactor bumps the payload size, the
    // expected base64 length check above will fail on purpose.
    expect(NONCE_BYTE_LENGTH).toBe(16);
  });

  it('delegates to the supplied crypto instance', () => {
    const spy = jest.fn((buf: Uint8Array) => {
      for (let i = 0; i < buf.length; i++) buf[i] = i;
      return buf;
    });
    const fakeCrypto = { getRandomValues: spy } as unknown as Crypto;
    const nonce = generateNonce(fakeCrypto);
    expect(spy).toHaveBeenCalledTimes(1);
    // 0x00..0x0f base64-encoded.
    expect(nonce).toBe('AAECAwQFBgcICQoLDA0ODw==');
  });

  it('throws when no Web Crypto API is available', () => {
    expect(() =>
      generateNonce({} as unknown as Crypto),
    ).toThrow(/Web Crypto API is not available/);
  });
});

describe('resolveApiConnectOrigin()', () => {
  it('returns the absolute origin for an https URL', () => {
    expect(resolveApiConnectOrigin('https://api.example.com/api/v1')).toBe(
      'https://api.example.com',
    );
  });

  it('includes an explicit port', () => {
    expect(resolveApiConnectOrigin('http://localhost:3001/api/v1')).toBe(
      'http://localhost:3001',
    );
  });

  it('returns empty string for a relative path', () => {
    expect(resolveApiConnectOrigin('/api/v1')).toBe('');
  });

  it('returns empty string when unset', () => {
    expect(resolveApiConnectOrigin(undefined)).toBe('');
    expect(resolveApiConnectOrigin('')).toBe('');
  });

  it('returns empty string for an unparseable value', () => {
    expect(resolveApiConnectOrigin('https://')).toBe('');
  });
});

describe('buildNoncedCsp()', () => {
  const NONCE = 'test-nonce-value';

  it('embeds the nonce on script-src', () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).toMatch(/(^|;\s*)script-src [^;]*'nonce-test-nonce-value'/);
  });

  it('adds strict-dynamic so nonced scripts can chain-load', () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).toMatch(/(^|;\s*)script-src [^;]*'strict-dynamic'/);
  });

  it("preserves default-src 'self'", () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).toMatch(/(^|;\s*)default-src 'self'/);
  });

  it("preserves frame-ancestors 'none'", () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).toMatch(/(^|;\s*)frame-ancestors 'none'/);
  });

  it("preserves object-src 'none'", () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).toMatch(/(^|;\s*)object-src 'none'/);
  });

  it("preserves base-uri 'self'", () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).toMatch(/(^|;\s*)base-uri 'self'/);
  });

  it("preserves form-action 'self'", () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).toMatch(/(^|;\s*)form-action 'self'/);
  });

  it('never permits unsafe-eval', () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).not.toMatch(/'unsafe-eval'/);
  });

  it("never permits 'unsafe-inline' on script-src", () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    const scriptSrc = csp
      .split(/;\s*/)
      .find((part) => part.startsWith('script-src'));
    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).not.toMatch(/'unsafe-inline'/);
  });

  it('includes the API origin on connect-src when provided', () => {
    const csp = buildNoncedCsp({
      nonce: NONCE,
      apiOrigin: 'https://api.example.com',
    });
    expect(csp).toMatch(
      /(^|;\s*)connect-src 'self' https:\/\/api\.example\.com/,
    );
  });

  it("keeps connect-src at 'self' when no API origin is set", () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).toMatch(/(^|;\s*)connect-src 'self'(;|$)/);
  });

  it('appends report-uri when configured', () => {
    const csp = buildNoncedCsp({
      nonce: NONCE,
      reportUri: 'https://reports.example.com/csp',
    });
    expect(csp).toMatch(/report-uri https:\/\/reports\.example\.com\/csp$/);
  });

  it('omits report-uri when not configured', () => {
    const csp = buildNoncedCsp({ nonce: NONCE });
    expect(csp).not.toMatch(/report-uri/);
  });

  it('throws on empty nonce', () => {
    expect(() => buildNoncedCsp({ nonce: '' })).toThrow(/non-empty nonce/);
  });
});
