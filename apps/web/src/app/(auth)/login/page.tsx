'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  Fingerprint,
  ShieldCheck,
  Activity,
  Layers,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';

// ── Schema ────────────────────────────────────────────────────
//
// In dev, the backend routes login through DevAuthService which ONLY
// validates the email (it mints a JWT against the seeded user row
// without checking the password). Requiring ≥8 chars in the UI just
// turns "type anything" into a confusing form error, so in dev the
// password is optional. Production builds land on the real Keycloak
// /auth/login endpoint which DOES validate passwords — the stricter
// rule applies there.

const IS_DEV = process.env.NODE_ENV !== 'production';

const loginSchema = z.object({
  email: z
    .string()
    .min(1, 'Email is required')
    .email('Please enter a valid email address'),
  password: IS_DEV
    ? z.string().optional()
    : z
        .string()
        .min(1, 'Password is required')
        .min(8, 'Password must be at least 8 characters'),
});

type LoginFormData = z.infer<typeof loginSchema>;

// Seeded demo accounts — the real users created by prisma/seed.ts under
// the Acme Corporation tenant (which holds all the seeded data). They all
// share the default seed password. Exposed only under NODE_ENV !== 'production'.
const SEED_PASSWORD = 'Demo123!';
const DEMO_ACCOUNTS = [
  { email: 'admin@acme-corp.com', label: 'GRC Admin', role: 'GRC Admin', password: SEED_PASSWORD },
  { email: 'superadmin@acme-corp.com', label: 'Super Admin', role: 'Super Admin', password: SEED_PASSWORD },
  { email: 'riskmanager@acme-corp.com', label: 'Risk Manager', role: 'Risk Manager', password: SEED_PASSWORD },
  { email: 'auditor@acme-corp.com', label: 'Auditor', role: 'Auditor', password: SEED_PASSWORD },
  { email: 'controlowner@acme-corp.com', label: 'Control Owner', role: 'Control Owner', password: SEED_PASSWORD },
  { email: 'executive@acme-corp.com', label: 'Executive', role: 'Executive', password: SEED_PASSWORD },
] as const;

