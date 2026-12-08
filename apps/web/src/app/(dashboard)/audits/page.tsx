'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Search, MoreHorizontal, Calendar } from 'lucide-react';
import { cn, getStatusBadgeClass, getStatusLabel, formatDate, truncate } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useLiveAudits } from '@/hooks/api/use-live-data';
import CreateAuditDialog from '@/components/audits/create-audit-dialog';

// Audit row shape used by this page — union of static fallback + live API fields.
type AuditRow = {
  id: string;
  title: string;
  type: string;
  status: string;
  startDate: string;
  endDate: string;
  progress: number;
  findingCount: number;
  code?: string;
  frameworkIds?: string[];
  leadAuditor?: string | { fullName?: string } | null;
  auditor?: string;
  [k: string]: unknown;
};

/**
 * Normalise a raw API audit object into the shape the page grid expects.
 * Handles snake_case→camelCase leftovers, UPPERCASE enums, missing computed
 * columns (`progress`, `findingCount`), and UUID-only `leadAuditorId`.
 */
function normalizeAudit(raw: Record<string, unknown>): AuditRow {
  const status = String(raw.status ?? '').toLowerCase();
  const type =
    typeof raw.type === 'string'
      ? raw.type
      : typeof raw.auditType === 'string'
        ? raw.auditType
        : typeof raw.audit_type === 'string'
          ? String(raw.audit_type)
          : '';

  // leadAuditor — the API may send a UUID (`leadAuditorId`), a name
  // string, or an object `{ fullName }`. Normalise to a string.
  let leadAuditor: string | null = null;
  if (typeof raw.leadAuditor === 'string') {
    leadAuditor = raw.leadAuditor;
  } else if (
    raw.leadAuditor &&
    typeof raw.leadAuditor === 'object' &&
    'fullName' in (raw.leadAuditor as Record<string, unknown>)
  ) {
    leadAuditor = String(
      (raw.leadAuditor as Record<string, unknown>).fullName ?? 'Unknown',
    );
  } else if (typeof raw.auditor === 'string') {
    leadAuditor = raw.auditor;
  }

  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? ''),
    code: typeof raw.code === 'string' ? raw.code : undefined,
    type: type.toLowerCase(),
    status,
    startDate: String(raw.startDate ?? raw.start_date ?? ''),
    endDate: String(raw.endDate ?? raw.end_date ?? ''),
    progress: Number(raw.progress ?? 0),
    findingCount: Number(raw.findingCount ?? raw.finding_count ?? 0),
    frameworkIds: Array.isArray(raw.frameworkIds) ? raw.frameworkIds : undefined,
    leadAuditor,
  };
}

