'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { useOpenOnParam } from '@/hooks/use-open-on-param';
import {
  Plus,
  AlertTriangle,
  ShieldAlert,
  Shield,
  Activity,
  TrendingDown,
  Download,
  UserCheck,
  RefreshCw,
  ExternalLink,
  Calendar,
  User,
  FileText,
  Link2,
  MessageSquare,
  X,
  Archive,
  RotateCcw,
  Copy,
  Edit,
  Loader2,
  ClipboardCheck,
} from 'lucide-react';
import {
  cn,
  getRiskScoreColor,
  getRiskScoreLabel,
  getStatusLabel,
  formatDate,
  formatRelativeTime,
  getDaysUntil,
  isOverdue,
  truncate,
} from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { toast } from '@/components/ui/use-toast';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { DataTable, type ColumnDef, type SortState, type PaginationState } from '@/components/ui/data-table';
import { FilterBar, type FilterConfig, type ActiveFilter } from '@/components/ui/filter-bar';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  RISKS as STATIC_RISKS,
  CONTROLS as RAW_CONTROLS,
  FINDINGS as RAW_FINDINGS,
} from '@/data/live-data';
import {
  useLiveRisks,
  useLiveControls,
  useDemoMode,
  useArchiveRisk,
  useRestoreRisk,
  useDuplicateRisk,
  useBulkArchiveRisks,
  useBulkUpdateRisks,
  useRiskMetrics,
} from '@/hooks/api';
import { CreateRiskDialog } from '@/components/risks/create-risk-dialog';
import { EditRiskDialog } from '@/components/risks/edit-risk-dialog';

// ── Data Typing ─────────────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- data layer types are inferred from JSON
type RiskRow = Record<string, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const FINDINGS = RAW_FINDINGS as Record<string, any>[];
// CONTROLS is kept as a static fallback for the detail-drawer linked-
// controls panel — the live data only exposes counts, not IDs, so
// the drawer currently resolves control rows by ID against the static
// set. This stays in sync with the controls page live data when the
// drawer is refactored to fetch /risks/:id (which returns the full
// risk_control_links with control join rows). See TODO below.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const STATIC_CONTROLS = RAW_CONTROLS as Record<string, any>[];

// ── Helpers ─────────────────────────────────────────────────────────────

function getSeverityFromScore(score: number): 'critical' | 'high' | 'medium' | 'low' {
  if (score >= 20) return 'critical';
  if (score >= 15) return 'high';
  if (score >= 10) return 'medium';
  return 'low';
}

function getStatusBadgeVariant(status: string): 'success' | 'warning' | 'default' | 'secondary' | 'info' | 'destructive' {
  const map: Record<string, 'success' | 'warning' | 'default' | 'secondary' | 'info' | 'destructive'> = {
    active: 'warning',
    open: 'warning',
    OPEN: 'warning',
    mitigated: 'success',
    MITIGATED: 'success',
    accepted: 'info',
    ACCEPTED: 'info',
    monitoring: 'default',
    closed: 'secondary',
    CLOSED: 'secondary',
    archived: 'secondary',
    ARCHIVED: 'secondary',
    draft: 'default',
    DRAFT: 'default',
    UNDER_TREATMENT: 'warning',
    PENDING_APPROVAL: 'info',
    APPROVED: 'success',
  };
  return map[status] ?? 'secondary';
}

function getPriorityBadgeVariant(priority: string): 'destructive' | 'warning' | 'info' | 'secondary' {
  const map: Record<string, 'destructive' | 'warning' | 'info' | 'secondary'> = {
    CRITICAL: 'destructive',
    HIGH: 'warning',
    MEDIUM: 'info',
    LOW: 'secondary',
  };
  return map[priority?.toUpperCase()] ?? 'secondary';
}

function getTreatmentBadgeVariant(treatment: string): 'destructive' | 'success' | 'info' | 'warning' | 'secondary' {
  const map: Record<string, 'destructive' | 'success' | 'info' | 'warning' | 'secondary'> = {
    mitigate: 'destructive',
    accept: 'warning',
    transfer: 'info',
    avoid: 'success',
  };
  return map[treatment] ?? 'secondary';
}

// ── Score Chip ──────────────────────────────────────────────────────────

function ScoreChip({ likelihood, impact, score }: { likelihood: number; impact: number; score: number }) {
  const color = getRiskScoreColor(score);
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11px] text-slate-400">{likelihood}×{impact}</span>
      <span
        className="w-8 h-7 rounded-md flex items-center justify-center text-xs font-bold text-white"
        style={{ backgroundColor: color }}
      >
        {score}
      </span>
      <span className="text-[10px] text-slate-500 hidden xl:inline">{getRiskScoreLabel(score)}</span>
    </div>
  );
}



// ── Bulk Action Bar ─────────────────────────────────────────────────────

