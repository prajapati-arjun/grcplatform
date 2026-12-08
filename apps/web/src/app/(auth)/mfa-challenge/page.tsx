'use client';

/**
 * MFA challenge — step 2 of the 2-step login flow.
 *
 * Reached via the login page when the API returns
 * `{ mfaRequired: true, mfaToken, expiresIn }` from POST /auth/login.
 *
 * The mfaToken + a 6-digit TOTP code (or a recovery code in the
 * format XXXX-XXXX-XXXX) get POSTed to /auth/mfa/login. On success,
 * the auth store stores the real session tokens and the page pushes
 * to '/'.
 *
 * Guards:
 *  - If the store has no pendingMfa (e.g. user navigated here
 *    directly), redirect to /login.
 *  - The mfaToken expires in 5 minutes; we show a countdown so the
 *    user knows when to start over.
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Loader2, AlertCircle, KeyRound, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

function formatRemaining(ms: number): string {
  if (ms <= 0) return 'expired';
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function MfaChallengePage() {
  const router = useRouter();
  const { pendingMfa, completeMfaLogin, cancelMfaLogin, isLoading, error, clearError } = useAuth();
  const [code, setCode] = useState('');
  const [now, setNow] = useState(Date.now());

  // No challenge in progress → bounce to /login. Done in effect, not
  // during render, so we don't trip Next 15's hydration warnings.
  useEffect(() => {
    if (!pendingMfa) {
      router.replace('/login');
    }
  }, [pendingMfa, router]);

  // 1-second tick for the countdown.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!pendingMfa) return null;

  const remainingMs = pendingMfa.expiresAt - now;
  const expired = remainingMs <= 0;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (expired) return;
    clearError();
    try {
      await completeMfaLogin(code);
      // useAuth.completeMfaLogin pushes '/' on success.
    } catch {
      // Error is in the store; render below.
    }
  }

  function onCancel() {
    cancelMfaLogin();
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-6 h-6 text-indigo-600" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                Multi-factor verification
              </p>
              <h1 className="text-xl font-semibold text-slate-900 leading-tight">
                Enter your code
              </h1>
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            Open your authenticator app and enter the 6-digit code for{' '}
            <span className="font-medium text-slate-900">{pendingMfa.email}</span>.
            You can also use one of your recovery codes (format <code className="text-xs">XXXX-XXXX-XXXX</code>).
          </p>

          <p className="text-xs mt-2 text-slate-500">
            Window expires in <span className={expired ? 'text-rose-600 font-semibold' : 'font-medium text-slate-700'}>
              {formatRemaining(remainingMs)}
            </span>
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Verification code
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={20}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456 or A2B4-C8D1-E9F3"
                  disabled={isLoading || expired}
                  className="w-full pl-9 pr-3 py-2.5 text-base font-mono tracking-wider border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-sm text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                {error}
              </div>
            )}

            {expired && !error && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                Verification window expired. Sign in again to start a new challenge.
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || expired || code.length < 6}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              {expired ? 'Window expired' : 'Verify and sign in'}
            </button>

            <button
              type="button"
              onClick={onCancel}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Cancel and use a different account
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-[11px] text-slate-500">
          Lost your phone and recovery codes? Contact{' '}
          <a
            href="mailto:support@secureline.in"
            className="text-indigo-600 hover:text-indigo-700 underline underline-offset-2"
          >
            support@secureline.in
          </a>
        </p>
      </div>
    </main>
  );
}