// ── Progress Bar ──────────────────────────────────────────────

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={cn('h-full rounded-full', value >= 80 ? 'bg-emerald-500' : value >= 40 ? 'bg-indigo-500' : 'bg-slate-300')}
          style={{ width: `${value}%` }}
        />
      </div>
      <span className="text-[11px] text-slate-500 font-medium w-8">{value}%</span>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function AuditsPage() {
  const { setBreadcrumbs } = useUIStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  // Real API with live-data fallback when backend is unreachable.
  const { data: rawAudits = [] } = useLiveAudits();
  const AUDITS: AuditRow[] = (rawAudits as Record<string, unknown>[]).map(normalizeAudit);

  useEffect(() => {
    setBreadcrumbs([{ label: 'Audits', href: '/audits' }]);
  }, [setBreadcrumbs]);

  const filtered = AUDITS.filter((a) => {
    const q = search.toLowerCase();
    if (q && !a.title.toLowerCase().includes(q) && !('code' in a && typeof a.code === 'string' && a.code.toLowerCase().includes(q))) return false;
    if (statusFilter && a.status !== statusFilter) return false;
    if (typeFilter && a.type !== typeFilter) return false;
    return true;
  });

  const statusSteps: string[] = ['planning', 'in_progress', 'planned', 'fieldwork', 'review', 'final', 'closed'];

  return (
    <div className="page-section space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="heading-1">Audits</h1>
          <p className="text-[13px] text-slate-500 mt-1">{AUDITS.length} audit engagements</p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="btn btn-primary gap-2 text-[13px] w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" />
          New Audit
        </button>
      </div>

      {/* Status pipeline */}
      <div className="card p-4">
        <div className="flex items-center gap-2 overflow-x-auto">
          {statusSteps.map((step, idx) => {
            const count = AUDITS.filter((a) => String(a.status) === step).length;
            return (
              <div key={step} className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={() => setStatusFilter(statusFilter === step ? '' : step)}
                  className={cn(
                    'flex flex-col items-center gap-1 px-4 py-2 rounded-xl border transition-all',
                    statusFilter === step
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-300'
                  )}
                >
                  <span className={cn('text-xl font-bold', statusFilter !== step && (count > 0 ? 'text-slate-900' : 'text-slate-300'))}>
                    {count}
                  </span>
                  <span className="text-[10px] font-medium capitalize">{step}</span>
                </button>
                {idx < statusSteps.length - 1 && (
                  <div className="w-6 h-px bg-slate-200" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search audits…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="form-input pl-9 h-9 text-[13px]"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="form-input h-9 w-auto text-[13px] py-0"
        >
          <option value="">All Types</option>
          <option value="internal">Internal</option>
          <option value="external">External</option>
          <option value="regulatory">Regulatory</option>
          <option value="self_assessment">Self Assessment</option>
        </select>
      </div>

      {showCreate && (
        <CreateAuditDialog onClose={() => setShowCreate(false)} />
      )}

      {/* Table */}
      <div className="card overflow-hidden overflow-x-auto">
        <table className="data-table min-w-[900px]">
          <thead>
            <tr>
              <th>Code</th>
              <th>Title</th>
              <th>Type</th>
              <th>Status</th>
              <th>Lead Auditor</th>
              <th>Start Date</th>
              <th>End Date</th>
              <th>Progress</th>
              <th>Findings</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((audit) => (
              <tr key={audit.id} className="hover:bg-indigo-50/30">
                <td>
                  <span className="font-mono text-[11px] font-semibold text-indigo-600">{'code' in audit && typeof audit.code === 'string' ? audit.code : audit.id}</span>
                </td>
                <td>
                  <div>
                    <Link href={`/audits/${audit.id}`} className="text-[13px] font-medium text-slate-800 hover:text-indigo-600 transition-colors">
                      {truncate(audit.title, 40)}
                    </Link>
                    {audit.frameworkIds && audit.frameworkIds.length > 0 && (
                      <div className="flex gap-1 mt-0.5 flex-wrap">
                        {audit.frameworkIds.map((fwId) => (
                          <span key={fwId} className="text-[10px] bg-slate-100 text-slate-500 rounded px-1.5 py-0.5">
                            {fwId.replace('fw-', '').toUpperCase()}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </td>
                <td>
                  <span className="text-[10px] bg-slate-100 text-slate-600 rounded px-2 py-0.5 capitalize">
                    {(audit.type ?? '').replace(/_/g, ' ')}
                  </span>
                </td>
                <td>
                  <span className={getStatusBadgeClass(audit.status)}>
                    {getStatusLabel(audit.status)}
                  </span>
                </td>
                <td>
                  {audit.leadAuditor ? (
                    <span className="text-[13px] text-slate-600">
                      {String(audit.leadAuditor)}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400">Unassigned</span>
                  )}
                </td>
                <td>
                  <div className="flex items-center gap-1 text-[13px] text-slate-600">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {formatDate(audit.startDate)}
                  </div>
                </td>
                <td className="text-[13px] text-slate-600">{formatDate(audit.endDate)}</td>
                <td><ProgressBar value={audit.progress} /></td>
                <td>
                  <div className="text-[13px]">
                    <span className="font-semibold text-slate-800">{audit.findingCount}</span>
                  </div>
                </td>
                <td>
                  <button className="p-1 rounded text-slate-400 hover:text-slate-600">
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
