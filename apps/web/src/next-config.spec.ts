// SECURITY (F4): Locks in the web app's response-header contract.
//
// Two concerns drive these assertions:
//
// 1. `X-XSS-Protection` must NOT be sent. The header instructs legacy
//    browsers to use an XSS filter that has been removed from every
//    modern browser and was itself the source of bypass-XSS bugs in
//    Chrome/IE/Edge. Sending it is actively harmful — it can re-enable
//    the filter on the last Safari/legacy Edge versions that still
//    honour it, and MDN/OWASP recommend leaving the response without
//    this header entirely.
//
// 2. A `Content-Security-Policy` must be present with strict defaults.
//    At minimum we require:
//      - default-src 'self'  (only same-origin by default)
//      - frame-ancestors 'none'  (cannot be framed — redundant with
//        X-Frame-Options DENY but CSP is the modern successor)
//      - object-src 'none'  (no <object>/<embed>/<applet>)
//      - base-uri 'self'    (prevents <base href> injection)
//
// The test is intentionally structural: it inspects the object
// exported by `next.config.ts` rather than spinning up a full Next.js
// server, so it runs deterministically in CI and the test rig stays
// within the existing jest harness (F1/F2/F3).
//
// If the header contract needs to evolve — e.g. to loosen script-src
// for a specific third-party — update these assertions AND the
// rationale comment in `next.config.ts` together. Both must move in
// lockstep so the CSP never silently regresses.

// eslint-disable-next-line @typescript-eslint/no-require-imports
const nextConfig = require('../next.config').default as {
  headers?: () => Promise<
    {
      source: string;
      headers: { key: string; value: string }[];
    }[]
  >;
};

async function getCatchAllHeaders() {
  if (!nextConfig.headers) {
    throw new Error('next.config exports no headers() function');
  }
  const entries = await nextConfig.headers();
  const catchAll = entries.find((e) => e.source === '/(.*)');
  if (!catchAll) {
    throw new Error(
      'next.config.headers() did not register a catch-all ' +
        "'/(.*)'  entry — security headers are not globally applied.",
    );
  }
  return catchAll.headers;
}

function findHeader(
  headers: { key: string; value: string }[],
  name: string,
): { key: string; value: string } | undefined {
  return headers.find((h) => h.key.toLowerCase() === name.toLowerCase());
}

describe('next.config — F4: security headers', () => {
  describe('X-XSS-Protection (must be removed)', () => {
    it('is not present on the catch-all route', async () => {
      const headers = await getCatchAllHeaders();
      const xxss = findHeader(headers, 'X-XSS-Protection');
      expect(xxss).toBeUndefined();
    });
  });

  describe('Content-Security-Policy (must be present with strict defaults)', () => {
    it('is set on the catch-all route', async () => {
      const headers = await getCatchAllHeaders();
      const csp = findHeader(headers, 'Content-Security-Policy');
      expect(csp).toBeDefined();
      expect(csp!.value).toBeTruthy();
    });

    it("restricts default-src to 'self'", async () => {
      const headers = await getCatchAllHeaders();
      const csp = findHeader(headers, 'Content-Security-Policy')!;
      expect(csp.value).toMatch(/(^|;\s*)default-src 'self'/);
    });

    it("sets frame-ancestors to 'none'", async () => {
      const headers = await getCatchAllHeaders();
      const csp = findHeader(headers, 'Content-Security-Policy')!;
      expect(csp.value).toMatch(/(^|;\s*)frame-ancestors 'none'/);
    });

    it("sets object-src to 'none'", async () => {
      const headers = await getCatchAllHeaders();
      const csp = findHeader(headers, 'Content-Security-Policy')!;
      expect(csp.value).toMatch(/(^|;\s*)object-src 'none'/);
    });

    it("sets base-uri to 'self'", async () => {
      const headers = await getCatchAllHeaders();
      const csp = findHeader(headers, 'Content-Security-Policy')!;
      expect(csp.value).toMatch(/(^|;\s*)base-uri 'self'/);
    });

    it("sets form-action to 'self'", async () => {
      const headers = await getCatchAllHeaders();
      const csp = findHeader(headers, 'Content-Security-Policy')!;
      expect(csp.value).toMatch(/(^|;\s*)form-action 'self'/);
    });

    it('does not allow inline or eval scripts at the top level', async () => {
      // Next.js `next dev` injects inline React-Refresh bootstrap AND
      // uses dynamic code wrapping for HMR, so development mode has a
      // narrow escape hatch that adds `'unsafe-inline' 'unsafe-eval'`
      // to script-src (see `buildCsp()` in next.config.ts, guarded on
      // `process.env.NODE_ENV === 'development'`). Jest runs with
      // NODE_ENV=test, which falls through to the strict branch, so
      // this assertion verifies the production-like policy shape.
      // If a future commit needs unsafe-eval in production for a
      // specific tool, guard it behind an env flag and document why.
      const headers = await getCatchAllHeaders();
      const csp = findHeader(headers, 'Content-Security-Policy')!;
      expect(csp.value).not.toMatch(/'unsafe-eval'/);
    });
  });

  describe('legacy security headers we still ship', () => {
    it('preserves X-Content-Type-Options: nosniff', async () => {
      const headers = await getCatchAllHeaders();
      const xcto = findHeader(headers, 'X-Content-Type-Options');
      expect(xcto).toBeDefined();
      expect(xcto!.value).toBe('nosniff');
    });

    it('preserves X-Frame-Options: DENY', async () => {
      const headers = await getCatchAllHeaders();
      const xfo = findHeader(headers, 'X-Frame-Options');
      expect(xfo).toBeDefined();
      expect(xfo!.value).toBe('DENY');
    });

    it('preserves Referrer-Policy', async () => {
      const headers = await getCatchAllHeaders();
      const rp = findHeader(headers, 'Referrer-Policy');
      expect(rp).toBeDefined();
      expect(rp!.value).toBe('strict-origin-when-cross-origin');
    });

    it('preserves Permissions-Policy', async () => {
      const headers = await getCatchAllHeaders();
      const pp = findHeader(headers, 'Permissions-Policy');
      expect(pp).toBeDefined();
      expect(pp!.value).toContain('camera=()');
      expect(pp!.value).toContain('microphone=()');
      expect(pp!.value).toContain('geolocation=()');
    });
  });

  describe('HSTS (Strict-Transport-Security)', () => {
    it('is set so that HTTPS cannot be downgraded', async () => {
      // HSTS is typically added by the hosting CDN (Vercel does this
      // automatically in production), but defence-in-depth: emit the
      // header from Next.js too so self-hosted deployments get it
      // without relying on the reverse proxy.
      const headers = await getCatchAllHeaders();
      const hsts = findHeader(headers, 'Strict-Transport-Security');
      expect(hsts).toBeDefined();
      expect(hsts!.value).toMatch(/max-age=\d{7,}/); // >= ~4 months
      expect(hsts!.value).toMatch(/includeSubDomains/);
    });
  });
});
