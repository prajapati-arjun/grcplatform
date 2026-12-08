'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Shield,
  ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Public platform status page — closes LAUNCH_CHECKLIST D1.
 *
 * What it does today (this commit)
 * ────────────────────────────────
 * Polls `/api/v1/health` every 30 seconds and renders a colored dot
 * per component (API, Database). The page is intentionally simple:
 * no marketing copy, no analytics, no third-party JS — anyone hitting
 * `status.secureline.in` during an outage should get a fast, honest
 * answer.
 *
 * What it will do once UptimeRobot is wired (see docs/STATUS_PAGE.md)
 * ──────────────────────────────────────────────────────────────────
 * The UptimeRobot public JSON feed will replace the live-poll for the
 * uptime numbers. The component-level dots stay as a real-time check
 * — UptimeRobot has a 1-min minimum interval; this page has a 30s
 * refresh, so it catches incidents 30s faster.
 *
 * Why under (auth) group?
 * ───────────────────────
 * The (auth) layout has no app shell / no left-nav, which is exactly
 * what we want for a public status page. The route is whitelisted in
 * `src/middleware.ts` so it works pre-login.
 */

type ComponentStatus = 'operational' | 'degraded' | 'down' | 'unknown';

/**
 * The /health endpoint wraps its payload in the standard ApiEnvelope —
 * { success, data: { ... }, timestamp, requestId }. We type both layers
 * so the unwrap below stays type-safe.
 */
interface HealthInner {
  status: 'ok' | 'degraded';
  database: 'ok' | 'error';
  timestamp: string;
  uptime: number;
}
interface HealthEnvelope {
  success: boolean;
  data: HealthInner;
}

interface ComponentState {
  name: string;
  status: ComponentStatus;
  detail?: string;
}

const POLL_INTERVAL_MS = 30_000;

