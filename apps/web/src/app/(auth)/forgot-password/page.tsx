'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Shield,
  ShieldCheck,
  Mail,
  ArrowLeft,
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Clock,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';

// ── Schema ────────────────────────────────────────────────────

const forgotSchema = z.object({
  email: z
    .string()
    .min(1, 'Email is required')
    .email('Please enter a valid email address'),
});

type ForgotFormData = z.infer<typeof forgotSchema>;

// ── Component ─────────────────────────────────────────────────
//
// Visual contract matches /login so users don't feel like they
// landed on a different product. Left panel: dark navy with the
// same indigo/blue/violet gradient orbs. Right panel: clean light
// surface with identical input / button styling. When we eventually
// wire the real reset endpoint we'll keep the submit handler but the
// presentation stays stable.

export default function ForgotPasswordPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotFormData>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (data: ForgotFormData) => {
    setIsLoading(true);
    try {
      // Always resolve to success to defeat email enumeration. When
      // the real endpoint lands, keep this outer shape — the backend
      // will return the same response whether or not the email exists.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      setSubmittedEmail(data.email);
      setIsSubmitted(true);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Left Panel — Premium Branding (mirrors /login) */}
      <div className="hidden lg:flex lg:w-[48%] bg-[#0a0f1e] flex-col justify-between p-12 relative overflow-hidden">
        {/* Animated gradient orbs */}
        <div className="absolute inset-0" aria-hidden="true">
          <div className="absolute top-[-10%] right-[-5%] w-[500px] h-[500px] bg-indigo-600/20 rounded-full blur-[120px] animate-pulse" />
          <div
            className="absolute bottom-[-15%] left-[-10%] w-[600px] h-[600px] bg-blue-600/15 rounded-full blur-[140px] animate-pulse"
            style={{ animationDelay: '1s' }}
          />
          <div
            className="absolute top-[40%] left-[30%] w-[300px] h-[300px] bg-violet-500/10 rounded-full blur-[100px] animate-pulse"
            style={{ animationDelay: '2s' }}
          />
        </div>

        {/* Subtle grid overlay */}
        <div
          className="absolute inset-0 opacity-[0.03]"
          aria-hidden="true"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.4) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        {/* Floating security pills */}
        <div className="absolute top-[15%] right-[12%] flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 backdrop-blur-sm opacity-60">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[10px] font-medium text-emerald-400 tracking-wide">VERIFIED</span>
        </div>
        <div
          className="absolute bottom-[25%] right-[8%] flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 backdrop-blur-sm opacity-60"
        >
          <div
            className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"
            style={{ animationDelay: '0.5s' }}
          />
          <span className="text-[10px] font-medium text-blue-400 tracking-wide">TIME-LIMITED</span>
        </div>

        {/* Logo */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="text-white font-bold text-lg leading-none tracking-tight">Secureline</p>
            <p className="text-indigo-300/70 text-[10px] font-semibold tracking-[0.2em] uppercase mt-0.5">
              GRC Platform
            </p>
          </div>
        </div>

        {/* Hero content */}
        <div className="relative z-10 -mt-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 mb-6">
            <KeyRound className="w-3.5 h-3.5 text-indigo-400" />
            <span className="text-xs font-medium text-indigo-300">Secure Password Reset</span>
          </div>

          <h1 className="text-[2.75rem] font-bold text-white leading-[1.1] tracking-tight mb-5">
            Reset your
            <br />
            password
            <br />
            <span className="bg-gradient-to-r from-indigo-400 via-blue-400 to-cyan-400 bg-clip-text text-transparent">
              securely
            </span>
          </h1>

          <p className="text-slate-400 text-[15px] leading-relaxed max-w-sm mb-10">
            Reset links are time-limited, single-use, and sent only to verified addresses — so a
            lost password never becomes a security incident.
          </p>

          {/* Safeguards */}
          <div className="grid grid-cols-2 gap-3 max-w-md">
            {[
              { icon: Clock, label: 'Time-limited', desc: 'Link expires in 15 minutes' },
              { icon: Lock, label: 'Single-use', desc: 'Expires after first click' },
              { icon: ShieldCheck, label: 'Verified only', desc: 'Delivered to registered address' },
              { icon: Shield, label: 'Admin alert', desc: 'Workspace owner notified' },
            ].map(({ icon: Icon, label, desc }) => (
              <div
                key={label}
                className="flex items-start gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] backdrop-blur-sm"
              >
                <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Icon className="w-4 h-4 text-indigo-400" />
                </div>
                <div>
                  <p className="text-white text-sm font-medium leading-tight">{label}</p>
                  <p className="text-slate-500 text-[11px] mt-0.5">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Trust footer */}
        <div className="relative z-10 flex items-center gap-6">
          {['SOC 2 Type II', 'ISO 27001', 'GDPR', 'HIPAA'].map((cert) => (
            <div key={cert} className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3 h-3 text-emerald-500/60" />
              <span className="text-[11px] text-slate-500 font-medium">{cert}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right Panel — Form (mirrors /login) */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8">
        <div className="w-full max-w-[400px]">
          {/* Mobile logo */}
          <div className="lg:hidden flex items-center gap-3 mb-10">
            <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-slate-900 text-lg leading-none tracking-tight">Secureline</p>
              <p className="text-slate-400 text-[10px] font-semibold tracking-[0.15em] uppercase mt-0.5">
                GRC Platform
              </p>
            </div>
          </div>

          {/* Back link */}
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-slate-800 font-medium transition-colors mb-8"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Sign In
          </Link>

          {!isSubmitted ? (
            <>
              {/* Header */}
              <div className="mb-8">
                <h2 className="text-[1.625rem] font-bold text-slate-900 tracking-tight mb-1.5">
                  Reset password
                </h2>
                <p className="text-slate-500 text-sm leading-relaxed">
                  Enter the email associated with your workspace and we&apos;ll send you a secure
                  reset link.
                </p>
              </div>

              {/* Form */}
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Work Email
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <Mail
                        className={cn(
                          'w-[18px] h-[18px] transition-colors',
                          errors.email ? 'text-red-400' : 'text-slate-400'
                        )}
                      />
                    </div>
                    <input
                      {...register('email')}
                      id="email"
                      type="email"
                      autoComplete="email"
                      autoFocus
                      placeholder="you@company.com"
                      className={cn(
                        'w-full h-11 pl-11 pr-4 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 outline-none transition-all',
                        'focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10',
                        'hover:border-slate-300',
                        errors.email && 'border-red-300 focus:border-red-400 focus:ring-red-500/10'
                      )}
                    />
                  </div>
                  {errors.email && (
                    <p className="mt-1.5 text-xs text-red-500 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 flex-shrink-0" />
                      {errors.email.message}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className={cn(
                    'w-full h-11 rounded-xl text-sm font-semibold text-white transition-all flex items-center justify-center gap-2',
                    'bg-gradient-to-r from-indigo-600 to-blue-600',
                    'hover:from-indigo-700 hover:to-blue-700',
                    'shadow-md shadow-indigo-500/20 hover:shadow-lg hover:shadow-indigo-500/25',
                    'active:scale-[0.98]',
                    'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100'
                  )}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Sending reset link…
                    </>
                  ) : (
                    <>
                      Send reset link
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              {/* Security note */}
              <div className="mt-7 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-slate-400 mt-0.5 flex-shrink-0" />
                  <p className="text-[12px] text-slate-500 leading-relaxed">
                    For security we don&apos;t disclose whether an email is registered. If the
                    address exists in our system, a reset link will arrive within a few minutes.
                  </p>
                </div>
              </div>

              {/* Footer links */}
              <p className="mt-8 text-center text-xs text-slate-400 leading-relaxed">
                Remembered your password?{' '}
                <Link
                  href="/login"
                  className="text-indigo-600 hover:text-indigo-700 font-medium transition-colors"
                >
                  Sign in
                </Link>
              </p>
            </>
          ) : (
            /* ── Success state ──────────────────────────────────── */
            <div className="animate-in fade-in-50 duration-300">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mb-6 shadow-sm">
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              </div>

              <h2 className="text-[1.625rem] font-bold text-slate-900 tracking-tight mb-2">
                Check your email
              </h2>
              <p className="text-slate-500 text-sm leading-relaxed mb-6">
                If an account exists for{' '}
                <span className="font-semibold text-slate-700">{submittedEmail}</span>, we&apos;ve
                sent a reset link. It will expire in 15 minutes.
              </p>

              {/* Next steps */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden mb-6">
                {[
                  'Open the email from Secureline',
                  'Click the "Reset password" button',
                  'Choose a new password (min. 8 characters)',
                  'Sign in with your new credentials',
                ].map((step, idx) => (
                  <div
                    key={step}
                    className={cn(
                      'flex items-start gap-3 px-4 py-3',
                      idx > 0 && 'border-t border-slate-100'
                    )}
                  >
                    <div className="w-6 h-6 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <span className="text-[11px] font-bold text-indigo-600 tabular-nums">
                        {idx + 1}
                      </span>
                    </div>
                    <span className="text-[13px] text-slate-700 leading-relaxed pt-0.5">
                      {step}
                    </span>
                  </div>
                ))}
              </div>

              {/* Actions */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsSubmitted(false);
                    setSubmittedEmail('');
                  }}
                  className={cn(
                    'w-full h-11 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-all',
                    'bg-white border border-slate-200 text-slate-700',
                    'hover:bg-slate-50 hover:border-slate-300',
                    'active:scale-[0.98]'
                  )}
                >
                  <RefreshCw className="w-4 h-4 text-slate-500" />
                  Resend reset link
                </button>

                <Link
                  href="/login"
                  className={cn(
                    'w-full h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all',
                    'bg-gradient-to-r from-indigo-600 to-blue-600 text-white',
                    'hover:from-indigo-700 hover:to-blue-700',
                    'shadow-md shadow-indigo-500/20 hover:shadow-lg hover:shadow-indigo-500/25',
                    'active:scale-[0.98]'
                  )}
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to Sign In
                </Link>
              </div>

              {/* Didn't receive */}
              <div className="mt-7 p-3.5 rounded-xl bg-amber-50 border border-amber-100">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                  <p className="text-[12px] text-amber-800 leading-relaxed">
                    <span className="font-semibold">Didn&apos;t receive the email?</span> Check your
                    spam folder. If it&apos;s still missing, contact your workspace admin or reach
                    out to{' '}
                    <span className="font-medium">support@secureline.in</span>.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
