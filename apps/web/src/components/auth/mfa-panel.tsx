'use client';

/**
 * MFA panel — drops into Settings → Security to let the signed-in
 * user enroll, view recovery-code count, regenerate codes, or disable
 * MFA on their own account.
 *
 * Backend contract (apps/api/src/modules/auth/mfa):
 *   GET    /v1/auth/mfa/status                 → enabled | disabled
 *   POST   /v1/auth/mfa/setup                  → secret + QR + 10 recovery codes (ONCE)
 *   POST   /v1/auth/mfa/verify                 → activates after first valid code
 *   POST   /v1/auth/mfa/disable                → requires fresh TOTP
 *   POST   /v1/auth/mfa/recovery-codes/regen   → fresh batch, requires fresh TOTP
 *
 * Recovery codes are shown plaintext exactly ONCE — same enrollment
 * page that displays the QR also displays them with a Copy button and
 * a "I've saved them" checkbox the user must tick before proceeding.
 */

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  ShieldOff,
  Loader2,
  AlertCircle,
  Copy,
  Check,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { api } from '@/lib/api-client';

interface MfaStatus {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesRemaining: number;
}

interface MfaSetupResult {
  secret: string;
  qrCodeDataUrl: string;
  recoveryCodes: string[];
  otpauthUri: string;
}

function unwrap<T>(raw: { data: { data: T } | T }): T {
  const d = raw.data as unknown;
  if (d && typeof d === 'object' && 'data' in d) {
    const inner = (d as { data: unknown }).data;
    if (inner !== undefined) return inner as T;
  }
  return d as T;
}

// ── status hook ──────────────────────────────────────────────

function useMfaStatus() {
  return useQuery({
    queryKey: ['auth', 'mfa', 'status'],
    queryFn: async () => {
      const res = await api.get<{ data: MfaStatus }>('/auth/mfa/status');
      return unwrap<MfaStatus>(res);
    },
    staleTime: 30_000,
  });
}

// ── panel ────────────────────────────────────────────────────

