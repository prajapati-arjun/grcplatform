'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import * as Tabs from '@radix-ui/react-tabs';
import {
  ArrowLeft, Building2, Loader2, Globe, Mail, User, Calendar,
  ShieldCheck, FileText, Award, Plus, Trash2, X, AlertTriangle,
  CheckCircle2, Clock, BarChart3, Shield, Layers, Activity,
} from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useVendor, useVendorContracts, useVendorQuestionnaires,
  useVendorContacts, useCreateVendorContact, useDeleteVendorContact,
  useVendorCertificates, useCreateVendorCertificate, useDeleteVendorCertificate,
  useVendorRisk, useCreateVendorRisk,
  useVendorCompliance, useUpsertVendorCompliance,
  useVendorTimeline, useVendorTransition,
  VendorCertificate, VendorComplianceMapping, VendorRiskAssessment,
} from '@/hooks/api/use-vendors';

// ── Constants ────────────────────────────────────────────────

const LIFECYCLE_LABELS: Record<string, string> = {
  PROSPECTIVE: 'Prospective', REGISTRATION: 'Registration',
  DUE_DILIGENCE: 'Due Diligence', RISK_ASSESSMENT: 'Risk Assessment',
  SECURITY_REVIEW: 'Security Review', COMPLIANCE_REVIEW: 'Compliance Review',
  PENDING_APPROVAL: 'Pending Approval', ACTIVE: 'Active',
  PERIODIC_REVIEW: 'Periodic Review', OFFBOARDING: 'Offboarding',
  TERMINATED: 'Terminated', ARCHIVED: 'Archived',
};

const LIFECYCLE_COLORS: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-700',
  DUE_DILIGENCE: 'bg-indigo-50 text-indigo-700',
  RISK_ASSESSMENT: 'bg-violet-50 text-violet-700',
  SECURITY_REVIEW: 'bg-purple-50 text-purple-700',
  OFFBOARDING: 'bg-orange-50 text-orange-700',
  TERMINATED: 'bg-red-50 text-red-700',
};

const RISK_COLORS: Record<string, string> = {
  LOW: 'text-emerald-700 bg-emerald-50',
  MEDIUM: 'text-amber-700 bg-amber-50',
  HIGH: 'text-orange-700 bg-orange-50',
  CRITICAL: 'text-red-700 bg-red-50',
};

const CERT_STATUS_CONFIG: Record<string, { color: string; icon: React.FC<any> }> = {
  VALID: { color: 'text-emerald-600', icon: CheckCircle2 },
  EXPIRING_SOON: { color: 'text-amber-600', icon: AlertTriangle },
  EXPIRED: { color: 'text-red-600', icon: X },
  REVOKED: { color: 'text-slate-500', icon: X },
};

const COVERAGE_COLORS: Record<string, string> = {
  FULL: 'bg-emerald-100 text-emerald-700',
  PARTIAL: 'bg-amber-100 text-amber-700',
  NONE: 'bg-slate-100 text-slate-600',
  NOT_APPLICABLE: 'bg-slate-50 text-slate-400',
};

const ALL_FRAMEWORKS = [
  'ISO_27001', 'ISO_27701', 'ISO_22301', 'SOC2', 'PCI_DSS',
  'GDPR', 'HIPAA', 'RBI_GUIDELINES', 'CERT_IN', 'INTERNAL_POLICY',
];

const LIKELIHOOD_LABELS: Record<number, string> = {
  1: 'Rare', 2: 'Unlikely', 3: 'Possible', 4: 'Likely', 5: 'Almost Certain',
};
const IMPACT_LABELS: Record<number, string> = {
  1: 'Negligible', 2: 'Minor', 3: 'Moderate', 4: 'Major', 5: 'Catastrophic',
};

// ── Sub-components ────────────────────────────────────────────

function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-4">
      <h3 className="heading-3">{title}</h3>
      {action}
    </div>
  );
}

function EmptyState({ message, action }: { message: string; action?: React.ReactNode }) {
  return (
    <div className="text-center py-10">
      <p className="text-sm text-slate-400 mb-3">{message}</p>
      {action}
    </div>
  );
}

// ── Overview Tab ──────────────────────────────────────────────

