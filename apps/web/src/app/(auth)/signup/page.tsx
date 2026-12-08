'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Eye,
  EyeOff,
  Shield,
  Lock,
  Mail,
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Building2,
  User,
  Globe,
  XCircle,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/utils';

// ── Schema ────────────────────────────────────────────────────
//
// Mirrors apps/api/src/modules/auth/signup/dto/signup.dto.ts — keep
// the rules in sync. Backend re-validates so the client form is
// strictly a UX layer.

const signupSchema = z.object({
  firstName: z.string().min(1, 'First name is required').max(80),
  lastName: z.string().min(1, 'Last name is required').max(80),
  email: z
    .string()
    .min(1, 'Email is required')
    .email('Please enter a valid email address'),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(200)
    .regex(/[A-Za-z]/, 'Must contain at least one letter')
    .regex(/[0-9]/, 'Must contain at least one digit'),
  companyName: z.string().min(1, 'Company name is required').max(160),
  slug: z
    .string()
    .regex(
      /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/,
      '3-40 lowercase letters, digits, dashes — no leading/trailing dash',
    ),
});

type SignupFormData = z.infer<typeof signupSchema>;

// ── Slug availability hook ────────────────────────────────────
//
// Debounced live check against GET /v1/auth/slug-available?slug=…
// Three states beyond idle: checking, available, taken/reserved/bad.

type SlugVerdict =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available' }
  | { state: 'unavailable'; reason: 'reserved' | 'taken' | 'bad_format'; message: string };

