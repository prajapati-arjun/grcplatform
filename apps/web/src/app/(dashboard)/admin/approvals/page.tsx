'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  XCircle,
  Clock,
  ChevronRight,
  RefreshCw,
  Filter,
  AlertCircle,
  User,
  Loader2,
  MessageSquare,
  X,
} from 'lucide-react';
import { cn, formatRelativeTime, formatDate } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useApprovalRequests,
  useDecideApprovalRequest,
  type ApprovalRequest,
  type ApprovalRequestType,
} from '@/hooks/api/use-iam';

// ── Constants ─────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; cls: string }> = {
  PENDING:   { label: 'Pending',   cls: 'text-yellow-700 bg-yellow-50 border-yellow-200' },
  APPROVED:  { label: 'Approved',  cls: 'text-green-700  bg-green-50  border-green-200'  },
  REJECTED:  { label: 'Rejected',  cls: 'text-red-700    bg-red-50    border-red-200'    },
  CANCELLED: { label: 'Cancelled', cls: 'text-slate-600  bg-slate-100 border-slate-200'  },
  ESCALATED: { label: 'Escalated', cls: 'text-purple-700 bg-purple-50 border-purple-200' },
  EXPIRED:   { label: 'Expired',   cls: 'text-slate-500  bg-slate-50  border-slate-200'  },
};

const TYPE_LABELS: Record<ApprovalRequestType, string> = {
  USER_CREATION:      'User Creation',
  ROLE_CHANGE:        'Role Change',
  PERMISSION_REQUEST: 'Permission Request',
  TEMPORARY_ACCESS:   'Temporary Access',
  PRIVILEGED_ACCESS:  'Privileged Access',
  USER_DEACTIVATION:  'User Deactivation',
  USER_REACTIVATION:  'User Reactivation',
  ACCESS_EXTENSION:   'Access Extension',
};

const PRIORITY_CLS: Record<string, string> = {
  LOW:      'text-slate-500 bg-slate-50',
  NORMAL:   'text-blue-600  bg-blue-50',
  HIGH:     'text-orange-600 bg-orange-50',
  CRITICAL: 'text-red-600   bg-red-50',
};

// ── Decision Modal ────────────────────────────────────────────