function OverviewTab({ vendor, vendorId }: { vendor: any; vendorId: string }) {
  const { data: contacts = [] } = useVendorContacts(vendorId);
  const { mutate: createContact, isPending: creatingContact } = useCreateVendorContact();
  const { mutate: deleteContact } = useDeleteVendorContact();
  const [showAddContact, setShowAddContact] = useState(false);
  const [contactForm, setContactForm] = useState({ name: '', title: '', email: '', phone: '', isPrimary: false });

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    createContact(
      { vendorId, ...contactForm },
      { onSuccess: () => { setShowAddContact(false); setContactForm({ name: '', title: '', email: '', phone: '', isPrimary: false }); } },
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {/* Vendor Details */}
      <div className="card p-5 space-y-4">
        <h3 className="heading-3">Details</h3>
        {vendor.legalName ?? vendor.legal_name ? (
          <InfoRow label="Legal Name" value={vendor.legalName ?? vendor.legal_name} />
        ) : null}
        {vendor.website && (
          <div className="flex items-center gap-2 text-sm">
            <Globe className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
            <a href={vendor.website} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline truncate">{vendor.website}</a>
          </div>
        )}
        {(vendor.country || vendor.city) && (
          <InfoRow label="Location" value={[vendor.city, vendor.state, vendor.country].filter(Boolean).join(', ')} />
        )}
        {vendor.industry && <InfoRow label="Industry" value={vendor.industry} />}
        {(vendor.businessUnit ?? vendor.business_unit) && (
          <InfoRow label="Business Unit" value={vendor.businessUnit ?? vendor.business_unit} />
        )}
        {(vendor.criticalBusinessFunction ?? vendor.critical_business_function) && (
          <div className="flex items-center gap-1.5 text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
            Critical Business Function
          </div>
        )}
        {vendor.description && (
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Description</p>
            <p className="text-sm text-slate-600">{vendor.description}</p>
          </div>
        )}
      </div>

      {/* Contacts */}
      <div className="lg:col-span-2 card p-5">
        <SectionHeader
          title="Contacts"
          action={
            <button onClick={() => setShowAddContact(!showAddContact)} className="btn btn-ghost text-xs gap-1.5 h-7">
              <Plus className="w-3 h-3" /> Add Contact
            </button>
          }
        />

        {showAddContact && (
          <form onSubmit={handleAddContact} className="bg-slate-50 rounded-xl p-4 mb-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="form-label">Name *</label>
                <input className="form-input" value={contactForm.name} onChange={(e) => setContactForm((f) => ({ ...f, name: e.target.value }))} required />
              </div>
              <div>
                <label className="form-label">Title</label>
                <input className="form-input" value={contactForm.title} onChange={(e) => setContactForm((f) => ({ ...f, title: e.target.value }))} />
              </div>
              <div>
                <label className="form-label">Email *</label>
                <input className="form-input" type="email" value={contactForm.email} onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))} required />
              </div>
              <div>
                <label className="form-label">Phone</label>
                <input className="form-input" value={contactForm.phone} onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))} />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="primary" checked={contactForm.isPrimary} onChange={(e) => setContactForm((f) => ({ ...f, isPrimary: e.target.checked }))} className="rounded" />
              <label htmlFor="primary" className="text-sm text-slate-700">Primary contact</label>
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={creatingContact} className="btn btn-primary text-xs h-7">Save</button>
              <button type="button" onClick={() => setShowAddContact(false)} className="btn btn-ghost text-xs h-7">Cancel</button>
            </div>
          </form>
        )}

        {(contacts as any[]).length === 0 ? (
          <EmptyState message="No contacts on file." />
        ) : (
          <div className="space-y-3">
            {(contacts as any[]).map((c: any) => (
              <div key={c.id} className="flex items-start justify-between gap-3 p-3 rounded-lg border border-slate-100 hover:bg-slate-50">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center flex-shrink-0">
                    <User className="w-4 h-4 text-indigo-500" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-medium text-slate-800">{c.name}</p>
                      {(c.isPrimary ?? c.is_primary) && (
                        <span className="text-[10px] font-semibold bg-indigo-50 text-indigo-600 rounded px-1.5 py-0.5">Primary</span>
                      )}
                    </div>
                    {c.title && <p className="text-xs text-slate-500">{c.title}</p>}
                    <p className="text-xs text-slate-500">{c.email}</p>
                    {c.phone && <p className="text-xs text-slate-400">{c.phone}</p>}
                  </div>
                </div>
                <button
                  onClick={() => deleteContact({ vendorId, contactId: c.id })}
                  className="p-1 text-slate-400 hover:text-red-500 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-0.5">{label}</p>
      <p className="text-sm text-slate-700">{value}</p>
    </div>
  );
}

// ── Risk Tab ──────────────────────────────────────────────────

function RiskTab({ vendorId }: { vendorId: string }) {
  const { data: risk } = useVendorRisk(vendorId);
  const { mutate: createRisk, isPending } = useCreateVendorRisk();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    inherentLikelihood: 3, inherentImpact: 3,
    residualLikelihood: 2, residualImpact: 2,
    controlsApplied: '', notes: '',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createRisk(
      {
        vendorId,
        inherentLikelihood: Number(form.inherentLikelihood),
        inherentImpact: Number(form.inherentImpact),
        residualLikelihood: Number(form.residualLikelihood),
        residualImpact: Number(form.residualImpact),
        controlsApplied: form.controlsApplied ? form.controlsApplied.split(',').map((s) => s.trim()).filter(Boolean) : [],
        notes: form.notes || undefined,
      } as any,
      { onSuccess: () => setShowForm(false) },
    );
  };

  const riskData = risk as VendorRiskAssessment | null;
  const inherentScore = riskData ? riskData.inherentScore ?? riskData.inherentLikelihood * riskData.inherentImpact : null;
  const residualScore = riskData ? riskData.residualScore ?? riskData.residualLikelihood * riskData.residualImpact : null;

  const ScoreBox = ({ score, label }: { score: number; label: string }) => {
    const color = score >= 17 ? '#ef4444' : score >= 10 ? '#f97316' : score >= 5 ? '#f59e0b' : '#10b981';
    return (
      <div className="text-center">
        <p className="text-xs text-slate-400 mb-2">{label}</p>
        <div className="w-16 h-16 rounded-xl flex flex-col items-center justify-center text-white font-bold mx-auto" style={{ backgroundColor: color }}>
          <span className="text-2xl">{score}</span>
          <span className="text-xs opacity-80">/25</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="heading-3">Risk Assessment</h3>
        <button onClick={() => setShowForm(!showForm)} className="btn btn-primary text-sm gap-1.5 h-8">
          <Plus className="w-3.5 h-3.5" /> New Assessment
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="card p-5 space-y-4 border-2 border-indigo-100">
          <p className="text-sm font-semibold text-slate-700">New Risk Assessment (5×5 Matrix)</p>
          <div className="grid grid-cols-2 gap-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Inherent Risk</p>
              <div>
                <label className="form-label">Likelihood (1–5)</label>
                <select className="form-input" value={form.inherentLikelihood} onChange={(e) => setForm((f) => ({ ...f, inherentLikelihood: Number(e.target.value) }))}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} — {LIKELIHOOD_LABELS[n]}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label">Impact (1–5)</label>
                <select className="form-input" value={form.inherentImpact} onChange={(e) => setForm((f) => ({ ...f, inherentImpact: Number(e.target.value) }))}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} — {IMPACT_LABELS[n]}</option>)}
                </select>
              </div>
              <p className="text-sm font-medium text-slate-700">Score: <strong>{form.inherentLikelihood * form.inherentImpact}/25</strong></p>
            </div>
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Residual Risk</p>
              <div>
                <label className="form-label">Likelihood (1–5)</label>
                <select className="form-input" value={form.residualLikelihood} onChange={(e) => setForm((f) => ({ ...f, residualLikelihood: Number(e.target.value) }))}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} — {LIKELIHOOD_LABELS[n]}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label">Impact (1–5)</label>
                <select className="form-input" value={form.residualImpact} onChange={(e) => setForm((f) => ({ ...f, residualImpact: Number(e.target.value) }))}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} — {IMPACT_LABELS[n]}</option>)}
                </select>
              </div>
              <p className="text-sm font-medium text-slate-700">Score: <strong>{form.residualLikelihood * form.residualImpact}/25</strong></p>
            </div>
          </div>
          <div>
            <label className="form-label">Controls Applied (comma-separated)</label>
            <input className="form-input" value={form.controlsApplied} onChange={(e) => setForm((f) => ({ ...f, controlsApplied: e.target.value }))} placeholder="EDR, MFA, WAF…" />
          </div>
          <div>
            <label className="form-label">Notes</label>
            <textarea className="form-input resize-none" rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={isPending} className="btn btn-primary text-sm gap-1.5">
              {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Save Assessment
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="btn btn-ghost text-sm">Cancel</button>
          </div>
        </form>
      )}

      {riskData ? (
        <div className="card p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400 mb-1">Assessment v{riskData.version} · {formatDate(riskData.reviewedAt)}</p>
              <div className="flex items-center gap-2">
                <span className={cn('text-sm font-bold px-3 py-1 rounded-lg', RISK_COLORS[riskData.residualRating] ?? 'bg-slate-100 text-slate-700')}>
                  Residual: {riskData.residualRating}
                </span>
                <span className="text-xs text-slate-400">Inherent: {riskData.inherentRating}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-8">
            <ScoreBox score={inherentScore ?? 0} label="Inherent Risk" />
            <div className="text-slate-300 text-2xl">→</div>
            <ScoreBox score={residualScore ?? 0} label="Residual Risk" />
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-slate-400 mb-1">Inherent</p>
              <p>Likelihood: <strong>{LIKELIHOOD_LABELS[riskData.inherentLikelihood]}</strong></p>
              <p>Impact: <strong>{IMPACT_LABELS[riskData.inherentImpact]}</strong></p>
            </div>
            <div>
              <p className="text-xs text-slate-400 mb-1">Residual</p>
              <p>Likelihood: <strong>{LIKELIHOOD_LABELS[riskData.residualLikelihood]}</strong></p>
              <p>Impact: <strong>{IMPACT_LABELS[riskData.residualImpact]}</strong></p>
            </div>
          </div>
          {riskData.controlsApplied?.length > 0 && (
            <div>
              <p className="text-xs text-slate-400 mb-1">Controls Applied</p>
              <div className="flex flex-wrap gap-1.5">
                {riskData.controlsApplied.map((c) => (
                  <span key={c} className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5">{c}</span>
                ))}
              </div>
            </div>
          )}
          {riskData.notes && (
            <div>
              <p className="text-xs text-slate-400 mb-1">Notes</p>
              <p className="text-sm text-slate-600">{riskData.notes}</p>
            </div>
          )}
        </div>
      ) : (
        !showForm && <EmptyState message="No risk assessment on file. Add one to track inherent and residual risk." />
      )}
    </div>
  );
}

