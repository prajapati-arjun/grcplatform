'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useOpenOnParam } from '@/hooks/use-open-on-param';
import {
  Plus, Search, XCircle, Clock, AlertTriangle, MoreHorizontal,
  ShieldAlert, CheckCircle2, RefreshCw, FileX2, Archive,
  ChevronLeft, ChevronRight, Copy, Send, X as XIcon,
  RotateCcw, Loader2, Ban, Lock,
} from 'lucide-react';
import { cn, formatDate, getDaysUntil } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { toast } from '@/components/ui/use-toast';
import {
  useExceptions,
  useExceptionMetrics,
  useSubmitException,
  useWithdrawException,
  useApproveException,
  useRejectException,
  useCloseException,
  useRevokeException,
  useArchiveException,
  useRestoreException,
  useDuplicateException,
  useDeleteException,
  useRenewException,
  type ExceptionRecord,
} from '@/hooks/api/use-exceptions';
import CreateExceptionDialog from '@/components/exceptions/create-exception-dialog';

// ── Constants ─────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  draft:              'bg-slate-100 text-slate-600',
  submitted:          'bg-blue-100 text-blue-700',
  requested:          'bg-blue-100 text-blue-700',
  under_review:       'bg-yellow-100 text-yellow-700',
  pending_approval:   'bg-orange-100 text-orange-700',
  approved:           'bg-green-100 text-green-700',
  active:             'bg-emerald-100 text-emerald-700',
  rejected:           'bg-red-100 text-red-700',
  expired:            'bg-red-100 text-red-600',
  renewal_requested:  'bg-purple-100 text-purple-700',
  renewed:            'bg-teal-100 text-teal-700',
  closed:             'bg-slate-100 text-slate-500',
  revoked:            'bg-rose-100 text-rose-700',
  archived:           'bg-gray-100 text-gray-500',
};

const RISK_COLORS: Record<string, string> = {
  LOW:      'bg-green-100 text-green-700',
  MEDIUM:   'bg-yellow-100 text-yellow-700',
  HIGH:     'bg-orange-100 text-orange-700',
  CRITICAL: 'bg-red-100 text-red-700',
};

const EXCEPTION_TYPE_LABELS: Record<string, string> = {
  POLICY:           'Policy',
  CONTROL:          'Control',
  REGULATORY:       'Regulatory',
  TECHNICAL:        'Technical',
  COMPLIANCE:       'Compliance',
  RISK_ACCEPTANCE:  'Risk Acceptance',
  AUDIT_FINDING:    'Audit Finding',
  VENDOR:           'Vendor',
  TEMPORARY_WAIVER: 'Temporary Waiver',
  SECURITY:         'Security',
  OPERATIONAL:      'Operational',
  CUSTOM:           'Custom',
};

const PAGE_SIZE = 20;

// ── Helpers ───────────────────────────────────────────────────

