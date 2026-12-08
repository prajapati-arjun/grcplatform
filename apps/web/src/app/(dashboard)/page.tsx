'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  ShieldCheck,
  Bug,
  AlertTriangle,
  FileText,
  Clock,
  User,
  ArrowRight,
  RefreshCw,
  Activity,
  CheckCircle2,
} from 'lucide-react';
import { cn, formatDate, formatRelativeTime, getHealthScoreBarColor } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import type { DashboardMetrics } from '@/types/api';
import { DASHBOARD_METRICS } from '@/data/live-data';
// PHASE 4a.3 (extended): KPI cards, urgent tasks, and pending evidence
// pull from live API hooks (useLiveDashboard, useLiveFindings,
// useLiveEvidence). The static DASHBOARD_METRICS shape is only spread
// in to backfill fields the backend hasn't started returning yet
// (e.g. *Change deltas) so chart code never crashes on a missing field.
import { useQueryClient } from '@tanstack/react-query';
import {
  useLiveDashboard,
  useLiveFindings,
  useLiveEvidence,
} from '@/hooks/api';
import { OnboardingChecklist } from '@/components/onboarding/onboarding-checklist';

const ReactECharts = dynamic(() => import('echarts-for-react'), { ssr: false });

// ── KPI Card ──────────────────────────────────────────────────

interface KPICardProps {
  title: string;
  value: string | number;
  change?: number;
  icon: React.ElementType;
  accentColor: string;
  suffix?: string;
  description?: string;
  invertChange?: boolean;
  onClick?: () => void;
}

function KPICard({ title, value, change, icon: Icon, accentColor, suffix, description, invertChange, onClick }: KPICardProps) {
  const isPositive = invertChange ? (change ?? 0) < 0 : (change ?? 0) > 0;
  const isNeutral = change === 0 || change === undefined;

  const colorMap: Record<string, { iconBg: string; iconText: string; accent: string }> = {
    indigo: { iconBg: 'bg-indigo-50 dark:bg-indigo-500/15', iconText: 'text-indigo-600 dark:text-indigo-400', accent: '#6366f1' },
    red: { iconBg: 'bg-red-50 dark:bg-red-500/15', iconText: 'text-red-600 dark:text-red-400', accent: '#ef4444' },
    amber: { iconBg: 'bg-amber-50 dark:bg-amber-500/15', iconText: 'text-amber-600 dark:text-amber-400', accent: '#f59e0b' },
    violet: { iconBg: 'bg-violet-50 dark:bg-violet-500/15', iconText: 'text-violet-600 dark:text-violet-400', accent: '#8b5cf6' },
  };
  const colors = colorMap[accentColor] ?? colorMap.indigo;

  return (
    <div
      className="kpi-card kpi-card-interactive group"
      style={{ '--kpi-accent': colors.accent } as React.CSSProperties}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="section-label mb-2.5">{title}</p>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-text-heading)' }}>{value}</span>
            {suffix && <span className="text-sm font-medium" style={{ color: 'var(--theme-text-muted)' }}>{suffix}</span>}
          </div>
          {change !== undefined && (
            <div className={cn(
              'flex items-center gap-1 mt-2 text-[11px] font-medium',
              isNeutral ? 'text-slate-400 dark:text-slate-500' : isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'
            )}>
              {isNeutral ? <Minus className="w-3 h-3" /> : isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              <span>{change > 0 ? '+' : ''}{change}{suffix === '%' ? 'pp' : ''} vs last month</span>
            </div>
          )}
          {description && <p className="text-[11px] mt-1" style={{ color: 'var(--theme-text-muted)' }}>{description}</p>}
        </div>
        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0', colors.iconBg)}>
          <Icon className={cn('w-5 h-5', colors.iconText)} />
        </div>
      </div>
    </div>
  );
}

// ── Risk Heatmap ──────────────────────────────────────────────

