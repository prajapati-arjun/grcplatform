'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle,
  XCircle,
  AlertTriangle,
  ChevronRight,
  ArrowLeft,
  BarChart3,
  Upload,
  TrendingUp,
  Shield,
  AlertCircle,
} from 'lucide-react';
import { cn, getHealthScoreBarColor, getHealthScoreColor } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useMyFrameworks, useFrameworkRequirements, useCompliancePosture } from '@/hooks/api';
import type { MyFramework } from '@/hooks/api';
import { useAuthStore } from '@/stores/auth-store';
import { Button } from '@/components/ui/button';
import { ImportFrameworkDialog } from '@/components/compliance/import-framework-dialog';

// ── Compliance Status Badge ───────────────────────────────────

function ComplianceStatusBadge({ status }: { status: string }) {
  const config = {
    compliant: { icon: CheckCircle, label: 'Compliant', cls: 'text-green-600 bg-green-50 border-green-200' },
    partial: { icon: AlertTriangle, label: 'Partial', cls: 'text-yellow-600 bg-yellow-50 border-yellow-200' },
    non_compliant: { icon: XCircle, label: 'Non-Compliant', cls: 'text-red-600 bg-red-50 border-red-200' },
    not_applicable: { icon: CheckCircle, label: 'N/A', cls: 'text-slate-400 bg-slate-50 border-slate-200' },
  }[status] ?? { icon: AlertTriangle, label: status, cls: 'text-slate-400 bg-slate-50 border-slate-200' };

  const Icon = config.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border', config.cls)}>
      <Icon className="w-3 h-3" />
      {config.label}
    </span>
  );
}

// ── Framework Card ────────────────────────────────────────────

