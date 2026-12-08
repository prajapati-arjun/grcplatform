'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, FileText, User, Building2, Calendar,
  Layers, Tag, Edit, Loader2, AlertCircle, X, Check, Pencil,
  Clock, RefreshCw, Info,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { api } from '@/lib/api-client';
import { ALL_POLICIES, type PolicyRow, type PolicyStatus, type EffortEstimate } from '@/lib/policies-mock';
import { unwrapData } from '@/lib/unwrap-api';
import { toast } from '@/components/ui/use-toast';

// ── Unified status config — covers all 9 backend statuses + 2 legacy frontend values ──

const STATUS_CFG: Record<string, string> = {
  'Draft':            'bg-amber-100 text-amber-700',
  'Under Review':     'bg-blue-100 text-blue-700',
  'Needs Review':     'bg-blue-100 text-blue-700',
  'Pending Approval': 'bg-orange-100 text-orange-700',
  'Approved':         'bg-teal-100 text-teal-700',
  'Published':        'bg-emerald-100 text-emerald-700',
  'Active':           'bg-green-100 text-green-700',
  'Archived':         'bg-slate-100 text-slate-500',
  'Expired':          'bg-red-100 text-red-600',
  'Retired':          'bg-gray-100 text-gray-500',
  'Not Uploaded':     'bg-slate-100 text-slate-400',
};

const EFFORT_CFG: Record<EffortEstimate, { dot: string; text: string }> = {
  Low:    { dot: 'bg-emerald-500', text: 'text-emerald-700' },
  Medium: { dot: 'bg-amber-500',   text: 'text-amber-700' },
  High:   { dot: 'bg-red-500',     text: 'text-red-700' },
  'N/A':  { dot: 'bg-slate-300',   text: 'text-slate-500' },
};

function StatusBadge({ status }: { status: PolicyStatus }) {
  const cls = STATUS_CFG[status] ?? 'bg-slate-100 text-slate-500';
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold', cls)}>
      {status}
    </span>
  );
}

function EffortBadge({ effort }: { effort: EffortEstimate }) {
  const cfg = EFFORT_CFG[effort] ?? EFFORT_CFG['N/A'];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[12px] font-medium', cfg.text)}>
      <span className={cn('w-2 h-2 rounded-full', cfg.dot)} />
      {effort}
    </span>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0]! + parts[parts.length - 1][0]!).toUpperCase();
}

const AVATAR_COLORS = [
  'bg-pink-100 text-pink-700', 'bg-purple-100 text-purple-700',
  'bg-sky-100 text-sky-700', 'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700', 'bg-blue-100 text-blue-700',
];

function nameToColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]!;
}

function MetaItem({ icon: Icon, label, children }: { icon: React.ElementType; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
        <Icon className="w-3 h-3" />{label}
      </span>
      <span className="text-[12px] text-slate-700">{children}</span>
    </div>
  );
}

// ── Edit Panel (side drawer) ──────────────────────────────────

const DEPARTMENT_OPTIONS = ['ADMIN', 'GOV', 'IT', 'HR', 'LEGAL', 'FINANCE'];
const EFFORT_OPTIONS     = ['Low', 'Medium', 'High', 'N/A'];
const RECURRENCE_OPTIONS = ['', 'Annually', 'Semi-Annually', 'Quarterly', 'Monthly'];

// All editable statuses — backend canonical set (terminal "Retired" is excluded from the picker,
// but the badge still renders it if the policy arrives in that state)
const STATUS_OPTIONS: PolicyStatus[] = [
  'Draft', 'Under Review', 'Pending Approval', 'Approved',
  'Published', 'Active', 'Archived', 'Expired', 'Retired',
];

interface EditPanelProps {
  policy: PolicyRow;
  assigneeUsers: Array<{ id: string; fullName: string }>;
  onClose: () => void;
  onSaved: (updated: Partial<PolicyRow>) => void;
  isMockPolicy: boolean;
}