function RiskHeatmap({ data }: { data: DashboardMetrics['riskHeatmap'] }) {
  const getCell = (likelihood: number, impact: number) => data.find((d) => d.likelihood === likelihood && d.impact === impact);
  const getCellColor = (likelihood: number, impact: number) => {
    const score = likelihood * impact;
    if (score >= 20) return 'bg-red-500 text-white';
    if (score >= 15) return 'bg-orange-500 text-white';
    if (score >= 10) return 'bg-amber-400 text-slate-800 dark:text-slate-900';
    if (score >= 5) return 'bg-emerald-400 text-slate-800 dark:text-slate-900';
    return 'bg-emerald-100 dark:bg-emerald-500/20 text-slate-500 dark:text-emerald-300';
  };
  const impactLabels = ['Negligible', 'Minor', 'Moderate', 'Major', 'Critical'];
  const likelihoodLabels = ['Rare', 'Unlikely', 'Possible', 'Likely', 'Certain'];

  return (
    <div>
      <div className="flex-1">
        <div className="flex items-center mb-1 pl-14">
          {impactLabels.map((label) => (
            <div key={label} className="flex-1 text-center text-[10px] truncate px-0.5 font-medium" style={{ color: 'var(--theme-text-muted)' }}>{label}</div>
          ))}
        </div>
        {[5, 4, 3, 2, 1].map((likelihood) => (
          <div key={likelihood} className="flex items-center mb-1 gap-1">
            <div className="w-12 text-right text-[10px] truncate font-medium" style={{ color: 'var(--theme-text-muted)' }}>{likelihoodLabels[likelihood - 1]}</div>
            <div className="flex flex-1 gap-1">
              {[1, 2, 3, 4, 5].map((impact) => {
                const cell = getCell(likelihood, impact);
                return (
                  <div key={impact} className={cn('risk-cell flex-1 h-8 text-[11px] rounded-md', getCellColor(likelihood, impact))} title={`L${likelihood} × I${impact} = ${likelihood * impact} | ${cell?.count ?? 0} risks`}>
                    {(cell?.count ?? 0) > 0 ? cell!.count : ''}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <div className="text-center text-[10px] mt-1 ml-14 font-medium" style={{ color: 'var(--theme-text-muted)' }}>Impact &rarr;</div>
      </div>
      <div className="flex items-center gap-2.5 flex-wrap mt-3 pt-3" style={{ borderTop: '1px solid var(--theme-divider)' }}>
        {[
          { label: 'Critical', color: 'bg-red-500' },
          { label: 'High', color: 'bg-orange-500' },
          { label: 'Medium', color: 'bg-amber-400' },
          { label: 'Low', color: 'bg-emerald-400' },
          { label: 'Minimal', color: 'bg-emerald-100 dark:bg-emerald-500/20' },
        ].map(({ label, color }) => (
          <div key={label} className="flex items-center gap-1.5">
            <div className={cn('w-2 h-2 rounded-sm', color)} />
            <span className="text-[10px] font-medium" style={{ color: 'var(--theme-text-muted)' }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Overdue Table ─────────────────────────────────────────────

function OverdueTable({ items, onRowClick }: { items: DashboardMetrics['overdueItems']; onRowClick?: (item: DashboardMetrics['overdueItems'][0]) => void }) {
  const typeLabels: Record<string, string> = { finding: 'Finding', evidence_request: 'Evidence', exception: 'Exception', control_review: 'Control', risk_review: 'Risk' };
  const typeColors: Record<string, string> = {
    finding: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-500/30',
    evidence_request: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-400 dark:border-violet-500/30',
    exception: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-400 dark:border-purple-500/30',
    control_review: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-400 dark:border-indigo-500/30',
    risk_review: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30',
  };

  if (items.length === 0) {
    return (
      <div className="py-10 text-center">
        <ShieldCheck className="w-8 h-8 text-emerald-200 dark:text-emerald-500/30 mx-auto mb-2" />
        <p className="text-[13px]" style={{ color: 'var(--theme-text-muted)' }}>No overdue items</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="data-table min-w-[600px]">
        <thead><tr><th>Item</th><th>Type</th><th>Owner</th><th>Due Date</th><th>Overdue</th></tr></thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="cursor-pointer hover:bg-indigo-50/30 dark:hover:bg-indigo-500/5 transition-colors" onClick={() => onRowClick?.(item)}>
              <td>
                <div>
                  {item.code && <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 font-semibold mr-1.5">{item.code}</span>}
                  <span className="text-[13px] font-medium" style={{ color: 'var(--theme-text)' }}>{item.title}</span>
                </div>
              </td>
              <td>
                <span className={cn('text-[10px] rounded-md px-2 py-0.5 font-semibold border', typeColors[item.type] ?? 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700')}>
                  {typeLabels[item.type] ?? item.type}
                </span>
              </td>
              <td><div className="flex items-center gap-1.5 text-[13px]" style={{ color: 'var(--theme-text-secondary)' }}><User className="w-3 h-3" style={{ color: 'var(--theme-text-muted)' }} />{item.owner}</div></td>
              <td className="text-[13px]" style={{ color: 'var(--theme-text-muted)' }}>{formatDate(item.dueDate)}</td>
              <td>
                <span className={cn('inline-flex items-center gap-1 text-[10px] font-semibold rounded-md px-2 py-0.5 border', item.daysOverdue > 0 ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30' : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30')}>
                  <Clock className="w-3 h-3" />{item.daysOverdue > 0 ? `${item.daysOverdue}d overdue` : 'Due soon'}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Activity Timeline ─────────────────────────────────────────

function ActivityTimeline({ items, onItemClick }: { items: DashboardMetrics['recentActivity']; onItemClick?: (item: DashboardMetrics['recentActivity'][0]) => void }) {
  const actionColors: Record<string, string> = { created: 'bg-emerald-500', updated: 'bg-indigo-500', closed: 'bg-slate-400', uploaded: 'bg-violet-500', tested: 'bg-cyan-500', approved: 'bg-emerald-500', rejected: 'bg-red-500' };

  return (
    <div className="space-y-0.5">
      {items.map((item, idx) => (
        <div key={item.id} className={cn('flex items-start gap-3 rounded-lg px-2 py-2 -mx-2 transition-colors', onItemClick && 'cursor-pointer hover:bg-[var(--theme-hover-bg)]')} onClick={() => onItemClick?.(item)}>
          <div className="relative flex flex-col items-center">
            <div className={cn('w-2 h-2 rounded-full mt-1.5 flex-shrink-0', actionColors[item.action] ?? 'bg-slate-400')} />
            {idx < items.length - 1 && <div className="w-px h-full mt-1 flex-1 min-h-[16px]" style={{ backgroundColor: 'var(--theme-divider)' }} />}
          </div>
          <div className="flex-1 min-w-0 pb-0.5">
            <p className="text-[13px]" style={{ color: 'var(--theme-text-secondary)' }}>
              <span className="font-medium" style={{ color: 'var(--theme-text)' }}>{item.user.fullName}</span>{' '}
              <span style={{ color: 'var(--theme-text-muted)' }}>{item.action}</span>{' '}
              <span className="font-medium">
                {item.entityCode ? <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">{item.entityCode}</span> : item.entity.toLowerCase()}
              </span>
            </p>
            <p className="text-[10px] mt-0.5" style={{ color: 'var(--theme-text-muted)' }}>{formatRelativeTime(item.timestamp)}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function DashboardPage() {
  const { setBreadcrumbs } = useUIStore();
  const router = useRouter();
  const queryClient = useQueryClient();

  // ── Live metrics ──────────────────────────────────────────
  // `useLiveDashboard` returns the API payload (already run through
  // snake→camel transform) or the static fallback on network failure.
  // We still spread `DASHBOARD_METRICS` underneath the live payload so
  // that any field the backend hasn't started returning yet (e.g. the
  // `*Change` deltas, which need the snapshot table from F-snapshots)
  // renders as zeroes/placeholders instead of crashing the chart code.
  const { data: liveMetrics, isLoading: metricsLoading } = useLiveDashboard();
const metrics: DashboardMetrics = {
    ...DASHBOARD_METRICS,
    ...(liveMetrics as Partial<DashboardMetrics> | undefined),
  };

  // ── Live evidence list (pending review) for the right-rail panel.
  // We ask for more than we render so the filter below has rows to
  // pick from even when the very first page is mostly approved items.
  const { data: pendingEvidence } = useLiveEvidence({ limit: 20, status: 'pending_review' });

  // ── Live critical/high findings for the urgent tasks panel and
  // the critical-count badge above it. We pull severity=critical|high
  // up to the first 50 — the panel only renders 6 so this keeps the
  // request small but gives the badge a reliable critical count.
  const { data: urgentFindings } = useLiveFindings({ limit: 50, severity: 'critical,high' });
  const urgentList = Array.isArray(urgentFindings) ? (urgentFindings as Array<Record<string, unknown>>) : [];
  const criticalOpenCount = urgentList.filter(
    (f) => String(f.severity).toLowerCase() === 'critical' && String(f.status).toLowerCase() === 'open',
  ).length;
  const pendingEvidenceList = Array.isArray(pendingEvidence)
    ? (pendingEvidence as Array<Record<string, unknown>>).slice(0, 5)
    : [];

  useEffect(() => { setBreadcrumbs([{ label: 'Dashboard' }]); }, [setBreadcrumbs]);

  const navigateToFindings = (severity?: string) => router.push(severity ? `/findings?severity=${severity}` : '/findings');
  const navigateToRisks = () => router.push('/risks');
  const navigateToEvidence = () => router.push('/evidence?status=pending_review');
  const navigateToCompliance = (frameworkId?: string) => router.push(frameworkId ? `/compliance?fw=${frameworkId}` : '/compliance');

  const handleOverdueClick = (item: DashboardMetrics['overdueItems'][0]) => {
    const routes: Record<string, string> = { finding: '/findings', control_review: '/controls', exception: '/exceptions', evidence_request: '/evidence', risk_review: '/risks' };
    router.push(routes[item.type] ?? '/');
  };
  const handleActivityClick = (item: DashboardMetrics['recentActivity'][0]) => {
    const routes: Record<string, string> = { Finding: '/findings', Integration: '/settings/integrations', Control: '/controls', Risk: '/risks', Evidence: '/evidence', Exception: '/exceptions', Audit: '/audits', IAM: '/findings' };
    router.push(routes[item.entity] ?? '/');
  };

  // Chart theme colors
  const chartAxisColor = 'var(--theme-text-muted)';
  const chartGridColor = 'var(--theme-divider)';

  const findingsDonutOption = {
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
    legend: { show: false },
    color: ['#ef4444', '#f97316', '#eab308', '#22c55e'],
    series: [{ type: 'pie', radius: ['55%', '78%'], center: ['50%', '50%'], label: { show: false }, emphasis: { label: { show: true, fontSize: 13, fontWeight: 'bold' }, itemStyle: { shadowBlur: 10, shadowOffsetX: 0, shadowColor: 'rgba(0,0,0,.1)' } }, data: [
      { value: metrics.findingsBySeverity.critical, name: 'Critical' },
      { value: metrics.findingsBySeverity.high, name: 'High' },
      { value: metrics.findingsBySeverity.medium, name: 'Medium' },
      { value: metrics.findingsBySeverity.low, name: 'Low' },
    ] }],
  };

  const frameworkBarOption = {
    // `shortName` from the live API is sometimes the full framework
    // name (e.g. "Digital Personal Data Protection Act, 2023"), not a
    // true abbreviation. With a fixed 80px label gutter and
    // `containLabel: false`, long labels overflowed past the left
    // edge of the chart's own SVG canvas with no ellipsis — readable
    // only as a truncated fragment ("...tion Act, 2023"), and on
    // narrow mobile cards they pushed the bars off-screen entirely.
    // `axisLabel.overflow: 'truncate'` clips to a fixed width with a
    // proper ellipsis instead; the existing tooltip formatter still
    // shows the full name on hover.
    tooltip: { trigger: 'axis', axisPointer: { type: 'none' }, formatter: '{b}: {c}%' },
    grid: { left: 96, right: 44, top: 8, bottom: 8, containLabel: false },
    xAxis: { type: 'value', min: 0, max: 100, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: chartGridColor, type: 'dashed' } }, axisLabel: { formatter: '{value}%', color: chartAxisColor, fontSize: 10 } },
    yAxis: {
      type: 'category',
      data: metrics.frameworkReadiness.map((f) => f.shortName),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: chartAxisColor, fontSize: 11, fontWeight: '500', width: 88, overflow: 'truncate', ellipsis: '…' },
    },
    series: [{ type: 'bar', data: metrics.frameworkReadiness.map((f) => ({ value: f.score, itemStyle: { color: f.score >= 80 ? '#10b981' : f.score >= 60 ? '#f59e0b' : '#ef4444', borderRadius: [0, 4, 4, 0] } })), barWidth: 14, label: { show: true, position: 'right', formatter: '{c}%', color: chartAxisColor, fontSize: 10, fontWeight: '600' } }],
  };

  return (
    <div className="page-section space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="heading-1">Security Command Center</h1>
          <p className="text-[13px] mt-0.5" style={{ color: 'var(--theme-text-muted)' }}>Compliance posture & risk overview</p>
        </div>
        <button className="btn btn-secondary gap-1.5 text-[13px]" onClick={() => queryClient.invalidateQueries()}><RefreshCw className="w-3.5 h-3.5" />Refresh</button>
      </div>

      {/*
       * Onboarding checklist (LAUNCH_CHECKLIST B9). Renders for fresh
       * tenants with zero cloud integrations; auto-hides once the user
       * has connected anything. Self-managing — no parent state needed.
       */}
      <OnboardingChecklist />

<div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <KPICard title="Compliance Score" value={metrics.complianceScore.toFixed(1)} suffix="%" change={metrics.complianceScoreChange} icon={ShieldCheck} accentColor="indigo" onClick={() => navigateToCompliance()} />
        <KPICard title="Open Findings" value={metrics.openFindings} change={metrics.openFindingsChange} icon={Bug} accentColor="red" invertChange description={`${metrics.findingsBySeverity.critical} critical, ${metrics.findingsBySeverity.high} high`} onClick={() => navigateToFindings()} />
        <KPICard title="Active Risks" value={metrics.activeRisks} change={metrics.activeRisksChange} icon={AlertTriangle} accentColor="amber" invertChange onClick={navigateToRisks} />
        <KPICard title="Evidence Pending" value={metrics.evidencePending} change={metrics.evidencePendingChange} icon={FileText} accentColor="violet" invertChange description="Awaiting review" onClick={navigateToEvidence} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="heading-3">Framework Readiness</h2>
            <button onClick={() => navigateToCompliance()} className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 font-medium">View all <ArrowRight className="w-3 h-3" /></button>
          </div>
          <ReactECharts option={frameworkBarOption} style={{ height: 'max(160px, 200px)' }} opts={{ renderer: 'svg' }} onEvents={{ click: (params: { dataIndex?: number }) => { const fw = metrics.frameworkReadiness[params.dataIndex ?? 0]; if (fw) navigateToCompliance(fw.frameworkId); } }} />
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="heading-3">Findings by Severity</h2>
            <button onClick={() => navigateToFindings()} className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 font-medium">View all <ArrowRight className="w-3 h-3" /></button>
          </div>
          <ReactECharts option={findingsDonutOption} style={{ height: 150 }} opts={{ renderer: 'svg' }} onEvents={{ click: (params: { name?: string }) => { if (params.name) navigateToFindings(params.name.toLowerCase()); } }} />
          <div className="space-y-1.5 mt-2">
            {[
              { label: 'Critical', count: metrics.findingsBySeverity.critical, color: 'bg-red-500', severity: 'critical' },
              { label: 'High', count: metrics.findingsBySeverity.high, color: 'bg-orange-500', severity: 'high' },
              { label: 'Medium', count: metrics.findingsBySeverity.medium, color: 'bg-amber-400', severity: 'medium' },
              { label: 'Low', count: metrics.findingsBySeverity.low, color: 'bg-emerald-500', severity: 'low' },
            ].map(({ label, count, color, severity }) => (
              <div key={label} className="flex items-center justify-between cursor-pointer rounded-md px-2 py-1 -mx-2 hover:bg-[var(--theme-hover-bg)] transition-colors" onClick={() => navigateToFindings(severity)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') navigateToFindings(severity); }}>
                <div className="flex items-center gap-2"><div className={cn('w-2 h-2 rounded-full', color)} /><span className="text-[13px]" style={{ color: 'var(--theme-text-secondary)' }}>{label}</span></div>
                <span className="text-[13px] font-semibold" style={{ color: 'var(--theme-text)' }}>{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="heading-3">Risk Heatmap</h2>
            <button onClick={navigateToRisks} className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 font-medium">Open register <ArrowRight className="w-3 h-3" /></button>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[320px]">
              <RiskHeatmap data={metrics.riskHeatmap} />
            </div>
          </div>
        </div>
        <div className="card lg:col-span-3 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5" style={{ borderBottom: '1px solid var(--theme-divider)' }}>
            <h2 className="heading-3">Overdue Items</h2>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold rounded-md px-2 py-0.5 bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30">{metrics.overdueItems.length} items</span>
          </div>
          <OverdueTable items={metrics.overdueItems} onRowClick={handleOverdueClick} />
        </div>
      </div>

      {/* Posture Trend + Pending Evidence */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="card p-5 lg:col-span-3">
          <div className="flex items-center justify-between mb-4">
            <h2 className="heading-3">Compliance Posture Trend</h2>
            <div className="flex items-center gap-2 flex-wrap">
              {['7d', '30d', '90d'].map((range) => (
                <button key={range} className={cn('text-[10px] font-medium rounded-md px-2 py-1 transition-colors', range === '30d' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400' : 'hover:bg-[var(--theme-hover-bg)]')} style={range !== '30d' ? { color: 'var(--theme-text-muted)' } : undefined}>
                  {range}
                </button>
              ))}
            </div>
          </div>
          <ReactECharts
            option={{
              tooltip: { trigger: 'axis', axisPointer: { type: 'cross', crossStyle: { color: '#94a3b8' } } },
              grid: { left: 40, right: 16, top: 16, bottom: 28, containLabel: false },
              xAxis: { type: 'category', data: ['Feb 15', 'Feb 22', 'Mar 1', 'Mar 8', 'Mar 15', 'Mar 17'], axisLine: { lineStyle: { color: chartGridColor } }, axisTick: { show: false }, axisLabel: { color: chartAxisColor, fontSize: 10 } },
              yAxis: [
                { type: 'value', min: 0, max: 50, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: chartGridColor, type: 'dashed' } }, axisLabel: { formatter: '{value}%', color: chartAxisColor, fontSize: 10 } },
                { type: 'value', min: 0, max: 30, axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { color: chartAxisColor, fontSize: 10 } },
              ],
              series: [
                { name: 'Compliance Score', type: 'line', data: [0, 5, 8, 12, 18, 24.7], smooth: true, symbol: 'circle', symbolSize: 6, lineStyle: { width: 2.5, color: '#6366f1' }, itemStyle: { color: '#6366f1' }, areaStyle: { color: 'rgba(99,102,241,0.08)' } },
                { name: 'Open Findings', type: 'bar', yAxisIndex: 1, data: [0, 0, 0, 0, 14, 21], barWidth: 16, itemStyle: { color: '#fbbf24', borderRadius: [3, 3, 0, 0] } },
              ],
            }}
            style={{ height: 220 }}
            opts={{ renderer: 'svg' }}
          />
        </div>

        <div className="card lg:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5" style={{ borderBottom: '1px solid var(--theme-divider)' }}>
            <h2 className="heading-3">Pending Evidence</h2>
            <button onClick={navigateToEvidence} className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 font-medium">View all <ArrowRight className="w-3 h-3" /></button>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--theme-divider)' }}>
            {pendingEvidenceList.map((ev) => {
              const id = String(ev.id ?? '');
              const title = String(ev.title ?? ev.name ?? 'Untitled evidence');
              const controlIds = Array.isArray(ev.controlIds) ? ev.controlIds : [];
              return (
                <div key={id} className="px-5 py-3 hover:bg-[var(--theme-hover-bg)] cursor-pointer transition-colors" onClick={() => router.push(`/evidence`)}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-medium truncate" style={{ color: 'var(--theme-text)' }}>{title}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 font-semibold">{id.slice(0, 8)}</span>
                        <span className="text-[10px]" style={{ color: 'var(--theme-text-muted)' }}>&middot;</span>
                        <span className="text-[10px]" style={{ color: 'var(--theme-text-muted)' }}>{controlIds.length} control{controlIds.length !== 1 ? 's' : ''}</span>
                      </div>
                    </div>
                    <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400 flex-shrink-0">
                      Needs Review
                    </span>
                  </div>
                </div>
              );
            })}
            {pendingEvidenceList.length === 0 && (
              <div className="py-10 text-center">
                <FileText className="w-8 h-8 text-emerald-200 dark:text-emerald-500/30 mx-auto mb-2" />
                <p className="text-[13px]" style={{ color: 'var(--theme-text-muted)' }}>All evidence reviewed</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Activity + Compliance by Framework */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="heading-3">Recent Activity</h2>
            <Activity className="w-4 h-4" style={{ color: 'var(--theme-text-muted)' }} />
          </div>
          <ActivityTimeline items={metrics.recentActivity} onItemClick={handleActivityClick} />
        </div>
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="heading-3">Compliance by Framework</h2>
            <button onClick={() => router.push('/reports')} className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 font-medium">Full report <ArrowRight className="w-3 h-3" /></button>
          </div>
          <div className="space-y-2.5">
            {metrics.frameworkReadiness.map((fw) => (
              <div key={fw.frameworkId} className="cursor-pointer rounded-lg px-2.5 py-2 -mx-2.5 hover:bg-[var(--theme-hover-bg)] transition-colors" onClick={() => navigateToCompliance(fw.frameworkId)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') navigateToCompliance(fw.frameworkId); }}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[13px] font-medium" style={{ color: 'var(--theme-text)' }}>{fw.name}</span>
                  <span className={cn('text-[13px] font-bold', fw.score >= 80 ? 'text-emerald-600 dark:text-emerald-400' : fw.score >= 60 ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400')}>{fw.score}%</span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--theme-muted-bg)' }}>
                  <div className={cn('h-full rounded-full transition-all duration-500', getHealthScoreBarColor(fw.score))} style={{ width: `${fw.score}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Urgent Tasks Panel */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5" style={{ borderBottom: '1px solid var(--theme-divider)' }}>
          <div className="flex items-center gap-3">
            <h2 className="heading-3">Urgent Tasks</h2>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold rounded-md px-2 py-0.5 bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30">
              {criticalOpenCount} critical
            </span>
          </div>
          <button onClick={() => router.push('/my-work')} className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 font-medium">My Work <ArrowRight className="w-3 h-3" /></button>
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--theme-divider)' }}>
          {urgentList.length === 0 ? (
            <div className="py-10 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-300 dark:text-emerald-500/30 mx-auto mb-2" />
              <p className="text-[13px]" style={{ color: 'var(--theme-text-muted)' }}>No urgent findings — connect a cloud account or run a scan to populate.</p>
            </div>
          ) : (
            urgentList.slice(0, 6).map((finding) => {
              const fid = String(finding.id ?? '');
              const severity = String(finding.severity ?? 'low').toLowerCase();
              const status = String(finding.status ?? 'open').toLowerCase();
              const title = String(finding.title ?? finding.name ?? 'Untitled finding');
              const source = String(finding.source ?? finding.sourceType ?? finding.detector ?? 'security');
              const due = (finding.dueDate ?? finding.due_date ?? null) as string | null;
              return (
                <div key={fid} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-5 py-3 hover:bg-[var(--theme-hover-bg)] cursor-pointer transition-colors" onClick={() => router.push('/findings')}>
                  <span className={cn(
                    'inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold flex-shrink-0',
                    severity === 'critical'
                      ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30'
                      : 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-500/30'
                  )}>
                    {severity === 'critical' ? 'CRIT' : 'HIGH'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium truncate" style={{ color: 'var(--theme-text)' }}>{title}</p>
                    <p className="text-[10px] mt-0.5" style={{ color: 'var(--theme-text-muted)' }}>{source}{due ? ` · Due ${formatDate(due)}` : ''}</p>
                  </div>
                  <span className={cn(
                    'inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold flex-shrink-0',
                    status === 'open'
                      ? 'bg-red-50 text-red-600 border-red-200 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30'
                      : 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30'
                  )}>
                    {status}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--theme-text-muted)' }} />
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