function statusLabel(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function ExpiryIndicator({ expiryDate }: { expiryDate?: string | null }) {
  if (!expiryDate) return <span className="text-xs text-slate-400">No expiry</span>;
  const days = getDaysUntil(expiryDate);
  if (days < 0) return (
    <div>
      <p className="text-sm text-slate-600">{formatDate(expiryDate)}</p>
      <p className="text-xs text-red-500 flex items-center gap-1 mt-0.5"><XCircle className="w-3 h-3" />Expired {Math.abs(days)}d ago</p>
    </div>
  );
  if (days <= 7) return (
    <div>
      <p className="text-sm text-slate-600">{formatDate(expiryDate)}</p>
      <p className="text-xs text-red-600 font-medium flex items-center gap-1 mt-0.5"><AlertTriangle className="w-3 h-3" />Expires in {days}d!</p>
    </div>
  );
  if (days <= 30) return (
    <div>
      <p className="text-sm text-slate-600">{formatDate(expiryDate)}</p>
      <p className="text-xs text-orange-500 flex items-center gap-1 mt-0.5"><AlertTriangle className="w-3 h-3" />Expires in {days}d</p>
    </div>
  );
  return (
    <div>
      <p className="text-sm text-slate-600">{formatDate(expiryDate)}</p>
      <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5"><Clock className="w-3 h-3" />{days}d remaining</p>
    </div>
  );
}

function KpiCard({ label, value, color, sub, onClick, active }: {
  label: string; value: number; color?: string; sub?: string;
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

// ── Detail Drawer ─────────────────────────────────────────────

interface DrawerProps {
  exc: ExceptionRecord;
  onClose: () => void;
}

function ExceptionDrawer({ exc, onClose }: DrawerProps) {
  const [showRejectInput,  setShowRejectInput]  = useState(false);
  const [showRenewInput,   setShowRenewInput]   = useState(false);
  const [showCloseInput,   setShowCloseInput]   = useState(false);
  const [showRevokeInput,  setShowRevokeInput]  = useState(false);
  const [rejectReason,     setRejectReason]     = useState('');
  const [renewExpiry,      setRenewExpiry]      = useState('');
  const [closeReason,      setCloseReason]      = useState('');
  const [revokeReason,     setRevokeReason]     = useState('');

  const submitMut   = useSubmitException();
  const withdrawMut = useWithdrawException();
  const approveMut  = useApproveException();
  const rejectMut   = useRejectException();
  const closeMut    = useCloseException();
  const revokeMut   = useRevokeException();
  const archiveMut  = useArchiveException();
  const restoreMut  = useRestoreException();
  const dupMut      = useDuplicateException();
  const deleteMut   = useDeleteException();
  const renewMut    = useRenewException();

  const loading = submitMut.isPending || withdrawMut.isPending || approveMut.isPending
    || rejectMut.isPending || closeMut.isPending || revokeMut.isPending
    || archiveMut.isPending || restoreMut.isPending || dupMut.isPending
    || deleteMut.isPending || renewMut.isPending;

  async function act(fn: () => Promise<unknown>, successMsg: string) {
    try {
      await fn();
      toast({ title: successMsg });
      onClose();
    } catch (e: any) {
      toast({ title: 'Error', description: e?.message ?? 'An unexpected error occurred', variant: 'destructive' });
    }
  }

  const status = String(exc.status ?? '').toLowerCase();
  const isDraft      = status === 'draft';
  const isSubmitted  = ['submitted', 'requested', 'under_review', 'pending_approval'].includes(status);
  const isWithdrawable = ['submitted', 'requested', 'under_review'].includes(status);
  const isApprovable = ['approved', 'active', 'renewed', 'expired'].includes(status);
  const isClosable   = ['approved', 'active', 'renewed', 'expired'].includes(status);
  const isRevokable  = ['approved', 'active', 'renewed'].includes(status);
  const isArchived   = status === 'archived';
  const isTerminal   = ['closed', 'revoked'].includes(status);

  return createPortal((
    <div className="fixed inset-0 z-[9998] flex justify-end">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white shadow-2xl flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 border-b">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className={cn('inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium', STATUS_COLORS[status] ?? 'bg-slate-100 text-slate-600')}>
                {statusLabel(exc.status)}
              </span>
              {exc.riskLevel && (
                <span className={cn('inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium', RISK_COLORS[exc.riskLevel] ?? '')}>
                  {exc.riskLevel}
                </span>
              )}
              {exc.priority && (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-600">
                  {exc.priority}
                </span>
              )}
            </div>
            <h2 className="text-base font-semibold text-slate-900 line-clamp-2">{exc.title}</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {EXCEPTION_TYPE_LABELS[exc.exceptionType] ?? exc.exceptionType}
              {exc.category ? ` · ${exc.category}` : ''}
            </p>
          </div>
          <button onClick={onClose} className="p-1 ml-2 text-slate-400 hover:text-slate-600 rounded flex-shrink-0">
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">

          {exc.description && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1">Description</p>
              <p className="text-sm text-slate-700">{exc.description}</p>
            </div>
          )}

          <div>
            <p className="text-xs font-medium text-slate-500 mb-1">Business Justification</p>
            <p className="text-sm text-slate-700 whitespace-pre-wrap">{exc.justification}</p>
          </div>

          {exc.compensatingControls && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1">Compensating Controls</p>
              <p className="text-sm text-slate-700">{exc.compensatingControls}</p>
            </div>
          )}

          {exc.rejectionReason && (
            <div className="p-3 bg-red-50 rounded-lg border border-red-100">
              <p className="text-xs font-medium text-red-600 mb-1">Rejection Reason</p>
              <p className="text-sm text-red-700">{exc.rejectionReason}</p>
            </div>
          )}

          {exc.revocationReason && (
            <div className="p-3 bg-rose-50 rounded-lg border border-rose-100">
              <p className="text-xs font-medium text-rose-600 mb-1">Revocation Reason</p>
              <p className="text-sm text-rose-700">{exc.revocationReason}</p>
            </div>
          )}

          {exc.closureReason && (
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
              <p className="text-xs font-medium text-slate-600 mb-1">Closure Reason</p>
              <p className="text-sm text-slate-700">{exc.closureReason}</p>
            </div>
          )}

          {/* Meta grid */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {[
              { label: 'Requestor',    value: exc.requestedBy?.fullName ?? exc.requestedById?.slice(0, 8) },
              { label: 'Approved by',  value: exc.approvedBy?.fullName ?? (exc.approvedById ? exc.approvedById.slice(0, 8) : null) },
              { label: 'Department',   value: exc.department },
              { label: 'Business Unit', value: exc.businessUnit },
              { label: 'Priority',     value: exc.priority },
              { label: 'Version',      value: String(exc.version) },
              { label: 'Created',      value: formatDate(exc.createdAt) },
              { label: 'Updated',      value: formatDate(exc.updatedAt) },
              { label: 'Valid From',   value: exc.validFrom ? formatDate(exc.validFrom) : null },
              { label: 'Expires',      value: exc.validUntil ? formatDate(exc.validUntil) : null },
              { label: 'Renewal Date', value: exc.renewalDate ? formatDate(exc.renewalDate) : null },
            ].filter(row => row.value).map(({ label, value }) => (
              <div key={label}>
                <p className="text-xs text-slate-400">{label}</p>
                <p className="text-slate-700">{value}</p>
              </div>
            ))}
          </div>

          {/* Linked Records */}
          {(exc.controlId || exc.requirementId || exc.riskId || exc.policyId || exc.vendorId || exc.assetId) && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-2">Linked Records</p>
              <div className="space-y-1">
                {exc.controlId && (
                  <Link href={`/controls/${exc.controlId}`} className="flex items-center gap-2 text-sm text-indigo-600 hover:underline">
                    <span className="text-[10px] uppercase tracking-wider bg-indigo-50 text-indigo-400 px-1.5 py-0.5 rounded">Control</span>
                    {exc.control?.code ?? exc.controlId.slice(0, 8)}
                    {exc.control?.title ? ` — ${exc.control.title}` : ''}
                  </Link>
                )}
                {exc.requirementId && (
                  <Link href="/compliance" className="flex items-center gap-2 text-sm text-indigo-600 hover:underline">
                    <span className="text-[10px] uppercase tracking-wider bg-indigo-50 text-indigo-400 px-1.5 py-0.5 rounded">Req</span>
                    {exc.requirement?.code ?? exc.requirementId.slice(0, 8)}
                  </Link>
                )}
                {exc.riskId && (
                  <Link href={`/risks/${exc.riskId}`} className="flex items-center gap-2 text-sm text-indigo-600 hover:underline">
                    <span className="text-[10px] uppercase tracking-wider bg-indigo-50 text-indigo-400 px-1.5 py-0.5 rounded">Risk</span>
                    {exc.riskId.slice(0, 8)}
                  </Link>
                )}
                {exc.policyId && (
                  <Link href={`/policies/${exc.policyId}`} className="flex items-center gap-2 text-sm text-indigo-600 hover:underline">
                    <span className="text-[10px] uppercase tracking-wider bg-indigo-50 text-indigo-400 px-1.5 py-0.5 rounded">Policy</span>
                    {exc.policyId.slice(0, 8)}
                  </Link>
                )}
                {exc.vendorId && (
                  <Link href={`/vendors/${exc.vendorId}`} className="flex items-center gap-2 text-sm text-indigo-600 hover:underline">
                    <span className="text-[10px] uppercase tracking-wider bg-indigo-50 text-indigo-400 px-1.5 py-0.5 rounded">Vendor</span>
                    {exc.vendorId.slice(0, 8)}
                  </Link>
                )}
                {exc.assetId && (
                  <Link href={`/assets/${exc.assetId}`} className="flex items-center gap-2 text-sm text-indigo-600 hover:underline">
                    <span className="text-[10px] uppercase tracking-wider bg-indigo-50 text-indigo-400 px-1.5 py-0.5 rounded">Asset</span>
                    {exc.assetId.slice(0, 8)}
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* Tags */}
          {exc.tags && exc.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {exc.tags.map((t) => (
                <span key={t} className="px-2 py-0.5 bg-slate-100 rounded text-xs text-slate-600">{t}</span>
              ))}
            </div>
          )}

          {/* Renewal inline input */}
          {showRenewInput && (
            <div className="p-3 bg-purple-50 rounded-lg border border-purple-200 space-y-2">
              <p className="text-sm font-medium text-purple-700">Request Renewal</p>
              <div>
                <label className="form-label text-xs">New Expiry Date</label>
                <input
                  type="date"
                  className="form-input text-sm"
                  value={renewExpiry}
                  onChange={(e) => setRenewExpiry(e.target.value)}
                />
              </div>
              <div className="flex gap-2 justify-end">
                <button className="btn btn-ghost text-xs" onClick={() => setShowRenewInput(false)}>Cancel</button>
                <button
                  className="btn btn-primary text-xs"
                  disabled={!renewExpiry}
                  onClick={() => act(() => renewMut.mutateAsync({ id: exc.id, expiresAt: renewExpiry }), 'Renewal requested')}
                >
                  Submit Renewal
                </button>
              </div>
            </div>
          )}

          {/* Reject inline input */}
          {showRejectInput && (
            <div className="p-3 bg-red-50 rounded-lg border border-red-200 space-y-2">
              <p className="text-sm font-medium text-red-700">Rejection Reason</p>
              <textarea
                className="form-input min-h-[80px] text-sm"
                placeholder="Provide a clear reason for rejection…"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
              <div className="flex gap-2 justify-end">
                <button className="btn btn-ghost text-xs" onClick={() => setShowRejectInput(false)}>Cancel</button>
                <button
                  className="btn btn-danger text-xs"
                  disabled={!rejectReason.trim()}
                  onClick={() => act(() => rejectMut.mutateAsync({ id: exc.id, reason: rejectReason }), 'Exception rejected')}
                >
                  Confirm Reject
                </button>
              </div>
            </div>
          )}

          {/* Close inline input */}
          {showCloseInput && (
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
              <p className="text-sm font-medium text-slate-700">Close Exception</p>
              <textarea
                className="form-input min-h-[80px] text-sm"
                placeholder="Optional: reason for closing (e.g. risk addressed, policy updated)…"
                value={closeReason}
                onChange={(e) => setCloseReason(e.target.value)}
              />
              <div className="flex gap-2 justify-end">
                <button className="btn btn-ghost text-xs" onClick={() => setShowCloseInput(false)}>Cancel</button>
                <button
                  className="btn btn-secondary text-xs"
                  onClick={() => act(() => closeMut.mutateAsync({ id: exc.id, reason: closeReason || undefined }), 'Exception closed')}
                >
                  Confirm Close
                </button>
              </div>
            </div>
          )}

          {/* Revoke inline input */}
          {showRevokeInput && (
            <div className="p-3 bg-rose-50 rounded-lg border border-rose-200 space-y-2">
              <p className="text-sm font-medium text-rose-700">Revoke Exception</p>
              <p className="text-xs text-rose-500">This action is irreversible. The exception will be permanently revoked.</p>
              <textarea
                className="form-input min-h-[80px] text-sm"
                placeholder="Reason for revocation (required)…"
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
              />
              <div className="flex gap-2 justify-end">
                <button className="btn btn-ghost text-xs" onClick={() => setShowRevokeInput(false)}>Cancel</button>
                <button
                  className="btn btn-danger text-xs"
                  disabled={!revokeReason.trim()}
                  onClick={() => act(() => revokeMut.mutateAsync({ id: exc.id, reason: revokeReason }), 'Exception revoked')}
                >
                  Confirm Revoke
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Actions Footer */}
        <div className="border-t px-5 py-3 bg-slate-50 flex flex-wrap gap-2">
          {loading && <Loader2 className="w-4 h-4 animate-spin text-slate-400 mr-1 self-center" />}

          {isDraft && (
            <button className="btn btn-primary text-xs gap-1.5"
              onClick={() => act(() => submitMut.mutateAsync(exc.id), 'Exception submitted for review')}>
              <Send className="w-3.5 h-3.5" /> Submit for Review
            </button>
          )}

          {isWithdrawable && (
            <button className="btn btn-ghost text-xs gap-1.5 text-amber-600"
              onClick={() => act(() => withdrawMut.mutateAsync(exc.id), 'Exception withdrawn to draft')}>
              <RotateCcw className="w-3.5 h-3.5" /> Withdraw
            </button>
          )}

          {isSubmitted && (
            <>
              <button className="btn btn-primary text-xs gap-1.5"
                onClick={() => act(() => approveMut.mutateAsync({ id: exc.id }), 'Exception approved')}>
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
              </button>
              <button className="btn btn-danger text-xs gap-1.5"
                onClick={() => setShowRejectInput(true)}>
                <FileX2 className="w-3.5 h-3.5" /> Reject
              </button>
            </>
          )}

          {isApprovable && !showRenewInput && (
            <button className="btn btn-secondary text-xs gap-1.5"
              onClick={() => setShowRenewInput(true)}>
              <RefreshCw className="w-3.5 h-3.5" /> Request Renewal
            </button>
          )}

          {isClosable && !showCloseInput && !showRevokeInput && (
            <button className="btn btn-ghost text-xs gap-1.5"
              onClick={() => setShowCloseInput(true)}>
              <Lock className="w-3.5 h-3.5" /> Close
            </button>
          )}

          {isRevokable && !showRevokeInput && !showCloseInput && (
            <button className="btn btn-ghost text-xs gap-1.5 text-rose-600"
              onClick={() => setShowRevokeInput(true)}>
              <Ban className="w-3.5 h-3.5" /> Revoke
            </button>
          )}

          {!isArchived && !isTerminal && (
            <button className="btn btn-ghost text-xs gap-1.5"
              onClick={() => act(() => archiveMut.mutateAsync({ id: exc.id }), 'Exception archived')}>
              <Archive className="w-3.5 h-3.5" /> Archive
            </button>
          )}

          {isArchived && (
            <button className="btn btn-ghost text-xs gap-1.5"
              onClick={() => act(() => restoreMut.mutateAsync(exc.id), 'Exception restored')}>
              <RotateCcw className="w-3.5 h-3.5" /> Restore
            </button>
          )}

          <button className="btn btn-ghost text-xs gap-1.5"
            onClick={() => act(() => dupMut.mutateAsync(exc.id), 'Exception duplicated')}>
            <Copy className="w-3.5 h-3.5" /> Duplicate
          </button>

          {isDraft && (
            <button className="btn btn-ghost text-xs text-red-500 gap-1.5 ml-auto"
              onClick={() => act(() => deleteMut.mutateAsync(exc.id), 'Exception deleted')}>
              Delete
            </button>
          )}
        </div>
      </div>
    </div>
  ), document.body);
}

// ── Page ──────────────────────────────────────────────────────

export default function ExceptionsPage() {
  const { setBreadcrumbs } = useUIStore();

  const [search,         setSearch]         = useState('');
  const [statusFilter,   setStatusFilter]   = useState('');
  const [typeFilter,     setTypeFilter]     = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [page,           setPage]           = useState(1);
  const [showCreate,     setShowCreate]     = useState(false);
  useOpenOnParam('new', () => setShowCreate(true));
  const [selectedExc,   setSelectedExc]   = useState<ExceptionRecord | null>(null);

  const { data: exceptionsResult, isLoading } = useExceptions({
    limit:         PAGE_SIZE,
    page,
    search:        search || undefined,
    status:        statusFilter  as any || undefined,
    exceptionType: typeFilter    as any || undefined,
    priority:      priorityFilter as any || undefined,
  });

  const skip = (page - 1) * PAGE_SIZE;

  const { data: metrics } = useExceptionMetrics();

  // FIX: useExceptions now returns ExceptionListResponse — extract data/total directly
  const rows:       ExceptionRecord[] = exceptionsResult?.data  ?? [];
  const totalCount: number            = exceptionsResult?.total ?? 0;

  useEffect(() => {
    setBreadcrumbs([{ label: 'Exceptions', href: '/exceptions' }]);
  }, [setBreadcrumbs]);

  const expiringSoon = rows.filter((e) => {
    const d = e.validUntil ?? e.expiryDate;
    if (!d || ['expired', 'closed', 'archived', 'revoked'].includes(String(e.status).toLowerCase())) return false;
    const days = getDaysUntil(d);
    return days >= 0 && days <= 30;
  });

  return (
    <div className="page-section space-y-5">

      {/* Page Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="heading-1">Exception Management</h1>
          <p className="text-sm text-slate-500 mt-1">Manage policy, control, and compliance exceptions across all GRC domains</p>
        </div>
        <button className="btn btn-primary gap-2 text-sm" onClick={() => setShowCreate(true)}>
          <Plus className="w-4 h-4" />
          New Exception
        </button>
      </div>

      {/* KPI Cards */}
      {metrics && (
        <div className="grid grid-cols-2 md:grid-cols-5 lg:grid-cols-10 gap-2">
          {([
            { label: 'Total',            value: metrics.total,            status: '',                   color: undefined },
            { label: 'Draft',            value: metrics.draft,            status: 'DRAFT',              color: 'text-slate-600' },
            { label: 'Pending Approval', value: metrics.pendingApproval,  status: 'PENDING_APPROVAL',   color: 'text-orange-600' },
            { label: 'Approved',         value: metrics.approved,         status: 'APPROVED',           color: 'text-green-700' },
            { label: 'Active',           value: metrics.active,           status: 'ACTIVE',             color: 'text-emerald-700' },
            { label: 'Rejected',         value: metrics.rejected,         status: 'REJECTED',           color: 'text-red-600' },
            { label: 'Renewal Req.',     value: metrics.renewalRequested, status: 'RENEWAL_REQUESTED',  color: 'text-purple-600' },
            { label: 'Expiring Soon',    value: metrics.expiringSoon,     status: null,                 color: 'text-orange-500', sub: 'within 30d' },
            { label: 'Expired',          value: metrics.expired,          status: 'EXPIRED',            color: 'text-red-600' },
            { label: 'High/Critical',    value: metrics.highRisk,         status: null,                 color: 'text-rose-700' },
          ] as { label: string; value: number; status: string | null; color?: string; sub?: string }[]).map(({ label, value, status, color, sub }) => (
            <KpiCard
              key={label}
              label={label}
              value={value}
              color={color}
              sub={sub}
              onClick={status !== null ? () => { setStatusFilter(s => s === status ? '' : status); setPage(1); } : undefined}
              active={status !== null && statusFilter === status}
            />
          ))}
        </div>
      )}

      {/* Expiry alert bar */}
      {expiringSoon.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl">
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <p className="text-sm text-amber-800">
            <span className="font-semibold">{expiringSoon.length} exception{expiringSoon.length > 1 ? 's' : ''}</span>
            {' '}on the current page expire within 30 days
          </p>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search title, justification, category…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="form-input !pl-9 h-9 text-sm"
          />
        </div>

        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="form-input !w-auto h-9 shrink-0 text-sm py-0">
          <option value="">All Status</option>
          <option value="DRAFT">Draft</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="ACTIVE">Active</option>
          <option value="REJECTED">Rejected</option>
          <option value="EXPIRED">Expired</option>
          <option value="RENEWAL_REQUESTED">Renewal Requested</option>
          <option value="RENEWED">Renewed</option>
          <option value="CLOSED">Closed</option>
          <option value="REVOKED">Revoked</option>
          <option value="ARCHIVED">Archived</option>
        </select>

        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }} className="form-input !w-auto h-9 shrink-0 text-sm py-0">
          <option value="">All Types</option>
          {Object.entries(EXCEPTION_TYPE_LABELS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>

        <select value={priorityFilter} onChange={(e) => { setPriorityFilter(e.target.value); setPage(1); }} className="form-input !w-auto h-9 shrink-0 text-sm py-0">
          <option value="">All Priorities</option>
          <option value="CRITICAL">Critical</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>

        {(search || statusFilter || typeFilter || priorityFilter) && (
          <button
            onClick={() => { setSearch(''); setStatusFilter(''); setTypeFilter(''); setPriorityFilter(''); setPage(1); }}
            className="shrink-0 text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1"
          >
            <XIcon className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-sm">Loading exceptions…</span>
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400">
            <ShieldAlert className="w-10 h-10 mb-3 opacity-40" />
            <p className="text-sm font-medium">No exceptions found</p>
            <p className="text-xs mt-1">
              {search || statusFilter || typeFilter || priorityFilter
                ? 'Try adjusting your filters'
                : 'Click "New Exception" to create the first one'}
            </p>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Title / Type</th>
                <th>Status</th>
                <th>Risk / Priority</th>
                <th>Requestor</th>
                <th>Linked To</th>
                <th>Approved By</th>
                <th>Expiry</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((exc) => {
                const st = String(exc.status ?? '').toLowerCase();
                const ownerName = (exc.requestedBy?.fullName
                  ?? [exc.requestedBy?.firstName, exc.requestedBy?.lastName].filter(Boolean).join(' '))
                  || (exc.requestedById ? `User ${exc.requestedById.slice(0, 8)}` : 'Unassigned');
                const approverName = (exc.approvedBy?.fullName
                  ?? [exc.approvedBy?.firstName, exc.approvedBy?.lastName].filter(Boolean).join(' '))
                  || null;

                return (
                  <tr
                    key={exc.id}
                    className="hover:bg-indigo-50/30 cursor-pointer"
                    onClick={() => setSelectedExc(exc)}
                  >
                    <td>
                      <div className="max-w-xs">
                        <p className="text-[13px] font-medium text-slate-800 line-clamp-1">{exc.title}</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {EXCEPTION_TYPE_LABELS[exc.exceptionType] ?? exc.exceptionType}
                          {exc.category ? ` · ${exc.category}` : ''}
                        </p>
                      </div>
                    </td>
                    <td>
                      <span className={cn('inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium', STATUS_COLORS[st] ?? 'bg-slate-100 text-slate-600')}>
                        {statusLabel(exc.status)}
                      </span>
                    </td>
                    <td>
                      <div className="flex flex-col gap-0.5">
                        {exc.riskLevel ? (
                          <span className={cn('inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium w-fit', RISK_COLORS[exc.riskLevel] ?? '')}>
                            {exc.riskLevel}
                          </span>
                        ) : null}
                        {exc.priority ? (
                          <span className="text-xs text-slate-500">{exc.priority}</span>
                        ) : null}
                        {!exc.riskLevel && !exc.priority && <span className="text-xs text-slate-400">—</span>}
                      </div>
                    </td>
                    <td className="text-[13px] text-slate-600">{ownerName}</td>
                    <td>
                      {exc.controlId ? (
                        <Link href={`/controls/${exc.controlId}`} onClick={(e) => e.stopPropagation()} className="text-[11px] font-mono text-indigo-600 hover:underline">
                          {exc.control?.code ?? exc.controlId.slice(0, 8)}
                        </Link>
                      ) : exc.riskId ? (
                        <Link href={`/risks/${exc.riskId}`} onClick={(e) => e.stopPropagation()} className="text-[11px] font-mono text-indigo-600 hover:underline">
                          Risk {exc.riskId.slice(0, 8)}
                        </Link>
                      ) : exc.policyId ? (
                        <Link href={`/policies/${exc.policyId}`} onClick={(e) => e.stopPropagation()} className="text-[11px] font-mono text-indigo-600 hover:underline">
                          Policy {exc.policyId.slice(0, 8)}
                        </Link>
                      ) : <span className="text-xs text-slate-400">—</span>}
                    </td>
                    <td className="text-[13px] text-slate-600">
                      {approverName ?? <span className="text-xs text-slate-400">Pending</span>}
                    </td>
                    <td><ExpiryIndicator expiryDate={exc.validUntil ?? exc.expiryDate} /></td>
                    <td>
                      <button
                        className="p-1 rounded text-slate-400 hover:text-slate-600"
                        onClick={(e) => { e.stopPropagation(); setSelectedExc(exc); }}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {totalCount > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>{skip + 1}–{Math.min(skip + PAGE_SIZE, totalCount)} of {totalCount}</span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => p - 1)}
              disabled={page === 1}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={skip + PAGE_SIZE >= totalCount}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Create Dialog */}
      {showCreate && (
        <CreateExceptionDialog
          onClose={() => setShowCreate(false)}
          onCreated={(exc) => setSelectedExc(exc)}
        />
      )}

      {/* Detail Drawer */}
      {selectedExc && (
        <ExceptionDrawer exc={selectedExc} onClose={() => setSelectedExc(null)} />
      )}
    </div>
  );
}
