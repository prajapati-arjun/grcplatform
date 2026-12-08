'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, FlaskConical, Play, Send, CheckCircle2, XCircle,
  Lock, Ban, RefreshCw, FileText, Bug, ScrollText, Loader2,
  Clock, Shield, User, Calendar,
} from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { toast } from '@/components/ui/use-toast';
import {
  useTestExecution,
  useTestExecutionEvidence,
  useTestFindings,
  useTestReviewLog,
  useStartExecution,
  useSubmitExecution,
  useApproveExecution,
  useRejectExecution,
  useCloseExecution,
  useCancelExecution,
  useCreateRetest,
  useDeleteTestEvidence,
  type TestEvidenceRecord,
  type TestFindingRecord,
  type TestReviewLogRecord,
} from '@/hooks/api/use-control-testing';

// ── Constants ─────────────────────────────────────────────────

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
  PASS:                'bg-green-100 text-green-700',
  FAIL:                'bg-red-100 text-red-700',
  PARTIALLY_EFFECTIVE: 'bg-yellow-100 text-yellow-700',
  INEFFECTIVE:         'bg-orange-100 text-orange-700',
  NOT_APPLICABLE:      'bg-slate-100 text-slate-500',
  DEFERRED:            'bg-purple-100 text-purple-600',
};

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL:      'bg-red-100 text-red-700',
  HIGH:          'bg-orange-100 text-orange-700',
  MEDIUM:        'bg-yellow-100 text-yellow-700',
  LOW:           'bg-blue-100 text-blue-700',
  INFORMATIONAL: 'bg-slate-100 text-slate-600',
};

const SCORE_GRADIENT: Record<string, string> = {
  EXCELLENT: 'from-green-400 to-emerald-500',
  GOOD:      'from-emerald-300 to-green-400',
  FAIR:      'from-yellow-300 to-yellow-400',
  POOR:      'from-orange-300 to-orange-400',
  FAILED:    'from-red-400 to-red-500',
};

const EVIDENCE_TYPE_ICONS: Record<string, string> = {
  DOCUMENT:    '📄', SCREENSHOT: '🖼️', SYSTEM_LOG: '📋',
  REPORT:      '📊', IMAGE:      '🖼️', VIDEO:      '🎬',
  API_RESPONSE:'🔌', OTHER:      '📎',
};

// ── Helpers ───────────────────────────────────────────────────

