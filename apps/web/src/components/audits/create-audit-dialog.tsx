'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2 } from 'lucide-react';
import { useCreateAudit } from '@/hooks/api/use-audits';
import { toast } from '@/components/ui/use-toast';

const AUDIT_TYPES = [
  { value: 'INTERNAL',        label: 'Internal' },
  { value: 'EXTERNAL',        label: 'External' },
  { value: 'REGULATORY',      label: 'Regulatory' },
  { value: 'THIRD_PARTY',     label: 'Third Party' },
  { value: 'SELF_ASSESSMENT', label: 'Self Assessment' },
];

const AUDIT_STATUSES = [
  { value: 'PLANNED',     label: 'Planned' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'FIELDWORK',   label: 'Fieldwork' },
  { value: 'REVIEW',      label: 'Review' },
  { value: 'COMPLETED',   label: 'Completed' },
  { value: 'CANCELLED',   label: 'Cancelled' },
];

function formatError(err: unknown): string {
  const msg = (err as any)?.message;
  if (Array.isArray(msg)) return msg.join('. ');
  return String(msg ?? 'Unknown error');
}

interface Props {
  onClose: () => void;
  onCreated?: (audit: any) => void;
}

interface FormData {
  title: string;
  description: string;
  auditType: string;
  status: string;
  startDate: string;
  endDate: string;
  leadAuditorId: string;
}

const EMPTY: FormData = {
  title: '',
  description: '',
  auditType: 'INTERNAL',
  status: 'PLANNED',
  startDate: '',
  endDate: '',
  leadAuditorId: '',
};

const STEPS = ['Basic Info', 'Review'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isValidUuid = (v: string) => !v || UUID_RE.test(v.trim());

export default function CreateAuditDialog({ onClose, onCreated }: Props) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof FormData, string>>>({});
  const { mutateAsync, isPending } = useCreateAudit();

  function set<K extends keyof FormData>(key: K, value: string) {
    setForm(f => ({ ...f, [key]: value }));
    setErrors(e => ({ ...e, [key]: undefined }));
  }

  function validateStep(s: number): boolean {
    const e: typeof errors = {};
    if (s === 0) {
      if (!form.title.trim()) e.title = 'Required';
      if (!form.auditType)    e.auditType = 'Required';
      if (form.leadAuditorId && !isValidUuid(form.leadAuditorId))
        e.leadAuditorId = 'Invalid UUID';
      if (form.endDate && form.startDate && form.endDate < form.startDate)
        e.endDate = 'End date must be after start date';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleNext() { if (validateStep(step)) setStep(s => s + 1); }

  async function handleSubmit() {
    if (!validateStep(0)) { setStep(0); return; }

    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      auditType: form.auditType,
      status: form.status,
    };
    if (form.description)    payload.description    = form.description.trim();
    if (form.startDate)      payload.startDate      = form.startDate;
    if (form.endDate)        payload.endDate        = form.endDate;
    if (form.leadAuditorId.trim()) payload.leadAuditorId = form.leadAuditorId.trim();

    try {
      const audit = await mutateAsync(payload as any);
      toast({ title: 'Audit created', description: `"${audit.title}" has been created.` });
      onCreated?.(audit);
      onClose();
    } catch (err) {
      toast({ title: 'Failed to create audit', description: formatError(err), variant: 'destructive' });
    }
  }

  const modal = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col overflow-hidden"
           style={{ height: 'min(88vh, 560px)' }}>

        {/* Header */}
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">New Audit</h2>
            <p className="text-xs text-slate-400 mt-0.5">Step {step + 1} of {STEPS.length} — {STEPS[step]}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step bar */}
        <div className="flex-shrink-0 flex gap-1.5 px-6 pb-4">
          {STEPS.map((s, i) => (
            <div key={s} className={`h-1 flex-1 rounded-full transition-colors ${i <= step ? 'bg-indigo-500' : 'bg-slate-200'}`} />
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-4 space-y-3">

          {step === 0 && (<>
            <div>
              <label className="form-label">Title <span className="text-red-500">*</span></label>
              <input
                className={`form-input ${errors.title ? 'border-red-400' : ''}`}
                placeholder="e.g. Q1 2026 SOC 2 Audit"
                value={form.title}
                onChange={e => set('title', e.target.value)}
                maxLength={500}
              />
              {errors.title && <p className="text-xs text-red-500 mt-1">{errors.title}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="form-label">Audit Type <span className="text-red-500">*</span></label>
                <select
                  className={`form-input ${errors.auditType ? 'border-red-400' : ''}`}
                  value={form.auditType}
                  onChange={e => set('auditType', e.target.value)}
                >
                  {AUDIT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label">Status</label>
                <select
                  className="form-input"
                  value={form.status}
                  onChange={e => set('status', e.target.value)}
                >
                  {AUDIT_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="form-label">Start Date</label>
                <input
                  type="date"
                  className="form-input"
                  value={form.startDate}
                  onChange={e => set('startDate', e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">End Date</label>
                <input
                  type="date"
                  className={`form-input ${errors.endDate ? 'border-red-400' : ''}`}
                  value={form.endDate}
                  onChange={e => set('endDate', e.target.value)}
                />
                {errors.endDate && <p className="text-xs text-red-500 mt-1">{errors.endDate}</p>}
              </div>
            </div>

            <div>
              <label className="form-label">Lead Auditor ID <span className="text-slate-400 font-normal text-xs">(UUID, optional)</span></label>
              <input
                className={`form-input font-mono text-xs ${errors.leadAuditorId ? 'border-red-400' : ''}`}
                placeholder="xxxxxxxx-xxxx-4xxx-…"
                value={form.leadAuditorId}
                onChange={e => set('leadAuditorId', e.target.value)}
              />
              {errors.leadAuditorId && <p className="text-xs text-red-500 mt-1">{errors.leadAuditorId}</p>}
            </div>

            <div>
              <label className="form-label">Description</label>
              <textarea
                rows={3}
                className="form-input resize-none"
                placeholder="Scope and objectives of this audit…"
                value={form.description}
                onChange={e => set('description', e.target.value)}
                maxLength={2000}
              />
            </div>
          </>)}

          {step === 1 && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-slate-700">Review before creating</p>
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
                {[
                  { label: 'Title',       value: form.title },
                  { label: 'Type',        value: AUDIT_TYPES.find(t => t.value === form.auditType)?.label },
                  { label: 'Status',      value: AUDIT_STATUSES.find(s => s.value === form.status)?.label },
                  { label: 'Start Date',  value: form.startDate  || '—' },
                  { label: 'End Date',    value: form.endDate    || '—' },
                  { label: 'Description', value: form.description ? form.description.slice(0, 120) + (form.description.length > 120 ? '…' : '') : '—' },
                ].map(({ label, value }) => (
                  <div key={label} className="flex gap-3 px-4 py-2">
                    <span className="w-28 text-slate-400 flex-shrink-0">{label}</span>
                    <span className="text-slate-800">{value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-3 bg-slate-50">
          <button
            onClick={() => setStep(s => s - 1)}
            disabled={step === 0}
            className="btn btn-ghost text-sm disabled:opacity-40"
          >
            Back
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="btn btn-ghost text-sm">Cancel</button>
            {step < STEPS.length - 1
              ? <button onClick={handleNext} className="btn btn-primary text-sm">Next</button>
              : <button onClick={handleSubmit} disabled={isPending} className="btn btn-primary text-sm gap-2">
                  {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                  Create Audit
                </button>
            }
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
