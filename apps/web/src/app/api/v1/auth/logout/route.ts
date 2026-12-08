import { NextResponse } from 'next/server';

export async function POST() {
  // In demo mode, logout is handled client-side by clearing tokens.
  // This endpoint exists to prevent 404 errors from the frontend.
  return NextResponse.json({
    data: null,
    success: true,
    message: 'Logged out successfully.',
  });
}
