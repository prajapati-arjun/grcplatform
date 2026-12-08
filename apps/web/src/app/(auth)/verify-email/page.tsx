'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Shield,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowRight,
  Mail,
} from 'lucide-react';
import { useAuthStore } from '@/stores/auth-store';
import { api } from '@/lib/api-client';

/**
 * /verify-email?token=…
 *
 * Lands here from the signup verification email. Calls the backend
 * /auth/verify-email, hydrates the auth store on success, and bounces
 * the user to the dashboard. Renders a static state while the request
 * is in flight so the user sees an immediate signal that something is
 * happening.
 *
 * Failure modes:
 *   - missing token   → "Open the link from your email"
 *   - expired         → "Request a new verification email" — Resend button
 *                       wired to POST /v1/auth/resend-verification.
 *                       Email is parsed from a `?email=` query param when
 *                       present; otherwise an inline input is shown.
 *   - consumed        → "Already verified — sign in"
 *   - invalid         → "Link is not valid"
 *
 * useSearchParams suspends — wrap the content in a Suspense boundary
 * so Next 14 can statically pre-render the surrounding shell.
 */

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<VerifyShell state="loading" message="Verifying your account…" />}>
      <VerifyEmailInner />
    </Suspense>
  );
}

function VerifyEmailInner() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const consumeRef = useRef(false);
  const completeSignupVerification = useAuthStore(
    (s) => s.completeSignupVerification,
  );

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    token ? 'loading' : 'error',
  );
  const [message, setMessage] = useState<string>(
    token
      ? 'Verifying your account…'
      : 'No verification token in the URL. Please open the link from your email.',
  );

  useEffect(() => {
    if (!token) return;
    if (consumeRef.current) return; // StrictMode double-invoke guard
    consumeRef.current = true;

    completeSignupVerification(token)
      .then(() => {
        setStatus('success');
        setMessage('Welcome to Secureline GRC. Taking you to your workspace…');
        window.setTimeout(() => router.push('/'), 1200);
      })
      .catch((err: { message?: string; code?: string }) => {
        setStatus('error');
        setMessage(
          err.message ??
            'We could not verify your account. The link may have expired.',
        );
      });
  }, [token, completeSignupVerification, router]);

  const initialEmail = params.get('email') ?? '';
  return <VerifyShell state={status} message={message} initialEmail={initialEmail} />;
}

function VerifyShell({
  state,
  message,
  initialEmail = '',
}: {
  state: 'loading' | 'success' | 'error';
  message: string;
  initialEmail?: string;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md text-center bg-white rounded-2xl border border-slate-200 p-10 shadow-sm">
        <div className="flex items-center justify-center gap-3 mb-6">
          <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <p className="font-bold text-slate-900 text-lg">Secureline GRC</p>
        </div>

        {state === 'loading' && (
          <>
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mx-auto mb-5">
              <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 mb-2">
              Verifying your account
            </h2>
            <p className="text-sm text-slate-600">{message}</p>
          </>
        )}

        {state === 'success' && (
          <>
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto mb-5">
              <CheckCircle2 className="w-7 h-7 text-emerald-600" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 mb-2">You&apos;re in</h2>
            <p className="text-sm text-slate-600 mb-6">{message}</p>
            <Loader2 className="w-4 h-4 text-slate-400 animate-spin mx-auto" />
          </>
        )}

        {state === 'error' && (
          <>
            <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center mx-auto mb-5">
              <XCircle className="w-7 h-7 text-red-600" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 mb-2">
              Couldn&apos;t verify your account
            </h2>
            <p className="text-sm text-slate-600 mb-5">{message}</p>

            <ResendVerificationCard initialEmail={initialEmail} />

            <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
              <Link
                href="/signup"
                className="inline-flex items-center justify-center h-10 px-4 rounded-xl text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Start over
                <ArrowRight className="ml-1.5 w-4 h-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center justify-center h-10 px-4 rounded-xl text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Sign in instead
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Resend block — shown on the error state. Always renders a
 * "Resend verification email" CTA. If the URL didn't carry an
 * `?email=…` param, the user types it in here. The backend never
 * confirms whether the email exists (anti-enumeration), so the
 * post-submit state always says "if an account exists, we sent it".
 */
function ResendVerificationCard({ initialEmail }: { initialEmail: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleResend() {
    setError(null);
    if (!email.trim() || !/^[^@]+@[^@]+\.[^@]+$/.test(email)) {
      setError('Enter the email address you signed up with.');
      return;
    }
    setSending(true);
    try {
      await api.post('/auth/resend-verification', { email: email.trim() });
      setSent(true);
    } catch (e) {
      const err = e as { message?: string };
      setError(err.message ?? 'Could not send a new link. Please try again.');
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2">
        <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <span>
          If an account exists for <strong>{email}</strong>, we&apos;ve sent a new verification link.
          Check your inbox (and spam folder) within the next minute.
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-left">
      <p className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
        <Mail className="w-3.5 h-3.5" />
        SEND A NEW LINK
      </p>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="flex-1 h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10"
          disabled={sending}
        />
        <button
          type="button"
          onClick={handleResend}
          disabled={sending}
          className="h-9 px-3 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-1.5"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Send'}
        </button>
      </div>
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </div>
  );
}
