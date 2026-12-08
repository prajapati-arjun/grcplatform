'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Plus, Search, FlaskConical, CheckCircle2, Clock, AlertTriangle,
  XCircle, Loader2, ChevronLeft, ChevronRight, Play, X as XIcon,
  BarChart2, ListChecks, MoreHorizontal, Archive, RotateCcw,
} from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { toast } from '@/components/ui/use-toast';
import {
  useControlTestingMetrics,
  useTestPlans,
  useTestExecutions,
  useExecuteTestPlan,
  useArchiveTestPlan,
  useRestoreTestPlan,
  useDeleteTestPlan,
  useCancelExecution,
  type TestPlanRecord,
  type TestExecutionRecord,
} from '@/hooks/api/use-control-testing';
import CreateTestPlanDialog from '@/components/control-testing/create-test-plan-dialog';

// ── Constants ─────────────────────────────────────────────────

const PAGE_SIZE = 20;

const PLAN_STATUS_COLORS: Record<string, string> = {
  DRAFT:    'bg-slate-100 text-slate-600',
  ACTIVE:   'bg-green-100 text-green-700',
  ARCHIVED: 'bg-gray-100 text-gray-500',
};

const EXEC_STATUS_COLORS: Record<string, string> = {
  PLANNED:        'bg-blue-50 text-blue-600',
  ASSIGNED:       'bg-indigo-100 text-indigo-700',
  IN_PROGRESS:    'bg-amber-100 text-amber-700',
  PENDING_REVIEW: 'bg-orange-100 text-orange-700',
  APPROVED:       'bg-green-100 text-green-700',
  REJECTED:       'bg-red-100 text-red-700',
  CLOSED:         'bg-slate-100 text-slate-500',
  CANCELLED:      'bg-gray-100 text-gray-400',
};

const RESULT_COLORS: Record<string, string> = {
  PASS:                 'bg-green-100 text-green-700',
  FAIL:                 'bg-red-100 text-red-700',
  PARTIALLY_EFFECTIVE:  'bg-yellow-100 text-yellow-700',
  INEFFECTIVE:          'bg-orange-100 text-orange-700',
  NOT_APPLICABLE:       'bg-slate-100 text-slate-500',
  DEFERRED:             'bg-purple-100 text-purple-600',
};

const SCORE_BAR_COLOR: Record<string, string> = {
  EXCELLENT: 'bg-green-500',
  GOOD:      'bg-emerald-400',
  FAIR:      'bg-yellow-400',
  POOR:      'bg-orange-400',
  FAILED:    'bg-red-500',
};

const PLAN_TYPE_LABELS: Record<string, string> = {
  DESIGN_EFFECTIVENESS:   'Design',
  OPERATIONAL_EFFECTIVENESS: 'Operational',
  COMPLIANCE:             'Compliance',
  TECHNICAL:              'Technical',
  SECURITY:               'Security',
  CONFIGURATION_REVIEW:   'Config Review',
  WALKTHROUGH:            'Walkthrough',
  OBSERVATION:            'Observation',
  INSPECTION:             'Inspection',
  INQUIRY:                'Inquiry',
  RE_PERFORMANCE:         'Re-performance',
  AUTOMATED_VALIDATION:   'Automated',
  CONTINUOUS_MONITORING:  'Continuous',
};

// ── Helpers ───────────────────────────────────────────────────