function useSlugAvailability(slug: string): SlugVerdict {
  const [verdict, setVerdict] = useState<SlugVerdict>({ state: 'idle' });

  useEffect(() => {
    if (!slug || slug.length < 3) {
      setVerdict({ state: 'idle' });
      return;
    }
    let cancelled = false;
    setVerdict({ state: 'checking' });
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.get<{
          data: {
            available: boolean;
            reason?: 'reserved' | 'taken' | 'bad_format';
            message?: string;
          };
        }>(`/auth/slug-available`, { params: { slug } });
        if (cancelled) return;
        const body = res.data.data;
        if (body.available) {
          setVerdict({ state: 'available' });
        } else {
          setVerdict({
            state: 'unavailable',
            reason: body.reason ?? 'bad_format',
            message: body.message ?? 'Not available',
          });
        }
      } catch {
        if (!cancelled) setVerdict({ state: 'idle' });
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [slug]);

  return verdict;
}

// ── Page ──────────────────────────────────────────────────────

export default function SignupPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{ email: string } | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<SignupFormData>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      companyName: '',
      slug: '',
    },
  });

  const slug = watch('slug');
  const slugVerdict = useSlugAvailability(slug);

  const onSubmit = async (data: SignupFormData) => {
    setServerError(null);
    if (slugVerdict.state === 'unavailable') {
      setServerError(slugVerdict.message);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post<{
        data: { status: 'verification_email_sent'; email: string };
      }>('/auth/signup', data);
      setSubmitted({ email: res.data.data.email });
    } catch (err: unknown) {
      const apiErr = err as { message?: string; code?: string };
      setServerError(apiErr.message ?? 'Could not create your account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Success state — "check your inbox" ──────────────────────
  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md text-center bg-white rounded-2xl border border-slate-200 p-10 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto mb-5">
            <Mail className="w-7 h-7 text-emerald-600" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">Check your inbox</h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            We sent a verification link to{' '}
            <span className="font-semibold text-slate-900">{submitted.email}</span>.
            Click it to activate your workspace.
          </p>
          <p className="text-xs text-slate-500 leading-relaxed mb-6">
            The link is valid for 24 hours and can be used only once. Didn&apos;t get it?
            Check your spam folder or wait a minute — emails sometimes take a moment to arrive.
          </p>
          <Link
            href="/login"
            className="inline-flex items-center justify-center text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            Back to sign in
            <ArrowRight className="ml-1 w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  // ── Form ────────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Left Panel — Branding (mirrors /login) */}
      <div className="hidden lg:flex lg:w-[44%] bg-[#0a0f1e] flex-col justify-between p-12 relative overflow-hidden">
        <div className="absolute inset-0">
          <div className="absolute top-[-10%] right-[-5%] w-[500px] h-[500px] bg-indigo-600/20 rounded-full blur-[120px]" />
          <div className="absolute bottom-[-15%] left-[-10%] w-[600px] h-[600px] bg-blue-600/15 rounded-full blur-[140px]" />
        </div>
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
        <div className="relative z-10">
          <h1 className="text-[2.5rem] font-bold text-white leading-[1.1] tracking-tight mb-5">
            Start your
            <br />
            <span className="bg-gradient-to-r from-indigo-400 via-blue-400 to-cyan-400 bg-clip-text text-transparent">
              GRC workspace
            </span>
          </h1>
          <p className="text-slate-400 text-[15px] leading-relaxed max-w-sm mb-8">
            14-day trial. No credit card. Connect your first cloud account in under
            five minutes and see your compliance posture before lunch.
          </p>
          <ul className="space-y-3 max-w-md">
            {[
              'SOC 2, ISO 27001, NIST, HIPAA out of the box',
              'AWS / Azure / GCP / OCI / Oracle DB connectors',
              'Multi-tenant isolation with row-level security',
              'Automated compliance evidence collection',
            ].map((feat) => (
              <li key={feat} className="flex items-start gap-3 text-sm text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
                {feat}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative z-10 flex items-center gap-6">
          {['SOC 2 Type II', 'ISO 27001', 'GDPR', 'HIPAA'].map((cert) => (
            <div key={cert} className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3 h-3 text-emerald-500/60" />
              <span className="text-[11px] text-slate-500 font-medium">{cert}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right Panel — Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8 overflow-y-auto">
        <div className="w-full max-w-[440px] py-8">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <p className="font-bold text-slate-900 text-lg">Secureline</p>
          </div>

          <h2 className="text-[1.625rem] font-bold text-slate-900 tracking-tight mb-1.5">
            Create your workspace
          </h2>
          <p className="text-slate-500 text-sm mb-7">
            Already have an account?{' '}
            <Link
              href="/login"
              className="text-indigo-600 hover:text-indigo-700 font-medium"
            >
              Sign in
            </Link>
          </p>

          {serverError && (
            <div className="mb-5 flex items-start gap-3 p-3.5 rounded-xl bg-red-50 border border-red-100">
              <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-red-600">{serverError}</p>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {/* Name row */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  First name
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <User className="w-[18px] h-[18px] text-slate-400" />
                  </div>
                  <input
                    {...register('firstName')}
                    type="text"
                    autoComplete="given-name"
                    placeholder="Ada"
                    className={cn(
                      'w-full h-11 pl-11 pr-3 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 outline-none transition-all',
                      'focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10',
                      errors.firstName && 'border-red-300',
                    )}
                  />
                </div>
                {errors.firstName && (
                  <p className="text-xs text-red-500 mt-1">{errors.firstName.message}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Last name
                </label>
                <input
                  {...register('lastName')}
                  type="text"
                  autoComplete="family-name"
                  placeholder="Lovelace"
                  className={cn(
                    'w-full h-11 px-3.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 outline-none transition-all',
                    'focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10',
                    errors.lastName && 'border-red-300',
                  )}
                />
                {errors.lastName && (
                  <p className="text-xs text-red-500 mt-1">{errors.lastName.message}</p>
                )}
              </div>
            </div>

            {/* Email */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Work email
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Mail className="w-[18px] h-[18px] text-slate-400" />
                </div>
                <input
                  {...register('email')}
                  type="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  className={cn(
                    'w-full h-11 pl-11 pr-4 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 outline-none transition-all',
                    'focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10',
                    errors.email && 'border-red-300',
                  )}
                />
              </div>
              {errors.email && (
                <p className="text-xs text-red-500 mt-1">{errors.email.message}</p>
              )}
            </div>

            {/* Password */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Lock className="w-[18px] h-[18px] text-slate-400" />
                </div>
                <input
                  {...register('password')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="At least 10 characters"
                  className={cn(
                    'w-full h-11 pl-11 pr-11 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 outline-none transition-all',
                    'focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10',
                    errors.password && 'border-red-300',
                  )}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                </button>
              </div>
              {errors.password && (
                <p className="text-xs text-red-500 mt-1">{errors.password.message}</p>
              )}
            </div>

            {/* Company */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Company name
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Building2 className="w-[18px] h-[18px] text-slate-400" />
                </div>
                <input
                  {...register('companyName')}
                  type="text"
                  autoComplete="organization"
                  placeholder="Acme Corp"
                  className={cn(
                    'w-full h-11 pl-11 pr-4 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 outline-none transition-all',
                    'focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10',
                    errors.companyName && 'border-red-300',
                  )}
                />
              </div>
              {errors.companyName && (
                <p className="text-xs text-red-500 mt-1">{errors.companyName.message}</p>
              )}
            </div>

            {/* Slug */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Workspace URL
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Globe className="w-[18px] h-[18px] text-slate-400" />
                </div>
                <input
                  {...register('slug')}
                  type="text"
                  placeholder="acme-corp"
                  className={cn(
                    'w-full h-11 pl-11 pr-32 text-sm font-mono bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 outline-none transition-all',
                    'focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10',
                    (errors.slug || slugVerdict.state === 'unavailable') && 'border-red-300',
                    slugVerdict.state === 'available' && 'border-emerald-300',
                  )}
                />
                <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center gap-2 pointer-events-none">
                  <span className="text-xs text-slate-400 font-mono">.grc.secureline.in</span>
                  {slugVerdict.state === 'checking' && (
                    <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />
                  )}
                  {slugVerdict.state === 'available' && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  )}
                  {slugVerdict.state === 'unavailable' && (
                    <XCircle className="w-4 h-4 text-red-500" />
                  )}
                </div>
              </div>
              {errors.slug && (
                <p className="text-xs text-red-500 mt-1">{errors.slug.message}</p>
              )}
              {!errors.slug && slugVerdict.state === 'unavailable' && (
                <p className="text-xs text-red-500 mt-1">{slugVerdict.message}</p>
              )}
              {!errors.slug && slugVerdict.state === 'available' && (
                <p className="text-xs text-emerald-600 mt-1">Available</p>
              )}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={submitting || slugVerdict.state === 'unavailable'}
              className={cn(
                'w-full h-11 rounded-xl text-sm font-semibold text-white transition-all flex items-center justify-center gap-2 mt-2',
                'bg-gradient-to-r from-indigo-600 to-blue-600',
                'hover:from-indigo-700 hover:to-blue-700',
                'shadow-md shadow-indigo-500/20 hover:shadow-lg hover:shadow-indigo-500/25',
                'active:scale-[0.98]',
                'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100',
              )}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Creating workspace…
                </>
              ) : (
                <>
                  Create workspace
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-400 leading-relaxed">
            By creating an account, you agree to our{' '}
            <Link
              href="/terms"
              className="text-slate-500 hover:text-indigo-600 underline underline-offset-2"
            >
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link
              href="/privacy"
              className="text-slate-500 hover:text-indigo-600 underline underline-offset-2"
            >
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
