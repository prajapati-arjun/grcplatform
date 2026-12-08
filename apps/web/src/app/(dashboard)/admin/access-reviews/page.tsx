'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Eye,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  BarChart2,
  Loader2,
  X,
  AlertCircle,
  Shield,
  User,
} from 'lucide-react';
import { cn, formatDate, formatRelativeTime } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useAccessReviews,
  useCreateAccessReview,
  useAccessReviewItems,
  useDecideAccessReviewItem,
  useCloseAccessReview,
  type AccessReview,
  type AccessReviewItem,
  type AccessReviewCycle,
  type AccessReviewDecision,
} from '@/hooks/api/use-iam';

// ── Constants ─────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; cls: string; dotCls: string }> = {
  OPEN:        { label: 'Open',        cls: 'text-blue-700  bg-blue-50  border-blue-200',   dotCls: 'bg-blue-500'   },
  IN_PROGRESS: { label: 'In Progress', cls: 'text-yellow-700 bg-yellow-50 border-yellow-200', dotCls: 'bg-yellow-400' },
  COMPLETED:   { label: 'Completed',   cls: 'text-green-700 bg-green-50  border-green-200',  dotCls: 'bg-green-500'  },
  CANCELLED:   { label: 'Cancelled',   cls: 'text-slate-500  bg-slate-50  border-slate-200',  dotCls: 'bg-slate-400'  },
  OVERDUE:     { label: 'Overdue',     cls: 'text-red-700   bg-red-50   border-red-200',     dotCls: 'bg-red-500'    },
};

const DECISION_CONFIG: Record<string, { label: string; icon: React.ElementType; cls: string }> = {
  PENDING:    { label: 'Pending',    icon: Clock,        cls: 'text-slate-500' },
  CERTIFIED:  { label: 'Certified',  icon: CheckCircle2, cls: 'text-green-600' },
  REVOKED:    { label: 'Revoked',    icon: XCircle,      cls: 'text-red-600'   },
  ESCALATED:  { label: 'Escalated',  icon: AlertCircle,  cls: 'text-purple-600' },
  MODIFIED:   { label: 'Modified',   icon: Eye,          cls: 'text-blue-600'  },
};

// ── Create Review Modal ───────────────────────────────────────