function statusLabel(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function userFullName(u?: { firstName: string; lastName: string } | null) {
  if (!u) return null;
  return `${u.firstName} ${u.lastName}`.trim();
}

// ── KPI card ──────────────────────────────────────────────────

function KpiCard({
  label, value, sub, color, onClick, active,
}: {
  label: string; value: number | string; sub?: string; color?: string;
  onClick?: () => void; active?: boolean;
}) {
  return (
    <div
      className={cn(
        'card px-3 py-2 flex flex-col gap-0.5',
        onClick ? 'card-interactive' : '',
        active ? 'ring-2 ring-inset ring-indigo-400 bg-indigo-50/40' : '',
      )}
      onClick={onClick}
    >
      <p className="text-[11px] text-slate-500 leading-tight">{label}</p>
      <p className={cn('text-xl font-bold leading-none mt-0.5', color ?? 'text-slate-800')}>{value}</p>
      {sub && <p className="text-[10px] text-slate-400 mt-0.5">{sub}</p>}
    </div>
  );
}

// ── Effectiveness bar ─────────────────────────────────────────

function EffectivenessBar({ pct, score }: { pct: number | null; score: string | null }) {
  if (pct === null) return <span className="text-xs text-slate-400">—</span>;
  const barColor = score ? SCORE_BAR_COLOR[score] ?? 'bg-slate-300' : 'bg-slate-300';
  return (
    <div className="space-y-0.5 min-w-[80px]">
      <div className="flex items-center gap-1.5">
        <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div className={cn('h-full rounded-full', barColor)} style={{ width: `${pct}%` }} />
        </div>
        <span className="text-xs font-medium text-slate-700 tabular-nums">{pct}%</span>
      </div>
      {score && <p className="text-[10px] text-slate-400">{statusLabel(score)}</p>}
    </div>
  );
}

// ── Plans table ───────────────────────────────────────────────

function PlansTable({
  rows, isLoading, onExecute, onArchive, onRestore, onDelete,
}: {
  rows: TestPlanRecord[];
  isLoading: boolean;
  onExecute: (plan: TestPlanRecord) => void;
  onArchive: (id: string) => void;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  if (isLoading) return (
    <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
      <Loader2 className="w-5 h-5 animate-spin" />
      <span className="text-sm">Loading plans…</span>
    </div>
  );
  if (rows.length === 0) return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-400">
      <FlaskConical className="w-10 h-10 mb-3 opacity-40" />
      <p className="text-sm font-medium">No test plans found</p>
      <p className="text-xs mt-1">Click "New Test Plan" to create the first one</p>
    </div>
  );
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>Plan</th>
          <th>Control</th>
          <th>Type</th>
          <th>Status</th>
          <th>Tester</th>
          <th>Scheduled</th>
          <th>Executions</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((plan) => (
          <tr key={plan.id} className="hover:bg-indigo-50/30">
            <td>
              <div>
                <p className="text-[13px] font-medium text-slate-800">{plan.name}</p>
                <p className="text-xs font-mono text-slate-400">{plan.planCode}</p>
              </div>
            </td>
            <td>
              {plan.control ? (
                <Link
                  href={`/controls/${plan.controlId}`}
                  className="text-xs font-mono text-indigo-600 hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  {plan.control.code}
                </Link>
              ) : <span className="text-xs text-slate-400">{plan.controlId.slice(0, 8)}</span>}
            </td>
            <td>
              <span className="text-xs text-slate-600">
                {PLAN_TYPE_LABELS[plan.planType] ?? plan.planType}
              </span>
            </td>
            <td>
              <span className={cn('inline-flex px-2 py-0.5 rounded text-[11px] font-medium', PLAN_STATUS_COLORS[plan.status] ?? 'bg-slate-100 text-slate-600')}>
                {statusLabel(plan.status)}
              </span>
            </td>
            <td className="text-[13px] text-slate-600">
              {userFullName(plan.tester) ?? <span className="text-xs text-slate-400">Unassigned</span>}
            </td>
            <td className="text-xs text-slate-500">
              {plan.plannedStart ? formatDate(plan.plannedStart) : <span className="text-slate-400">—</span>}
            </td>
            <td className="text-[13px] text-slate-600">
              {plan._count?.executions ?? 0}
            </td>
            <td>
              <div className="flex items-center gap-1">
                {plan.status === 'ACTIVE' && (
                  <button
                    className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                    title="Run execution"
                    onClick={() => onExecute(plan)}
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                )}
                {plan.status !== 'ARCHIVED' ? (
                  <button
                    className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                    title="Archive"
                    onClick={() => onArchive(plan.id)}
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                    title="Restore"
                    onClick={() => onRestore(plan.id)}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                {plan.status === 'DRAFT' && (
                  <button
                    className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                    title="Delete"
                    onClick={() => onDelete(plan.id)}
                  >
                    <XIcon className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ── Executions table ──────────────────────────────────────────

function ExecutionsTable({
  rows, isLoading, onCancel,
}: {
  rows: TestExecutionRecord[];
  isLoading: boolean;
  onCancel: (id: string) => void;
}) {
  if (isLoading) return (
    <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
      <Loader2 className="w-5 h-5 animate-spin" />
      <span className="text-sm">Loading executions…</span>
    </div>
  );
  if (rows.length === 0) return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-400">
      <ListChecks className="w-10 h-10 mb-3 opacity-40" />
      <p className="text-sm font-medium">No executions found</p>
      <p className="text-xs mt-1">Run a test plan to create an execution</p>
    </div>
  );
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>Execution</th>
          <th>Control</th>
          <th>Status</th>
          <th>Result</th>
          <th>Effectiveness</th>
          <th>Tester</th>
          <th>Planned End</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((exec) => (
          <tr key={exec.id} className="hover:bg-indigo-50/30">
            <td>
              <div>
                <Link
                  href={`/control-testing/${exec.id}`}
                  className="text-[13px] font-medium text-indigo-600 hover:underline"
                >
                  {exec.executionCode}
                </Link>
                {exec.plan && (
                  <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">{exec.plan.name}</p>
                )}
                {exec.isRetest && (
                  <span className="text-[10px] font-medium text-purple-600 bg-purple-50 px-1 py-0.5 rounded">
                    Retest
                  </span>
                )}
              </div>
            </td>
            <td>
              {exec.control ? (
                <Link
                  href={`/controls/${exec.controlId}`}
                  className="text-xs font-mono text-indigo-600 hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  {exec.control.code}
                </Link>
              ) : <span className="text-xs text-slate-400">{exec.controlId.slice(0, 8)}</span>}
            </td>
            <td>
              <span className={cn('inline-flex px-2 py-0.5 rounded text-[11px] font-medium', EXEC_STATUS_COLORS[exec.status] ?? 'bg-slate-100 text-slate-600')}>
                {statusLabel(exec.status)}
              </span>
            </td>
            <td>
              {exec.result ? (
                <span className={cn('inline-flex px-2 py-0.5 rounded text-[11px] font-medium', RESULT_COLORS[exec.result] ?? 'bg-slate-100 text-slate-600')}>
                  {statusLabel(exec.result)}
                </span>
              ) : <span className="text-xs text-slate-400">Pending</span>}
            </td>
            <td>
              <EffectivenessBar pct={exec.effectivenessPct ?? null} score={exec.overallScore ?? null} />
            </td>
            <td className="text-[13px] text-slate-600">
              {userFullName(exec.tester) ?? <span className="text-xs text-slate-400">Unassigned</span>}
            </td>
            <td className="text-xs text-slate-500">
              {exec.plannedEnd ? formatDate(exec.plannedEnd) : <span className="text-slate-400">—</span>}
            </td>
            <td>
              {!['CLOSED', 'CANCELLED'].includes(exec.status) && (
                <button
                  className="p-1 rounded text-slate-400 hover:text-red-500 hover:bg-red-50"
                  title="Cancel execution"
                  onClick={() => onCancel(exec.id)}
                >
                  <XIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ── Page ──────────────────────────────────────────────────────

type Tab = 'plans' | 'executions';

export default function ControlTestingPage() {
  const { setBreadcrumbs } = useUIStore();
  const [tab, setTab] = useState<Tab>('executions');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [planPage, setPlanPage] = useState(1);
  const [execPage, setExecPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    setBreadcrumbs([{ label: 'Control Testing', href: '/control-testing' }]);
  }, [setBreadcrumbs]);

  const { data: metrics } = useControlTestingMetrics();

  const { data: plansResult, isLoading: loadingPlans } = useTestPlans({
    page: planPage, limit: PAGE_SIZE,
    search: search || undefined,
    status: statusFilter || undefined,
  });

  const { data: execsResult, isLoading: loadingExecs } = useTestExecutions({
    page: execPage, limit: PAGE_SIZE,
    search: search || undefined,
    status: statusFilter || undefined,
  });

  const plans = plansResult?.data ?? [];
  const plansTotal = plansResult?.total ?? 0;
  const execs = execsResult?.data ?? [];
  const execsTotal = execsResult?.total ?? 0;

  const executePlan = useExecuteTestPlan();
  const archivePlan = useArchiveTestPlan();
  const restorePlan = useRestoreTestPlan();
  const deletePlan = useDeleteTestPlan();
  const cancelExec = useCancelExecution();

  async function handleExecutePlan(plan: TestPlanRecord) {
    try {
      const exec = await executePlan.mutateAsync({ planId: plan.id });
      toast({ title: `Execution ${exec.executionCode} created`, description: 'The test is now in PLANNED status.' });
      setTab('executions');
    } catch {
      toast({ title: 'Failed to start execution', variant: 'destructive' });
    }
  }

  async function handleArchive(id: string) {
    try {
      await archivePlan.mutateAsync(id);
      toast({ title: 'Plan archived' });
    } catch {
      toast({ title: 'Failed to archive plan', variant: 'destructive' });
    }
  }

  async function handleRestore(id: string) {
    try {
      await restorePlan.mutateAsync(id);
      toast({ title: 'Plan restored' });
    } catch {
      toast({ title: 'Failed to restore plan', variant: 'destructive' });
    }
  }

  async function handleDelete(id: string) {
    try {
      await deletePlan.mutateAsync(id);
      toast({ title: 'Plan deleted' });
    } catch {
      toast({ title: 'Failed to delete plan', variant: 'destructive' });
    }
  }

  async function handleCancelExec(id: string) {
    try {
      await cancelExec.mutateAsync({ id, reason: 'Cancelled from list view' });
      toast({ title: 'Execution cancelled' });
    } catch {
      toast({ title: 'Failed to cancel execution', variant: 'destructive' });
    }
  }

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setPlanPage(1);
    setExecPage(1);
  };

  const planSkip = (planPage - 1) * PAGE_SIZE;
  const execSkip = (execPage - 1) * PAGE_SIZE;

  return (
    <div className="page-section space-y-5">

      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="heading-1">Control Testing</h1>
          <p className="text-sm text-slate-500 mt-1">
            Design and run test plans to validate control effectiveness
          </p>
        </div>
        <button className="btn btn-primary gap-2 text-sm" onClick={() => setShowCreate(true)}>
          <Plus className="w-4 h-4" />
          New Test Plan
        </button>
      </div>

      {/* KPI Cards */}
      {metrics && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
          <KpiCard label="Active Plans"      value={metrics.plans.active}           color="text-indigo-700" />
          <KpiCard label="In Progress"       value={metrics.executions.inProgress}  color="text-amber-700"
            onClick={() => { setStatusFilter(s => s === 'IN_PROGRESS' ? '' : 'IN_PROGRESS'); setTab('executions'); setExecPage(1); }}
            active={statusFilter === 'IN_PROGRESS' && tab === 'executions'}
          />
          <KpiCard label="Pending Review"    value={metrics.executions.pendingReview} color="text-orange-600"
            onClick={() => { setStatusFilter(s => s === 'PENDING_REVIEW' ? '' : 'PENDING_REVIEW'); setTab('executions'); setExecPage(1); }}
            active={statusFilter === 'PENDING_REVIEW' && tab === 'executions'}
          />
          <KpiCard label="Pass Rate"
            value={`${metrics.results.passRate}%`}
            color={metrics.results.passRate >= 80 ? 'text-green-700' : metrics.results.passRate >= 60 ? 'text-yellow-700' : 'text-red-700'}
          />
          <KpiCard label="Passed"            value={metrics.results.pass}           color="text-green-700" />
          <KpiCard label="Failed"            value={metrics.results.fail}           color="text-red-700"
            onClick={() => { setStatusFilter(s => s === 'CLOSED' ? '' : 'CLOSED'); setTab('executions'); setExecPage(1); }}
            active={false}
          />
          <KpiCard label="Overdue"           value={metrics.executions.overdue}     color="text-rose-600" sub="past planned end" />
          <KpiCard label="Rejected"          value={metrics.executions.rejected}    color="text-red-600"
            onClick={() => { setStatusFilter(s => s === 'REJECTED' ? '' : 'REJECTED'); setTab('executions'); setExecPage(1); }}
            active={statusFilter === 'REJECTED' && tab === 'executions'}
          />
        </div>
      )}

      {/* Effectiveness summary */}
      {metrics && (
        <div className="card p-4">
          <div className="flex items-center gap-2 mb-3">
            <BarChart2 className="w-4 h-4 text-slate-500" />
            <p className="text-sm font-medium text-slate-700">Effectiveness Distribution</p>
          </div>
          <div className="flex gap-4 flex-wrap">
            {([
              { label: 'Excellent', count: metrics.effectiveness.excellent, color: 'bg-green-500' },
              { label: 'Good',      count: metrics.effectiveness.good,      color: 'bg-emerald-400' },
              { label: 'Fair',      count: metrics.effectiveness.fair,      color: 'bg-yellow-400' },
              { label: 'Poor',      count: metrics.effectiveness.poor,      color: 'bg-orange-400' },
              { label: 'Failed',    count: metrics.effectiveness.failed,    color: 'bg-red-500' },
            ]).map(({ label, count, color }) => (
              <div key={label} className="flex items-center gap-1.5">
                <span className={cn('w-2.5 h-2.5 rounded-full flex-shrink-0', color)} />
                <span className="text-xs text-slate-600">{label}</span>
                <span className="text-xs font-semibold text-slate-800">{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-0 border-b border-slate-200">
        {(['executions', 'plans'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => { setTab(t); setStatusFilter(''); }}
            className={cn(
              'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px',
              tab === t
                ? 'border-indigo-500 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            {t === 'executions' ? (
              <span className="flex items-center gap-1.5">
                <ListChecks className="w-4 h-4" />
                Executions
                {execsTotal > 0 && <span className="text-[10px] font-bold bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full">{execsTotal}</span>}
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <FlaskConical className="w-4 h-4" />
                Plans
                {plansTotal > 0 && <span className="text-[10px] font-bold bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full">{plansTotal}</span>}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder={tab === 'plans' ? 'Search plans…' : 'Search executions…'}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPlanPage(1); setExecPage(1); }}
            className="form-input !pl-9 h-9 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPlanPage(1); setExecPage(1); }}
          className="form-input !w-auto h-9 shrink-0 text-sm py-0"
        >
          <option value="">All Status</option>
          {tab === 'plans' ? (
            <>
              <option value="DRAFT">Draft</option>
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
            </>
          ) : (
            <>
              <option value="PLANNED">Planned</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="PENDING_REVIEW">Pending Review</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="CLOSED">Closed</option>
              <option value="CANCELLED">Cancelled</option>
            </>
          )}
        </select>
        {(search || statusFilter) && (
          <button
            onClick={clearFilters}
            className="shrink-0 text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1"
          >
            <XIcon className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {tab === 'plans' ? (
          <PlansTable
            rows={plans}
            isLoading={loadingPlans}
            onExecute={handleExecutePlan}
            onArchive={handleArchive}
            onRestore={handleRestore}
            onDelete={handleDelete}
          />
        ) : (
          <ExecutionsTable
            rows={execs}
            isLoading={loadingExecs}
            onCancel={handleCancelExec}
          />
        )}
      </div>

      {/* Pagination */}
      {tab === 'plans' && plansTotal > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>{planSkip + 1}–{Math.min(planSkip + PAGE_SIZE, plansTotal)} of {plansTotal}</span>
          <div className="flex gap-2">
            <button onClick={() => setPlanPage((p) => p - 1)} disabled={planPage === 1}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button onClick={() => setPlanPage((p) => p + 1)} disabled={planSkip + PAGE_SIZE >= plansTotal}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {tab === 'executions' && execsTotal > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>{execSkip + 1}–{Math.min(execSkip + PAGE_SIZE, execsTotal)} of {execsTotal}</span>
          <div className="flex gap-2">
            <button onClick={() => setExecPage((p) => p - 1)} disabled={execPage === 1}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button onClick={() => setExecPage((p) => p + 1)} disabled={execSkip + PAGE_SIZE >= execsTotal}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Create dialog */}
      <CreateTestPlanDialog open={showCreate} onOpenChange={setShowCreate} />
    </div>
  );
}
