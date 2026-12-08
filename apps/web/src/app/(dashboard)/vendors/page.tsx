'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus, Search, Building2, Calendar, AlertTriangle, Shield,
  Globe, Mail, ChevronRight, X, Loader2,
} from 'lucide-react';
import { cn, formatDate, getDaysUntil } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useVendors, useCreateVendor, useVendorDashboard } from '@/hooks/api/use-vendors';

// ── Helpers ───────────────────────────────────────────────────

const LIFECYCLE_LABELS: Record<string, string> = {
  PROSPECTIVE: 'Prospective', REGISTRATION: 'Registration',
  DUE_DILIGENCE: 'Due Diligence', RISK_ASSESSMENT: 'Risk Assessment',
  SECURITY_REVIEW: 'Security Review', COMPLIANCE_REVIEW: 'Compliance Review',
  PENDING_APPROVAL: 'Pending Approval', ACTIVE: 'Active',
  PERIODIC_REVIEW: 'Periodic Review', OFFBOARDING: 'Offboarding',
  TERMINATED: 'Terminated', ARCHIVED: 'Archived',
};

const LIFECYCLE_COLORS: Record<string, string> = {
  PROSPECTIVE: 'bg-slate-100 text-slate-600',
  REGISTRATION: 'bg-blue-50 text-blue-700',
  DUE_DILIGENCE: 'bg-indigo-50 text-indigo-700',
  RISK_ASSESSMENT: 'bg-violet-50 text-violet-700',
  SECURITY_REVIEW: 'bg-purple-50 text-purple-700',
  COMPLIANCE_REVIEW: 'bg-fuchsia-50 text-fuchsia-700',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-700',
  ACTIVE: 'bg-emerald-50 text-emerald-700',
  PERIODIC_REVIEW: 'bg-cyan-50 text-cyan-700',
  OFFBOARDING: 'bg-orange-50 text-orange-700',
  TERMINATED: 'bg-red-50 text-red-700',
  ARCHIVED: 'bg-slate-100 text-slate-500',
};

const RISK_COLORS: Record<string, string> = {
  LOW: 'bg-emerald-50 text-emerald-700',
  MEDIUM: 'bg-amber-50 text-amber-700',
  HIGH: 'bg-orange-50 text-orange-700',
  CRITICAL: 'bg-red-50 text-red-700',
};

const CATEGORY_OPTIONS = [
  'CLOUD_PROVIDER', 'SAAS_PROVIDER', 'INFRASTRUCTURE_PROVIDER',
  'MANAGED_SERVICE_PROVIDER', 'OUTSOURCING_PARTNER', 'SOFTWARE_VENDOR',
  'HARDWARE_VENDOR', 'SECURITY_VENDOR', 'TELECOM_PROVIDER', 'PAYMENT_PROCESSOR',
  'DATA_PROCESSOR', 'HR_PARTNER', 'CONSULTING_FIRM', 'FINANCIAL_INSTITUTION', 'OTHER',
];

function LifecycleBadge({ status }: { status?: string }) {
  if (!status) return null;
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold', LIFECYCLE_COLORS[status] ?? 'bg-slate-100 text-slate-600')}>
      {LIFECYCLE_LABELS[status] ?? status}
    </span>
  );
}

function RiskBadge({ rating }: { rating?: string }) {
  if (!rating) return null;
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold', RISK_COLORS[rating] ?? 'bg-slate-100 text-slate-600')}>
      {rating}
    </span>
  );
}

// ── KPI Cards ─────────────────────────────────────────────────

function KpiCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="card p-4">
      <p className={cn('text-2xl font-bold', color)}>{value}</p>
      <p className="text-xs text-slate-500 mt-0.5">{label}</p>
    </div>
  );
}

// ── Create Vendor Dialog ──────────────────────────────────────

