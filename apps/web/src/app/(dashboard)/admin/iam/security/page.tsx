'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Key,
  Shield,
  Clock,
  Users,
  Lock,
  Eye,
  EyeOff,
  Save,
  RotateCcw,
  ChevronRight,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { usePasswordPolicy, useUpdatePasswordPolicy, type PasswordPolicy } from '@/hooks/api/use-iam';

// ── Helpers ───────────────────────────────────────────────────

function SectionCard({ icon: Icon, title, subtitle, children }: {
  icon: React.ElementType;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card p-0 overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100 bg-slate-50/60">
        <div className="p-2 bg-white rounded-lg border border-slate-200 shadow-sm">
          <Icon className="w-4 h-4 text-indigo-600" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
          <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
        </div>
      </div>
      <div className="p-5 space-y-4">{children}</div>
    </div>
  );
}

function ToggleRow({ label, description, checked, onChange, disabled }: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-slate-700">{label}</p>
        <p className="text-xs text-slate-400 mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative flex-shrink-0 w-10 h-5.5 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 disabled:opacity-40',
          checked ? 'bg-indigo-600' : 'bg-slate-200',
        )}
        style={{ height: '22px', width: '40px' }}
        role="switch"
        aria-checked={checked}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow-sm transition-transform',
            checked ? 'translate-x-[18px]' : 'translate-x-0',
          )}
        />
      </button>
    </div>
  );
}

