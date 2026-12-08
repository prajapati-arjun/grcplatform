'use client';

import Link from 'next/link';
import {
  CheckCircle2,
  Circle,
  Cloud,
  ScanSearch,
  AlertTriangle,
  Users,
  ArrowRight,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { useIntegrations } from '@/hooks/use-integrations';
import { ConnectDialog } from '@/components/integrations/connect-dialog';
import { api } from '@/lib/api-client';
import {
  useLiveFindings,
  useLiveDashboard,
} from '@/hooks/api';

/**
 * OnboardingChecklist — empty-state checklist shown on the dashboard
 * landing page for tenants that have not yet connected a cloud
 * provider. Closes LAUNCH_CHECKLIST B9.
 *
 * Detection logic
 * ───────────────
 * The checklist renders only when the tenant looks "fresh":
 *   • 0 integrations connected, AND
 *   • dashboard data is loaded (not in initial fetch state)
 *
 * Once the first integration appears we hide the component entirely.
 * No flag to dismiss — completing the steps IS the dismissal. This
 * keeps the dashboard clean for power users without adding a settings
 * toggle nobody asked for.
 *
 * Step model
 * ──────────
 *   1. Connect first cloud      — opens ConnectDialog
 *   2. Run first scan           — auto-fires when integration connects;
 *                                 we just wait for findings to appear
 *   3. Review first findings    — link to /findings
 *   4. Invite teammates         — link to /admin/users
 *
 * Each step has a derived status: `done | in_progress | todo`. The
 * derived states are weak signals — if a power user has manually
 * imported findings before connecting a cloud, the checklist will
 * still mark step 1 as "in progress" until they actually connect.
 * That's acceptable; the goal is to show direction, not to be a
 * pedantically accurate state machine.
 */

type StepStatus = 'done' | 'in_progress' | 'todo';

interface OnboardingStep {
  id: 1 | 2 | 3 | 4;
  title: string;
  description: string;
  icon: React.ElementType;
  cta: { label: string; onClick?: () => void; href?: string };
  status: StepStatus;
}

export function OnboardingChecklist() {
  const [connectOpen, setConnectOpen] = useState(false);
  const integrationsQuery = useIntegrations();
  const { data: dashboard } = useLiveDashboard();
  const { data: findings } = useLiveFindings();

  // Tenant-user count — drives the "Invite teammates" step. We only
  // need a boolean (is there > 1 user?), so we pull a tiny page and
  // read the total off the meta envelope. The list endpoint requires
  // TENANT_ADMIN / COMPLIANCE_MANAGER / SUPER_ADMIN — viewer-tier
  // accounts will 403, but those users don't see this checklist
  // anyway (it only shows for freshly-created tenants whose first
  // user is the admin).
  const usersQuery = useQuery({
    queryKey: ['onboarding', 'tenant-user-count'],
    queryFn: async () => {
      const { data } = await api.get<{
        data?: unknown[];
        meta?: { total?: number };
      }>('/users', { limit: 2 });
      const arr = Array.isArray(data?.data) ? data.data : [];
      return data?.meta?.total ?? arr.length;
    },
    staleTime: 60_000,
    retry: false,
  });

  // Coerce list shapes; the hook returns either an array or { data: [] }
  // depending on the API envelope. Either way we just want the count.
  const integrations = Array.isArray(integrationsQuery.data)
    ? integrationsQuery.data
    : (integrationsQuery.data as { data?: unknown[] } | undefined)?.data ?? [];
  const findingsCount = Array.isArray(findings) ? findings.length : 0;
  const dashLoading = !dashboard;
  const integrationsLoaded = !integrationsQuery.isLoading;

  // Hide once the user has at least one integration — they've graduated
  // past the onboarding flow.
  if (!integrationsLoaded || dashLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 mb-6">
        <div className="flex items-center gap-3 text-slate-500 text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          Checking your setup status…
        </div>
      </div>
    );
  }
  if (integrations.length > 0) {
    return null;
  }

  // Derive step statuses. No integration yet → step 1 is "todo", and
  // the downstream steps are also "todo" (they unlock as the user
  // progresses).
  const integrationsConnected = integrations.length > 0;
  const hasFindings = findingsCount > 0;
  // > 1 user means at least one teammate beyond the signup admin. If
  // the count query failed (403, network), default to false so the
  // step stays actionable rather than mis-marking it complete.
  const teammatesInvited = (usersQuery.data ?? 0) > 1;

  const steps: OnboardingStep[] = [
    {
      id: 1,
      title: 'Connect your first cloud account',
      description:
        'Link AWS, Azure, GCP, OCI, or Oracle DB so Secureline can start ' +
        'collecting compliance evidence automatically.',
      icon: Cloud,
      cta: { label: 'Connect cloud', onClick: () => setConnectOpen(true) },
      status: integrationsConnected ? 'done' : 'in_progress',
    },
    {
      id: 2,
      title: 'Run your first evidence sync',
      description:
        'Trigger a sync from the Integrations page to pull in your first ' +
        'batch of automated evidence.',
      icon: ScanSearch,
      cta: { label: 'Go to integrations', href: '/settings/integrations' },
      status: integrationsConnected ? (hasFindings ? 'done' : 'in_progress') : 'todo',
    },
    {
      id: 3,
      title: 'Review your first findings',
      description:
        'Findings are de-duplicated, mapped to controls, and ranked ' +
        'by severity. Triage from the Findings page or in-context on each control.',
      icon: AlertTriangle,
      cta: { label: 'Go to findings', href: '/findings' },
      status: hasFindings ? 'in_progress' : 'todo',
    },
    {
      id: 4,
      title: 'Invite your teammates',
      description:
        'Add auditors, control owners, and risk managers. Each role sees ' +
        'only what they need; cross-tenant isolation is enforced at the DB layer.',
      icon: Users,
      cta: { label: 'Invite teammates', href: '/admin/users' },
      status: teammatesInvited ? 'done' : 'todo',
    },
  ];

  const completed = steps.filter((s) => s.status === 'done').length;
  const total = steps.length;
  const percent = Math.round((completed / total) * 100);

  return (
    <>
      <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-blue-50 p-6 mb-6 shadow-sm">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-semibold mb-2">
              <Sparkles className="w-3 h-3" />
              GETTING STARTED
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Welcome to Secureline GRC
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Complete these 4 steps to see your compliance posture in under 10 minutes.
            </p>
          </div>
          <div className="text-right flex-shrink-0">
            <p className="text-2xl font-bold text-indigo-700">{percent}%</p>
            <p className="text-[11px] text-slate-500 uppercase tracking-wide font-semibold">
              {completed}/{total} complete
            </p>
          </div>
        </div>

        {/* Progress bar */}
        <div className="h-1.5 rounded-full bg-indigo-100 overflow-hidden mb-5">
          <div
            className="h-full bg-gradient-to-r from-indigo-500 to-blue-500 transition-all"
            style={{ width: `${percent}%` }}
          />
        </div>

        {/* Steps */}
        <ol className="space-y-3">
          {steps.map((step) => (
            <OnboardingStepCard key={step.id} step={step} />
          ))}
        </ol>
      </div>

      <ConnectDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        onSuccess={() => {
          // Refetch happens via the integrations hook's invalidation in
          // useCreateIntegration. The checklist will auto-hide when
          // `integrations.length` goes from 0 → 1.
          setConnectOpen(false);
        }}
      />
    </>
  );
}

