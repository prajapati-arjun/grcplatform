'use client';

import { useEffect } from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import Link from 'next/link';

/**
 * Dashboard error boundary — catches errors in any dashboard page
 * while preserving the layout shell (sidebar + topbar).
 * The AppShell wraps this, so sidebar/topbar remain functional.
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[DashboardError]', error);
  }, [error]);

  return (
    <div className="flex-1 flex items-center justify-center p-6 min-h-[60vh]">
      <div className="max-w-md w-full text-center space-y-5">
        <div className="w-14 h-14 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7 text-red-600" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Page Error</h1>
          <p className="text-sm text-slate-500 mt-1.5">
            This page encountered an error. Your other modules are unaffected.
          </p>
        </div>
        {process.env.NODE_ENV === 'development' && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-left">
            <p className="text-xs font-mono text-red-700 break-all">{error.message}</p>
          </div>
        )}
        {error.digest && (
          <p className="text-xs font-mono text-slate-400">Error ID: {error.digest}</p>
        )}
        <div className="flex items-center justify-center gap-3">
          <button
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow hover:bg-indigo-700 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