function DecisionModal({
  request,
  decision,
  onConfirm,
  onClose,
  saving,
}: {
  request: ApprovalRequest;
  decision: 'APPROVED' | 'REJECTED' | 'ESCALATED';
  onConfirm: (note: string) => void;
  onClose: () => void;
  saving: boolean;
}) {
  const [note, setNote] = useState('');

  const color = decision === 'APPROVED' ? 'text-green-700' : decision === 'REJECTED' ? 'text-red-700' : 'text-purple-700';
  const btnCls = decision === 'APPROVED'
    ? 'btn-primary'
    : decision === 'REJECTED'
    ? 'bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded-xl text-sm font-medium'
    : 'bg-purple-600 text-white hover:bg-purple-700 px-4 py-2 rounded-xl text-sm font-medium';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-[460px] max-w-[94vw] rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className={cn('text-base font-semibold', color)}>
            {decision === 'APPROVED' ? '✓ Approve Request' : decision === 'REJECTED' ? '✗ Reject Request' : '→ Escalate Request'}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <p className="text-xs text-slate-500">Request</p>
            <p className="text-sm font-semibold text-slate-800 mt-0.5">
              {TYPE_LABELS[request.type]}
            </p>
            {request.targetUser && (
              <p className="text-xs text-slate-500 mt-0.5">For: {request.targetUser.name} ({request.targetUser.email})</p>
            )}
            {request.reason && (
              <p className="text-xs text-slate-500 mt-0.5 italic">"{request.reason}"</p>
            )}
          </div>
          <div>
            <label className="form-label">Decision Note {decision !== 'APPROVED' && <span className="text-red-500">*</span>}</label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="form-input"
              rows={3}
              placeholder={decision === 'APPROVED' ? 'Optional note…' : 'Required — explain your decision…'}
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
          <button onClick={onClose} className="btn btn-secondary text-sm">Cancel</button>
          <button
            disabled={saving || (decision !== 'APPROVED' && !note.trim())}
            onClick={() => onConfirm(note)}
            className={cn('btn text-sm gap-1.5 disabled:opacity-50', btnCls)}
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {decision === 'APPROVED' ? 'Approve' : decision === 'REJECTED' ? 'Reject' : 'Escalate'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Request Row ───────────────────────────────────────────────

function RequestRow({
  req,
  onDecide,
}: {
  req: ApprovalRequest;
  onDecide: (r: ApprovalRequest, d: 'APPROVED' | 'REJECTED' | 'ESCALATED') => void;
}) {
  const statusCfg = STATUS_CONFIG[req.status] ?? { label: req.status, cls: 'text-slate-600 bg-slate-100' };
  const isPending = req.status === 'PENDING';

  return (
    <tr>
      <td>
        <div>
          <p className="text-sm font-semibold text-slate-800">
            {TYPE_LABELS[req.type] ?? req.type}
          </p>
          {req.reason && (
            <p className="text-xs text-slate-400 mt-0.5 truncate max-w-[250px] italic">"{req.reason}"</p>
          )}
        </div>
      </td>
      <td>
        {req.targetUser ? (
          <div>
            <p className="text-sm text-slate-700 font-medium">{req.targetUser.name}</p>
            <p className="text-xs text-slate-400">{req.targetUser.email}</p>
          </div>
        ) : (
          <span className="text-slate-400">—</span>
        )}
      </td>
      <td>
        {req.requester ? (
          <div>
            <p className="text-xs text-slate-600 font-medium">{req.requester.name}</p>
            <p className="text-xs text-slate-400">{formatRelativeTime(req.createdAt)}</p>
          </div>
        ) : (
          <span className="text-slate-400">—</span>
        )}
      </td>
      <td>
        <span className={cn('inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border', statusCfg.cls)}>
          {statusCfg.label}
        </span>
      </td>
      <td>
        <span className={cn('text-xs font-medium px-2 py-0.5 rounded', PRIORITY_CLS[req.priority] ?? PRIORITY_CLS.NORMAL)}>
          {req.priority}
        </span>
      </td>
      <td>
        {req.expiresAt ? (
          <span className={cn(
            'text-xs',
            new Date(req.expiresAt) < new Date() ? 'text-red-600 font-medium' : 'text-slate-500',
          )}>
            {formatDate(req.expiresAt)}
          </span>
        ) : (
          <span className="text-slate-300">—</span>
        )}
      </td>
      <td>
        {isPending ? (
          <div className="flex items-center gap-1">
            <button
              onClick={() => onDecide(req, 'APPROVED')}
              className="flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 border border-green-200 px-2.5 py-1 rounded-lg transition-colors"
              title="Approve"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approve
            </button>
            <button
              onClick={() => onDecide(req, 'REJECTED')}
              className="flex items-center gap-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 px-2.5 py-1 rounded-lg transition-colors"
              title="Reject"
            >
              <XCircle className="w-3.5 h-3.5" />
              Reject
            </button>
          </div>
        ) : req.decider ? (
          <div>
            <p className="text-xs text-slate-500">{req.decider.name}</p>
            <p className="text-xs text-slate-400">{req.decidedAt ? formatRelativeTime(req.decidedAt) : ''}</p>
          </div>
        ) : (
          <span className="text-slate-300">—</span>
        )}
      </td>
    </tr>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function ApprovalsPage() {
  const { setBreadcrumbs } = useUIStore();
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [typeFilter, setTypeFilter]     = useState('');
  const [modal, setModal]               = useState<{
    request: ApprovalRequest;
    decision: 'APPROVED' | 'REJECTED' | 'ESCALATED';
  } | null>(null);

  useEffect(() => {
    setBreadcrumbs([
      { label: 'IAM',       href: '/admin/iam' },
      { label: 'Approvals', href: '/admin/approvals' },
    ]);
  }, [setBreadcrumbs]);

  const { data, isLoading, isError, refetch, isFetching } = useApprovalRequests({
    status: statusFilter || undefined,
    type: typeFilter || undefined,
    limit: 50,
  });

  const decide = useDecideApprovalRequest();

  const requests   = data?.data  ?? [];
  const total      = data?.total ?? 0;
  const pending    = requests.filter((r) => r.status === 'PENDING').length;

  async function confirmDecision(note: string) {
    if (!modal) return;
    try {
      await decide.mutateAsync({
        id: modal.request.id,
        decision: modal.decision,
        decisionNote: note || undefined,
      });
      setModal(null);
    } catch (err: any) {
      alert(err?.response?.data?.message ?? err.message ?? 'Failed');
    }
  }

  return (
    <div className="max-w-[1200px] space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
            <Link href="/admin/iam" className="hover:text-indigo-600">IAM</Link>
            <ChevronRight className="w-3 h-3" />
            <span>Approvals</span>
          </div>
          <div className="flex items-center gap-3">
            <h1 className="heading-1">Approval Inbox</h1>
            {pending > 0 && (
              <span className="text-sm font-bold px-2.5 py-0.5 bg-red-100 text-red-700 rounded-full animate-pulse">
                {pending} pending
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            {isLoading ? '…' : `${total} requests`}
            {isError && ' · offline preview'}
          </p>
        </div>
        <button onClick={() => void refetch()} disabled={isFetching} className="btn btn-secondary h-9 gap-2 text-sm">
          <RefreshCw className={cn('w-4 h-4', isFetching && 'animate-spin')} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        {(['', 'PENDING', 'APPROVED', 'REJECTED', 'ESCALATED', 'EXPIRED'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={cn(
              'text-xs font-medium px-3 py-1.5 rounded-full border transition-colors',
              statusFilter === s
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300',
            )}
          >
            {s === '' ? 'All' : STATUS_CONFIG[s]?.label ?? s}
          </button>
        ))}
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="form-input h-8 text-xs py-0 w-auto ml-2"
        >
          <option value="">All Types</option>
          {Object.entries(TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-slate-400">Loading requests…</div>
        ) : requests.length === 0 ? (
          <div className="p-12 text-center">
            <CheckCircle2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">No approval requests</p>
            <p className="text-sm text-slate-400 mt-1">All caught up!</p>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Request Type</th>
                <th>Target User</th>
                <th>Requested By</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Expires</th>
                <th>Action / Decision</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((req) => (
                <RequestRow key={req.id} req={req} onDecide={(r, d) => setModal({ request: r, decision: d })} />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modal && (
        <DecisionModal
          request={modal.request}
          decision={modal.decision}
          onConfirm={confirmDecision}
          onClose={() => setModal(null)}
          saving={decide.isPending}
        />
      )}
    </div>
  );
}