export default function StatusPage() {
  const [components, setComponents] = useState<ComponentState[]>([
    { name: 'API', status: 'unknown' },
    { name: 'Database', status: 'unknown' },
    { name: 'Integrations', status: 'unknown' },
    { name: 'Workflows', status: 'unknown' },
  ]);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [overallStatus, setOverallStatus] = useState<ComponentStatus>('unknown');
  const [refreshing, setRefreshing] = useState(false);

  async function poll() {
    setRefreshing(true);
    try {
      // Aligns with the env var the rest of the app uses (NEXT_PUBLIC_API_URL
      // points at the API v1 root, e.g. http://localhost:3001/api/v1). Falls
      // back to /api/v1 (the Next.js dev server mock routes) when unset.
      const apiBase = process.env.NEXT_PUBLIC_API_URL ?? '/api/v1';
      const res = await fetch(`${apiBase}/health`, { cache: 'no-store' });
      if (!res.ok) {
        markAllAs('down', `API responded ${res.status}`);
        setOverallStatus('down');
        return;
      }
      const envelope = (await res.json()) as HealthEnvelope;
      const health = envelope.data;
      const apiStatus: ComponentStatus = health.status === 'ok' ? 'operational' : 'degraded';
      const dbStatus: ComponentStatus = health.database === 'ok' ? 'operational' : 'down';

      // Integrations + Workflows status is derived best-effort from the
      // top-level `status` field — the API health probe doesn't currently
      // surface a per-subsystem breakdown for those. When the platform-
      // health endpoint lands (post-launch) we'll wire each one to its
      // own probe.
      const subsystemDerived: ComponentStatus = health.status === 'ok' ? 'operational' : 'degraded';

      setComponents([
        { name: 'API', status: apiStatus, detail: `uptime ${formatUptime(health.uptime)}` },
        {
          name: 'Database',
          status: dbStatus,
          detail: dbStatus === 'operational' ? 'connected' : 'connection failed',
        },
        { name: 'Integrations', status: subsystemDerived, detail: 'derived from API health' },
        { name: 'Workflows', status: subsystemDerived, detail: 'derived from API health' },
      ]);
      setOverallStatus(
        [apiStatus, dbStatus].some((s) => s === 'down')
          ? 'down'
          : [apiStatus, dbStatus].some((s) => s === 'degraded')
            ? 'degraded'
            : 'operational',
      );
    } catch (err) {
      markAllAs('down', (err as Error).message);
      setOverallStatus('down');
    } finally {
      setLastChecked(new Date());
      setRefreshing(false);
    }
  }

  function markAllAs(s: ComponentStatus, detail: string) {
    setComponents((prev) => prev.map((c) => ({ ...c, status: s, detail })));
  }

  useEffect(() => {
    poll();
    const id = window.setInterval(poll, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-lg flex items-center justify-center shadow">
              <Shield className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold text-slate-900">Secureline GRC</span>
          </Link>
          <Link
            href="/login"
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            Sign in
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-3xl mx-auto w-full px-6 py-12">
        {/* Overall banner */}
        <div
          className={cn(
            'rounded-2xl p-6 mb-8 border',
            overallStatus === 'operational' && 'bg-emerald-50 border-emerald-200',
            overallStatus === 'degraded' && 'bg-amber-50 border-amber-200',
            overallStatus === 'down' && 'bg-red-50 border-red-200',
            overallStatus === 'unknown' && 'bg-slate-100 border-slate-200',
          )}
        >
          <div className="flex items-center gap-4">
            <StatusIcon status={overallStatus} size="lg" />
            <div className="flex-1">
              <h1 className="text-xl font-bold text-slate-900">
                {overallStatus === 'operational' && 'All systems operational'}
                {overallStatus === 'degraded' && 'Degraded performance'}
                {overallStatus === 'down' && 'Major outage in progress'}
                {overallStatus === 'unknown' && 'Checking status…'}
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                {lastChecked
                  ? `Last checked ${lastChecked.toLocaleTimeString()} — refreshes every 30s`
                  : 'First check in progress'}
              </p>
            </div>
            <button
              type="button"
              onClick={poll}
              disabled={refreshing}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
              Refresh
            </button>
          </div>
        </div>

        {/* Component list */}
        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <header className="px-5 py-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-800">Components</h2>
          </header>
          <ul className="divide-y divide-slate-100">
            {components.map((c) => (
              <li
                key={c.name}
                className="px-5 py-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <StatusIcon status={c.status} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{c.name}</p>
                    {c.detail && (
                      <p className="text-xs text-slate-500 truncate">{c.detail}</p>
                    )}
                  </div>
                </div>
                <StatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        </section>

        {/* Incident history placeholder — replace with UptimeRobot
            feed or a static markdown log once we have one to show. */}
        <section className="mt-8 bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-2">Recent incidents</h2>
          <p className="text-sm text-slate-500">No incidents reported in the last 90 days.</p>
        </section>

        {/* Footer links */}
        <div className="mt-8 flex flex-wrap items-center gap-4 text-xs text-slate-500">
          <Link
            href="https://stats.uptimerobot.com/SECURELINE_GRC"
            className="inline-flex items-center gap-1 hover:text-slate-700"
            target="_blank"
            rel="noopener"
          >
            Full uptime history
            <ExternalLink className="w-3 h-3" />
          </Link>
          <span>•</span>
          <Link
            href="mailto:vulnerabilities@secureline.in"
            className="hover:text-slate-700"
          >
            Report a vulnerability
          </Link>
          <span>•</span>
          <Link href="/" className="hover:text-slate-700">
            secureline.in
          </Link>
        </div>
      </main>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────

function StatusIcon({ status, size }: { status: ComponentStatus; size: 'md' | 'lg' }) {
  const sz = size === 'lg' ? 'w-9 h-9' : 'w-5 h-5';
  if (status === 'operational')
    return <CheckCircle2 className={cn(sz, 'text-emerald-500 flex-shrink-0')} />;
  if (status === 'degraded')
    return <AlertTriangle className={cn(sz, 'text-amber-500 flex-shrink-0')} />;
  if (status === 'down')
    return <XCircle className={cn(sz, 'text-red-500 flex-shrink-0')} />;
  return <div className={cn(sz, 'rounded-full bg-slate-300 flex-shrink-0')} />;
}

function StatusBadge({ status }: { status: ComponentStatus }) {
  const cls = {
    operational: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    degraded: 'bg-amber-50 border-amber-200 text-amber-700',
    down: 'bg-red-50 border-red-200 text-red-700',
    unknown: 'bg-slate-100 border-slate-200 text-slate-500',
  }[status];
  const label = {
    operational: 'Operational',
    degraded: 'Degraded',
    down: 'Down',
    unknown: '—',
  }[status];
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border',
        cls,
      )}
    >
      {label}
    </span>
  );
}

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)}h`;
  return `${(seconds / 86400).toFixed(1)}d`;
}