function EditPanel({ policy, assigneeUsers, onClose, onSaved, isMockPolicy }: EditPanelProps) {
  const [name,       setName]       = useState(policy.name);
  const [status,     setStatus]     = useState<PolicyStatus>(policy.status);
  const [department, setDepartment] = useState(policy.department);
  const [effort,     setEffort]     = useState<EffortEstimate>(policy.effortEstimate);
  const [assignee,   setAssignee]   = useState(policy.assignee ?? '');
  const [recurrence, setRecurrence] = useState(policy.recurrence ?? '');
  const [reviewDate, setReviewDate] = useState(policy.reviewDate ?? '');
  const [expiryDate, setExpiryDate] = useState(policy.expiryDate ?? '');
  const [saving,     setSaving]     = useState(false);

  const handleSave = async () => {
    if (!name.trim()) { toast({ title: 'Name is required', variant: 'destructive' }); return; }
    const updates: Partial<PolicyRow> = { name, status, department, effortEstimate: effort, assignee: assignee || null, recurrence, reviewDate, expiryDate };
    if (isMockPolicy) {
      onSaved(updates);
      onClose();
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/policies/${policy.id}`, {
        title:          name,
        status,
        department,
        effortEstimate: effort,
        assigneeName:   assignee || undefined,
        recurrence:     recurrence || undefined,
        reviewDate:     reviewDate || undefined,
        expiryDate:     expiryDate || undefined,
      });
      onSaved(updates);
      toast({ title: 'Policy updated', description: `"${name}" has been saved.` });
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? 'Could not save changes. Please try again.';
      toast({ title: 'Update failed', description: msg, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-[13px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-300';

  return (
    <div className="fixed inset-0 z-50 flex" onClick={onClose}>
      <div className="flex-1 bg-black/30" />
      <div className="w-full max-w-sm bg-white h-full flex flex-col shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="text-[14px] font-semibold text-slate-800">Edit Policy</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>

        {/* Fields */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isMockPolicy && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-700 leading-relaxed">This is a sample policy. Changes will only apply to the current session.</p>
            </div>
          )}
          <div>
            <label className="text-[12px] font-medium text-slate-700 block mb-1">Policy Name *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value.slice(0, 255))} className={inputCls} maxLength={255} />
          </div>
          <div>
            <label className="text-[12px] font-medium text-slate-700 block mb-1">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as PolicyStatus)} className={inputCls}>
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {!isMockPolicy && (
              <p className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                <Info className="w-3 h-3" />
                Only valid transitions are accepted by the server.
              </p>
            )}
          </div>
          <div>
            <label className="text-[12px] font-medium text-slate-700 block mb-1">Department</label>
            <select value={department} onChange={(e) => setDepartment(e.target.value)} className={inputCls}>
              {DEPARTMENT_OPTIONS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[12px] font-medium text-slate-700 block mb-1">Effort Estimate</label>
            <select value={effort} onChange={(e) => setEffort(e.target.value as EffortEstimate)} className={inputCls}>
              {EFFORT_OPTIONS.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[12px] font-medium text-slate-700 block mb-1">Assignee</label>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className={inputCls}>
              <option value="">No Assignee</option>
              {assigneeUsers.map((u) => <option key={u.id} value={u.fullName}>{u.fullName}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[12px] font-medium text-slate-700 block mb-1">Recurrence</label>
            <select value={recurrence} onChange={(e) => setRecurrence(e.target.value)} className={inputCls}>
              <option value="">Select Recurrence</option>
              {RECURRENCE_OPTIONS.filter(Boolean).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[12px] font-medium text-slate-700 block mb-1">Review Date</label>
            <input type="date" value={reviewDate?.slice(0, 10) ?? ''} onChange={(e) => setReviewDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[12px] font-medium text-slate-700 block mb-1">Expiry Date</label>
            <input type="date" value={expiryDate?.slice(0, 10) ?? ''} onChange={(e) => setExpiryDate(e.target.value)} className={inputCls} />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 px-5 py-4 border-t border-slate-100">
          <button onClick={onClose} className="flex-1 px-4 py-2 text-[13px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 px-4 py-2 text-[13px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            {saving ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving…</> : <><Check className="w-3.5 h-3.5" /> Save Changes</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function PolicyDetailPage() {
  const params = useParams<{ id: string }>();
  const id     = params?.id ?? '';
  const { setBreadcrumbs } = useUIStore();

  const [policy,       setPolicy]       = useState<PolicyRow | null>(null);
  const [apiContent,   setApiContent]   = useState<string>('');
  const [loading,      setLoading]      = useState(true);
  const [notFound,     setNotFound]     = useState(false);
  const [showEdit,     setShowEdit]     = useState(false);
  const [showDocEditor, setShowDocEditor] = useState(false);
  const [docDraft,     setDocDraft]     = useState('');
  const [docSaving,    setDocSaving]    = useState(false);
  const [assigneeUsers, setAssigneeUsers] = useState<Array<{ id: string; fullName: string }>>([]);
  const isMockPolicy = !isNaN(Number(id));

  // Load assignee list for the edit panel
  useEffect(() => {
    api.get<{ data: Array<{ id: string; fullName: string }> }>('/users?limit=100')
      .then((res) => setAssigneeUsers(res.data.data ?? []))
      .catch(() => {});
  }, []);

  const openDocEditor = () => { setDocDraft(apiContent); setShowDocEditor(true); };

  const handleDocSave = async () => {
    if (isMockPolicy) {
      setApiContent(docDraft);
      setShowDocEditor(false);
      toast({ title: 'Document updated', description: 'Changes are shown for this session only (sample policy).' });
      return;
    }
    setDocSaving(true);
    try {
      await api.patch(`/policies/${id}`, { content: docDraft });
      setApiContent(docDraft);
      setShowDocEditor(false);
      toast({ title: 'Document saved', description: 'Policy document has been updated.' });
    } catch {
      toast({ title: 'Save failed', description: 'Could not save the document. Please try again.', variant: 'destructive' });
    } finally {
      setDocSaving(false);
    }
  };

  const fetchPolicy = useCallback(async () => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    // Mock data first (numeric IDs)
    const mock = ALL_POLICIES.find((p) => p.id === id);
    if (mock) {
      setPolicy(mock);
      setLoading(false);
      return () => { cancelled = true; };
    }

    try {
      const res = await api.get<unknown>(`/policies/${id}`);
      if (cancelled) return;
      const t = unwrapData<any>(res.data);
      const row: PolicyRow = {
        id:             t.id,
        name:           t.name,
        status:         (t.content?.status ?? 'Draft') as PolicyStatus,
        gapsDetected:   null,
        effortEstimate: (t.content?.effortEstimate || 'N/A') as EffortEstimate,
        assignee:       t.content?.assigneeName || null,
        department:     t.content?.department || 'GOV',
        frameworks:     Array.isArray(t.content?.frameworks) ? t.content.frameworks : [],
        addedOn:        new Date(t.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        description:    t.description ?? '',
        effectiveDate:  t.content?.effectiveDate ?? null,
        expiryDate:     t.content?.expiryDate ?? null,
        reviewDate:     t.content?.reviewDate ?? null,
        recurrence:     t.content?.recurrence ?? '',
        version:        t.content?.version ?? 1,
        tags:           Array.isArray(t.tags) ? t.tags : [],
      };
      setPolicy(row);
      setApiContent(t.content?.markdown ?? t.description ?? '');
    } catch {
      if (!cancelled) setNotFound(true);
    } finally {
      if (!cancelled) setLoading(false);
    }

    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => { void fetchPolicy(); }, [fetchPolicy]);

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Policies', href: '/policies' },
      { label: policy?.name ?? 'Policy Detail' },
    ]);
  }, [setBreadcrumbs, policy?.name]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (notFound || !policy) {
    return (
      <div className="max-w-xl mx-auto mt-16 text-center">
        <AlertCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <p className="text-[15px] font-semibold text-slate-700 mb-1">Policy not found</p>
        <p className="text-[13px] text-slate-500 mb-5">
          The policy with ID <code className="font-mono bg-slate-100 px-1 rounded">{id}</code> does not exist.
        </p>
        <Link href="/policies" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-indigo-600 hover:underline">
          <ArrowLeft className="w-4 h-4" />
          Back to Policies
        </Link>
      </div>
    );
  }

  const effortCfg = EFFORT_CFG[policy.effortEstimate] ?? EFFORT_CFG['N/A'];

  return (
    <div className="max-w-[900px] space-y-5">
      {/* Edit side panel */}
      {showEdit && (
        <EditPanel
          policy={policy}
          assigneeUsers={assigneeUsers}
          onClose={() => setShowEdit(false)}
          isMockPolicy={isMockPolicy}
          onSaved={(updates) => setPolicy((prev) => prev ? { ...prev, ...updates } : prev)}
        />
      )}

      {/* Back */}
      <Link href="/policies" className="inline-flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back to Policies
      </Link>

      {/* Header card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center flex-shrink-0">
              <FileText className="w-5 h-5 text-indigo-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <StatusBadge status={policy.status} />
                <span className="text-[11px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full font-medium">
                  {policy.department}
                </span>
                {policy.version && (
                  <span className="text-[11px] bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full font-semibold border border-indigo-100">
                    v{policy.version}
                  </span>
                )}
              </div>
              <h1 className="text-[18px] font-bold text-slate-900 leading-snug">{policy.name}</h1>
              {policy.description && (
                <p className="text-[12px] text-slate-500 mt-1.5 leading-relaxed line-clamp-3">{policy.description}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => void fetchPolicy()}
              title="Refresh"
              className="p-1.5 border border-slate-200 rounded-lg text-slate-400 hover:bg-slate-50 transition-colors"
              aria-label="Refresh policy"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setShowEdit(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-[12px] font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <Edit className="w-3.5 h-3.5" />
              Edit
            </button>
          </div>
        </div>

        {/* Primary metadata strip */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mt-5 pt-4 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <User className="w-3.5 h-3.5 text-slate-400" />
            {policy.assignee ? (
              <div className="flex items-center gap-1.5">
                <span className={cn('w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold flex-shrink-0', nameToColor(policy.assignee))}>
                  {getInitials(policy.assignee)}
                </span>
                <span className="text-[13px] text-slate-700">{policy.assignee}</span>
              </div>
            ) : (
              <span className="text-[13px] text-slate-400">No assignee</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-[13px] text-slate-600">{policy.department}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <EffortBadge effort={policy.effortEstimate} />
          </div>
          <div className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-[13px] text-slate-600">{policy.addedOn}</span>
          </div>
          {policy.recurrence && (
            <div className="flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[13px] text-slate-600">{policy.recurrence}</span>
            </div>
          )}
        </div>

        {/* Secondary metadata (dates) */}
        {(policy.effectiveDate || policy.expiryDate || policy.reviewDate) && (
          <div className="flex flex-wrap gap-x-6 gap-y-2 mt-4 pt-3 border-t border-slate-50">
            {policy.effectiveDate && (
              <MetaItem icon={Calendar} label="Effective">
                {new Date(policy.effectiveDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </MetaItem>
            )}
            {policy.expiryDate && (
              <MetaItem icon={Clock} label="Expires">
                <span className={new Date(policy.expiryDate) < new Date() ? 'text-red-600' : ''}>
                  {new Date(policy.expiryDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
              </MetaItem>
            )}
            {policy.reviewDate && (
              <MetaItem icon={RefreshCw} label="Next Review">
                <span className={new Date(policy.reviewDate) < new Date() ? 'text-amber-600' : ''}>
                  {new Date(policy.reviewDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
              </MetaItem>
            )}
          </div>
        )}

        {/* Frameworks */}
        {policy.frameworks.length > 0 && (
          <div className="flex items-center gap-2 mt-4">
            <Tag className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
            <div className="flex flex-wrap gap-1.5">
              {policy.frameworks.map((fw) => (
                <Link
                  key={fw}
                  href="/frameworks"
                  title={`View ${fw} in the framework library`}
                  className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-semibold border border-indigo-100 hover:bg-indigo-100 transition-colors"
                >
                  {fw}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Tags */}
        {policy.tags && policy.tags.length > 0 && (
          <div className="flex items-center gap-2 mt-3">
            <Tag className="w-3.5 h-3.5 text-slate-300 flex-shrink-0" />
            <div className="flex flex-wrap gap-1.5">
              {policy.tags.map((tag) => (
                <span key={tag} className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
                  #{tag}
                </span>
              ))}
            </div>
          </div>
        )}

        {isMockPolicy && (
          <div className="flex items-start gap-2 mt-4 bg-amber-50 border border-amber-200 rounded-lg p-3">
            <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-[11px] text-amber-700 leading-relaxed">
              This is a sample policy. Changes made here are session-only and not persisted to the database.
            </p>
          </div>
        )}
      </div>

      {/* Content / document section */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[14px] font-semibold text-slate-800">Policy Document</h2>
          {apiContent && !showDocEditor && (
            <button
              onClick={openDocEditor}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-[12px] font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Document
            </button>
          )}
        </div>

        {showDocEditor ? (
          <div className="space-y-3">
            <textarea
              value={docDraft}
              onChange={(e) => setDocDraft(e.target.value)}
              rows={16}
              placeholder="Write the policy document content here…"
              className="w-full border border-slate-200 rounded-lg px-4 py-3 text-[13px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-y font-mono leading-relaxed"
              autoFocus
            />
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-400">{docDraft.length.toLocaleString()} characters</span>
              <div className="flex items-center gap-2">
                <button onClick={() => setShowDocEditor(false)} disabled={docSaving} className="px-4 py-2 text-[12px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50">
                  Cancel
                </button>
                <button onClick={handleDocSave} disabled={docSaving} className="flex items-center gap-1.5 px-4 py-2 text-[12px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
                  {docSaving ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving…</> : <><Check className="w-3.5 h-3.5" /> Save Document</>}
                </button>
              </div>
            </div>
          </div>
        ) : apiContent ? (
          // Render as plain pre — XSS safe, preserves markdown formatting
          <pre className="whitespace-pre-wrap font-sans text-[13px] text-slate-700 leading-relaxed">
            {apiContent}
          </pre>
        ) : (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <FileText className="w-10 h-10 text-slate-200 mb-3" />
            <p className="text-[13px] font-medium text-slate-500 mb-1">No document content</p>
            <p className="text-[12px] text-slate-400">Write or paste your policy document content below.</p>
            <button onClick={openDocEditor} className="mt-4 px-4 py-2 text-[12px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors">
              Add Document
            </button>
          </div>
        )}
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {[
          { label: 'Version',        value: policy.version ? `v${policy.version}` : '—' },
          { label: 'Gaps Detected',  value: policy.gapsDetected !== null ? String(policy.gapsDetected) : '—' },
          { label: 'Effort Estimate',value: policy.effortEstimate },
          { label: 'Frameworks',     value: policy.frameworks.length > 0 ? policy.frameworks.join(', ') : '—' },
        ].map(({ label, value }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">{label}</p>
            <p className="text-[14px] font-semibold text-slate-800">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
