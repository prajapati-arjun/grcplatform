// ============================================================
// Secureline GRC Platform — Auth Configuration
// Demo authentication provider for development / staging only
// ============================================================
//
// SECURITY (F2): This module ships plaintext passwords for three
// fixture users and hardcoded JWT fallbacks in an earlier life. It is
// intended for local dev + staging walkthroughs only and MUST be
// flag-gated out of any environment that holds real customer data.
//
// The single kill-switch is `NEXT_PUBLIC_DEMO_MODE`. Every exported
// function calls `assertDemoMode()` before doing work, and secrets are
// resolved lazily (not at module-load) so that:
//
//   - Loading the module in production does NOT read `JWT_SECRET` —
//     the web app boots fine even with demo mode off.
//   - If an API route accidentally imports this module in production,
//     every function throws a loud error rather than silently issuing
//     tokens against a fallback secret.
//   - Even with demo mode on, the JWT secrets must pass the same
//     strength + placeholder checks enforced by `edge-jwt.ts` (F1) and
//     the API's `requireSecret` (B3) — no hardcoded fallbacks.
//
// The three consumers (`/api/v1/auth/login`, `/refresh`, `/me`) also
// fast-path 404 when demo mode is off, so the endpoints cannot be
// exercised in production even if the bundle is shipped.

import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import type { UserWithTenant, Tenant, AuthTokens } from '@/types/api';
import {
  MIN_EDGE_JWT_SECRET_LENGTH,
  PLACEHOLDER_SECRETS,
  resolveEdgeJwtAudience,
} from './edge-jwt';

// ── Demo-mode gate ──────────────────────────────────────────

/**
 * Returns `true` iff `NEXT_PUBLIC_DEMO_MODE` is set to the exact
 * string `"true"`. Any other value — including `"TRUE"`, `"1"`,
 * `"yes"`, or whitespace-padded forms — is treated as off. This
 * deliberate strictness prevents accidental enablement via typos or
 * loose config.
 */
export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
}

/**
 * Hard-errors if demo mode is not explicitly on. Every exported auth
 * function in this module calls this before doing any work so the
 * module is inert in production.
 */
export function assertDemoMode(): void {
  if (!isDemoMode()) {
    throw new Error(
      '[auth-config] Demo auth is disabled. Set ' +
        'NEXT_PUBLIC_DEMO_MODE=true only in development or staging ' +
        'environments that do not hold real customer data. In ' +
        'production, these endpoints 404 and this module must not ' +
        'be invoked.',
    );
  }
}

// ── JWT Secret resolution (lazy, fails-closed) ─────────────

function resolveSecret(name: string, value: string | undefined): Uint8Array {
  if (!value || value.trim().length === 0) {
    throw new Error(
      `[auth-config] ${name} is not set. Generate one with ` +
        '`openssl rand -base64 48` and configure it in the web app ' +
        'environment before enabling demo mode.',
    );
  }
  // Check placeholder before length so a short known-placeholder gets
  // the precise error rather than the length one (mirrors edge-jwt.ts).
  if (PLACEHOLDER_SECRETS.has(value)) {
    throw new Error(
      `[auth-config] ${name} is set to a known placeholder value. ` +
        'Rotate it immediately — this literal never belongs in any ' +
        'running environment.',
    );
  }
  if (value.length < MIN_EDGE_JWT_SECRET_LENGTH) {
    throw new Error(
      `[auth-config] ${name} is only ${value.length} characters — ` +
        `minimum is ${MIN_EDGE_JWT_SECRET_LENGTH}. Rotate it with a ` +
        'longer value.',
    );
  }
  return new TextEncoder().encode(value);
}

function getJwtSecret(): Uint8Array {
  return resolveSecret('JWT_SECRET', process.env.JWT_SECRET);
}

function getRefreshSecret(): Uint8Array {
  return resolveSecret('JWT_REFRESH_SECRET', process.env.JWT_REFRESH_SECRET);
}

// SECURITY (F3): All demo-minted tokens must carry an `aud` claim
// matching the edge middleware's `JWT_AUDIENCE`. The resolver is
// shared with `edge-jwt.ts` so signer + verifier cannot drift.
function getAudience(): string {
  return resolveEdgeJwtAudience();
}

const ACCESS_TOKEN_EXPIRY = '4h';
const REFRESH_TOKEN_EXPIRY = '7d';
const JWT_ISSUER = 'secureline-grc';

// ── Demo Tenant ─────────────────────────────────────────────

const demoTenant: Tenant = {
  id: 'tenant-001',
  name: 'Secureline Technologies',
  slug: 'secureline',
  logo: undefined,
  primaryColor: '#3B82F6',
  plan: 'enterprise',
  isActive: true,
  settings: {
    mfaRequired: false,
    ssoEnabled: false,
    allowedDomains: ['secureline.in'],
    sessionTimeoutMinutes: 480,
    dataRetentionDays: 365,
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD/MM/YYYY',
    notifications: {
      email: true,
      slack: true,
      webhook: false,
    },
  },
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2026-03-20T00:00:00.000Z',
};

// ── Demo Users ──────────────────────────────────────────────

interface DemoUser {
  user: UserWithTenant;
  passwordHash: string; // Plain text for demo — never do this in production
}

