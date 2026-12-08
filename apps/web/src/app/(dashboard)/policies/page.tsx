'use client';

import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import {
  Info, RefreshCw, Settings, Download, ChevronDown,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  Search, X, RotateCcw, ArrowUpDown, Check, Trash2, AlertTriangle,
} from 'lucide-react';
import ReactECharts from 'echarts-for-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { api } from '@/lib/api-client';
import { AddPolicyModal, type PolicySaveData } from '@/components/policies/add-policy-modal';
import Link from 'next/link';
import { ALL_POLICIES, type PolicyStatus, type EffortEstimate, type PolicyRow } from '@/lib/policies-mock';
import { toast } from '@/components/ui/use-toast';
import { unwrapData } from '@/lib/unwrap-api';

// ── Mock fallback for assignee chart (static visual) ────────────

const ASSIGNEE_CHART_DATA = [
  { name: 'Ashish', published: 20, needsReview: 5, draft: 0, notUploaded: 0 },
  { name: 'GRC Team', published: 13, needsReview: 7, draft: 0, notUploaded: 0 },
  { name: 'No Assignee', published: 16, needsReview: 3, draft: 0, notUploaded: 0 },
  { name: 'Manish Sagar', published: 7, needsReview: 2, draft: 0, notUploaded: 0 },
  { name: 'Neha Sharma Mangal', published: 5, needsReview: 3, draft: 0, notUploaded: 0 },
  { name: 'vaibhav', published: 2, needsReview: 0, draft: 0, notUploaded: 0 },
  { name: 'Sumit Kumar', published: 1, needsReview: 0, draft: 0, notUploaded: 0 },
  { name: 'Vishal Sindal', published: 1, needsReview: 0, draft: 0, notUploaded: 0 },
  { name: 'Ajay Kumar Jha', published: 1, needsReview: 0, draft: 0, notUploaded: 0 },
];

const UPCOMING_REVIEWS = [
  { name: 'POSH Policy', assignees: ['MS', 'NS', 'S1'], department: 'HR', overdueDays: 709 },
  { name: 'Whistleblower Policy', assignees: ['MS', 'NS', 'S1'], department: 'HR', overdueDays: 709 },
  { name: 'Procedure for Communication', assignees: ['A', 'S1'], department: 'GOV', overdueDays: 511 },
  { name: 'Information transfer policies and procedure', assignees: ['A', 'S1'], department: 'GOV', overdueDays: 511 },
];

// ── Unified status badge — covers all 9 backend statuses + 2 legacy frontend values ──

const STATUS_BADGE_CFG: Record<string, string> = {
  'Draft':            'bg-amber-100 text-amber-700',
  'Under Review':     'bg-blue-100 text-blue-700',
  'Needs Review':     'bg-blue-100 text-blue-700',   // legacy alias for Under Review
  'Pending Approval': 'bg-orange-100 text-orange-700',
  'Approved':         'bg-teal-100 text-teal-700',
  'Published':        'bg-emerald-100 text-emerald-700',
  'Active':           'bg-green-100 text-green-700',
  'Archived':         'bg-slate-100 text-slate-500',
  'Expired':          'bg-red-100 text-red-600',
  'Retired':          'bg-gray-100 text-gray-500',
  'Not Uploaded':     'bg-slate-100 text-slate-400',
};

function StatusBadge({ status }: { status: PolicyStatus }) {
  const cls = STATUS_BADGE_CFG[status] ?? 'bg-slate-100 text-slate-500';
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold', cls)}>
      {status}
    </span>
  );
}

function EffortBadge({ effort }: { effort: EffortEstimate }) {
  const color: Record<EffortEstimate, string> = {
    Low: 'text-emerald-600', Medium: 'text-amber-600', High: 'text-red-600', 'N/A': 'text-slate-400',
  };
  const dot: Record<EffortEstimate, string> = {
    Low: 'bg-emerald-500', Medium: 'bg-amber-500', High: 'bg-red-500', 'N/A': 'bg-slate-300',
  };
  return (
    <span className={cn('flex items-center gap-1.5 text-[12px] font-medium', color[effort] ?? color['N/A'])}>
      <span className={cn('w-2 h-2 rounded-full flex-shrink-0', dot[effort] ?? dot['N/A'])} />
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
  'bg-rose-100 text-rose-700', 'bg-indigo-100 text-indigo-700',
];

function nameToColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]!;
}

function AssigneeAvatar({ name }: { name: string }) {
  return (
    <span className={cn('inline-flex items-center justify-center w-6 h-6 rounded-full text-[9px] font-bold flex-shrink-0', nameToColor(name))}>
      {getInitials(name)}
    </span>
  );
}