function FrameworkCard({ fw, score, onClick }: { fw: MyFramework; score: number; onClick: () => void }) {
  return (
    <div
      className="card card-interactive p-5 cursor-pointer"
      onClick={onClick}
    >
      <div className="flex items-start justify-between mb-4">
        <div>
          <span className="text-[10px] font-semibold text-indigo-600 bg-indigo-50 border border-indigo-200 rounded-md px-2 py-0.5">
            {fw.shortName}
          </span>
          <h3 className="text-sm font-semibold text-slate-800 mt-2">{fw.name}</h3>
          <p className="text-xs text-slate-400 mt-0.5">{fw.description ?? `${fw.totalRequirements} requirements`}</p>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0 mt-1" />
      </div>

      {/* Score bar */}
      <div className="flex items-center gap-2 mb-3">
        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={cn('h-full rounded-full', getHealthScoreBarColor(score))}
            style={{ width: `${score}%` }}
          />
        </div>
        <span className={cn('text-sm font-bold min-w-[38px] text-right', getHealthScoreColor(score))}>
          {score}%
        </span>
      </div>

      {/* Stats */}
      <div className="flex items-center gap-3 text-xs">
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-green-500" />
          <span className="text-slate-600">{fw.totalRequirements} requirements</span>
        </div>
        {fw.nextAuditDate && (
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-indigo-400" />
            <span className="text-slate-600">Next audit</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Framework Detail View ─────────────────────────────────────

function FrameworkDetailView({ fw, score, onBack }: { fw: MyFramework; score: number; onBack: () => void }) {
  const { data: requirements = [], isLoading } = useFrameworkRequirements(fw.id);

  return (
    <div className="page-section space-y-5 max-w-[1200px]">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:text-indigo-700 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        All Frameworks
      </button>

      <div className="card p-5">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center flex-shrink-0">
            <BarChart3 className="w-5 h-5 text-indigo-600" />
          </div>
          <div>
            <h1 className="heading-2">{fw.name}</h1>
            <p className="text-sm text-slate-500 mt-1">{fw.description ?? `${fw.totalRequirements} requirements`}</p>
          </div>
          <div className="ml-auto text-right">
            <p className={cn('text-3xl font-bold', getHealthScoreColor(score))}>
              {score}%
            </p>
            <p className="text-xs text-slate-400">compliance</p>
          </div>
        </div>

        <div className="flex items-center gap-6 mt-5 pt-4 border-t border-slate-100 flex-wrap">
          {[
            { label: 'Total Requirements', count: requirements.length || fw.totalRequirements, color: 'text-slate-600' },
            { label: 'Compliance %', count: `${fw.compliancePct}%`, color: score >= 70 ? 'text-green-600' : score >= 40 ? 'text-yellow-600' : 'text-red-600' },
          ].map(({ label, count, color }) => (
            <div key={label}>
              <p className="text-xs text-slate-400">{label}</p>
              <p className={cn('text-lg font-bold', color)}>{count}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="heading-3">Requirements</h3>
          {!isLoading && (
            <span className="text-xs text-slate-400">{requirements.length} total</span>
          )}
        </div>

        {isLoading ? (
          <div className="p-10 text-center">
            <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-sm text-slate-400">Loading requirements…</p>
          </div>
        ) : requirements.length > 0 ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Title</th>
                <th>Domain</th>
              </tr>
            </thead>
            <tbody>
              {requirements.map((req) => (
                <tr key={req.id} className="hover:bg-indigo-50/30">
                  <td>
                    <span className="font-mono text-[11px] font-semibold text-indigo-600">
                      {req.code}
                    </span>
                  </td>
                  <td className="text-sm font-medium text-slate-700">{req.title}</td>
                  <td>
                    <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5">
                      {req.domain || '—'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-10 text-center">
            <BarChart3 className="w-10 h-10 text-slate-200 mx-auto mb-2" />
            <p className="text-sm text-slate-400">No requirements found for this framework</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── KPI Metric Card ───────────────────────────────────────────

function MetricCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  sub?: string;
  color: string;
}) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-3 mb-2">
        <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center', color)}>
          <Icon className="w-4 h-4 text-white" />
        </div>
        <p className="text-xs font-medium text-slate-500">{label}</p>
      </div>
      <p className="text-2xl font-bold text-slate-800">{value}</p>
      {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

function CompliancePageContent() {
  const { setBreadcrumbs } = useUIStore();
  const searchParams = useSearchParams();
  const fwParam = searchParams.get('fw');

  const { data: myFrameworks = [], isLoading: fwLoading } = useMyFrameworks();
  const { data: posture } = useCompliancePosture();
  const user = useAuthStore((s) => s.user);
  const role = (user?.role ?? '').toUpperCase();
  const canImport = ['SUPER_ADMIN', 'GRC_ADMIN', 'TENANT_ADMIN', 'COMPLIANCE_MANAGER'].includes(role);

  const [selectedFramework, setSelectedFramework] = useState<MyFramework | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    setBreadcrumbs([{ label: 'Compliance', href: '/compliance' }]);
  }, [setBreadcrumbs]);

  // Build a score map from the posture response (keyed by frameworkId)
  const scoreMap = new Map<string, number>(
    (posture?.frameworks ?? []).map((f) => [f.frameworkId, f.score]),
  );

  // Sync with URL param
  useEffect(() => {
    if (!fwParam || myFrameworks.length === 0) return;
    const fw = myFrameworks.find((f) => f.id === fwParam);
    if (fw) setSelectedFramework(fw);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fwParam, myFrameworks]);

  if (selectedFramework) {
    const score = scoreMap.get(selectedFramework.id) ?? selectedFramework.compliancePct;
    return (
      <FrameworkDetailView
        fw={selectedFramework}
        score={score}
        onBack={() => setSelectedFramework(null)}
      />
    );
  }

  const overallScore = posture?.overallScore ?? 0;

  return (
    <div className="page-section space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="heading-1">Compliance</h1>
          <p className="text-sm text-slate-500 mt-1">
            Framework readiness across {myFrameworks.length} active framework{myFrameworks.length !== 1 ? 's' : ''}
          </p>
        </div>
        {canImport && (
          <Button onClick={() => setImportOpen(true)} className="gap-1.5 shrink-0" size="sm">
            <Upload className="w-4 h-4" />
            Import Framework
          </Button>
        )}
      </div>

      <ImportFrameworkDialog open={importOpen} onClose={() => setImportOpen(false)} />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricCard
          icon={Shield}
          label="Overall Compliance"
          value={`${overallScore}%`}
          sub={`across ${myFrameworks.length} frameworks`}
          color="bg-indigo-500"
        />
        <MetricCard
          icon={CheckCircle}
          label="Active Frameworks"
          value={myFrameworks.length}
          sub="currently monitored"
          color="bg-green-500"
        />
        <MetricCard
          icon={AlertCircle}
          label="Open Gaps"
          value={
            (posture?.frameworks ?? []).reduce(
              (acc, f) => acc + f.nonCompliantRequirements + f.partialRequirements,
              0,
            )
          }
          sub="requirements need attention"
          color="bg-red-500"
        />
        <MetricCard
          icon={TrendingUp}
          label="Total Requirements"
          value={(posture?.frameworks ?? []).reduce((acc, f) => acc + f.totalRequirements, 0)}
          sub="across all frameworks"
          color="bg-amber-500"
        />
      </div>

      {/* Overview strip — compact per-framework score tiles */}
      {myFrameworks.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {myFrameworks.map((fw) => {
            const score = scoreMap.get(fw.id) ?? fw.compliancePct;
            return (
              <div
                key={fw.id}
                className={cn('card p-3 text-center cursor-pointer hover:border-indigo-300 transition-colors')}
                onClick={() => setSelectedFramework(fw)}
              >
                <p className="text-[10px] font-semibold text-indigo-600 mb-1 truncate" title={fw.shortName}>
                  {fw.shortName}
                </p>
                <p className={cn('text-2xl font-bold', getHealthScoreColor(score))}>
                  {score}%
                </p>
                <div className="h-1 bg-slate-100 rounded-full mt-2 overflow-hidden">
                  <div
                    className={cn('h-full rounded-full', getHealthScoreBarColor(score))}
                    style={{ width: `${score}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Framework Cards */}
      {fwLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="card h-44 animate-pulse bg-slate-50" />
          ))}
        </div>
      ) : myFrameworks.length === 0 ? (
        <div className="card p-12 text-center">
          <BarChart3 className="w-10 h-10 text-slate-200 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-500">No frameworks adopted yet</p>
          <p className="text-xs text-slate-400 mt-1">
            Go to <span className="text-indigo-600 font-medium">Frameworks</span> to add compliance frameworks to your plan.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {myFrameworks.map((fw) => {
            const score = scoreMap.get(fw.id) ?? fw.compliancePct;
            return (
              <FrameworkCard
                key={fw.id}
                fw={fw}
                score={score}
                onClick={() => setSelectedFramework(fw)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function CompliancePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-400">Loading compliance...</div>}>
      <CompliancePageContent />
    </Suspense>
  );
}