function NumericField({ label, description, value, onChange, min, max, unit, disabled }: {
  label: string;
  description: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  unit?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-slate-700">{label}</p>
        <p className="text-xs text-slate-400 mt-0.5">{description}</p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <input
          type="number"
          min={min}
          max={max}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value))))}
          className="form-input w-20 text-right text-sm h-8 py-0 disabled:opacity-50"
        />
        {unit && <span className="text-xs text-slate-500 w-12">{unit}</span>}
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function SecurityPolicyPage() {
  const { setBreadcrumbs } = useUIStore();

  useEffect(() => {
    setBreadcrumbs([
      { label: 'IAM',             href: '/admin/iam' },
      { label: 'Security Policy', href: '/admin/iam/security' },
    ]);
  }, [setBreadcrumbs]);

  const { data: policy, isLoading, isError } = usePasswordPolicy();
  const updatePolicy = useUpdatePasswordPolicy();

  const [form, setForm] = useState<PasswordPolicy | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);

  // Initialise form when policy loads
  useEffect(() => {
    if (policy && !form) {
      setForm({ ...policy });
    }
  }, [policy, form]);

  function set<K extends keyof PasswordPolicy>(key: K, value: PasswordPolicy[K]) {
    setForm((f) => f ? { ...f, [key]: value } : f);
    setDirty(true);
    setSaved(false);
  }

  function reset() {
    if (policy) { setForm({ ...policy }); setDirty(false); }
  }

  async function save() {
    if (!form) return;
    try {
      await updatePolicy.mutateAsync({
        minLength:            form.min_length,
        requireUppercase:     form.require_uppercase,
        requireLowercase:     form.require_lowercase,
        requireNumbers:       form.require_numbers,
        requireSymbols:       form.require_symbols,
        maxAgeDays:           form.max_age_days,
        historyCount:         form.history_count,
        lockoutThreshold:     form.lockout_threshold,
        lockoutDurationMin:   form.lockout_duration_min,
        mfaRequired:          form.mfa_required,
        sessionTimeoutMin:    form.session_timeout_min,
        maxConcurrentSessions:form.max_concurrent_sessions,
      } as any);
      setDirty(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      alert(err?.response?.data?.message ?? err.message ?? 'Failed to save');
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (isError || !form) {
    return (
      <div className="card p-8 text-center text-slate-400">
        <AlertTriangle className="w-8 h-8 mx-auto mb-2 text-yellow-400" />
        <p>Failed to load security policy.</p>
      </div>
    );
  }

  // Strength score (0–4) for password policy preview
  const strength = [
    form.min_length >= 12,
    form.require_uppercase && form.require_lowercase,
    form.require_numbers,
    form.require_symbols,
  ].filter(Boolean).length;

  const strengthLabel = ['Weak', 'Fair', 'Good', 'Strong', 'Very Strong'][strength];
  const strengthCls   = ['bg-red-400', 'bg-orange-400', 'bg-yellow-400', 'bg-green-500', 'bg-emerald-600'][strength];

  return (
    <div className="max-w-[820px] space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
            <Link href="/admin/iam" className="hover:text-indigo-600">IAM</Link>
            <ChevronRight className="w-3 h-3" />
            <span>Security Policy</span>
          </div>
          <h1 className="heading-1">Password & Session Policy</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Org-wide security requirements applied to all tenant users
          </p>
        </div>
        <div className="flex items-center gap-2">
          {dirty && (
            <button onClick={reset} className="btn btn-secondary gap-2 text-sm h-9">
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
          <button
            onClick={save}
            disabled={!dirty || updatePolicy.isPending}
            className="btn btn-primary gap-2 text-sm h-9 disabled:opacity-50"
          >
            {updatePolicy.isPending
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : saved
              ? <CheckCircle2 className="w-3.5 h-3.5 text-green-300" />
              : <Save className="w-3.5 h-3.5" />}
            {saved ? 'Saved!' : 'Save Changes'}
          </button>
        </div>
      </div>

      {dirty && (
        <div className="flex items-center gap-2 rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-2.5 text-sm text-yellow-800">
          <Info className="w-4 h-4 flex-shrink-0" />
          You have unsaved changes. Save to apply the updated policy across all users.
        </div>
      )}

      {/* Password strength preview */}
      <div className="card p-4 flex items-center gap-4">
        <div className="flex-1">
          <p className="text-xs text-slate-500 mb-1.5">Password strength based on current settings</p>
          <div className="flex gap-1">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={cn('h-1.5 flex-1 rounded-full transition-colors', i < strength ? strengthCls : 'bg-slate-100')}
              />
            ))}
          </div>
        </div>
        <span className={cn(
          'text-xs font-semibold px-2.5 py-1 rounded-full',
          strength <= 1 ? 'bg-red-100 text-red-700' :
          strength === 2 ? 'bg-yellow-100 text-yellow-700' :
          'bg-green-100 text-green-700',
        )}>
          {strengthLabel}
        </span>
      </div>

      {/* Password Requirements */}
      <SectionCard icon={Key} title="Password Requirements" subtitle="Minimum complexity rules enforced at set/change time">
        <NumericField
          label="Minimum Length"
          description="Minimum number of characters required in any password."
          value={form.min_length}
          onChange={(v) => set('min_length', v)}
          min={6} max={128} unit="chars"
        />
        <div className="border-t border-slate-100 pt-4 space-y-3">
          <ToggleRow
            label="Require Uppercase Letters"
            description="Password must contain at least one A–Z character."
            checked={form.require_uppercase}
            onChange={(v) => set('require_uppercase', v)}
          />
          <ToggleRow
            label="Require Lowercase Letters"
            description="Password must contain at least one a–z character."
            checked={form.require_lowercase}
            onChange={(v) => set('require_lowercase', v)}
          />
          <ToggleRow
            label="Require Numbers"
            description="Password must contain at least one digit (0–9)."
            checked={form.require_numbers}
            onChange={(v) => set('require_numbers', v)}
          />
          <ToggleRow
            label="Require Special Characters"
            description="Password must contain at least one symbol (e.g. !@#$%)."
            checked={form.require_symbols}
            onChange={(v) => set('require_symbols', v)}
          />
        </div>
      </SectionCard>

      {/* Password Lifecycle */}
      <SectionCard icon={Clock} title="Password Lifecycle" subtitle="Expiry and history controls">
        <NumericField
          label="Password Expiry"
          description="Force password change after this many days. Set to 0 to disable expiry."
          value={form.max_age_days}
          onChange={(v) => set('max_age_days', v)}
          min={0} max={365} unit="days"
        />
        <NumericField
          label="Password History"
          description="Number of previous passwords users cannot reuse."
          value={form.history_count}
          onChange={(v) => set('history_count', v)}
          min={0} max={24} unit="passwords"
        />
      </SectionCard>

      {/* Lockout Policy */}
      <SectionCard icon={Lock} title="Account Lockout" subtitle="Brute-force protection settings">
        <NumericField
          label="Lockout Threshold"
          description="Number of consecutive failed logins before the account is locked."
          value={form.lockout_threshold}
          onChange={(v) => set('lockout_threshold', v)}
          min={1} max={20} unit="attempts"
        />
        <NumericField
          label="Lockout Duration"
          description="How long the account remains locked before automatic unlock. Set 0 for manual-only unlock."
          value={form.lockout_duration_min}
          onChange={(v) => set('lockout_duration_min', v)}
          min={0} max={1440} unit="minutes"
        />
      </SectionCard>

      {/* MFA */}
      <SectionCard icon={Shield} title="Multi-Factor Authentication" subtitle="Platform-wide MFA enforcement">
        <ToggleRow
          label="Require MFA for All Users"
          description="When enabled, users without MFA enrolled will be prompted to set it up on next login. Users already enrolled are unaffected."
          checked={form.mfa_required}
          onChange={(v) => set('mfa_required', v)}
        />
        {form.mfa_required && (
          <div className="flex items-start gap-2 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2.5 text-xs text-indigo-800">
            <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
            MFA enforcement is active. Users without an authenticator app enrolled will see a setup prompt at their next login.
          </div>
        )}
      </SectionCard>

      {/* Session Settings */}
      <SectionCard icon={Users} title="Session Management" subtitle="Controls for active session behaviour">
        <NumericField
          label="Session Timeout"
          description="Idle sessions are invalidated after this many minutes of inactivity."
          value={form.session_timeout_min}
          onChange={(v) => set('session_timeout_min', v)}
          min={5} max={1440} unit="minutes"
        />
        <NumericField
          label="Max Concurrent Sessions"
          description="Maximum number of simultaneous active sessions per user across all devices."
          value={form.max_concurrent_sessions}
          onChange={(v) => set('max_concurrent_sessions', v)}
          min={1} max={20} unit="sessions"
        />
      </SectionCard>

      {/* Footer save */}
      {dirty && (
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={reset} className="btn btn-secondary gap-2 text-sm">
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
          <button
            onClick={save}
            disabled={updatePolicy.isPending}
            className="btn btn-primary gap-2 text-sm"
          >
            {updatePolicy.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Changes
          </button>
        </div>
      )}
    </div>
  );
}