const DEPARTMENT_OPTIONS = ['GOV', 'IT', 'HR', 'ADMIN', 'LEGAL', 'FINANCE'];
const FRAMEWORK_OPTIONS  = ['SOC 2', 'GDPR', 'ISO 27001', 'PCI DSS', 'HIPAA'];
const EFFORT_OPTIONS     = ['High', 'Medium', 'Low'];

// All statuses shown in the filter dropdown (backend statuses + legacy frontend ones)
const STATUS_FILTER_OPTIONS: PolicyStatus[] = [
  'Draft', 'Under Review', 'Pending Approval', 'Approved',
  'Published', 'Active', 'Archived', 'Expired', 'Retired',
  'Needs Review', 'Not Uploaded',
];

// ── FilterDropdown ───────────────────────────────────────────────

function FilterDropdown({
  label, options, value, onChange,
}: {
  label: string; options: string[]; value: string; onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-medium transition-colors',
          value
            ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
        )}
      >
        {value ? `${label}: ${value}` : label}
        {value && (
          <span className="ml-0.5 text-indigo-400 hover:text-indigo-600" onClick={(e) => { e.stopPropagation(); onChange(''); setOpen(false); }}>
            <X className="w-3 h-3" />
          </span>
        )}
        <ChevronDown className={cn('w-3.5 h-3.5 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 min-w-[180px] py-1 overflow-hidden max-h-64 overflow-y-auto">
          {options.map((opt) => (
            <button
              key={opt}
              onClick={() => { onChange(opt === value ? '' : opt); setOpen(false); }}
              className="w-full flex items-center justify-between px-4 py-2 text-[12px] text-slate-700 hover:bg-slate-50 transition-colors"
            >
              {opt}
              {value === opt && <Check className="w-3.5 h-3.5 text-indigo-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── More Filters Panel ──────────────────────────────────────────

interface MoreFiltersValues { recurrence: string; source: string; }

function MoreFiltersPanel({
  open, onClose, values, onApply, onReset,
}: {
  open: boolean; onClose: () => void;
  values: MoreFiltersValues; onApply: (v: MoreFiltersValues) => void; onReset: () => void;
}) {
  const [draft, setDraft] = useState<MoreFiltersValues>(values);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) setDraft(values); }, [open, values]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, onClose]);

  if (!open) return null;

  const set = (key: keyof MoreFiltersValues) => (e: React.ChangeEvent<HTMLSelectElement>) =>
    setDraft((prev) => ({ ...prev, [key]: e.target.value }));
  const handleApply = () => { onApply(draft); onClose(); };
  const handleReset = () => { const empty = { recurrence: '', source: '' }; setDraft(empty); onReset(); };
  const selectCls = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-[12px] text-slate-700 bg-white focus:outline-none focus:ring-1 focus:ring-indigo-300 cursor-pointer';

  return (
    <div ref={ref} className="absolute z-50 mt-1 w-64 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <span className="text-[13px] font-semibold text-slate-800">More Filters</span>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
      </div>
      <div className="p-4 space-y-4">
        <div>
          <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Recurrence</label>
          <select value={draft.recurrence} onChange={set('recurrence')} className={selectCls}>
            <option value="">Any recurrence</option>
            <option>Annually</option><option>Semi-Annually</option><option>Quarterly</option><option>Monthly</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Source</label>
          <select value={draft.source} onChange={set('source')} className={selectCls}>
            <option value="">Any source</option>
            <option>Uploaded</option><option>Linked</option><option>Created in Editor</option>
          </select>
        </div>
      </div>
      <div className="flex items-center gap-2 px-4 py-3 border-t border-slate-100 bg-slate-50">
        <button onClick={handleReset} className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-white transition-colors">
          <RotateCcw className="w-3 h-3" /> Reset
        </button>
        <button onClick={handleApply} className="flex-1 px-3 py-1.5 text-[12px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors">
          Apply
        </button>
      </div>
    </div>
  );
}

// ── Delete Confirmation Dialog ──────────────────────────────────

function DeleteConfirmDialog({
  open, policyName, onConfirm, onCancel, loading,
}: {
  open: boolean; policyName: string; onConfirm: () => void; onCancel: () => void; loading: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={onCancel}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-[420px] p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">Delete Policy</h3>
            <p className="text-[12px] text-slate-500 mt-0.5">This action cannot be undone.</p>
          </div>
        </div>
        <p className="text-[13px] text-slate-700 mb-5">
          Are you sure you want to delete <span className="font-semibold">&quot;{policyName}&quot;</span>?
          It will be soft-deleted and removed from all views.
        </p>
        <div className="flex items-center gap-2 justify-end">
          <button
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 text-[13px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 text-[13px] font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center gap-1.5"
          >
            {loading ? 'Deleting…' : 'Delete Policy'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Bulk Delete Confirmation ────────────────────────────────────

function BulkDeleteConfirmDialog({
  open, count, onConfirm, onCancel, loading,
}: {
  open: boolean; count: number; onConfirm: () => void; onCancel: () => void; loading: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={onCancel}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-[420px] p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">Delete {count} Policies</h3>
            <p className="text-[12px] text-slate-500 mt-0.5">This action cannot be undone.</p>
          </div>
        </div>
        <p className="text-[13px] text-slate-700 mb-5">
          Are you sure you want to delete <span className="font-semibold">{count} selected policies</span>?
          They will be soft-deleted and removed from all views.
        </p>
        <div className="flex items-center gap-2 justify-end">
          <button onClick={onCancel} disabled={loading} className="px-4 py-2 text-[13px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50">Cancel</button>
          <button onClick={onConfirm} disabled={loading} className="px-4 py-2 text-[13px] font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center gap-1.5">
            {loading ? 'Deleting…' : `Delete ${count} Policies`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Assignee Chart ──────────────────────────────────────────────

function AssigneeChart() {
  const assignees = ASSIGNEE_CHART_DATA.map((d) => d.name);
  const option = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#fff', borderColor: '#e2e8f0', textStyle: { color: '#475569', fontSize: 11 } },
    legend: { bottom: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11, color: '#94a3b8' }, data: ['Not Uploaded', 'Draft', 'Needs Review', 'Published'] },
    grid: { left: '2%', right: '2%', top: '5%', bottom: '12%', containLabel: true },
    xAxis: { type: 'category', data: assignees, axisTick: { show: false }, axisLine: { lineStyle: { color: '#e2e8f0' } }, axisLabel: { fontSize: 10, color: '#94a3b8', overflow: 'truncate', width: 70 } },
    yAxis: { type: 'value', name: 'Number of Policies', nameTextStyle: { fontSize: 10, color: '#94a3b8' }, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { fontSize: 10, color: '#94a3b8' }, splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } } },
    series: [
      { name: 'Not Uploaded', type: 'bar', stack: 'total', data: ASSIGNEE_CHART_DATA.map((d) => d.notUploaded), itemStyle: { color: '#f8fafc', borderColor: '#e2e8f0', borderWidth: 1 }, barMaxWidth: 40 },
      { name: 'Draft', type: 'bar', stack: 'total', data: ASSIGNEE_CHART_DATA.map((d) => d.draft), itemStyle: { color: '#fcd34d' }, barMaxWidth: 40 },
      { name: 'Needs Review', type: 'bar', stack: 'total', data: ASSIGNEE_CHART_DATA.map((d) => d.needsReview), itemStyle: { color: '#ef4444' }, barMaxWidth: 40 },
      { name: 'Published', type: 'bar', stack: 'total', data: ASSIGNEE_CHART_DATA.map((d) => d.published), itemStyle: { color: '#22c55e', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 40 },
    ],
  };
  return <ReactECharts option={option} style={{ height: 220, width: '100%' }} opts={{ renderer: 'svg' }} />;
}

// ── Policy Status Card (computed from real data) ─────────────────

function PolicyStatusCard({ rows }: { rows: PolicyRow[] }) {
  const total       = rows.length;
  const published   = rows.filter((r) => r.status === 'Published' || r.status === 'Active').length;
  const draft       = rows.filter((r) => r.status === 'Draft').length;
  const inReview    = rows.filter((r) => r.status === 'Under Review' || r.status === 'Needs Review' || r.status === 'Pending Approval').length;
  const notUploaded = rows.filter((r) => r.status === 'Not Uploaded').length;
  const archived    = rows.filter((r) => r.status === 'Archived' || r.status === 'Expired' || r.status === 'Retired').length;

  const pct = (n: number) => (total ? (n / total) * 100 : 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
      <div className="flex items-center gap-1.5 mb-4">
        <span className="text-[13px] font-semibold text-slate-700">Policy Status</span>
        <Info className="w-3.5 h-3.5 text-slate-400" />
      </div>
      <div className="flex items-baseline gap-2 mb-3">
        <span className="text-[36px] font-bold text-slate-900 leading-none">{published}</span>
        <span className="text-[13px] text-slate-500 font-medium">/ {total} Policies Published or Active</span>
      </div>
      <div className="flex h-3 rounded-full overflow-hidden mb-3 gap-px bg-slate-100">
        {pct(published) > 0   && <div className="bg-emerald-500 rounded-l-full transition-all" style={{ width: `${pct(published)}%` }} />}
        {pct(draft) > 0       && <div className="bg-amber-400 transition-all"                  style={{ width: `${pct(draft)}%` }} />}
        {pct(inReview) > 0    && <div className="bg-blue-400 transition-all"                   style={{ width: `${pct(inReview)}%` }} />}
        {pct(archived) > 0    && <div className="bg-red-400 transition-all"                    style={{ width: `${pct(archived)}%` }} />}
        {pct(notUploaded) > 0 && <div className="bg-slate-200 rounded-r-full transition-all"   style={{ width: `${pct(notUploaded)}%` }} />}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {[
          { dot: 'bg-emerald-500',              label: 'Published / Active', count: published },
          { dot: 'bg-amber-400',                label: 'Draft',              count: draft },
          { dot: 'bg-blue-400',                 label: 'In Review',          count: inReview },
          { dot: 'bg-red-400',                  label: 'Archived/Expired',   count: archived },
          { dot: 'border-2 border-slate-300 bg-white', label: 'Not Uploaded', count: notUploaded },
        ].map((item) => (
          <span key={item.label} className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className={cn('w-2 h-2 rounded-full flex-shrink-0', item.dot)} />
            {item.label} — {item.count}
          </span>
        ))}
      </div>
    </div>
  );
}

// ── CSV Export helper ───────────────────────────────────────────

function exportToCSV(rows: PolicyRow[]) {
  const headers = ['ID', 'Name', 'Status', 'Department', 'Assignee', 'Effort', 'Frameworks', 'Recurrence', 'Added On', 'Effective Date', 'Expiry Date'];
  const escape  = (v: string | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines   = [
    headers.join(','),
    ...rows.map((r) => [
      escape(r.id), escape(r.name), escape(r.status), escape(r.department),
      escape(r.assignee), escape(r.effortEstimate), escape(r.frameworks.join('; ')),
      escape(r.recurrence), escape(r.addedOn), escape(r.effectiveDate), escape(r.expiryDate),
    ].join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `policies-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Main Page ───────────────────────────────────────────────────

export default function PoliciesPage() {
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState<'dashboard' | 'all'>('dashboard');
  const [showAddModal, setShowAddModal] = useState(false);
  const [modalKey, setModalKey] = useState(0);
  const [apiPolicies, setApiPolicies] = useState<PolicyRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [moreFilters, setMoreFilters] = useState({ recurrence: '', source: '' });
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [aiReadability, setAiReadability] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<keyof PolicyRow | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [filterAssignee, setFilterAssignee] = useState('');
  const [filterDepartment, setFilterDepartment] = useState('');
  const [filterFramework, setFilterFramework] = useState('');
  const [filterEffort, setFilterEffort] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [assigneeUsers, setAssigneeUsers] = useState<Array<{ id: string; fullName: string }>>([]);

  // Single-row delete dialog
  const [deleteTarget, setDeleteTarget] = useState<PolicyRow | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Bulk delete dialog
  const [showBulkDelete, setShowBulkDelete] = useState(false);
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);

  useEffect(() => {
    setBreadcrumbs([{ label: 'Compliance', href: '/policies' }, { label: 'Policies', href: '/policies' }]);
  }, [setBreadcrumbs]);

  useEffect(() => {
    api.get<{ data: Array<{ id: string; fullName: string }> }>('/users?limit=100')
      .then((res) => setAssigneeUsers(res.data.data ?? []))
      .catch(() => {});
  }, []);

  const fetchApiPolicies = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<unknown>('/policies?limit=500');
      const raw = unwrapData<{ data: any[] }>(res.data);
      const list: any[] = Array.isArray(raw) ? raw : (raw as any)?.data ?? [];
      const rows = list.map((t: any): PolicyRow => ({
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
      }));
      setApiPolicies(rows);
    } catch (err) {
      console.error('[Policies] Failed to fetch policies from API:', err);
      toast({
        title: 'Could not load policies',
        description: (err as any)?.message ?? 'The server returned an error. Your saved policies will appear once the issue is resolved.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void fetchApiPolicies(); }, [fetchApiPolicies]);

  const assigneeOptions = useMemo(
    () => ['No Assignee', ...assigneeUsers.map((u) => u.fullName)],
    [assigneeUsers],
  );

  const activeFilterCount = [
    filterAssignee, filterDepartment, filterFramework, filterEffort, filterStatus,
    moreFilters.recurrence, moreFilters.source,
  ].filter(Boolean).length;

  const clearAllFilters = () => {
    setFilterAssignee(''); setFilterDepartment(''); setFilterFramework('');
    setFilterEffort(''); setFilterStatus('');
    setMoreFilters({ recurrence: '', source: '' });
  };

  // Combined rows: API data first, then mock fallback (deduped by id)
  const allRows = useMemo(() => {
    const apiIds = new Set(apiPolicies.map((r) => r.id));
    const staticOnly = ALL_POLICIES.filter((r) => !apiIds.has(r.id));
    return [...apiPolicies, ...staticOnly];
  }, [apiPolicies]);

  const filtered = useMemo(() => {
    let rows = [...allRows];
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter((r) =>
        r.name.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        (r.assignee?.toLowerCase().includes(q) ?? false),
      );
    }
    if (filterStatus)     rows = rows.filter((r) => r.status === filterStatus);
    if (filterDepartment) rows = rows.filter((r) => r.department === filterDepartment);
    if (filterAssignee) {
      if (filterAssignee === 'No Assignee') rows = rows.filter((r) => !r.assignee);
      else rows = rows.filter((r) => r.assignee === filterAssignee);
    }
    if (filterEffort)    rows = rows.filter((r) => r.effortEstimate === filterEffort);
    if (filterFramework) rows = rows.filter((r) => r.frameworks.includes(filterFramework));
    if (moreFilters.recurrence) rows = rows.filter((r) => r.recurrence === moreFilters.recurrence);
    if (sortKey) {
      rows.sort((a, b) => {
        const va = a[sortKey] ?? '';
        const vb = b[sortKey] ?? '';
        return sortDir === 'asc'
          ? String(va).localeCompare(String(vb))
          : String(vb).localeCompare(String(va));
      });
    }
    return rows;
  }, [search, sortKey, sortDir, filterDepartment, filterAssignee, filterEffort, filterFramework, filterStatus, moreFilters, allRows]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const allSelected = paginated.length > 0 && paginated.every((r) => selectedIds.has(r.id));

  // Only API-backed, non-optimistic rows can be deleted
  const isRealRow = (p: PolicyRow) => !p.id.startsWith('opt-') && isNaN(Number(p.id));
  const selectedRealIds = [...selectedIds].filter((id) => {
    const row = allRows.find((r) => r.id === id);
    return row && isRealRow(row);
  });

  const toggleSort = (key: keyof PolicyRow) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  const toggleAll = () => {
    if (allSelected) setSelectedIds((prev) => { const s = new Set(prev); paginated.forEach((r) => s.delete(r.id)); return s; });
    else setSelectedIds((prev) => { const s = new Set(prev); paginated.forEach((r) => s.add(r.id)); return s; });
  };

  const handlePolicySave = (data: PolicySaveData) => {
    const optimisticId = `opt-${Date.now()}`;
    const optimistic: PolicyRow = {
      id: optimisticId,
      name: data.name,
      status: 'Draft',
      gapsDetected: null,
      effortEstimate: (data.effortEstimate || 'N/A') as EffortEstimate,
      assignee: data.assignee,
      department: data.department || 'GOV',
      frameworks: data.frameworks,
      addedOn: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      recurrence: data.recurrence,
      version: 1,
    };
    setApiPolicies((prev) => [optimistic, ...prev]);
    setActiveTab('all');
    setSearch('');
    setCurrentPage(1);

    api.post<unknown>('/policies', {
      title:          data.name,
      status:         'Draft',
      department:     data.department,
      effortEstimate: data.effortEstimate || undefined,
      assigneeName:   data.assignee ?? undefined,
      frameworks:     data.frameworks,
      recurrence:     data.recurrence || undefined,
      content:        data.requirement,
    })
      .then((res) => {
        const created = unwrapData<any>(res.data);
        if (created?.id) {
          // Immediately replace the optimistic placeholder with the real record
          // so the row has a stable UUID before the background refetch completes.
          const realRow: PolicyRow = {
            id:             created.id,
            name:           created.name,
            status:         (created.content?.status ?? 'Draft') as PolicyStatus,
            gapsDetected:   null,
            effortEstimate: (created.content?.effortEstimate || 'N/A') as EffortEstimate,
            assignee:       created.content?.assigneeName || null,
            department:     created.content?.department || 'GOV',
            frameworks:     Array.isArray(created.content?.frameworks) ? created.content.frameworks : [],
            addedOn:        new Date(created.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
            description:    created.description ?? '',
            effectiveDate:  created.content?.effectiveDate ?? null,
            expiryDate:     created.content?.expiryDate ?? null,
            reviewDate:     created.content?.reviewDate ?? null,
            recurrence:     created.content?.recurrence ?? '',
            version:        created.content?.version ?? 1,
            tags:           Array.isArray(created.tags) ? created.tags : [],
          };
          setApiPolicies((prev) => prev.map((p) => p.id === optimisticId ? realRow : p));
        }
        // Always refetch from the server so the list is authoritative and
        // survives any future refresh.
        void fetchApiPolicies();
      })
      .catch((err) => {
        setApiPolicies((prev) => prev.filter((p) => p.id !== optimisticId));
        const msg = (err as any)?.message ?? 'Something went wrong saving the policy. Please try again.';
        toast({ title: 'Policy not saved', description: msg, variant: 'destructive' });
      });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/policies/${deleteTarget.id}`);
      setApiPolicies((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setSelectedIds((prev) => { const s = new Set(prev); s.delete(deleteTarget.id); return s; });
      toast({ title: 'Policy deleted', description: `"${deleteTarget.name}" has been removed.` });
    } catch {
      toast({ title: 'Delete failed', description: 'Could not delete the policy. Please try again.', variant: 'destructive' });
    } finally {
      setDeleteLoading(false);
      setDeleteTarget(null);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    if (!selectedRealIds.length) return;
    setBulkDeleteLoading(true);
    try {
      await Promise.allSettled(selectedRealIds.map((id) => api.delete(`/policies/${id}`)));
      setApiPolicies((prev) => prev.filter((p) => !selectedRealIds.includes(p.id)));
      setSelectedIds(new Set());
      toast({ title: `${selectedRealIds.length} policies deleted`, description: 'Selected policies have been removed.' });
    } catch {
      toast({ title: 'Bulk delete failed', description: 'Some policies could not be deleted.', variant: 'destructive' });
    } finally {
      setBulkDeleteLoading(false);
      setShowBulkDelete(false);
    }
  };

  const showRange = filtered.length === 0
    ? '0–0 / 0'
    : `${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, filtered.length)} / ${filtered.length}`;

  return (
    <div className="flex flex-col h-full">
      <AddPolicyModal key={modalKey} open={showAddModal} onClose={() => setShowAddModal(false)} onSave={handlePolicySave} />
      <DeleteConfirmDialog
        open={!!deleteTarget}
        policyName={deleteTarget?.name ?? ''}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
        loading={deleteLoading}
      />
      <BulkDeleteConfirmDialog
        open={showBulkDelete}
        count={selectedRealIds.length}
        onConfirm={handleBulkDeleteConfirm}
        onCancel={() => setShowBulkDelete(false)}
        loading={bulkDeleteLoading}
      />

      {/* Page header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h1 className="text-[20px] font-bold text-white">Policies</h1>
          <span className="inline-flex items-center justify-center w-7 h-5 rounded bg-slate-700 text-slate-300 text-[11px] font-semibold">{allRows.length}</span>
          <button
            onClick={() => void fetchApiPolicies()}
            title="Refresh policies"
            className={cn('text-slate-500 hover:text-slate-300 ml-1', loading && 'animate-spin')}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setModalKey((k) => k + 1); setShowAddModal(true); }}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-[13px] font-semibold rounded-lg transition-colors"
          >
            Add Policy
          </button>
          <Link href="/policies/settings">
            <button className="p-2 text-slate-400 hover:text-slate-200 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors">
              <Settings className="w-4 h-4" />
            </button>
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 mb-4">
        {(['dashboard', 'all'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'px-4 py-2 text-[13px] font-semibold rounded-lg transition-colors',
              activeTab === tab ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800',
            )}
          >
            {tab === 'dashboard' ? 'Dashboard' : 'All Policies'}
          </button>
        ))}
      </div>

      {/* Filter bar (All Policies tab only) */}
      {activeTab === 'all' && (
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <FilterDropdown label="Status"     options={STATUS_FILTER_OPTIONS}  value={filterStatus}     onChange={(v) => { setFilterStatus(v); setCurrentPage(1); }} />
            <FilterDropdown label="Assignee"   options={assigneeOptions}        value={filterAssignee}   onChange={(v) => { setFilterAssignee(v); setCurrentPage(1); }} />
            <FilterDropdown label="Department" options={DEPARTMENT_OPTIONS}     value={filterDepartment} onChange={(v) => { setFilterDepartment(v); setCurrentPage(1); }} />
            <FilterDropdown label="Framework"  options={FRAMEWORK_OPTIONS}      value={filterFramework}  onChange={(v) => { setFilterFramework(v); setCurrentPage(1); }} />
            <FilterDropdown label="Effort"     options={EFFORT_OPTIONS}         value={filterEffort}     onChange={(v) => { setFilterEffort(v); setCurrentPage(1); }} />
            <div className="relative">
              <button
                onClick={() => setShowFilters((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-600 bg-slate-800 text-[12px] font-medium text-slate-300 hover:border-slate-500 hover:bg-slate-700 transition-colors"
              >
                More Filters
                {activeFilterCount > 0 && (
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-indigo-600 text-white text-[9px] font-bold">{activeFilterCount}</span>
                )}
              </button>
              <MoreFiltersPanel
                open={showFilters}
                onClose={() => setShowFilters(false)}
                values={moreFilters}
                onApply={(v) => { setMoreFilters(v); setCurrentPage(1); }}
                onReset={() => { setMoreFilters({ recurrence: '', source: '' }); setCurrentPage(1); }}
              />
            </div>
          </div>
          {activeFilterCount > 0 && (
            <button
              onClick={clearAllFilters}
              title="Clear all filters"
              className="p-1.5 text-slate-500 hover:text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* ── Dashboard Tab ── */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-4">
            <PolicyStatusCard rows={allRows} />
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col">
              <div className="flex items-center gap-1.5 mb-4">
                <span className="text-[13px] font-semibold text-slate-700">Policy Gap Status</span>
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="flex-1 flex flex-col items-center justify-center py-4">
                <div className="w-16 h-16 text-slate-200 mb-3">
                  <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="8" y="20" width="48" height="36" rx="4" stroke="#cbd5e1" strokeWidth="2.5" fill="#f8fafc" />
                    <path d="M20 20v-4a12 12 0 0124 0v4" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
                    <circle cx="32" cy="38" r="5" stroke="#cbd5e1" strokeWidth="2.5" />
                    <path d="M32 43v4" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
                  </svg>
                </div>
                <p className="text-[12px] text-slate-400">No data available</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center gap-1.5 mb-4">
                <span className="text-[13px] font-semibold text-slate-700">Upcoming Policies for Review</span>
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="divide-y divide-slate-100">
                {UPCOMING_REVIEWS.map((item) => (
                  <div key={item.name} className="flex items-center justify-between py-3 gap-4">
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-medium text-slate-800 truncate">{item.name}</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        {item.assignees.map((a) => <AssigneeAvatar key={a} name={a} />)}
                        <span className="text-slate-300">·</span>
                        <span className="text-[11px] text-slate-500">{item.department}</span>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-red-600 shrink-0">Overdue by {item.overdueDays} days</span>
                  </div>
                ))}
              </div>
              <button onClick={() => setActiveTab('all')} className="mt-3 text-[12px] text-indigo-600 hover:underline font-medium">View All</button>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col">
              <div className="flex items-center gap-1.5 mb-4">
                <span className="text-[13px] font-semibold text-slate-700">AI-Detected Policy Gaps</span>
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="flex-1 flex flex-col items-center justify-center py-4">
                <p className="text-[13px] font-semibold text-slate-700 mb-1">You&apos;re all caught up!</p>
                <p className="text-[11px] text-slate-400">No gaps detected in your policies</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[13px] font-semibold text-slate-700">Policies by Assignee</span>
            </div>
            <AssigneeChart />
          </div>
        </div>
      )}

      {/* ── All Policies Tab ── */}
      {activeTab === 'all' && (
        <div className="space-y-4">
          {/* Live stats */}
          <div className="grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-4">
            <PolicyStatusCard rows={allRows} />
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col">
              <div className="flex items-center gap-1.5 mb-4">
                <span className="text-[13px] font-semibold text-slate-700">Policy Gap Status</span>
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="flex-1 flex flex-col items-center justify-center py-2">
                <p className="text-[12px] text-slate-400">No data available</p>
              </div>
            </div>
          </div>

          {/* Bulk action bar */}
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-3 px-4 py-2.5 bg-indigo-50 border border-indigo-200 rounded-xl">
              <span className="text-[12px] font-semibold text-indigo-700">{selectedIds.size} selected</span>
              <div className="flex items-center gap-2 ml-auto">
                {selectedRealIds.length > 0 && (
                  <button
                    onClick={() => setShowBulkDelete(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete {selectedRealIds.length} Selected
                  </button>
                )}
                <button
                  onClick={() => setSelectedIds(new Set())}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" /> Clear
                </button>
              </div>
            </div>
          )}

          {/* Table controls */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search by name, department, assignee…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                className="w-full bg-white border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-[12px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-300"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => exportToCSV(filtered)}
                className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white rounded-lg text-[12px] font-medium text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-500 font-medium">AI Readability</span>
                <Info className="w-3.5 h-3.5 text-slate-400" />
                <button
                  onClick={() => setAiReadability((v) => !v)}
                  className={cn('w-10 h-5 rounded-full relative transition-colors flex-shrink-0', aiReadability ? 'bg-indigo-500' : 'bg-slate-300')}
                  role="switch"
                  aria-checked={aiReadability}
                >
                  <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all', aiReadability ? 'left-5' : 'left-0.5')} />
                </button>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50">
                    <th className="w-10 px-4 py-3">
                      <input type="checkbox" checked={allSelected} onChange={toggleAll} className="accent-indigo-600" aria-label="Select all on page" />
                    </th>
                    {([
                      { key: 'name',           label: 'Policy Name' },
                      { key: 'status',         label: 'Status' },
                      { key: 'gapsDetected',   label: 'Gaps Detected' },
                      { key: 'effortEstimate', label: 'Effort Estimate' },
                      { key: 'assignee',       label: 'Assignee' },
                      { key: 'department',     label: 'Department' },
                      { key: 'addedOn',        label: 'Added On' },
                    ] as Array<{ key: keyof PolicyRow; label: string }>).map((col) => (
                      <th
                        key={col.key}
                        className="px-4 py-3 text-left text-[11px] font-semibold text-slate-500 cursor-pointer hover:text-slate-700 whitespace-nowrap select-none"
                        onClick={() => toggleSort(col.key)}
                      >
                        <span className="flex items-center gap-1">
                          {col.label}
                          <ArrowUpDown className={cn('w-3 h-3', sortKey === col.key ? 'text-indigo-500 opacity-100' : 'opacity-40')} />
                        </span>
                      </th>
                    ))}
                    <th className="w-10 px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {loading && apiPolicies.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-[13px] text-slate-400">
                        Loading policies…
                      </td>
                    </tr>
                  ) : paginated.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center">
                        <p className="text-[13px] font-medium text-slate-500 mb-1">No policies found</p>
                        <p className="text-[12px] text-slate-400">
                          {activeFilterCount > 0 || search
                            ? 'Try clearing your filters or search query.'
                            : 'Add your first policy using the "Add Policy" button above.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    paginated.map((policy) => (
                      <tr key={policy.id} className="hover:bg-slate-50/80 transition-colors group">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(policy.id)}
                            onChange={() => setSelectedIds((prev) => {
                              const s = new Set(prev);
                              if (s.has(policy.id)) s.delete(policy.id); else s.add(policy.id);
                              return s;
                            })}
                            className="accent-indigo-600"
                            aria-label={`Select ${policy.name}`}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <Link
                            href={`/policies/${policy.id}`}
                            className="text-[13px] text-indigo-600 font-medium hover:underline line-clamp-2 max-w-[280px] block"
                          >
                            {policy.name}
                          </Link>
                          {policy.version && policy.version > 1 && (
                            <span className="text-[10px] text-slate-400 font-medium">v{policy.version}</span>
                          )}
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={policy.status} /></td>
                        <td className="px-4 py-3 text-[12px] text-slate-400">{policy.gapsDetected ?? '—'}</td>
                        <td className="px-4 py-3"><EffortBadge effort={policy.effortEstimate} /></td>
                        <td className="px-4 py-3">
                          {policy.assignee ? (
                            <div className="flex items-center gap-1.5">
                              <AssigneeAvatar name={policy.assignee} />
                              <span className="text-[12px] text-slate-700 truncate max-w-[120px]">{policy.assignee}</span>
                            </div>
                          ) : <span className="text-[12px] text-slate-400">—</span>}
                        </td>
                        <td className="px-4 py-3 text-[12px] text-slate-500">{policy.department}</td>
                        <td className="px-4 py-3 text-[12px] text-slate-500 whitespace-nowrap">{policy.addedOn}</td>
                        <td className="px-4 py-3">
                          {isRealRow(policy) && (
                            <button
                              onClick={() => setDeleteTarget(policy)}
                              title={`Delete ${policy.name}`}
                              className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100">
              <div className="flex items-center gap-1">
                <button onClick={() => setCurrentPage(1)} disabled={safePage === 1} className="p-1.5 rounded text-slate-400 hover:text-slate-600 disabled:opacity-30" aria-label="First page"><ChevronsLeft className="w-4 h-4" /></button>
                <button onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={safePage === 1} className="p-1.5 rounded text-slate-400 hover:text-slate-600 disabled:opacity-30" aria-label="Previous page"><ChevronLeft className="w-4 h-4" /></button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const pg = Math.max(1, Math.min(safePage - 2, totalPages - 4)) + i;
                  if (pg < 1 || pg > totalPages) return null;
                  return (
                    <button
                      key={pg}
                      onClick={() => setCurrentPage(pg)}
                      className={cn('w-7 h-7 rounded text-[12px] font-medium transition-colors', pg === safePage ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100')}
                      aria-current={pg === safePage ? 'page' : undefined}
                    >
                      {pg}
                    </button>
                  );
                })}
                <button onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={safePage === totalPages} className="p-1.5 rounded text-slate-400 hover:text-slate-600 disabled:opacity-30" aria-label="Next page"><ChevronRight className="w-4 h-4" /></button>
                <button onClick={() => setCurrentPage(totalPages)} disabled={safePage === totalPages} className="p-1.5 rounded text-slate-400 hover:text-slate-600 disabled:opacity-30" aria-label="Last page"><ChevronsRight className="w-4 h-4" /></button>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[11px] text-slate-500">{showRange}</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Show</span>
                  <select
                    value={pageSize}
                    onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                    className="border border-slate-200 rounded px-2 py-1 text-[11px] text-slate-600 focus:outline-none"
                    aria-label="Rows per page"
                  >
                    {[10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <span className="text-[11px] text-slate-500">per page</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
