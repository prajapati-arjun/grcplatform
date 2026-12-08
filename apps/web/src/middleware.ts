import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';
import { getEdgeJwtKey, resolveEdgeJwtAudience } from '@/lib/edge-jwt';
import { checkRouteACL } from '@/lib/route-acl';
import {
  buildNoncedCsp,
  generateNonce,
  resolveApiConnectOrigin,
} from '@/lib/csp';

// SECURITY (F1): No hardcoded fallback. `getEdgeJwtKey()` throws at
// module-load time if JWT_SECRET is missing, too short, or set to a
// known placeholder — Next.js will refuse to boot the middleware
// bundle, which is the correct fail-closed behaviour.
const JWT_SECRET = getEdgeJwtKey();

// SECURITY (F3): The edge middleware now verifies the `aud` claim
// in addition to `iss`. This ensures tokens minted for a different
// consumer (mobile app, internal machine token, another tenant's
// deployment of the platform) cannot be replayed against the web
// app even if they are signed with the same shared secret. Boot
// hard-errors if `JWT_AUDIENCE` is missing.
const JWT_AUDIENCE = resolveEdgeJwtAudience();

const JWT_ISSUER = 'secureline-grc';

// Routes that don't require authentication
const PUBLIC_PATHS = [
  '/login',
  '/signup',         // self-serve tenant creation (LAUNCH_CHECKLIST B1)
  '/verify-email',   // post-signup verification landing
  '/mfa-challenge',  // step 2 of MFA login — auth-store holds the
                     // mfaToken in memory; no JWT cookie yet
  '/forgot-password',
  '/reset-password',
  '/status',         // public platform status page (LAUNCH_CHECKLIST D1)
  '/api/',
  '/_next/',
  '/favicon.ico',
  '/terms',
  '/privacy',
  '/403',
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname.startsWith(path));
}

// SECURITY (F4-nonce, phase 1): Attach a per-request nonce and a
// `Content-Security-Policy-Report-Only` header that carries it on
// every response the middleware touches. Report-Only is
// observability-only — the browser POSTs violations to
// `NEXT_PUBLIC_CSP_REPORT_URI` (if set) without blocking.
//
// This runs ALONGSIDE the static enforced CSP in `next.config.ts`,
// so nothing regresses during the burn-in window. Phase 2 (next
// commit) reads `x-nonce` from the response in `app/layout.tsx`,
// stamps it on every hydration script, and promotes this policy
// from Report-Only to enforced.
//
// Attaches two headers:
//   - `x-nonce` — consumed by server components so they can apply
//     the matching `nonce="…"` attribute to `<script>` elements.
//   - `Content-Security-Policy-Report-Only` — the nonced policy
//     the browser evaluates (and reports, does not block).
function attachCspReportOnly(response: NextResponse): NextResponse {
  const nonce = generateNonce();
  const apiOrigin = resolveApiConnectOrigin(process.env.NEXT_PUBLIC_API_URL);
  const reportUri = process.env.NEXT_PUBLIC_CSP_REPORT_URI || undefined;

  const policy = buildNoncedCsp({ nonce, apiOrigin, reportUri });
  response.headers.set('x-nonce', nonce);
  response.headers.set('Content-Security-Policy-Report-Only', policy);
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow public paths
  if (isPublicPath(pathname)) {
    return attachCspReportOnly(NextResponse.next());
  }

  // Check for auth token in localStorage isn't possible server-side,
  // so we check for it via a cookie or just let the client handle it.
  // For SSR route protection, we look for a grc_access_token cookie.
  const accessToken = request.cookies.get('grc_access_token')?.value;

  // If no token cookie, check Authorization header (for API calls)
  if (!accessToken) {
    // For page navigations (not API), redirect to login
    const isPageRequest = request.headers.get('accept')?.includes('text/html');

    if (isPageRequest) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return attachCspReportOnly(NextResponse.redirect(loginUrl));
    }

    // For non-page requests, let client-side handle it
    return attachCspReportOnly(NextResponse.next());
  }

  // Verify the token — F3: now also checks `aud` against
  // JWT_AUDIENCE. A token from a different consumer is rejected.
  let payload: Awaited<ReturnType<typeof jwtVerify>>['payload'];
  try {
    ({ payload } = await jwtVerify(accessToken, JWT_SECRET, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }));
  } catch {
    // Token is invalid/expired/wrong-audience — redirect to login
    const response = NextResponse.redirect(new URL('/login', request.url));
    response.cookies.delete('grc_access_token');
    return attachCspReportOnly(response);
  }

  // SECURITY (F3): Enforce the role-based route ACL at the edge so
  // page shells, SSR data fetches, and any node-runtime server
  // actions never execute for under-privileged callers. The API
  // still enforces the same rules server-side — this is defence in
  // depth, not the only line of defence.
  const role = typeof payload.role === 'string' ? payload.role : undefined;
  if (checkRouteACL(pathname, role) === 'deny') {
    // Pass the blocked path through as `?from=` so the /403 page can
    // tell the user what they tried to visit. Sending the full URL
    // would leak query strings with sensitive tokens into the
    // referrer-like field on the error page, so we only forward the
    // pathname (no search, no hash).
    const forbiddenUrl = new URL('/403', request.url);
    forbiddenUrl.searchParams.set('from', pathname);
    return attachCspReportOnly(NextResponse.redirect(forbiddenUrl));
  }

  return attachCspReportOnly(NextResponse.next());
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico (favicon)
     * - public files (public folder)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