export function MfaPanel() {
  const { data: status, isLoading } = useMfaStatus();
  const [mode, setMode] = useState<'idle' | 'enroll' | 'disable' | 'regen'>('idle');

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-3 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading MFA status…
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-start gap-3">
          <div
            className={
              status?.enabled
                ? 'w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center flex-shrink-0'
                : 'w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center flex-shrink-0'
            }
          >
            {status?.enabled ? (
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
            ) : (
              <ShieldOff className="w-5 h-5 text-slate-500" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Two-factor authentication (TOTP)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 max-w-md">
              {status?.enabled
                ? `Enabled${
                    status.enabledAt
                      ? ` on ${new Date(status.enabledAt).toLocaleDateString()}`
                      : ''
                  }. ${status.recoveryCodesRemaining} recovery code${
                    status.recoveryCodesRemaining === 1 ? '' : 's'
                  } remaining.`
                : 'Add a second factor (authenticator app) on top of your password.'}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          {status?.enabled ? (
            <>
              <button
                onClick={() => setMode('regen')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                <RefreshCw className="w-3 h-3" />
                Regenerate codes
              </button>
              <button
                onClick={() => setMode('disable')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rose-200 hover:bg-rose-50 text-xs font-medium text-rose-700"
              >
                <ShieldOff className="w-3 h-3" />
                Disable
              </button>
            </>
          ) : (
            <button
              onClick={() => setMode('enroll')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-xs font-medium text-white"
            >
              <ShieldCheck className="w-3 h-3" />
              Enable MFA
            </button>
          )}
        </div>
      </div>

      {mode === 'enroll' && <EnrollFlow onClose={() => setMode('idle')} />}
      {mode === 'disable' && <DisableFlow onClose={() => setMode('idle')} />}
      {mode === 'regen' && <RegenFlow onClose={() => setMode('idle')} />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Enroll flow — POST /setup, show QR + codes, POST /verify
// ─────────────────────────────────────────────────────────────

function EnrollFlow({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [setupResult, setSetupResult] = useState<MfaSetupResult | null>(null);
  const [code, setCode] = useState('');
  const [savedAck, setSavedAck] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const setupMut = useMutation({
    mutationFn: async () => {
      const res = await api.post<{ data: MfaSetupResult }>('/auth/mfa/setup');
      return unwrap<MfaSetupResult>(res);
    },
    onSuccess: (data) => setSetupResult(data),
  });

  const verifyMut = useMutation({
    mutationFn: async (c: string) => {
      await api.post('/auth/mfa/verify', { code: c });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['auth', 'mfa', 'status'] });
      onClose();
    },
  });

  // Kick off setup automatically when this component mounts.
  if (!setupMut.isPending && !setupMut.isSuccess && !setupMut.isError) {
    setupMut.mutate();
  }

  if (setupMut.isPending) {
    return (
      <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-6 flex items-center justify-center text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin mr-2" />
        Generating secret + recovery codes…
      </div>
    );
  }

  if (setupMut.isError) {
    return (
      <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800 flex items-start gap-2">
        <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <div>
          Couldn&apos;t start MFA setup: {(setupMut.error as Error).message}
          <button onClick={onClose} className="ml-2 underline">
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (!setupResult) return null;

  return (
    <div className="space-y-5 mt-4 border-t border-slate-100 pt-5">
      <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-5">
        <div className="flex flex-col items-center">
          <img
            src={setupResult.qrCodeDataUrl}
            alt="Scan with your authenticator app"
            className="w-44 h-44 rounded-md border border-slate-200"
          />
          <p className="text-[11px] text-slate-500 mt-2">
            Scan with Google Authenticator, 1Password, Authy, etc.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Or enter this secret manually
            </label>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 break-all">
                {setupResult.secret}
              </code>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(setupResult.secret);
                  setCopiedSecret(true);
                  setTimeout(() => setCopiedSecret(false), 2000);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-xs hover:bg-slate-50"
              >
                {copiedSecret ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedSecret ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Recovery codes (you will not see these again)
            </label>
            <div className="grid grid-cols-2 gap-1.5 bg-amber-50 border border-amber-200 rounded-md p-2.5 font-mono text-[11px]">
              {setupResult.recoveryCodes.map((c, i) => (
                <code key={i} className="text-amber-900">
                  {c}
                </code>
              ))}
            </div>
            <button
              onClick={() => {
                navigator.clipboard.writeText(setupResult.recoveryCodes.join('\n'));
              }}
              className="mt-2 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-[11px] hover:bg-slate-50"
            >
              <Copy className="w-2.5 h-2.5" />
              Copy all codes
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={savedAck}
              onChange={(e) => setSavedAck(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            I have saved my recovery codes in a secure place.
          </label>
        </div>
      </div>

      <div className="border-t border-slate-100 pt-4">
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Enter the 6-digit code from your authenticator app to confirm
        </label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
              autoFocus
            />
          </div>
          <button
            onClick={() => verifyMut.mutate(code)}
            disabled={!savedAck || code.length !== 6 || verifyMut.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white"
          >
            {verifyMut.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Activate
          </button>
          <button
            onClick={onClose}
            className="px-3 py-2 text-sm text-slate-600 hover:text-slate-800"
          >
            Cancel
          </button>
        </div>
        {verifyMut.isError && (
          <p className="mt-2 text-xs text-rose-600 flex items-center gap-1">
            <AlertCircle className="w-3 h-3" />
            Invalid code. Try the next 30-second window.
          </p>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Disable flow
// ─────────────────────────────────────────────────────────────

function DisableFlow({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const mut = useMutation({
    mutationFn: async (c: string) => {
      await api.post('/auth/mfa/disable', { code: c });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['auth', 'mfa', 'status'] });
      onClose();
    },
  });

  return (
    <div className="space-y-3 mt-4 border-t border-slate-100 pt-4">
      <p className="text-sm text-slate-700">
        Enter a current 6-digit code to confirm you can still produce one. This stops a session-stealer from disabling MFA on a compromised account.
      </p>
      <div className="flex items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          placeholder="123456"
          className="flex-1 px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-100 focus:border-rose-400"
        />
        <button
          onClick={() => mut.mutate(code)}
          disabled={code.length !== 6 || mut.isPending}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-sm font-medium text-white"
        >
          {mut.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Disable MFA
        </button>
        <button onClick={onClose} className="px-3 py-2 text-sm text-slate-600 hover:text-slate-800">
          Cancel
        </button>
      </div>
      {mut.isError && (
        <p className="text-xs text-rose-600 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          Invalid code. MFA stays enabled.
        </p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Regenerate recovery codes
// ─────────────────────────────────────────────────────────────

function RegenFlow({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [newCodes, setNewCodes] = useState<string[] | null>(null);

  const mut = useMutation({
    mutationFn: async (c: string) => {
      const res = await api.post<{ data: { recoveryCodes: string[] } }>(
        '/auth/mfa/recovery-codes/regen',
        { code: c },
      );
      return unwrap<{ recoveryCodes: string[] }>(res);
    },
    onSuccess: (data) => {
      setNewCodes(data.recoveryCodes);
      qc.invalidateQueries({ queryKey: ['auth', 'mfa', 'status'] });
    },
  });

  if (newCodes) {
    return (
      <div className="space-y-3 mt-4 border-t border-slate-100 pt-4">
        <p className="text-sm text-slate-700">
          Here are your new recovery codes. Save them now — old codes are invalid.
        </p>
        <div className="grid grid-cols-2 gap-1.5 bg-amber-50 border border-amber-200 rounded-md p-2.5 font-mono text-[11px]">
          {newCodes.map((c, i) => (
            <code key={i} className="text-amber-900">
              {c}
            </code>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigator.clipboard.writeText(newCodes.join('\n'))}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-[11px] hover:bg-slate-50"
          >
            <Copy className="w-3 h-3" />
            Copy all
          </button>
          <button
            onClick={onClose}
            className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-xs font-medium text-white"
          >
            <Check className="w-3 h-3" />
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 mt-4 border-t border-slate-100 pt-4">
      <p className="text-sm text-slate-700">
        Enter a current 6-digit code to issue a fresh batch of 10 recovery codes. Old codes will stop working.
      </p>
      <div className="flex items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          placeholder="123456"
          className="flex-1 px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
        />
        <button
          onClick={() => mut.mutate(code)}
          disabled={code.length !== 6 || mut.isPending}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-sm font-medium text-white"
        >
          {mut.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Generate
        </button>
        <button onClick={onClose} className="px-3 py-2 text-sm text-slate-600 hover:text-slate-800">
          Cancel
        </button>
      </div>
      {mut.isError && (
        <p className="text-xs text-rose-600 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          Invalid code.
        </p>
      )}
    </div>
  );
}
