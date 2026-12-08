import { NextRequest, NextResponse } from 'next/server';
import {
  verifyRefreshToken,
  findUserById,
  generateTokens,
  isDemoMode,
} from '@/lib/auth-config';

function getBackendBaseUrl(): string {
  return process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
}

export async function POST(request: NextRequest) {
  // SECURITY (F2): Mock auth endpoint, demo-mode-only. See
  // `login/route.ts` for the full rationale.
  if (!isDemoMode()) {
    const body = await request.text();
    const upstream = await fetch(`${getBackendBaseUrl()}/auth/refresh`, {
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
    const { refreshToken } = body as { refreshToken?: string };

    if (!refreshToken) {
      return NextResponse.json(
        {
          message: 'Refresh token is required.',
          code: 'VALIDATION_ERROR',
          statusCode: 400,
        },
        { status: 400 }
      );
    }

    const payload = await verifyRefreshToken(refreshToken);
    if (!payload?.sub) {
      return NextResponse.json(
        {
          message: 'Invalid or expired refresh token.',
          code: 'TOKEN_INVALID',
          statusCode: 401,
        },
        { status: 401 }
      );
    }

    const demoUser = findUserById(payload.sub);
    if (!demoUser) {
      return NextResponse.json(
        {
          message: 'User not found.',
          code: 'USER_NOT_FOUND',
          statusCode: 401,
        },
        { status: 401 }
      );
    }

    // Generate new token pair — F3: pass full subject for aud + role claims.
    const tokens = await generateTokens({
      id: demoUser.user.id,
      tenantId: demoUser.user.tenantId,
      role: demoUser.user.role,
      permissions: demoUser.user.permissions,
    });

    return NextResponse.json({
      data: tokens,
      success: true,
    });
  } catch (error) {
    console.error('[Auth] Refresh error:', error);
    return NextResponse.json(
      {
        message: 'An internal error occurred.',
        code: 'INTERNAL_ERROR',
        statusCode: 500,
      },
      { status: 500 }
    );
  }
}