function BulkActions({
  onChangeStatus,
  onAssignOwner,
  onBulkArchive,
  onExport,
  isPending,
}: {
  onChangeStatus: () => void;
  onAssignOwner: () => void;
  onBulkArchive: () => void;
  onExport: () => void;
  isPending?: boolean;
}) {
  return (
    <>
      <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={onChangeStatus} disabled={isPending}>
        <RefreshCw className="w-3 h-3" />
        Change Status
      </Button>
      <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={onAssignOwner} disabled={isPending}>
        <UserCheck className="w-3 h-3" />
        Assign Owner
      </Button>
      <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={onBulkArchive} disabled={isPending}>
        {isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
        Archive Selected
      </Button>
      <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={onExport} disabled={isPending}>
        <Download className="w-3 h-3" />
        Export
      </Button>
    </>
  );
}

// ── Detail Drawer ───────────────────────────────────────────────────────

function RiskDetailDrawer({
  risk,
  open,
  onClose,
  onEdit,
  onArchive,
  onRestore,
  onDuplicate,
}: {
  risk: RiskRow | null;
  open: boolean;
  onClose: () => void;
  onEdit: (risk: RiskRow) => void;
  onArchive: (risk: RiskRow) => void;
  onRestore: (risk: RiskRow) => void;
  onDuplicate: (risk: RiskRow) => void;
}) {
  if (!risk) return null;

  // TODO(phase-5): drawer should fetch /risks/:id which returns full
  // risk_control_links joins. For now resolve against static controls
  // for legacy mock-mode parity — this is a no-op in live mode because
  // r.linkedControls is a synthetic stub array (`control-0`, ...).
  const linkedControls = STATIC_CONTROLS.filter((c) =>
    risk.linkedControls?.includes(c.id),
  );
  const linkedFindings = FINDINGS.filter((f) => risk.linkedFindings?.includes(f.id));
  const score = risk.residualScore ?? risk.likelihood * risk.impact;
  const severity = getSeverityFromScore(score);
  const reviewDaysUntil = risk.reviewDate ? getDaysUntil(risk.reviewDate) : null;

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="right" variant="light" showClose={false} className="w-full sm:max-w-[640px] overflow-hidden p-0">
        {/* ── Sticky Header ─────────────────────────────── */}
        <div className="sticky top-0 z-10 flex-shrink-0 border-b border-slate-200 bg-white px-6 py-5">
          <div className="flex items-start justify-between gap-3">
            <SheetHeader className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <span className="font-mono text-[11px] font-semibold text-indigo-600 bg-indigo-50 border border-indigo-200 rounded px-2 py-0.5">{risk.code ?? risk.id}</span>
                <Badge variant={getStatusBadgeVariant(risk.status)} dot>
                  {getStatusLabel(risk.status)}
                </Badge>
                <Badge variant={severity}>{getRiskScoreLabel(score)}</Badge>
              </div>
              <SheetTitle className="text-[17px] font-bold text-slate-900 leading-snug">{risk.title}</SheetTitle>
              <SheetDescription className="sr-only">Risk detail view for {risk.id}</SheetDescription>
            </SheetHeader>
            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                type="button"
                onClick={() => onEdit(risk)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 transition-colors"
                title="Edit risk"
              >
                <Edit className="h-3.5 w-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => onDuplicate(risk)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 transition-colors"
                title="Duplicate risk"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
              {risk.status === 'ARCHIVED' || risk.status === 'archived' ? (
                <button
                  type="button"
                  onClick={() => onRestore(risk)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-emerald-600 hover:bg-emerald-50 transition-colors"
                  title="Restore from archive"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onArchive(risk)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 transition-colors"
                  title="Archive risk"
                >
                  <Archive className="h-3.5 w-3.5" />
                  Archive
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center rounded-lg p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50"
                aria-label="Close drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* ── Tab Bar + Body ─────────────────────────────── */}
        <Tabs defaultValue="overview" className="flex flex-col flex-1 overflow-hidden">
          <div className="flex-shrink-0 border-b border-slate-200 bg-slate-50/60 px-6">
            <TabsList className="h-10 bg-transparent p-0 gap-4 -mb-px">
              <TabsTrigger
                value="overview"
                className="h-10 rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 text-xs font-semibold"
              >
                <FileText className="w-3.5 h-3.5 mr-1" />
                Overview
              </TabsTrigger>
              <TabsTrigger
                value="controls"
                className="h-10 rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 text-xs font-semibold"
              >
                <Shield className="w-3.5 h-3.5 mr-1" />
                Controls ({linkedControls.length})
              </TabsTrigger>
              <TabsTrigger
                value="findings"
                className="h-10 rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 text-xs font-semibold"
              >
                <AlertTriangle className="w-3.5 h-3.5 mr-1" />
                Findings ({linkedFindings.length})
              </TabsTrigger>
              <TabsTrigger
                value="comments"
                className="h-10 rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 text-xs font-semibold"
              >
                <MessageSquare className="w-3.5 h-3.5 mr-1" />
                Comments
              </TabsTrigger>
            </TabsList>
          </div>

          {/* Overview Tab */}
          <TabsContent value="overview" className="flex-1 overflow-y-auto px-6 py-6 space-y-6 mt-0">
            {/* Score summary */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-center">
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide mb-1">Inherent</p>
                <p className="text-lg font-bold text-slate-900">
                  {risk.inherentLikelihood ?? risk.likelihood}×{risk.inherentImpact ?? risk.impact}
                </p>
                <p className="text-[10px] text-slate-400">
                  = {risk.inherentScore ?? (risk.likelihood * risk.impact)}
                </p>
              </div>
              <div className="rounded-lg border p-3 text-center" style={{ borderColor: getRiskScoreColor(score) + '40' }}>
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide mb-1">Residual</p>
                <p className="text-lg font-bold" style={{ color: getRiskScoreColor(score) }}>
                  {risk.residualLikelihood ?? risk.likelihood}×{risk.residualImpact ?? risk.impact}
                </p>
                <p className="text-[10px]" style={{ color: getRiskScoreColor(score) }}>= {score}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/30 p-3 text-center">
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide mb-1">Target</p>
                {(risk.targetLikelihood || risk.target_likelihood) && (risk.targetImpact || risk.target_impact) ? (
                  <>
                    <p className="text-lg font-bold text-emerald-700">
                      {risk.targetLikelihood ?? risk.target_likelihood}×{risk.targetImpact ?? risk.target_impact}
                    </p>
                    <p className="text-[10px] text-emerald-600">
                      = {(risk.targetScore ?? risk.target_score ?? ((risk.targetLikelihood ?? risk.target_likelihood ?? 0) * (risk.targetImpact ?? risk.target_impact ?? 0)))}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-slate-400 mt-2">Not set</p>
                )}
              </div>
            </div>

            {/* Description */}
            <div>
              <h4 className="text-[13px] font-semibold text-slate-800 mb-2">Description</h4>
              <p className="text-sm text-slate-600 leading-relaxed">{risk.description}</p>
            </div>

            {/* Metadata grid */}
            <div className="pt-6 border-t border-slate-100">
              <h4 className="text-[13px] font-semibold text-slate-800 mb-4">Details</h4>
              <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                <div>
                  <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide mb-1">Category</p>
                  <Badge variant="secondary">{risk.category}</Badge>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide mb-1">Treatment</p>
                  <Badge variant={getTreatmentBadgeVariant(risk.treatment)}>
                    {getStatusLabel(risk.treatment)}
                  </Badge>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide mb-1">Owner</p>
                  <div className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-sm font-medium text-slate-900">{risk.owner ?? 'Unassigned'}</span>
                  </div>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide mb-1">Review Date</p>
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span
                      className={cn(
                        'text-sm font-medium',
                        risk.reviewDate && isOverdue(risk.reviewDate) ? 'text-red-600' : 'text-slate-900'
                      )}
                    >
                      {formatDate(risk.reviewDate)}
                      {reviewDaysUntil !== null && reviewDaysUntil < 0 && (
                        <span className="ml-1 text-[10px] font-normal text-red-500">({Math.abs(reviewDaysUntil)}d overdue)</span>
                      )}
                      {reviewDaysUntil !== null && reviewDaysUntil >= 0 && reviewDaysUntil <= 7 && (
                        <span className="ml-1 text-[10px] font-normal text-amber-500">(in {reviewDaysUntil}d)</span>
                      )}
                    </span>
                  </div>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide mb-1">Created</p>
                  <span className="text-sm font-medium text-slate-900">{formatDate(risk.createdAt)}</span>
                </div>
                {(risk.priority) && (
                  <div>
                    <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide mb-1">Priority</p>
                    <Badge variant={getPriorityBadgeVariant(risk.priority)}>{risk.priority}</Badge>
                  </div>
                )}
                {(risk.subcategory) && (
                  <div>
                    <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide mb-1">Subcategory</p>
                    <span className="text-sm text-slate-700">{risk.subcategory}</span>
                  </div>
                )}
                {(risk.department) && (
                  <div>
                    <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide mb-1">Department</p>
                    <span className="text-sm text-slate-700">{risk.department}</span>
                  </div>
                )}
              </div>
              {/* Tags */}
              {Array.isArray(risk.tags) && risk.tags.length > 0 && (
                <div className="mt-4">
                  <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide mb-2">Tags</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(risk.tags as string[]).map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {/* Business Impact */}
              {(risk.businessImpact || risk.business_impact) && (
                <div className="mt-4">
                  <h4 className="text-[13px] font-semibold text-slate-800 mb-1">Business Impact</h4>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {risk.businessImpact ?? risk.business_impact}
                  </p>
                </div>
              )}
            </div>
          </TabsContent>

          {/* Controls Tab */}
          <TabsContent value="controls" className="flex-1 overflow-y-auto px-6 py-6 mt-0">
            {linkedControls.length === 0 ? (
              <EmptyState
                icon={<Shield className="w-5 h-5" />}
                title="No linked controls"
                description="No controls have been linked to this risk yet."
                size="sm"
              />
            ) : (
              <div className="space-y-2">
                {linkedControls.map((ctrl) => (
                  <div
                    key={ctrl.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-semibold text-indigo-600">{ctrl.id}</span>
                          <span className="font-mono text-[10px] text-slate-400">{ctrl.code}</span>
                        </div>
                        <p className="text-sm font-medium text-slate-800 truncate">{ctrl.title}</p>
                      </div>
                    </div>
                    <Badge
                      variant={ctrl.status === 'passing' ? 'success' : ctrl.status === 'failing' ? 'destructive' : 'warning'}
                    >
                      {getStatusLabel(ctrl.status)}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Findings Tab */}
          <TabsContent value="findings" className="flex-1 overflow-y-auto px-6 py-6 mt-0">
            {linkedFindings.length === 0 ? (
              <EmptyState
                icon={<AlertTriangle className="w-5 h-5" />}
                title="No linked findings"
                description="No findings have been linked to this risk yet."
                size="sm"
              />
            ) : (
              <div className="space-y-2">
                {linkedFindings.map((finding) => (
                  <div
                    key={finding.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-semibold text-indigo-600">{finding.id}</span>
                        </div>
                        <p className="text-sm font-medium text-slate-800 truncate">{finding.title}</p>
                      </div>
                    </div>
                    <Badge variant={finding.severity === 'critical' ? 'critical' : finding.severity === 'high' ? 'high' : finding.severity === 'medium' ? 'medium' : 'low'}>
                      {finding.severity?.charAt(0).toUpperCase() + finding.severity?.slice(1)}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Comments Tab */}
          <TabsContent value="comments" className="flex-1 overflow-y-auto px-6 py-6 mt-0">
            <EmptyState
              icon={<MessageSquare className="w-5 h-5" />}
              title="No comments yet"
              description="Comments and discussion threads will appear here."
              size="sm"
              action={{
                label: 'Add Comment',
                onClick: () => {},
                variant: 'outline',
              }}
            />
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}

// ── Full Risk Matrix (Matrix Tab) ──────────────────────────────────────────

function FullRiskMatrix({
  risks,
  activeCell,
  onCellClick,
}: {
  risks: RiskRow[];
  activeCell: { l: number; i: number } | null;
  onCellClick: (l: number, i: number) => void;
}) {
  const getCellRisks = (l: number, i: number) =>
    risks.filter((r) => r.likelihood === l && r.impact === i);

  const getCellColors = (score: number) => {
    if (score >= 20) return 'bg-red-500 text-white';
    if (score >= 15) return 'bg-orange-500 text-white';
    if (score >= 10) return 'bg-amber-400 text-slate-800';
    if (score >= 5) return 'bg-emerald-400 text-slate-800';
    return 'bg-slate-100 text-slate-400';
  };

  const distribution = [
    { label: 'Critical', color: 'bg-red-500', count: risks.filter((r) => r.residualScore >= 20).length },
    { label: 'High', color: 'bg-orange-500', count: risks.filter((r) => r.residualScore >= 15 && r.residualScore < 20).length },
    { label: 'Medium', color: 'bg-amber-400', count: risks.filter((r) => r.residualScore >= 10 && r.residualScore < 15).length },
    { label: 'Low', color: 'bg-emerald-400', count: risks.filter((r) => r.residualScore < 10).length },
  ];

  const categoryMap = new Map<string, number>();
  for (const r of risks) {
    categoryMap.set(r.category as string, (categoryMap.get(r.category as string) ?? 0) + 1);
  }
  const categoryBreakdown = [...categoryMap.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[auto_1fr] gap-6 items-start">
      {/* Matrix card */}
      <div className="card p-6">
        <div className="mb-5">
          <h3 className="text-[15px] font-semibold text-slate-800">Residual Risk Matrix</h3>
          <p className="text-[12px] text-slate-500 mt-1">
            Click a populated cell to filter risks in the Register tab
          </p>
        </div>

        {activeCell && (
          <button
            onClick={() => onCellClick(0, 0)}
            className="mb-4 flex items-center gap-1.5 text-[12px] text-indigo-600 hover:text-indigo-800 hover:underline"
          >
            <X className="w-3.5 h-3.5" />
            Clear filter — L{activeCell.l} × I{activeCell.i} = {activeCell.l * activeCell.i}
          </button>
        )}

        <div className="flex items-start gap-2">
          {/* Y-axis ticks */}
          <div className="flex flex-col-reverse gap-2">
            {[1, 2, 3, 4, 5].map((l) => (
              <div key={l} className="h-20 w-6 flex items-center justify-center">
                <span className="text-[12px] font-medium text-slate-400">{l}</span>
              </div>
            ))}
          </div>
          {/* Cell grid */}
          <div className="space-y-2">
            {[5, 4, 3, 2, 1].map((l) => (
              <div key={l} className="flex gap-2">
                {[1, 2, 3, 4, 5].map((i) => {
                  const score = l * i;
                  const cellRisks = getCellRisks(l, i);
                  const hasRisks = cellRisks.length > 0;
                  const isActive = activeCell?.l === l && activeCell?.i === i;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => hasRisks ? onCellClick(l, i) : undefined}
                      className={cn(
                        'w-20 h-20 rounded-xl flex flex-col items-center justify-center transition-all duration-150',
                        getCellColors(score),
                        hasRisks ? 'cursor-pointer hover:scale-105 hover:shadow-md' : 'cursor-default opacity-50',
                        isActive && 'ring-4 ring-offset-2 ring-slate-700 scale-105 shadow-lg',
                      )}
                    >
                      {hasRisks ? (
                        <>
                          <span className="text-[26px] font-bold leading-none">{cellRisks.length}</span>
                          <span className="text-[10px] opacity-70 mt-1">score {score}</span>
                        </>
                      ) : (
                        <span className="text-[12px] font-medium">{score}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* X-axis ticks */}
        <div className="flex gap-2 pl-8 mt-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="w-20 text-center">
              <span className="text-[12px] font-medium text-slate-400">{i}</span>
            </div>
          ))}
        </div>
        <div className="flex justify-between pl-8 mt-1 text-[11px] text-slate-400">
          <span>Impact →</span>
          <span>Likelihood ↑</span>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-4 pl-8 mt-5 pt-4 border-t border-slate-100">
          {[
            { label: 'Critical (≥20)', color: 'bg-red-500' },
            { label: 'High (15–19)', color: 'bg-orange-500' },
            { label: 'Medium (10–14)', color: 'bg-amber-400' },
            { label: 'Low (<10)', color: 'bg-emerald-400' },
          ].map((item) => (
            <div key={item.label} className="flex items-center gap-1.5">
              <div className={cn('w-3 h-3 rounded-sm', item.color)} />
              <span className="text-[11px] text-slate-500">{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right panel: stats */}
      <div className="space-y-4">
        <div className="card p-5">
          <h4 className="text-[13px] font-semibold text-slate-800 mb-4">Severity Distribution</h4>
          <div className="space-y-3">
            {distribution.map((item) => (
              <div key={item.label} className="flex items-center gap-3">
                <div className={cn('w-2.5 h-2.5 rounded-sm flex-shrink-0', item.color)} />
                <span className="text-[13px] text-slate-600 w-16">{item.label}</span>
                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={cn('h-full rounded-full', item.color)}
                    style={{ width: `${(item.count / Math.max(risks.length, 1)) * 100}%` }}
                  />
                </div>
                <span className="text-[13px] font-semibold text-slate-700 w-6 text-right">{item.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h4 className="text-[13px] font-semibold text-slate-800 mb-4">By Category</h4>
          <div className="space-y-2.5">
            {categoryBreakdown.map(([cat, count]) => (
              <div key={cat} className="flex items-center gap-3">
                <span className="text-[13px] text-slate-600 flex-1 capitalize">
                  {(cat as string).toLowerCase().replace(/_/g, ' ')}
                </span>
                <div className="w-28 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-400 rounded-full"
                    style={{ width: `${(count / Math.max(risks.length, 1)) * 100}%` }}
                  />
                </div>
                <span className="text-[13px] font-semibold text-slate-700 w-5 text-right">{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────

export default function RisksPage() {
  const { setBreadcrumbs } = useUIStore();

  // ── Live data ────────────────────────────────────────────────
  const { data: liveRisks, isLoading: risksLoading } = useLiveRisks();
  useLiveControls();
  const isDemoMode = useDemoMode();
  const RISKS = (liveRisks as typeof STATIC_RISKS | undefined) ?? STATIC_RISKS;

  // ── Mutations ────────────────────────────────────────────────
  const archiveMutation = useArchiveRisk();
  const restoreMutation = useRestoreRisk();
  const duplicateMutation = useDuplicateRisk();
  const bulkArchiveMutation = useBulkArchiveRisks();

  // State
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [heatmapCell, setHeatmapCell] = useState<{ l: number; i: number } | null>(null);
  const [activeTab, setActiveTab] = useState('register');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<SortState>({ columnId: 'score', direction: 'desc' });
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pageSize: 10, total: 0 });
  const [selectedRisk, setSelectedRisk] = useState<RiskRow | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  useOpenOnParam('new', () => setCreateOpen(true));
  const [editRisk, setEditRisk] = useState<RiskRow | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateTarget, setDuplicateTarget] = useState<RiskRow | null>(null);
  const [duplicateCode, setDuplicateCode] = useState('');

  // Breadcrumbs
  useEffect(() => {
    setBreadcrumbs([{ label: 'Risk Register', href: '/risks' }]);
  }, [setBreadcrumbs]);

  // ── Unique categories from data
  const categories = useMemo(() => {
    const unique = [...new Set(RISKS.map((r) => r.category as string))];
    return unique.sort();
  }, [RISKS]);

  // ── Filter configs
  const filterConfigs: FilterConfig[] = useMemo(
    () => [
      {
        id: 'status',
        label: 'Status',
        options: [
          { label: 'Draft', value: 'DRAFT' },
          { label: 'Identified', value: 'IDENTIFIED' },
          { label: 'Under Assessment', value: 'UNDER_ASSESSMENT' },
          { label: 'Pending Approval', value: 'PENDING_APPROVAL' },
          { label: 'Open', value: 'OPEN' },
          { label: 'Under Treatment', value: 'UNDER_TREATMENT' },
          { label: 'Accepted', value: 'ACCEPTED' },
          { label: 'Mitigated', value: 'MITIGATED' },
          { label: 'Closed', value: 'CLOSED' },
          { label: 'Archived', value: 'ARCHIVED' },
          // Legacy static data values
          { label: 'Active', value: 'active' },
          { label: 'Monitoring', value: 'monitoring' },
        ],
        multi: true,
      },
      {
        id: 'category',
        label: 'Category',
        options: categories.map((c) => ({ label: c.charAt(0) + c.slice(1).toLowerCase().replace(/_/g, ' '), value: c })),
        multi: true,
      },
      {
        id: 'priority',
        label: 'Priority',
        options: [
          { label: 'Critical', value: 'CRITICAL' },
          { label: 'High', value: 'HIGH' },
          { label: 'Medium', value: 'MEDIUM' },
          { label: 'Low', value: 'LOW' },
        ],
        multi: true,
      },
      {
        id: 'treatment',
        label: 'Treatment',
        options: [
          { label: 'Mitigate', value: 'mitigate' },
          { label: 'Accept', value: 'accept' },
          { label: 'Transfer', value: 'transfer' },
          { label: 'Avoid', value: 'avoid' },
        ],
        multi: true,
      },
      {
        id: 'severity',
        label: 'Severity',
        options: [
          { label: 'Critical (≥20)', value: 'critical' },
          { label: 'High (≥15)', value: 'high' },
          { label: 'Medium (≥10)', value: 'medium' },
          { label: 'Low (<10)', value: 'low' },
        ],
        multi: true,
      },
    ],
    [categories]
  );

  // ── Filter handlers
  const handleFilterChange = useCallback(
    (filterId: string, value: string) => {
      const config = filterConfigs.find((f) => f.id === filterId);
      const option = config?.options.find((o) => o.value === value);
      if (!config || !option) return;

      setActiveFilters((prev) => [
        ...prev,
        { filterId, filterLabel: config.label, value, valueLabel: option.label },
      ]);
      setPagination((p) => ({ ...p, page: 1 }));
    },
    [filterConfigs]
  );

  const handleFilterRemove = useCallback((filterId: string, value: string) => {
    setActiveFilters((prev) =>
      prev.filter((f) => !(f.filterId === filterId && f.value === value))
    );
    setPagination((p) => ({ ...p, page: 1 }));
  }, []);

  const handleClearAll = useCallback(() => {
    setActiveFilters([]);
    setSearch('');
    setHeatmapCell(null);
    setPagination((p) => ({ ...p, page: 1 }));
  }, []);

  // ── Heatmap handler
  const handleHeatmapCellClick = useCallback(
    (l: number, i: number) => {
      if (l === 0 && i === 0) {
        setHeatmapCell(null);
      } else if (heatmapCell?.l === l && heatmapCell?.i === i) {
        setHeatmapCell(null);
      } else {
        setHeatmapCell({ l, i });
        setActiveTab('register');
      }
      setPagination((p) => ({ ...p, page: 1 }));
    },
    [heatmapCell]
  );

  // ── Filtered + sorted data
  const filteredData = useMemo(() => {
    let result = [...RISKS];

    // Search
    const q = search.toLowerCase().trim();
    if (q) {
      result = result.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q)
      );
    }

    // Active filters
    const statusFilters = activeFilters.filter((f) => f.filterId === 'status').map((f) => f.value);
    const categoryFilters = activeFilters.filter((f) => f.filterId === 'category').map((f) => f.value);
    const priorityFilters = activeFilters.filter((f) => f.filterId === 'priority').map((f) => f.value);
    const treatmentFilters = activeFilters.filter((f) => f.filterId === 'treatment').map((f) => f.value);
    const severityFilters = activeFilters.filter((f) => f.filterId === 'severity').map((f) => f.value);

    if (statusFilters.length > 0) {
      result = result.filter((r) => statusFilters.includes(r.status));
    }
    if (categoryFilters.length > 0) {
      result = result.filter((r) => categoryFilters.includes(r.category));
    }
    if (priorityFilters.length > 0) {
      result = result.filter((r) => priorityFilters.includes(getSeverityFromScore(r.residualScore).toUpperCase()));
    }
    if (treatmentFilters.length > 0) {
      result = result.filter((r) => treatmentFilters.includes(r.treatment));
    }
    if (severityFilters.length > 0) {
      result = result.filter((r) => {
        const s = getSeverityFromScore(r.residualScore);
        return severityFilters.includes(s);
      });
    }

    // Heatmap filter
    if (heatmapCell) {
      result = result.filter((r) => r.likelihood === heatmapCell.l && r.impact === heatmapCell.i);
    }

    // Sorting
    // Close over RISKS so changes in live data re-trigger filtering.
    void RISKS.length;
    if (sort.direction) {
      result.sort((a, b) => {
        let aVal: string | number;
        let bVal: string | number;

        switch (sort.columnId) {
          case 'id':
            aVal = a.id;
            bVal = b.id;
            break;
          case 'title':
            aVal = a.title;
            bVal = b.title;
            break;
          case 'category':
            aVal = a.category;
            bVal = b.category;
            break;
          case 'score':
            aVal = a.residualScore;
            bVal = b.residualScore;
            break;
          case 'status':
            aVal = a.status;
            bVal = b.status;
            break;
          case 'treatment':
            aVal = a.treatment;
            bVal = b.treatment;
            break;
          case 'owner':
            aVal = a.owner ?? '';
            bVal = b.owner ?? '';
            break;
          case 'reviewDate':
            aVal = a.reviewDate ?? '';
            bVal = b.reviewDate ?? '';
            break;
          default:
            return 0;
        }

        if (typeof aVal === 'number' && typeof bVal === 'number') {
          return sort.direction === 'asc' ? aVal - bVal : bVal - aVal;
        }
        const cmp = String(aVal).localeCompare(String(bVal));
        return sort.direction === 'asc' ? cmp : -cmp;
      });
    }

    return result;
  }, [search, activeFilters, heatmapCell, sort, RISKS]);

  // ── Pagination
  const totalFiltered = filteredData.length;
  const paginatedData = useMemo(() => {
    const start = (pagination.page - 1) * pagination.pageSize;
    return filteredData.slice(start, start + pagination.pageSize);
  }, [filteredData, pagination.page, pagination.pageSize]);

  // Update total when filtered changes
  useEffect(() => {
    setPagination((p) => ({ ...p, total: totalFiltered }));
  }, [totalFiltered]);

  // ── KPI calculations
  const kpis = useMemo(() => {
    const total = RISKS.length;
    const criticalHigh = RISKS.filter((r) => r.residualScore >= 15).length;
    const underMitigation = RISKS.filter((r) => r.treatment === 'mitigate').length;
    const avgScore =
      RISKS.length > 0
        ? Math.round((RISKS.reduce((sum, r) => sum + r.residualScore, 0) / RISKS.length) * 10) / 10
        : 0;
    return { total, criticalHigh, underMitigation, avgScore };
  }, [RISKS]);

  // ── Row click handler
  const handleRowClick = useCallback((risk: RiskRow) => {
    setSelectedRisk(risk);
    setDrawerOpen(true);
  }, []);

  // ── Archive / Restore handlers
  const handleArchive = useCallback(async (risk: RiskRow) => {
    if (!confirm(`Archive risk "${risk.title}"? It will be removed from the active register.`)) return;
    try {
      await archiveMutation.mutateAsync({ id: risk.id, reason: 'User-initiated archive' });
      toast({ title: 'Risk archived', description: `"${risk.title}" has been archived.`, variant: 'success' });
      setDrawerOpen(false);
    } catch {
      toast({ title: 'Archive failed', description: 'Please try again.', variant: 'destructive' });
    }
  }, [archiveMutation]);

  const handleRestore = useCallback(async (risk: RiskRow) => {
    try {
      await restoreMutation.mutateAsync(risk.id);
      toast({ title: 'Risk restored', description: `"${risk.title}" has been restored.`, variant: 'success' });
      setDrawerOpen(false);
    } catch {
      toast({ title: 'Restore failed', description: 'Please try again.', variant: 'destructive' });
    }
  }, [restoreMutation]);

  // ── Duplicate handler
  const handleDuplicate = useCallback((risk: RiskRow) => {
    setDuplicateTarget(risk);
    setDuplicateCode(`${risk.code ?? risk.id}-COPY`);
    setDuplicateDialogOpen(true);
  }, []);

  const handleDuplicateConfirm = useCallback(async () => {
    if (!duplicateTarget || !duplicateCode.trim()) return;
    try {
      await duplicateMutation.mutateAsync({ id: duplicateTarget.id, newCode: duplicateCode.trim() });
      toast({ title: 'Risk duplicated', description: `New risk "${duplicateCode}" created as draft.`, variant: 'success' });
      setDuplicateDialogOpen(false);
      setDuplicateTarget(null);
    } catch {
      toast({ title: 'Duplicate failed', description: 'Code may already exist. Try a different code.', variant: 'destructive' });
    }
  }, [duplicateTarget, duplicateCode, duplicateMutation]);

  // ── Edit handler
  const handleEdit = useCallback((risk: RiskRow) => {
    setEditRisk(risk);
    setEditOpen(true);
  }, []);

  // ── Bulk archive
  const handleBulkArchive = useCallback(async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    if (!confirm(`Archive ${ids.length} selected risk(s)?`)) return;
    try {
      const result = await bulkArchiveMutation.mutateAsync({ ids });
      toast({
        title: 'Bulk archive complete',
        description: `${result.succeeded} archived, ${result.failed} failed.`,
        variant: result.failed > 0 ? 'warning' : 'success',
      });
      setSelectedIds(new Set());
    } catch {
      toast({ title: 'Bulk archive failed', description: 'Please try again.', variant: 'destructive' });
    }
  }, [selectedIds, bulkArchiveMutation]);

  // ── Table columns
  const columns: ColumnDef<RiskRow>[] = useMemo(
    () => [
      {
        id: 'id',
        header: 'Risk ID',
        sortable: true,
        width: 100,
        cell: (row) => (
          // Live data exposes both `code` (human-readable, e.g. "RSK-001")
          // and `id` (UUID primary key). Static fallback uses `id` directly
          // (e.g. "RISK-001"). Prefer `code` so the column stays readable
          // in live mode and still falls back cleanly when only `id` exists.
          <span className="font-mono text-[11px] font-semibold text-indigo-600">
            {row.code ?? row.id}
          </span>
        ),
      },
      {
        id: 'title',
        header: 'Title',
        sortable: true,
        minWidth: 200,
        cell: (row) => (
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-slate-800 leading-snug">
              {truncate(row.title, 50)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              {truncate(row.description, 60)}
            </p>
          </div>
        ),
      },
      {
        id: 'category',
        header: 'Category',
        sortable: true,
        cell: (row) => (
          <Badge variant="secondary" className="whitespace-nowrap">
            {row.category}
          </Badge>
        ),
      },
      {
        id: 'score',
        header: 'Score',
        sortable: true,
        cell: (row) => {
          const score = row.residualScore;
          return <ScoreChip likelihood={row.likelihood} impact={row.impact} score={score} />;
        },
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        cell: (row) => (
          <Badge variant={getStatusBadgeVariant(row.status)} dot>
            {getStatusLabel(row.status)}
          </Badge>
        ),
      },
      {
        id: 'treatment',
        header: 'Treatment',
        sortable: true,
        cell: (row) => (
          <Badge variant={getTreatmentBadgeVariant(row.treatment)}>
            {getStatusLabel(row.treatment)}
          </Badge>
        ),
      },
      {
        id: 'owner',
        header: 'Owner',
        sortable: true,
        cell: (row) =>
          row.owner ? (
            <span className="text-[13px] text-slate-600 whitespace-nowrap">{row.owner}</span>
          ) : (
            <span className="text-[11px] text-slate-400">Unassigned</span>
          ),
      },
      {
        id: 'reviewDate',
        header: 'Review Date',
        sortable: true,
        cell: (row) => {
          if (!row.reviewDate) return <span className="text-[11px] text-slate-400">--</span>;
          const overdue = isOverdue(row.reviewDate);
          const daysUntil = getDaysUntil(row.reviewDate);
          return (
            <div className="whitespace-nowrap">
              <span className={cn('text-[12px]', overdue ? 'text-red-600 font-medium' : 'text-slate-600')}>
                {formatRelativeTime(row.reviewDate)}
              </span>
              {overdue && (
                <p className="text-[10px] text-red-500">{Math.abs(daysUntil)}d overdue</p>
              )}
              {!overdue && daysUntil <= 7 && (
                <p className="text-[10px] text-amber-500">in {daysUntil}d</p>
              )}
            </div>
          );
        },
      },
    ],
    []
  );

  return (
    <div className="page-section space-y-5">
      {/* Page Header */}
      <PageHeader
        title="Risk Register"
        description={
          filteredData.length === RISKS.length
            ? `${RISKS.length} risks tracked across your organization`
            : `Showing ${filteredData.length} of ${RISKS.length} risks`
        }
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Risk Register' },
        ]}
        actions={
          <Button className="gap-2 w-full sm:w-auto" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" />
            New Risk
          </Button>
        }
        withSeparator={false}
      />

      {/* Demo-mode banner — shown when the live API is unreachable and
          we fell back to the bundled static fixture. Keeps the page
          usable for design review without hiding the fact that data is
          stale. */}
      {isDemoMode && !risksLoading && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          <strong className="font-semibold">Demo mode:</strong> showing
          bundled sample risks because the live API is unreachable. Start
          the backend (<code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">npm run start:dev</code>)
          to see real data.
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Risks"
          value={kpis.total}
          icon={<ShieldAlert className="w-5 h-5 text-indigo-600" />}
          iconClassName="bg-indigo-50"
          description="All tracked risks"
        />
        <StatCard
          label="Critical / High"
          value={kpis.criticalHigh}
          icon={<AlertTriangle className="w-5 h-5 text-red-600" />}
          iconClassName="bg-red-50"
          description={`${Math.round((kpis.criticalHigh / Math.max(kpis.total, 1)) * 100)}% of total risks`}
          className="border-red-100"
        />
        <StatCard
          label="Under Mitigation"
          value={kpis.underMitigation}
          icon={<TrendingDown className="w-5 h-5 text-amber-600" />}
          iconClassName="bg-amber-50"
          description="Active treatment: mitigate"
        />
        <StatCard
          label="Avg Risk Score"
          value={kpis.avgScore}
          icon={<Activity className="w-5 h-5 text-emerald-600" />}
          iconClassName="bg-emerald-50"
          description={getRiskScoreLabel(kpis.avgScore)}
        />
      </div>

      {/* Main content: tabbed */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="register">Register</TabsTrigger>
          <TabsTrigger value="matrix">Risk Matrix</TabsTrigger>
        </TabsList>

        {/* Register tab — full-width table */}
        <TabsContent value="register" className="space-y-4">
          {heatmapCell && (
            <div className="flex items-center gap-2 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2">
              <span className="text-[12px] text-indigo-700">
                Matrix filter active: <strong>L{heatmapCell.l} × I{heatmapCell.i} = {heatmapCell.l * heatmapCell.i}</strong>
              </span>
              <button
                onClick={() => handleHeatmapCellClick(0, 0)}
                className="ml-auto flex items-center gap-1 text-[11px] text-indigo-600 hover:underline"
              >
                <X className="w-3 h-3" /> Clear
              </button>
            </div>
          )}
          <FilterBar
            filters={filterConfigs}
            activeFilters={activeFilters}
            onFilterChange={handleFilterChange}
            onFilterRemove={handleFilterRemove}
            onClearAll={handleClearAll}
            search={search}
            onSearchChange={(v) => {
              setSearch(v);
              setPagination((p) => ({ ...p, page: 1 }));
            }}
            searchPlaceholder="Search by title or risk ID..."
          />
          <DataTable<RiskRow>
            columns={columns}
            data={paginatedData}
            keyExtractor={(row) => row.id}
            sort={sort}
            onSortChange={setSort}
            pagination={{ ...pagination, total: totalFiltered }}
            onPaginationChange={(page, pageSize) => setPagination({ page, pageSize, total: totalFiltered })}
            pageSizeOptions={[10, 25, 50]}
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onRowClick={handleRowClick}
            compact
            emptyState={
              <EmptyState
                icon={<ShieldAlert className="w-7 h-7" />}
                title="No risks found"
                description="Try adjusting your filters or search query."
                action={{
                  label: 'Clear Filters',
                  onClick: handleClearAll,
                  variant: 'outline',
                }}
              />
            }
            bulkActions={
              <BulkActions
                onChangeStatus={() => toast({ title: 'Coming soon', description: 'Bulk status change will be available in the next release.' })}
                onAssignOwner={() => toast({ title: 'Coming soon', description: 'Bulk owner assignment will be available in the next release.' })}
                onBulkArchive={handleBulkArchive}
                onExport={() => toast({ title: 'Coming soon', description: 'Export functionality will be available in the next release.' })}
                isPending={bulkArchiveMutation.isPending}
              />
            }
          />
        </TabsContent>

        {/* Matrix tab — full-width heatmap */}
        <TabsContent value="matrix">
          <FullRiskMatrix
            risks={RISKS}
            activeCell={heatmapCell}
            onCellClick={handleHeatmapCellClick}
          />
        </TabsContent>
      </Tabs>

      {/* Create Risk Dialog */}
      <CreateRiskDialog open={createOpen} onClose={() => setCreateOpen(false)} />

      {/* Edit Risk Dialog */}
      <EditRiskDialog
        risk={editRisk as any}
        open={editOpen}
        onClose={() => { setEditOpen(false); setEditRisk(null); }}
      />

      {/* Duplicate Risk Dialog */}
      {duplicateDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-sm mx-4">
            <h3 className="text-[15px] font-bold text-slate-900 mb-1">Duplicate Risk</h3>
            <p className="text-[13px] text-slate-500 mb-4">
              Enter a unique code for the copy. It will be created as a <strong>Draft</strong>.
            </p>
            <input
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 mb-4"
              value={duplicateCode}
              onChange={(e) => setDuplicateCode(e.target.value)}
              placeholder="e.g. RSK-042-COPY"
              autoFocus
            />
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => { setDuplicateDialogOpen(false); setDuplicateTarget(null); }}
                disabled={duplicateMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleDuplicateConfirm}
                disabled={!duplicateCode.trim() || duplicateMutation.isPending}
              >
                {duplicateMutation.isPending && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                Create Copy
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      <RiskDetailDrawer
        risk={selectedRisk}
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setSelectedRisk(null);
        }}
        onEdit={handleEdit}
        onArchive={handleArchive}
        onRestore={handleRestore}
        onDuplicate={handleDuplicate}
      />
    </div>
  );
}
