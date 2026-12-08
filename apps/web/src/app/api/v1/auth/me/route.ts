import { NextRequest, NextResponse } from 'next/server';
import {
  verifyAccessToken,
  findUserById,
  isDemoMode,
} from '@/lib/auth-config';

function getBackendBaseUrl(): string {
  return process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
}

export async function GET(request: NextRequest) {
  // SECURITY (F2): Mock auth endpoint, demo-mode-only. See
  // `login/route.ts` for the full rationale.
  if (!isDemoMode()) {
    const auth = request.headers.get('authorization');
    const upstream = await fetch(`${getBackendBaseUrl()}/auth/me`, {
      method: 'GET',
      headers: auth ? { Authorization: auth } : undefined,
      cache: 'no-store',
    });
    const payload = await upstream.text();
    return new NextResponse(payload, {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json' },
    });
  }
  try {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        {
          message: 'Authentication required.',
          code: 'UNAUTHORIZED',
          statusCode: 401,
        },
        { status: 401 }
      );
    }

    const token = authHeader.slice(7);
    const payload = await verifyAccessToken(token);

    if (!payload?.sub) {
      return NextResponse.json(
        {
          message: 'Invalid or expired token.',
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
          statusCode: 404,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      data: demoUser.user,
      success: true,
    });
  } catch (error) {
    console.error('[Auth] Me error:', error);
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