// ── Step card ─────────────────────────────────────────────────

function OnboardingStepCard({ step }: { step: OnboardingStep }) {
  const StepIcon = step.icon;

  return (
    <li
      className={cn(
        'flex items-start gap-3 p-3 rounded-xl border bg-white transition-all',
        step.status === 'done'
          ? 'border-emerald-200 opacity-70'
          : step.status === 'in_progress'
            ? 'border-indigo-200 shadow-sm'
            : 'border-slate-200',
      )}
    >
      {/* Status circle */}
      <div className="flex-shrink-0 mt-0.5">
        {step.status === 'done' ? (
          <CheckCircle2 className="w-6 h-6 text-emerald-500" />
        ) : (
          <Circle
            className={cn(
              'w-6 h-6',
              step.status === 'in_progress' ? 'text-indigo-500' : 'text-slate-300',
            )}
          />
        )}
      </div>

      {/* Body */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <StepIcon
            className={cn(
              'w-4 h-4',
              step.status === 'todo' ? 'text-slate-400' : 'text-indigo-600',
            )}
          />
          <h3
            className={cn(
              'text-sm font-semibold',
              step.status === 'done' ? 'text-slate-500 line-through' : 'text-slate-900',
            )}
          >
            Step {step.id}. {step.title}
          </h3>
        </div>
        <p
          className={cn(
            'text-xs leading-relaxed',
            step.status === 'done' ? 'text-slate-400' : 'text-slate-600',
          )}
        >
          {step.description}
        </p>
      </div>

      {/* CTA */}
      <div className="flex-shrink-0">
        {step.status === 'done' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200">
            Done
          </span>
        ) : step.cta.href ? (
          <Link
            href={step.cta.href}
            className={cn(
              'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-all',
              step.status === 'in_progress'
                ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50',
            )}
          >
            {step.cta.label}
            <ArrowRight className="w-3 h-3" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={step.cta.onClick}
            className={cn(
              'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-all',
              step.status === 'in_progress'
                ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50',
            )}
          >
            {step.cta.label}
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>
    </li>
  );
}