function CreateVendorDialog({ onClose }: { onClose: () => void }) {
  const { mutate: createVendor, isPending } = useCreateVendor();
  const router = useRouter();
  const [form, setForm] = useState({
    name: '', legalName: '', categoryType: '', country: '', industry: '',
    website: '', contactEmail: '', contactName: '', description: '',
    criticalBusinessFunction: false,
  });

  const set = (k: string, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    createVendor(form as any, {
      onSuccess: (data: any) => {
        const id = data?.id ?? data?.data?.id;
        onClose();
        if (id) router.push(`/vendors/${id}`);
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-800">Add Vendor</h2>
          <button onClick={onClose} className="p-1 rounded text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="form-label">Vendor Name *</label>
              <input className="form-input" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Acme Cloud Services" required />
            </div>
            <div>
              <label className="form-label">Legal Name</label>
              <input className="form-input" value={form.legalName} onChange={(e) => set('legalName', e.target.value)} placeholder="Acme Cloud Services Inc." />
            </div>
            <div>
              <label className="form-label">Category</label>
              <select className="form-input" value={form.categoryType} onChange={(e) => set('categoryType', e.target.value)}>
                <option value="">Select category…</option>
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label">Country</label>
              <input className="form-input" value={form.country} onChange={(e) => set('country', e.target.value)} placeholder="IN / US / UK…" />
            </div>
            <div>
              <label className="form-label">Industry</label>
              <input className="form-input" value={form.industry} onChange={(e) => set('industry', e.target.value)} placeholder="Technology" />
            </div>
            <div>
              <label className="form-label">Primary Contact</label>
              <input className="form-input" value={form.contactName} onChange={(e) => set('contactName', e.target.value)} placeholder="Jane Doe" />
            </div>
            <div>
              <label className="form-label">Contact Email</label>
              <input className="form-input" type="email" value={form.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} placeholder="contact@vendor.com" />
            </div>
            <div className="col-span-2">
              <label className="form-label">Website</label>
              <input className="form-input" value={form.website} onChange={(e) => set('website', e.target.value)} placeholder="https://vendor.com" />
            </div>
            <div className="col-span-2">
              <label className="form-label">Description</label>
              <textarea className="form-input resize-none" rows={2} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Brief description…" />
            </div>
            <div className="col-span-2 flex items-center gap-2">
              <input type="checkbox" id="cbf" checked={form.criticalBusinessFunction} onChange={(e) => set('criticalBusinessFunction', e.target.checked)} className="rounded" />
              <label htmlFor="cbf" className="text-sm text-slate-700">Critical Business Function</label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn btn-ghost text-sm">Cancel</button>
            <button type="submit" disabled={isPending || !form.name.trim()} className="btn btn-primary text-sm gap-2">
              {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Create Vendor
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function VendorsPage() {
  const { setBreadcrumbs } = useUIStore();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const { data: vendorsPage } = useVendors({ search, limit: 100 } as any);
  const { data: dashboard } = useVendorDashboard();
  const vendors: any[] = (vendorsPage?.data ?? []) as any[];

  useEffect(() => {
    setBreadcrumbs([{ label: 'Vendors', href: '/vendors' }]);
  }, [setBreadcrumbs]);

  const filtered = vendors.filter((v: any) => {
    if (riskFilter && v.overallRiskRating !== riskFilter && v.overall_risk_rating !== riskFilter) return false;
    const ls = v.lifecycleStatus ?? v.lifecycle_status ?? v.status ?? '';
    if (statusFilter && ls !== statusFilter) return false;
    return true;
  });

  const dash = dashboard as any;

  return (
    <div className="page-section space-y-5">
      {showCreate && <CreateVendorDialog onClose={() => setShowCreate(false)} />}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="heading-1">Vendor Management</h1>
          <p className="text-sm text-slate-500 mt-1">{vendors.length} vendor relationships tracked</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn btn-primary gap-2 text-sm w-full sm:w-auto">
          <Plus className="w-4 h-4" />
          Add Vendor
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <KpiCard label="Total" value={dash?.total ?? vendors.length} color="text-slate-700" />
        <KpiCard label="Active" value={dash?.active ?? vendors.filter((v: any) => (v.lifecycleStatus ?? v.lifecycle_status) === 'ACTIVE').length} color="text-emerald-600" />
        <KpiCard label="Critical Risk" value={dash?.critical ?? vendors.filter((v: any) => (v.overallRiskRating ?? v.overall_risk_rating) === 'CRITICAL').length} color="text-red-600" />
        <KpiCard label="High Risk" value={dash?.high ?? vendors.filter((v: any) => (v.overallRiskRating ?? v.overall_risk_rating) === 'HIGH').length} color="text-orange-600" />
        <KpiCard label="Pending Approval" value={dash?.pendingApproval ?? vendors.filter((v: any) => (v.lifecycleStatus ?? v.lifecycle_status) === 'PENDING_APPROVAL').length} color="text-amber-600" />
        <KpiCard label="Offboarding" value={dash?.offboarding ?? 0} color="text-rose-600" />
        <KpiCard label="Expiring Contracts" value={dash?.expiringContracts ?? 0} color="text-orange-500" />
        <KpiCard label="Expiring Certs (30d)" value={dash?.expiringCerts ?? 0} color="text-red-500" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search vendors…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="form-input pl-9 h-9 text-sm"
          />
        </div>
        <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="form-input h-9 w-auto text-sm py-0">
          <option value="">All Risk Ratings</option>
          <option value="CRITICAL">Critical</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input h-9 w-auto text-sm py-0">
          <option value="">All Statuses</option>
          {Object.entries(LIFECYCLE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        {(riskFilter || statusFilter) && (
          <button onClick={() => { setRiskFilter(''); setStatusFilter(''); }} className="text-sm text-slate-500 hover:text-slate-700 flex items-center gap-1">
            <X className="w-3 h-3" /> Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="card overflow-hidden overflow-x-auto">
        <table className="data-table min-w-[900px]">
          <thead>
            <tr>
              <th>Vendor</th>
              <th>Category</th>
              <th>Lifecycle Status</th>
              <th>Risk Rating</th>
              <th>Country</th>
              <th>Primary Contact</th>
              <th>Certifications</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center py-12 text-slate-400 text-sm">
                  {search || riskFilter || statusFilter
                    ? 'No vendors match the current filters.'
                    : 'No vendors yet — add your first vendor.'}
                </td>
              </tr>
            ) : (
              filtered.map((vendor: any) => {
                const lifecycleStatus = vendor.lifecycleStatus ?? vendor.lifecycle_status ?? vendor.status;
                const riskRating = vendor.overallRiskRating ?? vendor.overall_risk_rating;
                const categoryType = vendor.categoryType ?? vendor.category_type ?? vendor.category;
                const contactEmail = vendor.primaryContactEmail ?? vendor.primary_contact_email ?? vendor.contactEmail;
                const contactName = vendor.primaryContactName ?? vendor.primary_contact_name ?? vendor.contactName;
                const certCount = vendor._count?.certificates ?? 0;

                return (
                  <tr
                    key={vendor.id}
                    className="hover:bg-indigo-50/30 cursor-pointer"
                    onClick={() => router.push(`/vendors/${vendor.id}`)}
                  >
                    <td>
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-cyan-50 flex items-center justify-center flex-shrink-0">
                          <Building2 className="w-4 h-4 text-cyan-600" />
                        </div>
                        <div>
                          <p className="text-[13px] font-medium text-slate-800">{vendor.name}</p>
                          {vendor.legalName ?? vendor.legal_name ? (
                            <p className="text-[11px] text-slate-400">{vendor.legalName ?? vendor.legal_name}</p>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5">
                        {(categoryType ?? '').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td><LifecycleBadge status={lifecycleStatus} /></td>
                    <td><RiskBadge rating={riskRating} /></td>
                    <td className="text-[13px] text-slate-600">{vendor.country ?? '—'}</td>
                    <td>
                      <div className="text-[13px] text-slate-700">
                        {contactName && <p className="flex items-center gap-1"><Building2 className="w-3 h-3 text-slate-400" />{contactName}</p>}
                        {contactEmail && (
                          <p className="flex items-center gap-1 text-slate-400 text-[11px]">
                            <Mail className="w-3 h-3" />{contactEmail}
                          </p>
                        )}
                        {!contactName && !contactEmail && <span className="text-slate-400">—</span>}
                      </div>
                    </td>
                    <td>
                      {certCount > 0 ? (
                        <span className="flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 rounded px-2 py-0.5">
                          <Shield className="w-3 h-3" />{certCount} cert{certCount !== 1 ? 's' : ''}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">—</span>
                      )}
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => router.push(`/vendors/${vendor.id}`)}
                        className="p-1 rounded text-slate-400 hover:text-slate-600"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