function label(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function userName(u?: { firstName: string; lastName: string } | null) {
  if (!u) return 'Unassigned';
  return `${u.firstName} ${u.lastName}`.trim();
}

function MetaRow({ icon, label: lbl, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <div className="w-4 h-4 mt-0.5 text-slate-400 flex-shrink-0">{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="text-[10px] text-slate-400 uppercase tracking-wide">{lbl}</p>
        <div className="text-sm text-slate-700 mt-0.5">{value}</div>
      </div>
    </div>
  );
}

// ── Evidence tab ──────────────────────────────────────────────

function EvidenceTab({ executionId, status }: { executionId: string; status: string }) {
  const { data, isLoading } = useTestExecutionEvidence(executionId);
  const deleteEvidence = useDeleteTestEvidence();
  const evidence: TestEvidenceRecord[] = data?.data ?? [];

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>;
  if (evidence.length === 0) return (
    <div className="flex flex-col items-center justify-center py-12 text-slate-400">
      <FileText className="w-8 h-8 mb-2 opacity-40" />
      <p className="text-sm">No evidence attached yet</p>
    </div>
  );

  return (
    <div className="space-y-2">
      {evidence.map((ev) => (
        <div key={ev.id} className="flex items-start gap-3 p-3 rounded-lg border border-slate-100 hover:bg-slate-50">
          <span className="text-xl flex-shrink-0">{EVIDENCE_TYPE_ICONS[ev.evidenceType] ?? '📎'}</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-slate-800 truncate">{ev.fileName}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              {label(ev.evidenceType)} · {(ev.fileSizeBytes / 1024).toFixed(0)} KB
              {ev.description ? ` · ${ev.description}` : ''}
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              Uploaded by {userName(ev.uploadedBy)} on {formatDate(ev.createdAt)}
            </p>
          </div>
          {!['CLOSED', 'CANCELLED'].includes(status) && (
            <button
              className="p-1 text-slate-400 hover:text-red-500 rounded"
              onClick={async () => {
                try {
                  await deleteEvidence.mutateAsync({ executionId, evidenceId: ev.id });
                  toast({ title: 'Evidence removed' });
                } catch {
                  toast({ title: 'Failed to remove evidence', variant: 'destructive' });
                }
              }}
            >
              <XCircle className="w-4 h-4" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Findings tab ──────────────────────────────────────────────

function FindingsTab({ executionId }: { executionId: string }) {
  const { data, isLoading } = useTestFindings(executionId);
  const findings: TestFindingRecord[] = data?.data ?? [];

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>;
  if (findings.length === 0) return (
    <div className="flex flex-col items-center justify-center py-12 text-slate-400">
      <Bug className="w-8 h-8 mb-2 opacity-40" />
      <p className="text-sm">No findings — control is passing</p>
    </div>
  );

  return (
    <div className="space-y-3">
      {findings.map((f) => (
        <div key={f.id} className="p-4 rounded-lg border border-slate-100">
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className={cn('inline-flex px-2 py-0.5 rounded text-[11px] font-medium', SEVERITY_COLORS[f.severity] ?? 'bg-slate-100 text-slate-600')}>
                  {f.severity}
                </span>
                <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                  {label(f.status)}
                </span>
              </div>
              <p className="text-sm font-semibold text-slate-800">{f.title}</p>
              {f.description && <p className="text-sm text-slate-600 mt-1">{f.description}</p>}
              {f.rootCause && (
                <div className="mt-2">
                  <p className="text-xs font-medium text-slate-500">Root Cause</p>
                  <p className="text-sm text-slate-600">{f.rootCause}</p>
                </div>
              )}
              {f.recommendation && (
                <div className="mt-2">
                  <p className="text-xs font-medium text-slate-500">Recommendation</p>
                  <p className="text-sm text-slate-600">{f.recommendation}</p>
                </div>
              )}
              <div className="flex items-center gap-4 mt-2 text-xs text-slate-400">
                {f.owner && <span>Owner: {userName(f.owner)}</span>}
                {f.dueDate && <span>Due: {formatDate(f.dueDate)}</span>}
                <span>Created: {formatDate(f.createdAt)}</span>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Review log tab ────────────────────────────────────────────

function ReviewLogTab({ executionId }: { executionId: string }) {
  const { data: logs, isLoading } = useTestReviewLog(executionId);

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>;
  if (!logs || logs.length === 0) return (
    <div className="flex flex-col items-center justify-center py-12 text-slate-400">
      <ScrollText className="w-8 h-8 mb-2 opacity-40" />
      <p className="text-sm">No activity yet</p>
    </div>
  );

  return (
    <div className="space-y-0">
      {(logs as TestReviewLogRecord[]).map((entry, idx) => (
        <div key={entry.id} className="flex gap-3">
          <div className="flex flex-col items-center">
            <div className="w-2 h-2 rounded-full bg-indigo-400 mt-1 flex-shrink-0" />
            {idx < logs.length - 1 && <div className="w-px flex-1 bg-slate-100 mt-1" />}
          </div>
          <div className="pb-4 flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium text-slate-800">{label(entry.action)}</span>
              {entry.previousStatus && entry.newStatus && (
                <span className="text-[10px] text-slate-400">
                  {label(entry.previousStatus)} → {label(entry.newStatus)}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {userName(entry.actor)} · {formatDate(entry.createdAt)}
            </p>
            {entry.comments && (
              <p className="text-sm text-slate-700 mt-1 bg-slate-50 px-2 py-1.5 rounded border-l-2 border-indigo-200">
                {entry.comments}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

type DetailTab = 'evidence' | 'findings' | 'review-log';

export default function ExecutionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { setBreadcrumbs } = useUIStore();

  const [tab, setTab] = useState<DetailTab>('evidence');
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [showSubmitInput, setShowSubmitInput] = useState(false);
  const [showRetestInput, setShowRetestInput] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [retestReason, setRetestReason] = useState('');
  const [submitData, setSubmitData] = useState({ result: '', observation: '', comments: '' });

  const { data: exec, isLoading } = useTestExecution(id);
  const { data: evidenceData } = useTestExecutionEvidence(id);
  const { data: findingsData } = useTestFindings(id);

  const startMut    = useStartExecution();
  const submitMut   = useSubmitExecution();
  const approveMut  = useApproveExecution();
  const rejectMut   = useRejectExecution();
  const closeMut    = useCloseExecution();
  const cancelMut   = useCancelExecution();
  const retestMut   = useCreateRetest();

  const isActing = startMut.isPending || submitMut.isPending || approveMut.isPending
    || rejectMut.isPending || closeMut.isPending || cancelMut.isPending || retestMut.isPending;

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Control Testing', href: '/control-testing' },
      { label: exec?.executionCode ?? id.slice(0, 8), href: `/control-testing/${id}` },
    ]);
  }, [setBreadcrumbs, exec, id]);

  async function act(fn: () => Promise<unknown>, msg: string) {
    try {
      await fn();
      toast({ title: msg });
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'An unexpected error occurred';
      toast({ title: 'Error', description: message, variant: 'destructive' });
    }
  }

  if (isLoading) return (
    <div className="flex items-center justify-center min-h-[60vh] text-slate-400 gap-2">
      <Loader2 className="w-6 h-6 animate-spin" />
      <span>Loading execution…</span>
    </div>
  );

  if (!exec) return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-slate-400">
      <p className="text-sm">Execution not found</p>
      <button onClick={() => router.push('/control-testing')} className="mt-3 btn btn-ghost text-xs gap-1">
        <ArrowLeft className="w-3.5 h-3.5" /> Back
      </button>
    </div>
  );

  const status = exec.status;
  const canStart    = status === 'PLANNED' || status === 'ASSIGNED';
  const canSubmit   = status === 'IN_PROGRESS';
  const canApprove  = status === 'PENDING_REVIEW';
  const canReject   = status === 'PENDING_REVIEW';
  const canClose    = status === 'APPROVED';
  const canCancel   = !['CLOSED', 'CANCELLED'].includes(status);
  const canRetest   = ['APPROVED', 'REJECTED', 'CLOSED'].includes(status);

  const evidenceCount = evidenceData?.total ?? exec._count?.evidence ?? 0;
  const findingsCount = findingsData?.total ?? exec._count?.testFindings ?? 0;

  const scoreGrad = exec.overallScore ? SCORE_GRADIENT[exec.overallScore] : undefined;

  return (
    <div className="page-section space-y-5 max-w-5xl">

      {/* Header */}
      <div className="flex items-start gap-4">
        <button onClick={() => router.push('/control-testing')} className="mt-1 p-1.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <FlaskConical className="w-4 h-4 text-indigo-500 flex-shrink-0" />
            <span className="text-xs font-mono text-slate-500">{exec.executionCode}</span>
            <span className={cn('inline-flex px-2 py-0.5 rounded text-[11px] font-medium', EXEC_STATUS_COLORS[status] ?? 'bg-slate-100 text-slate-600')}>
              {label(status)}
            </span>
            {exec.result && (
              <span className={cn('inline-flex px-2 py-0.5 rounded text-[11px] font-medium', RESULT_COLORS[exec.result] ?? 'bg-slate-100')}>
                {label(exec.result)}
              </span>
            )}
            {exec.isRetest && (
              <span className="text-[10px] font-medium text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                Retest #{exec.originalExecution?.executionCode}
              </span>
            )}
          </div>
          <h1 className="heading-1 text-xl">
            {exec.plan?.name ?? `${label(exec.planType)} Test`}
          </h1>
          {exec.control && (
            <Link href={`/controls/${exec.controlId}`} className="text-sm text-indigo-600 hover:underline mt-0.5 inline-block">
              {exec.control.code} — {exec.control.title}
            </Link>
          )}
        </div>
      </div>

      {/* Effectiveness banner (shown after result) */}
      {exec.effectivenessPct !== null && scoreGrad && (
        <div className={cn('rounded-xl p-4 text-white bg-gradient-to-r', scoreGrad)}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium opacity-90">Overall Effectiveness Score</p>
              <p className="text-3xl font-bold mt-0.5">{exec.effectivenessPct}%</p>
              <p className="text-sm opacity-80 mt-0.5">{exec.overallScore ? label(exec.overallScore) : ''}</p>
            </div>
            <div className="text-right text-sm opacity-90 space-y-1">
              {exec.designEffectiveness && (
                <p>Design: <span className="font-semibold">{label(exec.designEffectiveness)}</span></p>
              )}
              {exec.operationalEffectiveness && (
                <p>Operational: <span className="font-semibold">{label(exec.operationalEffectiveness)}</span></p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main layout: left detail + right actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

        {/* Detail card */}
        <div className="lg:col-span-2 card p-5 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <MetaRow icon={<User className="w-4 h-4" />} label="Tester" value={userName(exec.tester)} />
            <MetaRow icon={<Shield className="w-4 h-4" />} label="Reviewer" value={userName(exec.reviewer)} />
            <MetaRow icon={<Calendar className="w-4 h-4" />} label="Planned Start"
              value={exec.plannedStart ? formatDate(exec.plannedStart) : '—'} />
            <MetaRow icon={<Calendar className="w-4 h-4" />} label="Planned End"
              value={exec.plannedEnd ? formatDate(exec.plannedEnd) : '—'} />
            {exec.actualStart && (
              <MetaRow icon={<Clock className="w-4 h-4" />} label="Actual Start" value={formatDate(exec.actualStart)} />
            )}
            {exec.actualEnd && (
              <MetaRow icon={<Clock className="w-4 h-4" />} label="Actual End" value={formatDate(exec.actualEnd)} />
            )}
            {exec.samplingMethod && (
              <MetaRow icon={<FlaskConical className="w-4 h-4" />} label="Sampling"
                value={`${label(exec.samplingMethod)}${exec.sampleSize ? ` — ${exec.sampleSize} of ${exec.populationSize}` : ''}`} />
            )}
          </div>

          {exec.observation && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1 uppercase tracking-wide">Observations</p>
              <p className="text-sm text-slate-700 whitespace-pre-wrap">{exec.observation}</p>
            </div>
          )}

          {exec.rootCause && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1 uppercase tracking-wide">Root Cause</p>
              <p className="text-sm text-slate-700 whitespace-pre-wrap">{exec.rootCause}</p>
            </div>
          )}

          {exec.recommendations && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1 uppercase tracking-wide">Recommendations</p>
              <p className="text-sm text-slate-700 whitespace-pre-wrap">{exec.recommendations}</p>
            </div>
          )}

          {exec.comments && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1 uppercase tracking-wide">Comments</p>
              <p className="text-sm text-slate-700 whitespace-pre-wrap">{exec.comments}</p>
            </div>
          )}
        </div>

        {/* Actions sidebar */}
        <div className="space-y-3">
          <div className="card p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</p>

            {canStart && (
              <button className="btn btn-primary w-full text-xs gap-1.5 justify-start"
                disabled={isActing}
                onClick={() => act(() => startMut.mutateAsync(id), 'Test started')}>
                <Play className="w-3.5 h-3.5" /> Start Testing
              </button>
            )}

            {canSubmit && !showSubmitInput && (
              <button className="btn btn-primary w-full text-xs gap-1.5 justify-start"
                onClick={() => setShowSubmitInput(true)}>
                <Send className="w-3.5 h-3.5" /> Submit for Review
              </button>
            )}

            {showSubmitInput && (
              <div className="space-y-2 p-3 bg-blue-50 rounded-lg border border-blue-200">
                <select
                  className="form-input text-xs py-1.5 w-full"
                  value={submitData.result}
                  onChange={(e) => setSubmitData((d) => ({ ...d, result: e.target.value }))}
                >
                  <option value="">Select result…</option>
                  <option value="PASS">Pass</option>
                  <option value="FAIL">Fail</option>
                  <option value="PARTIALLY_EFFECTIVE">Partially Effective</option>
                  <option value="INEFFECTIVE">Ineffective</option>
                  <option value="NOT_APPLICABLE">Not Applicable</option>
                  <option value="DEFERRED">Deferred</option>
                </select>
                <textarea
                  className="form-input text-xs min-h-[60px] w-full"
                  placeholder="Observations (required)…"
                  value={submitData.observation}
                  onChange={(e) => setSubmitData((d) => ({ ...d, observation: e.target.value }))}
                />
                <div className="flex gap-2">
                  <button className="btn btn-ghost text-xs" onClick={() => setShowSubmitInput(false)}>Cancel</button>
                  <button
                    className="btn btn-primary text-xs flex-1"
                    disabled={isActing || !submitData.result || !submitData.observation}
                    onClick={() => act(() => submitMut.mutateAsync({ id, data: submitData }), 'Submitted for review').then(() => setShowSubmitInput(false))}
                  >
                    Submit
                  </button>
                </div>
              </div>
            )}

            {canApprove && (
              <button className="btn btn-primary w-full text-xs gap-1.5 justify-start"
                disabled={isActing}
                onClick={() => act(() => approveMut.mutateAsync({ id }), 'Execution approved')}>
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
              </button>
            )}

            {canReject && !showRejectInput && (
              <button className="btn btn-danger w-full text-xs gap-1.5 justify-start"
                onClick={() => setShowRejectInput(true)}>
                <XCircle className="w-3.5 h-3.5" /> Reject
              </button>
            )}

            {showRejectInput && (
              <div className="space-y-2 p-3 bg-red-50 rounded-lg border border-red-200">
                <textarea
                  className="form-input text-xs min-h-[60px] w-full"
                  placeholder="Rejection reason (required)…"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <button className="btn btn-ghost text-xs" onClick={() => setShowRejectInput(false)}>Cancel</button>
                  <button
                    className="btn btn-danger text-xs flex-1"
                    disabled={isActing || !rejectReason.trim()}
                    onClick={() => act(() => rejectMut.mutateAsync({ id, reason: rejectReason }), 'Execution rejected').then(() => setShowRejectInput(false))}
                  >
                    Confirm Reject
                  </button>
                </div>
              </div>
            )}

            {canClose && (
              <button className="btn btn-secondary w-full text-xs gap-1.5 justify-start"
                disabled={isActing}
                onClick={() => act(() => closeMut.mutateAsync({ id }), 'Execution closed')}>
                <Lock className="w-3.5 h-3.5" /> Close
              </button>
            )}

            {canRetest && !showRetestInput && (
              <button className="btn btn-ghost w-full text-xs gap-1.5 justify-start text-purple-600 hover:bg-purple-50"
                onClick={() => setShowRetestInput(true)}>
                <RefreshCw className="w-3.5 h-3.5" /> Create Retest
              </button>
            )}

            {showRetestInput && (
              <div className="space-y-2 p-3 bg-purple-50 rounded-lg border border-purple-200">
                <textarea
                  className="form-input text-xs min-h-[60px] w-full"
                  placeholder="Reason for retest (required)…"
                  value={retestReason}
                  onChange={(e) => setRetestReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <button className="btn btn-ghost text-xs" onClick={() => setShowRetestInput(false)}>Cancel</button>
                  <button
                    className="btn btn-secondary text-xs flex-1"
                    disabled={isActing || !retestReason.trim()}
                    onClick={() => act(() => retestMut.mutateAsync({ id, reason: retestReason }), 'Retest created').then(() => setShowRetestInput(false))}
                  >
                    Create Retest
                  </button>
                </div>
              </div>
            )}

            {canCancel && (
              <button className="btn btn-ghost w-full text-xs gap-1.5 justify-start text-red-500 hover:bg-red-50"
                disabled={isActing}
                onClick={() => act(() => cancelMut.mutateAsync({ id, reason: 'Cancelled by user' }), 'Execution cancelled')}>
                <Ban className="w-3.5 h-3.5" /> Cancel
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-0 border-b border-slate-200">
        {([
          { key: 'evidence',   label: `Evidence (${evidenceCount})`,       icon: FileText },
          { key: 'findings',   label: `Findings (${findingsCount})`,        icon: Bug },
          { key: 'review-log', label: 'Audit Trail',                        icon: ScrollText },
        ] as const).map(({ key, label: lbl, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key as DetailTab)}
            className={cn(
              'flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px',
              tab === key
                ? 'border-indigo-500 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            <Icon className="w-4 h-4" />
            {lbl}
          </button>
        ))}
      </div>

      <div className="min-h-[200px]">
        {tab === 'evidence'    && <EvidenceTab executionId={id} status={status} />}
        {tab === 'findings'    && <FindingsTab executionId={id} />}
        {tab === 'review-log'  && <ReviewLogTab executionId={id} />}
      </div>
    </div>
  );
}