// ── Component ─────────────────────────────────────────────────

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const { login, isLoading, error, clearError } = useAuth();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const router = useRouter();

  const onSubmit = async (data: LoginFormData) => {
    clearError();
    try {
      // login() resolves with 'session' for normal login (it has
      // already pushed '/'), or 'mfa-required' when the user has
      // MFA active. In the MFA branch we route to /mfa-challenge,
      // which reads pendingMfa from the auth store.
      const outcome = await login({
        email: data.email,
        password: data.password ?? '',
      });
      if (outcome === 'mfa-required') {
        router.push('/mfa-challenge');
      }
    } catch {
      // Error is already set in the store
    }
  };

  // Dev-only: one-click login as a seeded demo user.
  const quickLogin = async (email: string, password: string) => {
    clearError();
    setValue('email', email);
    setValue('password', password);
    try {
      const outcome = await login({ email, password });
      if (outcome === 'mfa-required') {
        router.push('/mfa-challenge');
      }
    } catch {
      // Error surfaces via the `error` state from the store.
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Left Panel — Premium Branding */}
      <div className="hidden lg:flex lg:w-[48%] bg-[#0a0f1e] flex-col justify-between p-12 relative overflow-hidden">
        {/* Animated gradient orbs */}
        <div className="absolute inset-0">
          <div className="absolute top-[-10%] right-[-5%] w-[500px] h-[500px] bg-indigo-600/20 rounded-full blur-[120px] animate-pulse" />
          <div className="absolute bottom-[-15%] left-[-10%] w-[600px] h-[600px] bg-blue-600/15 rounded-full blur-[140px] animate-pulse" style={{ animationDelay: '1s' }} />
          <div className="absolute top-[40%] left-[30%] w-[300px] h-[300px] bg-violet-500/10 rounded-full blur-[100px] animate-pulse" style={{ animationDelay: '2s' }} />
        </div>

        {/* Subtle grid overlay */}
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.4) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        {/* Floating security indicators (decorative) */}
        <div className="absolute top-[15%] right-[12%] flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 backdrop-blur-sm opacity-60">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[10px] font-medium text-emerald-400 tracking-wide">ENCRYPTED</span>
        </div>
        <div className="absolute bottom-[25%] right-[8%] flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 backdrop-blur-sm opacity-60">
          <div className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" style={{ animationDelay: '0.5s' }} />
          <span className="text-[10px] font-medium text-blue-400 tracking-wide">MONITORED</span>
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
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
            <span className="text-xs font-medium text-indigo-300">Enterprise Security Platform</span>
          </div>

          <h1 className="text-[2.75rem] font-bold text-white leading-[1.1] tracking-tight mb-5">
            Unified
            <br />
            Governance, Risk
            <br />
            <span className="bg-gradient-to-r from-indigo-400 via-blue-400 to-cyan-400 bg-clip-text text-transparent">
              & Compliance
            </span>
          </h1>

          <p className="text-slate-400 text-[15px] leading-relaxed max-w-sm mb-10">
            Centralize compliance programs, automate control testing, and gain real-time visibility into your security posture across all cloud environments.
          </p>

          {/* Feature cards */}
          <div className="grid grid-cols-2 gap-3 max-w-md">
            {[
              { icon: Layers, label: 'Multi-Framework', desc: 'SOC 2, ISO, NIST, HIPAA' },
              { icon: Activity, label: 'Integrations', desc: 'Automated evidence collection' },
              { icon: Fingerprint, label: 'Audit Workflows', desc: 'Audit planning & fieldwork' },
              { icon: ShieldCheck, label: 'Risk Register', desc: 'Quantified risk scoring' },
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

        {/* Trust badges */}
        <div className="relative z-10 flex items-center gap-6">
          {['SOC 2 Type II', 'ISO 27001', 'GDPR', 'HIPAA'].map((cert, i) => (
            <div key={cert} className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3 h-3 text-emerald-500/60" />
              <span className="text-[11px] text-slate-500 font-medium">{cert}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right Panel — Login Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8">
        <div className="w-full max-w-[400px]">
          {/* Mobile logo */}
          <div className="lg:hidden flex items-center gap-3 mb-10">
            <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-slate-900 text-lg leading-none tracking-tight">Secureline</p>
              <p className="text-slate-400 text-[10px] font-semibold tracking-[0.15em] uppercase mt-0.5">GRC Platform</p>
            </div>
          </div>

          {/* Header */}
          <div className="mb-8">
            <h2 className="text-[1.625rem] font-bold text-slate-900 tracking-tight mb-1.5">
              Welcome back
            </h2>
            <p className="text-slate-500 text-sm">
              Sign in to access your GRC workspace
            </p>
          </div>

          {/* Error alert */}
          {error && (
            <div className="mb-6 flex items-start gap-3 p-3.5 rounded-xl bg-red-50 border border-red-100">
              <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-red-600">{error}</p>
            </div>
          )}

          {/* Form */}
          {/*
            SECURITY: method="POST" is defence-in-depth against credential
            leakage into the URL. React Hook Form's onSubmit normally
            preventDefaults the native submission, but if JS hydration
            fails (e.g. strict CSP blocks inline scripts, network error,
            user disabled JS, extension interferes), the browser falls
            back to the native submit path. Without method="POST", the
            native default is GET — which serialises the email and
            password into the URL query string, leaking them into browser
            history, Referer headers, and server access logs. With POST
            the credentials still go out, but only in the request body,
            and land on a route that returns 405 — no exposure.
          */}
          <form
            onSubmit={handleSubmit(onSubmit)}
            method="POST"
            action="/login"
            className="space-y-5"
            noValidate
          >
            {/* Email */}
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Mail className="w-[18px] h-[18px] text-slate-400" />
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
                <p className="text-xs text-red-500 mt-1.5">{errors.email.message}</p>
              )}
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-indigo-600 hover:text-indigo-700 font-medium transition-colors"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Lock className="w-[18px] h-[18px] text-slate-400" />
                </div>
                <input
                  {...register('password')}
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className={cn(
                    'w-full h-11 pl-11 pr-11 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 outline-none transition-all',
                    'focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10',
                    'hover:border-slate-300',
                    errors.password && 'border-red-300 focus:border-red-400 focus:ring-red-500/10'
                  )}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p className="text-xs text-red-500 mt-1.5">{errors.password.message}</p>
              )}
            </div>

            {/* Submit */}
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
                  Signing in...
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="relative my-7">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-4 bg-slate-50 text-slate-400 font-medium">
                or continue with
              </span>
            </div>
          </div>

          {/* SSO Button */}
          <button
            type="button"
            className={cn(
              'w-full h-11 rounded-xl text-sm font-medium flex items-center justify-center gap-2.5 transition-all',
              'bg-white border border-slate-200 text-slate-700',
              'hover:bg-slate-50 hover:border-slate-300',
              'active:scale-[0.98]'
            )}
            onClick={() => {
              window.location.href = '/api/v1/auth/sso';
            }}
          >
            <Fingerprint className="w-[18px] h-[18px] text-slate-500" />
            Single Sign-On (SSO)
          </button>

          {/* Demo-mode credentials. Dev builds only — Next.js inlines
              the NODE_ENV check at build time so this entire block is
              tree-shaken out of production bundles. */}
          {IS_DEV && (
            <div className="mt-6 p-4 rounded-xl bg-indigo-50/60 border border-indigo-100">
              <div className="flex items-start gap-2.5 mb-3">
                <CheckCircle2 className="w-4 h-4 text-indigo-600 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-indigo-900">Seeded accounts</p>
                  <p className="text-[11px] text-indigo-700/80 leading-relaxed mt-0.5">
                    Acme Corporation demo users (password {SEED_PASSWORD}). Click to sign in.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    disabled={isLoading}
                    onClick={() => quickLogin(account.email, account.password)}
                    className={cn(
                      'text-left px-2.5 py-1.5 rounded-lg bg-white/70 border border-indigo-100/70 transition-all',
                      'hover:bg-white hover:border-indigo-200 hover:shadow-sm',
                      'disabled:opacity-50 disabled:cursor-not-allowed'
                    )}
                  >
                    <p className="text-[11px] font-semibold text-slate-800 leading-tight">
                      {account.label}
                    </p>
                    <p className="text-[10px] text-slate-500 leading-tight mt-0.5 truncate">
                      {account.email}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sign-up link */}
          <p className="mt-6 text-center text-sm text-slate-600">
            Don&apos;t have an account?{' '}
            <Link
              href="/signup"
              className="text-indigo-600 hover:text-indigo-700 font-medium"
            >
              Start a 14-day trial
            </Link>
          </p>

          {/* Footer */}
          <p className="mt-6 text-center text-xs text-slate-400 leading-relaxed">
            By signing in, you agree to our{' '}
            <Link href="/terms" className="text-slate-500 hover:text-indigo-600 underline underline-offset-2 transition-colors">
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link href="/privacy" className="text-slate-500 hover:text-indigo-600 underline underline-offset-2 transition-colors">
              Privacy Policy
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
