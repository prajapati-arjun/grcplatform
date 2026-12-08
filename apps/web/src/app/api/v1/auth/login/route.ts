import { NextRequest, NextResponse } from 'next/server';
import {
  findUserByEmail,
  validatePassword,
  generateTokens,
  isDemoMode,
} from '@/lib/auth-config';

function getBackendBaseUrl(): string {
  return process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
}

export async function POST(request: NextRequest) {
  // SECURITY (F2): This is a mock auth endpoint for demo / dev only.
  // When NEXT_PUBLIC_DEMO_MODE is not `true`, the endpoint 404s so
  // that it cannot be exercised in production even though Next.js
  // statically bundles every route. The underlying `auth-config`
  // helpers also hard-error on the same flag — this 404 is the
  // user-facing UX; the assertion in `auth-config` is defence in
  // depth.
  if (!isDemoMode()) {
    const body = await request.text();
    const upstream = await fetch(`${getBackendBaseUrl()}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      cache: 'no-store',
    });
    const payload = await upstream.text();
    return new NextResponse(payload, {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json' },
    });
  }
  try {
    const body = await request.json();
    const { email, password } = body as { email?: string; password?: string };

    // Validate input
    if (!email || !password) {
      return NextResponse.json(
        {
          message: 'Email and password are required.',
          code: 'VALIDATION_ERROR',
          statusCode: 400,
        },
        { status: 400 }
      );
    }

    // Find user
    const demoUser = findUserByEmail(email);
    if (!demoUser) {
      return NextResponse.json(
        {
          message: 'Invalid email or password.',
          code: 'INVALID_CREDENTIALS',
          statusCode: 401,
        },
        { status: 401 }
      );
    }

    // Check if user is active
    if (!demoUser.user.isActive) {
      return NextResponse.json(
        {
          message: 'Your account has been deactivated. Contact your administrator.',
          code: 'ACCOUNT_DISABLED',
          statusCode: 403,
        },
        { status: 403 }
      );
    }

    // Validate password
    if (!validatePassword(demoUser, password)) {
      return NextResponse.json(
        {
          message: 'Invalid email or password.',
          code: 'INVALID_CREDENTIALS',
          statusCode: 401,
        },
        { status: 401 }
      );
    }

    // Generate tokens — F3: pass the full user so the token carries
    // tid/role/permissions + aud claim for the edge middleware.
    const tokens = await generateTokens({
      id: demoUser.user.id,
      tenantId: demoUser.user.tenantId,
      role: demoUser.user.role,
      permissions: demoUser.user.permissions,
    });

    // Update last login
    demoUser.user.lastLoginAt = new Date().toISOString();

    return NextResponse.json({
      data: {
        user: demoUser.user,
        tokens,
      },
      success: true,
      message: 'Login successful.',
    });
  } catch (error) {
    console.error('[Auth] Login error:', error);
    return NextResponse.json(
      {
        message: 'An internal error occurred. Please try again.',
        code: 'INTERNAL_ERROR',
        statusCode: 500,
      },
      { status: 500 }
    );
  }
}