const demoUsers: DemoUser[] = [
  {
    user: {
      id: 'usr-001',
      tenantId: 'tenant-001',
      email: 'admin@secureline.in',
      firstName: 'Ashish',
      lastName: 'Mathur',
      fullName: 'Ashish Mathur',
      avatar: undefined,
      role: 'super_admin',
      isActive: true,
      lastLoginAt: new Date().toISOString(),
      mfaEnabled: false,
      departments: ['Engineering', 'Security'],
      permissions: [
        'dashboard:view',
        'controls:manage',
        'risks:manage',
        'audits:manage',
        'evidence:manage',
        'findings:manage',
        'exceptions:manage',
        'vendors:manage',
        'frameworks:manage',
        'users:manage',
        'tenants:manage',
        'settings:manage',
        'reports:manage',
        'integrations:manage',
      ],
      tenant: demoTenant,
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2026-03-20T00:00:00.000Z',
    },
    passwordHash: 'Admin@2026',
  },
  {
    user: {
      id: 'usr-002',
      tenantId: 'tenant-001',
      email: 'compliance@secureline.in',
      firstName: 'Priya',
      lastName: 'Sharma',
      fullName: 'Priya Sharma',
      avatar: undefined,
      role: 'compliance_manager',
      isActive: true,
      lastLoginAt: new Date().toISOString(),
      mfaEnabled: false,
      departments: ['Compliance'],
      permissions: [
        'dashboard:view',
        'controls:manage',
        'risks:view',
        'audits:manage',
        'evidence:manage',
        'findings:manage',
        'exceptions:manage',
        'vendors:view',
        'frameworks:manage',
        'reports:manage',
      ],
      tenant: demoTenant,
      createdAt: '2024-06-15T00:00:00.000Z',
      updatedAt: '2026-03-20T00:00:00.000Z',
    },
    passwordHash: 'Compliance@2026',
  },
  {
    user: {
      id: 'usr-003',
      tenantId: 'tenant-001',
      email: 'auditor@secureline.in',
      firstName: 'Rahul',
      lastName: 'Kumar',
      fullName: 'Rahul Kumar',
      avatar: undefined,
      role: 'auditor',
      isActive: true,
      lastLoginAt: new Date().toISOString(),
      mfaEnabled: false,
      departments: ['Internal Audit'],
      permissions: [
        'dashboard:view',
        'controls:view',
        'risks:view',
        'audits:manage',
        'evidence:view',
        'findings:manage',
        'exceptions:view',
        'vendors:view',
        'frameworks:view',
        'reports:view',
      ],
      tenant: demoTenant,
      createdAt: '2024-09-01T00:00:00.000Z',
      updatedAt: '2026-03-20T00:00:00.000Z',
    },
    passwordHash: 'Auditor@2026',
  },
];

// ── Auth Functions (all gated on demo mode) ─────────────────

export function findUserByEmail(email: string): DemoUser | undefined {
  assertDemoMode();
  return demoUsers.find(
    (u) => u.user.email.toLowerCase() === email.toLowerCase(),
  );
}

export function validatePassword(demoUser: DemoUser, password: string): boolean {
  assertDemoMode();
  return demoUser.passwordHash === password;
}

/**
 * Minimal subject shape required to mint a demo token. Accepts a
 * full `UserWithTenant` or any narrower object that supplies the
 * four fields the edge middleware (F3) cares about.
 */
export interface DemoTokenSubject {
  readonly id: string;
  readonly tenantId: string;
  readonly role: string;
  readonly permissions: readonly string[];
}

export async function generateTokens(
  subject: DemoTokenSubject,
): Promise<AuthTokens> {
  assertDemoMode();
  const jwtSecret = getJwtSecret();
  const refreshSecret = getRefreshSecret();
  const audience = getAudience();
  const now = Math.floor(Date.now() / 1000);

  // SECURITY (F3): The access token carries tenant + role + the
  // permission list so the edge middleware can enforce route ACL
  // without a round-trip to the API. The refresh token stays minimal
  // (only `sub` + `type`) — refresh is only used to mint a new
  // access token, so leaking fewer claims limits blast radius.
  const accessToken = await new SignJWT({
    sub: subject.id,
    type: 'access',
    tid: subject.tenantId,
    role: subject.role,
    permissions: [...subject.permissions],
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(now)
    .setExpirationTime(ACCESS_TOKEN_EXPIRY)
    .setIssuer(JWT_ISSUER)
    .setAudience(audience)
    .sign(jwtSecret);

  const refreshToken = await new SignJWT({
    sub: subject.id,
    type: 'refresh',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(now)
    .setExpirationTime(REFRESH_TOKEN_EXPIRY)
    .setIssuer(JWT_ISSUER)
    .setAudience(audience)
    .sign(refreshSecret);

  return {
    accessToken,
    refreshToken,
    expiresIn: 14400, // 4 hours in seconds
  };
}

export async function verifyAccessToken(
  token: string,
): Promise<JWTPayload | null> {
  assertDemoMode();
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      issuer: JWT_ISSUER,
      audience: getAudience(),
    });
    if (payload.type !== 'access') return null;
    return payload;
  } catch {
    return null;
  }
}

export async function verifyRefreshToken(
  token: string,
): Promise<JWTPayload | null> {
  assertDemoMode();
  try {
    const { payload } = await jwtVerify(token, getRefreshSecret(), {
      issuer: JWT_ISSUER,
      audience: getAudience(),
    });
    if (payload.type !== 'refresh') return null;
    return payload;
  } catch {
    return null;
  }
}

export function findUserById(userId: string): DemoUser | undefined {
  assertDemoMode();
  return demoUsers.find((u) => u.user.id === userId);
}

export { demoTenant, demoUsers };