function CreateReviewModal({
  onClose,
  onSave,
  saving,
  error,
}: {
  onClose: () => void;
  onSave: (data: any) => void;
  saving: boolean;
  error: string | null;
}) {
  const [form, setForm] = useState({
    name: '',
    description: '',
    cycle: 'QUARTERLY' as AccessReviewCycle,
    reviewerId: '',
    dueDate: '',
  });

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const minDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-[520px] max-w-[94vw] rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-800">Create Access Review</h3>
            <p className="text-xs text-slate-400 mt-0.5">Launch a periodic access certification campaign</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="form-label">Review Name *</label>
            <input value={form.name} onChange={set('name')} className="form-input" placeholder="Q1 2026 Access Review" autoFocus />
          </div>
          <div>
            <label className="form-label">Description</label>
            <textarea value={form.description} onChange={set('description')} className="form-input" rows={2} placeholder="Optional description…" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Cycle</label>
              <select value={form.cycle} onChange={set('cycle')} className="form-input">
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="SEMI_ANNUAL">Semi-Annual</option>
                <option value="ANNUAL">Annual</option>
                <option value="AD_HOC">Ad Hoc</option>
              </select>
            </div>
            <div>
              <label className="form-label">Due Date *</label>
              <input
                type="date"
                value={form.dueDate}
                onChange={set('dueDate')}
                min={minDate}
                className="form-input"
              />
            </div>
          </div>
          <div>
            <label className="form-label">Reviewer User ID *</label>
            <input
              value={form.reviewerId}
              onChange={set('reviewerId')}
              className="form-input font-mono text-sm"
              placeholder="UUID of the assigned reviewer"
            />
            <p className="text-xs text-slate-400 mt-1">
              Enter the UUID of a GRC admin or manager who will certify access.
            </p>
          </div>
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              {error}
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
          <button onClick={onClose} className="btn btn-secondary text-xs h-8">Cancel</button>
          <button
            disabled={saving || !form.name.trim() || !form.dueDate || !form.reviewerId.trim()}
            onClick={() => onSave({
              ...form,
              dueDate: new Date(form.dueDate).toISOString(),
            })}
            className="btn btn-primary text-xs h-8 gap-1"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
            Launch Review
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Review Items Panel ────────────────────────────────────────

function ReviewItemsPanel({
  review,
  onClose,
}: {
  review: AccessReview;
  onClose: () => void;
}) {
  const { data: items, isLoading } = useAccessReviewItems(review.id);
  const decide      = useDecideAccessReviewItem();
  const closeReview = useCloseAccessReview();

  const pending    = (items ?? []).filter((i) => i.decision === 'PENDING').length;
  const certified  = (items ?? []).filter((i) => i.decision === 'CERTIFIED').length;
  const revoked    = (items ?? []).filter((i) => i.decision === 'REVOKED').length;

  async function handleDecide(item: AccessReviewItem, decision: AccessReviewDecision) {
    try {
      await decide.mutateAsync({ reviewId: review.id, itemId: item.id, decision });
    } catch (err: any) {
      alert(err?.response?.data?.message ?? err.message ?? 'Failed');
    }
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">{review.name} — Access Items</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {certified} certified · {revoked} revoked · {pending} pending
          </p>
        </div>
        <div className="flex items-center gap-2">
          {review.status !== 'COMPLETED' && review.status !== 'CANCELLED' && (
            <button
              onClick={() => void closeReview.mutateAsync(review.id)}
              disabled={closeReview.isPending}
              className="text-xs btn btn-secondary h-7 gap-1"
            >
              {closeReview.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
              Close Review
            </button>
          )}
          <button onClick={onClose} className="p-1 rounded text-slate-400 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="p-6 text-center text-slate-400">Loading items…</div>
      ) : !items || items.length === 0 ? (
        <div className="p-6 text-center text-slate-400">No items in this review</div>
      ) : (
        <div className="divide-y divide-slate-50">
          {items.map((item) => {
            const dcfg = DECISION_CONFIG[item.decision] ?? DECISION_CONFIG.PENDING;
            const DecisionIcon = dcfg.icon;
            return (
              <div key={item.id} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50/60">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <User className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span className="text-sm font-medium text-slate-800 truncate">{item.user.name}</span>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs text-slate-500 truncate">{item.user.email}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <Shield className="w-3 h-3 text-slate-400 flex-shrink-0" />
                    <span className="text-xs text-slate-500">{item.role.name}</span>
                    {item.decidedAt && (
                      <span className="text-xs text-slate-300">· {formatRelativeTime(item.decidedAt)}</span>
                    )}
                  </div>
                </div>

                <div className={cn('flex items-center gap-1', dcfg.cls)}>
                  <DecisionIcon className="w-3.5 h-3.5" />
                  <span className="text-xs font-medium">{dcfg.label}</span>
                </div>

                {item.decision === 'PENDING' && review.status !== 'COMPLETED' && review.status !== 'CANCELLED' && (
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => void handleDecide(item, 'CERTIFIED')}
                      disabled={decide.isPending}
                      className="text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 border border-green-200 px-2 py-0.5 rounded-lg"
                    >
                      Certify
                    </button>
                    <button
                      onClick={() => void handleDecide(item, 'REVOKED')}
                      disabled={decide.isPending}
                      className="text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 px-2 py-0.5 rounded-lg"
                    >
                      Revoke
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Review Card ───────────────────────────────────────────────

function ReviewCard({
  review,
  onView,
}: {
  review: AccessReview;
  onView: (r: AccessReview) => void;
}) {
  const cfg       = STATUS_CONFIG[review.status] ?? STATUS_CONFIG.OPEN;
  const progress  = review.totalItems === 0 ? 0 : Math.round(((review.totalItems - review.pendingItems) / review.totalItems) * 100);
  const overdue   = !review.completedAt && new Date(review.dueDate) < new Date();

  return (
    <div className="card p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-slate-800 truncate">{review.name}</h3>
          <p className="text-xs text-slate-400 mt-0.5">{review.cycle.replace(/_/g, ' ')} cycle</p>
        </div>
        <span className={cn('inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border flex-shrink-0', cfg.cls)}>
          <span className={cn('w-1.5 h-1.5 rounded-full', cfg.dotCls)} />
          {overdue && review.status !== 'COMPLETED' ? 'Overdue' : cfg.label}
        </span>
      </div>

      {/* Progress bar */}
      <div className="space-y-1">
        <div className="flex justify-between text-xs text-slate-500">
          <span>{review.totalItems - review.pendingItems} / {review.totalItems} reviewed</span>
          <span>{progress}%</span>
        </div>
        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={cn('h-full rounded-full transition-all', progress === 100 ? 'bg-green-500' : 'bg-indigo-500')}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs text-slate-500">
        <div>
          <p className="text-slate-400">Reviewer</p>
          <p className="font-medium text-slate-700 truncate">{review.reviewer.name}</p>
        </div>
        <div>
          <p className="text-slate-400">Due Date</p>
          <p className={cn('font-medium', overdue ? 'text-red-600' : 'text-slate-700')}>
            {formatDate(review.dueDate)}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between pt-1 border-t border-slate-100">
        <span className="text-xs text-slate-400">
          {review.pendingItems > 0 ? `${review.pendingItems} pending` : 'All decided'}
        </span>
        <button
          onClick={() => onView(review)}
          className="flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
        >
          <Eye className="w-3.5 h-3.5" />
          Review Items
        </button>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function AccessReviewsPage() {
  const { setBreadcrumbs } = useUIStore();
  const [statusFilter, setStatus] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [selectedReview, setSelectedReview] = useState<AccessReview | null>(null);

  useEffect(() => {
    setBreadcrumbs([
      { label: 'IAM',            href: '/admin/iam' },
      { label: 'Access Reviews', href: '/admin/access-reviews' },
    ]);
  }, [setBreadcrumbs]);

  const { data, isLoading, refetch, isFetching } = useAccessReviews({
    status: statusFilter || undefined,
  });
  const createReview = useCreateAccessReview();

  const reviews = data?.data  ?? [];
  const total   = data?.total ?? 0;

  async function handleCreate(formData: any) {
    setCreateError(null);
    try {
      await createReview.mutateAsync(formData);
      setCreateOpen(false);
    } catch (err: any) {
      setCreateError(err?.response?.data?.message ?? err.message ?? 'Failed to create review');
    }
  }

  return (
    <div className="max-w-[1200px] space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
            <Link href="/admin/iam" className="hover:text-indigo-600">IAM</Link>
            <ChevronRight className="w-3 h-3" />
            <span>Access Reviews</span>
          </div>
          <h1 className="heading-1">Access Reviews</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isLoading ? '…' : `${total} campaigns`} · Periodic user-access certification
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => void refetch()} disabled={isFetching} className="btn btn-secondary h-9 gap-2 text-sm">
            <RefreshCw className={cn('w-4 h-4', isFetching && 'animate-spin')} />
          </button>
          <button onClick={() => { setCreateError(null); setCreateOpen(true); }} className="btn btn-primary gap-2 text-sm">
            <Plus className="w-4 h-4" />
            New Review
          </button>
        </div>
      </div>

      {/* Status filter tabs */}
      <div className="flex gap-1.5 flex-wrap">
        {([
          { v: '', l: 'All' },
          { v: 'OPEN', l: 'Open' },
          { v: 'IN_PROGRESS', l: 'In Progress' },
          { v: 'COMPLETED', l: 'Completed' },
          { v: 'OVERDUE', l: 'Overdue' },
        ] as const).map(({ v, l }) => (
          <button
            key={v}
            onClick={() => setStatus(v)}
            className={cn(
              'text-xs font-medium px-3 py-1.5 rounded-full border transition-colors',
              statusFilter === v
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300',
            )}
          >
            {l}
          </button>
        ))}
      </div>

      {/* Reviews grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="card p-5 h-48 animate-pulse bg-slate-50" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="card p-12 text-center">
          <Eye className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 font-medium">No access reviews</p>
          <p className="text-sm text-slate-400 mt-1">
            Launch your first campaign to start certifying user access
          </p>
          <button
            onClick={() => setCreateOpen(true)}
            className="btn btn-primary gap-2 text-sm mt-4"
          >
            <Plus className="w-4 h-4" /> Create First Review
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {reviews.map((rev) => (
            <ReviewCard key={rev.id} review={rev} onView={setSelectedReview} />
          ))}
        </div>
      )}

      {/* Items panel */}
      {selectedReview && (
        <ReviewItemsPanel review={selectedReview} onClose={() => setSelectedReview(null)} />
      )}

      {/* Create modal */}
      {createOpen && (
        <CreateReviewModal
          onClose={() => setCreateOpen(false)}
          onSave={handleCreate}
          saving={createReview.isPending}
          error={createError}
        />
      )}
    </div>
  );
}
