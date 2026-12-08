/**
 * Nonce-based Content-Security-Policy helpers.
 *
 * SECURITY (F4-nonce, phase 1 — Report-Only burn-in)
 * ──────────────────────────────────────────────────
 * F4 shipped the baseline CSP contract in `next.config.ts`. That
 * contract is emitted as a static header — identical for every
 * response — which prevents us from using a per-request nonce on
 * `script-src`. Without a nonce, the only way Next.js's App Router
 * can ship hydration scripts is through `'unsafe-inline'` (or
 * relying on browser leniency that may change at any time), which
 * re-opens the exact XSS surface CSP is meant to close.
 *
 * Phase 1 — this file — introduces the nonce primitive and the
 * policy builder, and wires them into the edge middleware as a
 * `Content-Security-Policy-Report-Only` header (see
 * `apps/web/src/middleware.ts`). Report-Only is observability-only:
 * the browser does NOT block violations, it just POSTs them to
 * `NEXT_PUBLIC_CSP_REPORT_URI` if configured. Operators get a
 * burn-in window to confirm every legitimate inline script carries
 * the nonce before we flip to enforcing mode.
 *
 * Phase 2 — next commit — reads `x-nonce` from the response header
 * chain in `app/layout.tsx`, stamps it onto every `<script>` /
 * `<Script>` React element, and promotes the nonce policy from
 * Report-Only to enforced.
 *
 * Rationale for a separate module (rather than inlining into
 * `middleware.ts`): the middleware bundle runs on the edge runtime
 * where we cannot call `require('fs')`, mock `process.env`, or use
 * any CommonJS test harness. Keeping the pure logic here means the
 * unit tests in `csp.spec.ts` can run under Node/jest without
 * pulling in `next/server`.
 */

// ───────────────────────────────────────────────────────────────
// Nonce generation
// ───────────────────────────────────────────────────────────────

/** 16 bytes (128 bits) → 22-char base64 (without padding). */
export const NONCE_BYTE_LENGTH = 16;

/**
 * Generates a cryptographically-random nonce suitable for a CSP
 * `script-src 'nonce-<value>'` directive. Returns standard base64
 * so browsers parse it unambiguously — the CSP spec only allows
 * base64(`A-Z`, `a-z`, `0-9`, `+`, `/`, `=`), NOT base64url.
 *
 * Uses the Web Crypto API, which is available in both the edge
 * runtime (V8 isolate) and Node 18+. Does NOT fall back to
 * `Math.random()` — if crypto is unavailable, the caller should
 * surface that error rather than silently ship a predictable
 * nonce.
 */
export function generateNonce(
  crypto: Pick<Crypto, 'getRandomValues'> = globalThis.crypto,
): string {
  if (!crypto || typeof crypto.getRandomValues !== 'function') {
    throw new Error(
      '[csp] Web Crypto API is not available — cannot generate a ' +
        'secure nonce. This runtime is not supported.',
    );
  }
  const bytes = new Uint8Array(NONCE_BYTE_LENGTH);
  crypto.getRandomValues(bytes);
  // btoa is a global in both edge runtime and Node ≥ 18.
  return btoa(String.fromCharCode(...bytes));
}

// ───────────────────────────────────────────────────────────────
// Policy builder
// ───────────────────────────────────────────────────────────────

/**
 * Resolves the absolute origin (`https://host[:port]`) of the
 * configured API URL so `connect-src` permits XHR/fetch/WS to
 * the separate backend. Falls back to empty string when the URL
 * is relative (same-origin proxy) or unset — same contract as
 * `next.config.ts`.
 */
export function resolveApiConnectOrigin(
  apiUrl: string | undefined,
): string {
  if (!apiUrl) return '';
  if (!/^https?:\/\//.test(apiUrl)) return '';
  try {
    const parsed = new URL(apiUrl);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '';
  }
}

/**
 * Input for {@link buildNoncedCsp}.
 *
 * - `nonce` — the per-request nonce returned by {@link generateNonce}.
 * - `apiOrigin` — absolute origin string from
 *   {@link resolveApiConnectOrigin}, or empty to stay same-origin.
 * - `reportUri` — optional URL that will receive
 *   `application/csp-report` POSTs on violations.
 */
export interface BuildCspOptions {
  nonce: string;
  apiOrigin?: string;
  reportUri?: string;
}

/**
 * Assembles the CSP directive string. Intentionally mirrors the
 * static policy in `next.config.ts` one-for-one, with the
 * single difference that `script-src` now carries
 * `'nonce-<nonce>'` and `'strict-dynamic'` in addition to `'self'`.
 *
 * `'strict-dynamic'` tells supporting browsers to trust any script
 * loaded by a nonced script, which is how Next.js chains its
 * runtime webpack bundle loads. Non-supporting browsers fall back
 * to the explicit source list.
 */
export function buildNoncedCsp(options: BuildCspOptions): string {
  const { nonce, apiOrigin, reportUri } = options;
  if (!nonce || typeof nonce !== 'string') {
    throw new Error('[csp] buildNoncedCsp requires a non-empty nonce.');
  }

  const connectSrc = ["'self'"];
  if (apiOrigin) connectSrc.push(apiOrigin);

  const directives: Array<[string, string[]]> = [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"]],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'https:']],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', connectSrc],
    ['frame-ancestors', ["'none'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
  ];

  const parts = directives.map(
    ([name, values]) => `${name} ${values.join(' ')}`,
  );

  if (reportUri) {
    parts.push(`report-uri ${reportUri}`);
  }

  return parts.join('; ');
}
