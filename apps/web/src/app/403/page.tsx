'use client';

/**
 * /403 — Access Denied landing page.
 *
 * This is where the edge middleware (`middleware.ts` + `route-acl.ts`)
 * redirects users who are authenticated but lack the role required
 * for a given path — e.g. a `control_owner` clicking a Settings link,
 * or a `compliance_manager` clicking Tenants.
 *
 * Before this page existed, the middleware redirected to `/403`, no
 * page answered, and Next.js rendered its default `not-found.tsx`
 * with "404: This page could not be found.". Customers reasonably
 * reported that as "the Administration menu is broken / 404s".
 *
 * This page is listed in `PUBLIC_PATHS` in `middleware.ts`, so the
 * middleware does not recurse on this route.
 *
 * Next.js 15 note: `useSearchParams()` triggers a CSR bailout during
 * static prerender unless it lives inside a `<Suspense>` boundary.
 * The outer component is therefore a thin Suspense wrapper and the
 * real UI lives in `ForbiddenContent`.
 */

import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ShieldAlert, ArrowLeft, Home } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin',
  tenant_admin: 'Tenant Admin',
  compliance_manager: 'Compliance Manager',
  control_owner: 'Control Owner',
  auditor: 'Auditor',
  viewer: 'Viewer',
};

function ForbiddenContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { user } = useAuth();

  // The middleware sets `?from=<path>` when it redirects here so the
  // page can echo back what the user tried to visit.
  const attempted = params?.get('from') ?? '';

  const roleLabel = user?.role ? ROLE_LABEL[user.role] ?? user.role : 'your role';

  return (
    <div className="max-w-lg w-full">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8 sm:p-10">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center flex-shrink-0">
            <ShieldAlert className="w-6 h-6 text-amber-600" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
              403 · Access Restricted
            </p>
            <h1 className="text-xl font-semibold text-slate-900 leading-tight">
              You don&apos;t have permission to view this page
            </h1>
          </div>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">
          This section is restricted by your organization&apos;s access policy.
          You are signed in as <span className="font-medium text-slate-900">{roleLabel}</span>,
          and this page requires a higher privilege (typically{' '}
          <span className="font-medium text-slate-900">Tenant Admin</span>
          {' '}or{' '}
          <span className="font-medium text-slate-900">Super Admin</span>).
        </p>

        {attempted && (
          <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
            <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold mb-0.5">
              Blocked path
            </p>
            <p className="text-xs text-slate-700 font-mono break-all">
              {attempted}
            </p>
          </div>
        )}

        <div className="mt-6 rounded-lg bg-indigo-50/60 border border-indigo-100 px-4 py-3">
          <p className="text-sm text-indigo-900">
            <span className="font-medium">Need access?</span>{' '}
            Ask your tenant administrator to grant the required role,
            then sign out and back in to refresh your session.
          </p>
        </div>

        <div className="mt-7 flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => router.back()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Go back
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition"
          >
            <Home className="w-4 h-4" />
            Return to dashboard
          </Link>
        </div>
      </div>

      <p className="mt-6 text-center text-[11px] text-slate-500">
        If you believe this is a bug, please contact{' '}
        <a
          href="mailto:support@secureline.in"
          className="text-indigo-600 hover:text-indigo-700 underline underline-offset-2"
        >
          support@secureline.in
        </a>
      </p>
    </div>
  );
}

/**
 * Static-prerender-friendly fallback. Renders the same shell as the
 * real content so the pre-hydration HTML does not shift the layout
 * once `useSearchParams` resolves client-side.
 */
function ForbiddenFallback() {
  return (
    <div className="max-w-lg w-full">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8 sm:p-10">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center flex-shrink-0">
            <ShieldAlert className="w-6 h-6 text-amber-600" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
              403 · Access Restricted
            </p>
            <h1 className="text-xl font-semibold text-slate-900 leading-tight">
              You don&apos;t have permission to view this page
            </h1>
          </div>
        </div>
        <p className="text-sm text-slate-600">Loading details…</p>
      </div>
    </div>
  );
}

export default function ForbiddenPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <Suspense fallback={<ForbiddenFallback />}>
        <ForbiddenContent />
      </Suspense>
    </main>
  );
}