// ── Contracts Tab ─────────────────────────────────────────────

function ContractsTab({ vendorId }: { vendorId: string }) {
  const { data: contracts = [] } = useVendorContracts(vendorId);

  return (
    <div className="space-y-4">
      <SectionHeader title="Contracts" />
      {(contracts as any[]).length === 0 ? (
        <EmptyState message="No contracts on file." />
      ) : (
        <div className="card overflow-hidden">
          <table className="data-table">
            <thead>
              <tr>
                <th>Title / Number</th>
                <th>Type</th>
                <th>Start</th>
                <th>End</th>
                <th>Value</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(contracts as any[]).map((c: any) => {
                const endDate = c.endDate ?? c.end_date;
                const daysLeft = endDate ? Math.floor((new Date(endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null;
                return (
                  <tr key={c.id}>
                    <td>
                      <p className="text-sm font-medium text-slate-800">{c.title ?? c.contract_name ?? 'Untitled'}</p>
                      {(c.contractNumber ?? c.contract_number) && (
                        <p className="text-xs text-slate-400">{c.contractNumber ?? c.contract_number}</p>
                      )}
                    </td>
                    <td><span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5">{c.contractType ?? c.contract_type ?? c.type}</span></td>
                    <td className="text-sm text-slate-600">{formatDate(c.startDate ?? c.start_date)}</td>
                    <td>
                      <p className="text-sm text-slate-600">{formatDate(endDate)}</p>
                      {daysLeft !== null && daysLeft <= 60 && daysLeft >= 0 && (
                        <p className="text-xs text-amber-600 flex items-center gap-0.5">
                          <AlertTriangle className="w-3 h-3" /> {daysLeft}d left
                        </p>
                      )}
                    </td>
                    <td className="text-sm text-slate-600">
                      {c.value ? `${(c.currency ?? c.currency ?? 'INR')} ${Number(c.value).toLocaleString()}` : '—'}
                    </td>
                    <td>
                      <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded',
                        c.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' :
                        c.status === 'EXPIRED' ? 'bg-red-50 text-red-700' :
                        'bg-slate-100 text-slate-600'
                      )}>
                        {c.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Certificates Tab ──────────────────────────────────────────

function CertificatesTab({ vendorId }: { vendorId: string }) {
  const { data: certs = [] } = useVendorCertificates(vendorId);
  const { mutate: createCert, isPending } = useCreateVendorCertificate();
  const { mutate: deleteCert } = useDeleteVendorCertificate();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    certificateType: 'ISO_27001', issuer: '', certificateNumber: '',
    issuedDate: '', expiryDate: '', notes: '',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createCert(
      { vendorId, ...form } as any,
      { onSuccess: () => { setShowForm(false); setForm({ certificateType: 'ISO_27001', issuer: '', certificateNumber: '', issuedDate: '', expiryDate: '', notes: '' }); } },
    );
  };

  const CERT_TYPES = ['ISO_27001', 'ISO_27701', 'ISO_22301', 'SOC2_TYPE1', 'SOC2_TYPE2', 'PCI_DSS_AOC', 'CYBER_INSURANCE', 'BUSINESS_LICENSE', 'GDPR_DPA', 'OTHER'];

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Certificates"
        action={
          <button onClick={() => setShowForm(!showForm)} className="btn btn-primary text-xs gap-1.5 h-7">
            <Plus className="w-3 h-3" /> Add Certificate
          </button>
        }
      />

      {showForm && (
        <form onSubmit={handleSubmit} className="card p-5 space-y-4 border-2 border-emerald-100">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="form-label">Certificate Type *</label>
              <select className="form-input" value={form.certificateType} onChange={(e) => setForm((f) => ({ ...f, certificateType: e.target.value }))}>
                {CERT_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Issuer</label>
              <input className="form-input" value={form.issuer} onChange={(e) => setForm((f) => ({ ...f, issuer: e.target.value }))} placeholder="BSI Group" />
            </div>
            <div>
              <label className="form-label">Certificate Number</label>
              <input className="form-input" value={form.certificateNumber} onChange={(e) => setForm((f) => ({ ...f, certificateNumber: e.target.value }))} />
            </div>
            <div></div>
            <div>
              <label className="form-label">Issued Date *</label>
              <input className="form-input" type="date" value={form.issuedDate} onChange={(e) => setForm((f) => ({ ...f, issuedDate: e.target.value }))} required />
            </div>
            <div>
              <label className="form-label">Expiry Date *</label>
              <input className="form-input" type="date" value={form.expiryDate} onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))} required />
            </div>
            <div className="col-span-2">
              <label className="form-label">Notes</label>
              <textarea className="form-input resize-none" rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={isPending} className="btn btn-primary text-sm">
              {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Save Certificate
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="btn btn-ghost text-sm">Cancel</button>
          </div>
        </form>
      )}

      {(certs as VendorCertificate[]).length === 0 ? (
        !showForm && <EmptyState message="No certificates on file." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {(certs as VendorCertificate[]).map((cert) => {
            const cfg = CERT_STATUS_CONFIG[cert.status] ?? { color: 'text-slate-500', icon: Clock };
            const StatusIcon = cfg.icon;
            const daysLeft = Math.floor((new Date(cert.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
            return (
              <div key={cert.id} className="card p-4 space-y-2">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-indigo-500 flex-shrink-0" />
                    <p className="text-sm font-semibold text-slate-800">{cert.certificateType.replace(/_/g, ' ')}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <StatusIcon className={cn('w-3.5 h-3.5', cfg.color)} />
                    <span className={cn('text-[10px] font-semibold', cfg.color)}>{cert.status.replace(/_/g, ' ')}</span>
                  </div>
                </div>
                {cert.issuer && <p className="text-xs text-slate-500">{cert.issuer}</p>}
                <div className="grid grid-cols-2 gap-1 text-xs text-slate-500">
                  <span>Issued: {formatDate(cert.issuedDate)}</span>
                  <span>Expires: {formatDate(cert.expiryDate)}</span>
                </div>
                {daysLeft >= 0 && daysLeft <= 90 && (
                  <p className={cn('text-xs font-medium', daysLeft <= 30 ? 'text-red-600' : 'text-amber-600')}>
                    {daysLeft} day{daysLeft !== 1 ? 's' : ''} remaining
                  </p>
                )}
                <button
                  onClick={() => deleteCert({ vendorId, certId: cert.id })}
                  className="text-xs text-slate-400 hover:text-red-500 flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Remove
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Compliance Tab ────────────────────────────────────────────

function ComplianceTab({ vendorId }: { vendorId: string }) {
  const { data: mappings = [] } = useVendorCompliance(vendorId);
  const { mutate: upsert } = useUpsertVendorCompliance();
  const [editing, setEditing] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ coverageStatus: 'NONE', notes: '', evidenceUrl: '' });

  const mappingMap = Object.fromEntries((mappings as VendorComplianceMapping[]).map((m) => [m.framework, m]));

  const handleSave = (framework: string) => {
    upsert({ vendorId, framework, ...editForm } as any, { onSuccess: () => setEditing(null) });
  };

  return (
    <div className="space-y-4">
      <SectionHeader title="Compliance Framework Mapping" />
      <p className="text-sm text-slate-500">Track which compliance frameworks this vendor satisfies. Click a cell to update.</p>

      <div className="card overflow-hidden">
        <table className="data-table">
          <thead>
            <tr>
              <th>Framework</th>
              <th>Coverage</th>
              <th>Notes</th>
              <th>Evidence</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {ALL_FRAMEWORKS.map((fw) => {
              const m = mappingMap[fw];
              const coverage = m?.coverageStatus ?? 'NONE';
              return (
                <tr key={fw}>
                  <td className="font-medium text-sm text-slate-700">{fw.replace(/_/g, ' ')}</td>
                  <td>
                    <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded', COVERAGE_COLORS[coverage])}>
                      {coverage.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="text-xs text-slate-500">{m?.notes ?? '—'}</td>
                  <td>
                    {m?.evidenceUrl ? (
                      <a href={m.evidenceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline">View</a>
                    ) : '—'}
                  </td>
                  <td>
                    <button
                      onClick={() => { setEditing(fw); setEditForm({ coverageStatus: coverage, notes: m?.notes ?? '', evidenceUrl: m?.evidenceUrl ?? '' }); }}
                      className="text-xs text-indigo-600 hover:text-indigo-800"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-800">{editing.replace(/_/g, ' ')}</h3>
              <button onClick={() => setEditing(null)} className="p-1 text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div>
                <label className="form-label">Coverage Status</label>
                <select className="form-input" value={editForm.coverageStatus} onChange={(e) => setEditForm((f) => ({ ...f, coverageStatus: e.target.value }))}>
                  <option value="FULL">Full</option>
                  <option value="PARTIAL">Partial</option>
                  <option value="NONE">None</option>
                  <option value="NOT_APPLICABLE">Not Applicable</option>
                </select>
              </div>
              <div>
                <label className="form-label">Notes</label>
                <textarea className="form-input resize-none" rows={2} value={editForm.notes} onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))} />
              </div>
              <div>
                <label className="form-label">Evidence URL</label>
                <input className="form-input" value={editForm.evidenceUrl} onChange={(e) => setEditForm((f) => ({ ...f, evidenceUrl: e.target.value }))} />
              </div>
              <div className="flex gap-2">
                <button onClick={() => handleSave(editing)} className="btn btn-primary text-sm flex-1">Save</button>
                <button onClick={() => setEditing(null)} className="btn btn-ghost text-sm">Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Assessments Tab ───────────────────────────────────────────

function AssessmentsTab({ vendorId }: { vendorId: string }) {
  const { data: qPage } = useVendorQuestionnaires(vendorId);
  const questionnaires = (qPage as any) ?? [];
  const items: any[] = Array.isArray(questionnaires) ? questionnaires : (questionnaires.data ?? []);

  const STATUS_COLORS: Record<string, string> = {
    DRAFT: 'bg-slate-100 text-slate-600',
    SENT: 'bg-blue-50 text-blue-700',
    IN_PROGRESS: 'bg-indigo-50 text-indigo-700',
    COMPLETED: 'bg-emerald-50 text-emerald-700',
    EXPIRED: 'bg-red-50 text-red-700',
  };

  return (
    <div className="space-y-4">
      <SectionHeader title="Due Diligence Questionnaires" />
      {items.length === 0 ? (
        <EmptyState message="No questionnaires sent yet." />
      ) : (
        <div className="card overflow-hidden">
          <table className="data-table">
            <thead><tr><th>Title</th><th>Type</th><th>Due Date</th><th>Progress</th><th>Status</th></tr></thead>
            <tbody>
              {items.map((q: any) => {
                const status = q.status ?? 'DRAFT';
                return (
                  <tr key={q.id}>
                    <td className="text-sm font-medium text-slate-700">{q.templateName ?? q.template_name ?? q.title ?? 'Questionnaire'}</td>
                    <td><span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5">{q.assessmentType ?? q.assessment_type ?? 'General'}</span></td>
                    <td className="text-sm text-slate-500">{q.dueDate ?? q.due_date ? formatDate(q.dueDate ?? q.due_date) : '—'}</td>
                    <td>
                      {q.answeredQuestions != null ? (
                        <span className="text-xs text-slate-500">{q.answeredQuestions}/{q.totalQuestions}</span>
                      ) : '—'}
                    </td>
                    <td>
                      <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded', STATUS_COLORS[status] ?? 'bg-slate-100 text-slate-600')}>
                        {status.replace(/_/g, ' ')}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Timeline Tab ──────────────────────────────────────────────

function TimelineTab({ vendorId }: { vendorId: string }) {
  const { data: events = [] } = useVendorTimeline(vendorId);

  return (
    <div className="space-y-4">
      <SectionHeader title="Lifecycle Timeline" />
      {(events as any[]).length === 0 ? (
        <EmptyState message="No lifecycle events recorded yet." />
      ) : (
        <div className="relative">
          <div className="absolute left-4 top-0 bottom-0 w-px bg-slate-200" />
          <div className="space-y-4 pl-10">
            {(events as any[]).map((e: any) => {
              const from = e.fromStatus ?? e.from_status;
              const to = e.toStatus ?? e.to_status;
              return (
                <div key={e.id} className="relative">
                  <div className="absolute -left-6 w-3 h-3 rounded-full bg-indigo-400 border-2 border-white top-1.5" />
                  <div className="card p-3">
                    <div className="flex items-center gap-2 text-sm">
                      {from && <span className="text-slate-400 text-xs">{LIFECYCLE_LABELS[from] ?? from}</span>}
                      {from && <span className="text-slate-300">→</span>}
                      <span className="font-medium text-slate-700">{LIFECYCLE_LABELS[to] ?? to}</span>
                      <span className="text-xs text-slate-400 ml-auto">{formatDate(e.occurredAt ?? e.occurred_at)}</span>
                    </div>
                    {e.notes && <p className="text-xs text-slate-500 mt-1">{e.notes}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────

const TABS = [
  { id: 'overview', label: 'Overview', icon: Building2 },
  { id: 'risk', label: 'Risk', icon: Shield },
  { id: 'contracts', label: 'Contracts', icon: FileText },
  { id: 'certificates', label: 'Certificates', icon: Award },
  { id: 'compliance', label: 'Compliance', icon: ShieldCheck },
  { id: 'assessments', label: 'Assessments', icon: Layers },
  { id: 'timeline', label: 'Timeline', icon: Activity },
];

export default function VendorDetailPage() {
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState('overview');
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';

  const { data: vendor, isLoading } = useVendor(id);
  const { mutate: transition } = useVendorTransition();
  const [showTransition, setShowTransition] = useState(false);
  const [transitionStatus, setTransitionStatus] = useState('');
  const [transitionNotes, setTransitionNotes] = useState('');

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Vendors', href: '/vendors' },
      { label: (vendor as any)?.name ?? 'Vendor' },
    ]);
  }, [setBreadcrumbs, (vendor as any)?.name]);

  if (isLoading && !vendor) {
    return (
      <div className="page-section flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (!vendor) {
    return (
      <div className="max-w-[1000px] space-y-5">
        <Link href="/vendors" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700">
          <ArrowLeft className="w-4 h-4" /> Back to Vendors
        </Link>
        <div className="card p-12 text-center">
          <Building2 className="w-10 h-10 mx-auto mb-3 text-slate-300" />
          <p className="text-slate-600 font-medium">Vendor not found</p>
        </div>
      </div>
    );
  }

  const v = vendor as any;
  const lifecycleStatus = v.lifecycleStatus ?? v.lifecycle_status ?? v.status;
  const riskRating = v.overallRiskRating ?? v.overall_risk_rating;
  const categoryType = v.categoryType ?? v.category_type ?? v.category;

  const NEXT_TRANSITIONS: Record<string, string[]> = {
    PROSPECTIVE: ['REGISTRATION', 'ARCHIVED'],
    REGISTRATION: ['DUE_DILIGENCE', 'ARCHIVED'],
    DUE_DILIGENCE: ['RISK_ASSESSMENT'],
    RISK_ASSESSMENT: ['SECURITY_REVIEW', 'DUE_DILIGENCE'],
    SECURITY_REVIEW: ['COMPLIANCE_REVIEW', 'RISK_ASSESSMENT'],
    COMPLIANCE_REVIEW: ['PENDING_APPROVAL'],
    PENDING_APPROVAL: ['ACTIVE', 'RISK_ASSESSMENT'],
    ACTIVE: ['PERIODIC_REVIEW', 'OFFBOARDING'],
    PERIODIC_REVIEW: ['ACTIVE', 'RISK_ASSESSMENT'],
    OFFBOARDING: ['TERMINATED'],
  };

  const nextStatuses = NEXT_TRANSITIONS[lifecycleStatus] ?? [];

  return (
    <div className="max-w-[1100px] space-y-5">
      <Link href="/vendors" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back to Vendors
      </Link>

      {/* Header */}
      <div className="card p-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-cyan-50 flex items-center justify-center flex-shrink-0">
              <Building2 className="w-6 h-6 text-cyan-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded', LIFECYCLE_COLORS[lifecycleStatus] ?? 'bg-slate-100 text-slate-600')}>
                  {LIFECYCLE_LABELS[lifecycleStatus] ?? lifecycleStatus}
                </span>
                {riskRating && (
                  <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded', RISK_COLORS[riskRating] ?? 'bg-slate-100 text-slate-700')}>
                    {riskRating} Risk
                  </span>
                )}
                {categoryType && (
                  <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5">
                    {String(categoryType).replace(/_/g, ' ')}
                  </span>
                )}
              </div>
              <h1 className="heading-2">{v.name}</h1>
              {(v.legalName ?? v.legal_name) && (
                <p className="text-sm text-slate-400 mt-0.5">{v.legalName ?? v.legal_name}</p>
              )}
            </div>
          </div>

          {nextStatuses.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                value={transitionStatus}
                onChange={(e) => { setTransitionStatus(e.target.value); setShowTransition(!!e.target.value); }}
                className="form-input h-8 text-sm py-0 w-auto"
              >
                <option value="">Transition to…</option>
                {nextStatuses.map((s) => <option key={s} value={s}>{LIFECYCLE_LABELS[s] ?? s}</option>)}
              </select>
              {showTransition && (
                <button
                  onClick={() => {
                    transition({ vendorId: id, toStatus: transitionStatus, notes: transitionNotes || undefined });
                    setShowTransition(false);
                    setTransitionStatus('');
                    setTransitionNotes('');
                  }}
                  className="btn btn-primary text-sm h-8"
                >
                  Apply
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs.Root value={activeTab} onValueChange={setActiveTab}>
        <Tabs.List className="flex border-b border-slate-200 overflow-x-auto scrollbar-hide">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <Tabs.Trigger
                key={tab.id}
                value={tab.id}
                className={cn(
                  'flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                  activeTab === tab.id
                    ? 'border-indigo-600 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-200',
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>

        <div className="pt-5">
          <Tabs.Content value="overview">
            <OverviewTab vendor={v} vendorId={id} />
          </Tabs.Content>
          <Tabs.Content value="risk">
            <RiskTab vendorId={id} />
          </Tabs.Content>
          <Tabs.Content value="contracts">
            <ContractsTab vendorId={id} />
          </Tabs.Content>
          <Tabs.Content value="certificates">
            <CertificatesTab vendorId={id} />
          </Tabs.Content>
          <Tabs.Content value="compliance">
            <ComplianceTab vendorId={id} />
          </Tabs.Content>
          <Tabs.Content value="assessments">
            <AssessmentsTab vendorId={id} />
          </Tabs.Content>
          <Tabs.Content value="timeline">
            <TimelineTab vendorId={id} />
          </Tabs.Content>
        </div>
      </Tabs.Root>
    </div>
  );
}
