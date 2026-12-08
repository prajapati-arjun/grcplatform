'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2 } from 'lucide-react';
import { useCreateException, type CreateExceptionInput } from '@/hooks/api/use-exceptions';
import { toast } from '@/components/ui/use-toast';

const EXCEPTION_TYPES = [
  { value: 'POLICY',           label: 'Policy Exception' },
  { value: 'CONTROL',          label: 'Control Exception' },
  { value: 'REGULATORY',       label: 'Regulatory Exception' },
  { value: 'TECHNICAL',        label: 'Technical Exception' },
  { value: 'COMPLIANCE',       label: 'Compliance Exception' },
  { value: 'RISK_ACCEPTANCE',  label: 'Risk Acceptance' },
  { value: 'AUDIT_FINDING',    label: 'Audit Finding' },
  { value: 'VENDOR',           label: 'Vendor Exception' },
  { value: 'TEMPORARY_WAIVER', label: 'Temporary Waiver' },
  { value: 'SECURITY',         label: 'Security Exception' },
  { value: 'OPERATIONAL',      label: 'Operational Exception' },
  { value: 'CUSTOM',           label: 'Custom Exception' },
];

const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const PRIORITIES  = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isValidUuid = (v: string) => !v || UUID_RE.test(v.trim());
const todayIso = () => new Date().toISOString().split('T')[0];

function formatError(err: unknown): string {
  const msg = (err as any)?.message;
  if (Array.isArray(msg)) return msg.join('. ');
  return String(msg ?? 'Unknown error');
}

interface Props {
  onClose: () => void;
  onCreated?: (exception: any) => void;
}

interface FormData {
  title: string;
  description: string;
  exceptionType: string;
  category: string;
  justification: string;
  compensatingControls: string;
  riskImpact: string;
  riskLevel: string;
  priority: string;
  expiresAt: string;
  department: string;
  businessUnit: string;
  controlId: string;
  requirementId: string;
  riskId: string;
  policyId: string;
  vendorId: string;
  assetId: string;
  tags: string;
}

const EMPTY: FormData = {
  title: '', description: '', exceptionType: 'POLICY', category: '',
  justification: '', compensatingControls: '', riskImpact: '',
  riskLevel: '', priority: '', expiresAt: '',
  department: '', businessUnit: '',
  controlId: '', requirementId: '', riskId: '', policyId: '', vendorId: '', assetId: '',
  tags: '',
};

const STEPS = ['Basic Info', 'Justification', 'Mappings', 'Review'];

export default function CreateExceptionDialog({ onClose, onCreated }: Props) {
  const [step, setStep]   = useState(0);
  const [form, setForm]   = useState<FormData>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof FormData, string>>>({});
  const { mutateAsync, isPending } = useCreateException();

  function set<K extends keyof FormData>(key: K, value: string) {
    setForm(f => ({ ...f, [key]: value }));
    setErrors(e => ({ ...e, [key]: undefined }));
  }

  function validateStep(s: number): boolean {
    const e: typeof errors = {};
    if (s === 0) {
      if (!form.title.trim())        e.title        = 'Required';
      if (!form.exceptionType)       e.exceptionType = 'Required';
      if (!form.expiresAt)           e.expiresAt    = 'Required';
      else if (form.expiresAt <= todayIso()) e.expiresAt = 'Must be a future date';
    }
    if (s === 1) {
      if (form.justification.trim().length < 10)
        e.justification = 'At least 10 characters required';
    }
    if (s === 2) {
      for (const k of ['controlId','requirementId','riskId','policyId','vendorId','assetId'] as (keyof FormData)[]) {
        if (!isValidUuid(form[k])) e[k] = 'Invalid UUID';
      }
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleNext() { if (validateStep(step)) setStep(s => s + 1); }

  async function handleSubmit() {
    const e0: typeof errors = {};
    if (!form.title.trim())        e0.title        = 'Required';
    if (!form.expiresAt)           e0.expiresAt    = 'Required';
    else if (form.expiresAt <= todayIso()) e0.expiresAt = 'Must be a future date';
    const e1 = form.justification.trim().length < 10
      ? { justification: 'At least 10 characters required' } : {};

    if (Object.keys(e0).length || Object.keys(e1).length) {
      setErrors({ ...e0, ...e1 });
      setStep(Object.keys(e0).length ? 0 : 1);
      return;
    }

    const payload: CreateExceptionInput = {
      title: form.title.trim(),
      justification: form.justification.trim(),
      exceptionType: form.exceptionType,
      expiresAt: form.expiresAt,
    };
    if (form.description)          payload.description          = form.description.trim();
    if (form.category)             payload.category             = form.category.trim();
    if (form.compensatingControls) payload.compensatingControls = form.compensatingControls.trim();
    if (form.riskImpact)           payload.riskImpact           = form.riskImpact.trim();
    if (form.riskLevel)            payload.riskLevel            = form.riskLevel;
    if (form.priority)             payload.priority             = form.priority;
    if (form.department)           payload.department           = form.department.trim();
    if (form.businessUnit)         payload.businessUnit         = form.businessUnit.trim();
    if (form.controlId.trim())     payload.controlId            = form.controlId.trim();
    if (form.requirementId.trim()) payload.requirementId        = form.requirementId.trim();
    if (form.riskId.trim())        payload.riskId               = form.riskId.trim();
    if (form.policyId.trim())      payload.policyId             = form.policyId.trim();
    if (form.vendorId.trim())      payload.vendorId             = form.vendorId.trim();
    if (form.assetId.trim())       payload.assetId              = form.assetId.trim();
    if (form.tags) payload.tags = form.tags.split(',').map(t => t.trim()).filter(Boolean);

    try {
      const exc = await mutateAsync(payload);
      toast({ title: 'Exception created', description: `"${exc.title}" saved as draft.` });
      onCreated?.(exc);
      onClose();
    } catch (err) {
      toast({ title: 'Failed to create exception', description: formatError(err), variant: 'destructive' });
    }
  }

  const modal = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col overflow-hidden"
           style={{ height: 'min(88vh, 660px)' }}>

        {/* Header */}
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">New Exception Request</h2>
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

        {/* Body — scrollable within fixed modal */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-4 space-y-3">

          {/* Step 0 */}
          {step === 0 && (<>
            <div>
              <label className="form-label">Title <span className="text-red-500">*</span></label>
              <input className={`form-input ${errors.title ? 'border-red-400' : ''}`}
                placeholder="Brief description of the exception"
                value={form.title} onChange={e => set('title', e.target.value)} maxLength={500} />
              {errors.title && <p className="text-xs text-red-500 mt-1">{errors.title}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="form-label">Exception Type <span className="text-red-500">*</span></label>
                <select className={`form-input ${errors.exceptionType ? 'border-red-400' : ''}`}
                  value={form.exceptionType} onChange={e => set('exceptionType', e.target.value)}>
                  {EXCEPTION_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label">Category</label>
                <input className="form-input" placeholder="e.g. Authentication"
                  value={form.category} onChange={e => set('category', e.target.value)} maxLength={100} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="form-label">Risk Level</label>
                <select className="form-input" value={form.riskLevel} onChange={e => set('riskLevel', e.target.value)}>
                  <option value="">Select…</option>
                  {RISK_LEVELS.map(r => <option key={r} value={r}>{r[0] + r.slice(1).toLowerCase()}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label">Priority</label>
                <select className="form-input" value={form.priority} onChange={e => set('priority', e.target.value)}>
                  <option value="">Select…</option>
                  {PRIORITIES.map(p => <option key={p} value={p}>{p[0] + p.slice(1).toLowerCase()}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label">Expiry Date <span className="text-red-500">*</span></label>
                <input type="date" min={todayIso()}
                  className={`form-input ${errors.expiresAt ? 'border-red-400' : ''}`}
                  value={form.expiresAt} onChange={e => set('expiresAt', e.target.value)} />
                {errors.expiresAt && <p className="text-xs text-red-500 mt-1">{errors.expiresAt}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="form-label">Department</label>
                <input className="form-input" placeholder="e.g. Engineering"
                  value={form.department} onChange={e => set('department', e.target.value)} maxLength={100} />
              </div>
              <div>
                <label className="form-label">Business Unit</label>
                <input className="form-input" placeholder="e.g. Platform"
                  value={form.businessUnit} onChange={e => set('businessUnit', e.target.value)} maxLength={100} />
              </div>
            </div>
          </>)}

          {/* Step 1 */}
          {step === 1 && (<>
            <div>
              <label className="form-label">Business Justification <span className="text-red-500">*</span></label>
              <textarea rows={4} className={`form-input resize-none ${errors.justification ? 'border-red-400' : ''}`}
                placeholder="Why is compliance not feasible? What is the business impact?"
                value={form.justification} onChange={e => set('justification', e.target.value)} maxLength={5000} />
              {errors.justification && <p className="text-xs text-red-500 mt-1">{errors.justification}</p>}
              <p className="text-xs text-slate-400 mt-1">{form.justification.length}/5000 (min 10)</p>
            </div>
            <div>
              <label className="form-label">Compensating Controls</label>
              <textarea rows={3} className="form-input resize-none"
                placeholder="Controls in place while this exception is active…"
                value={form.compensatingControls} onChange={e => set('compensatingControls', e.target.value)} maxLength={2000} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="form-label">Residual Risk</label>
                <textarea rows={2} className="form-input resize-none"
                  placeholder="Risk remaining after controls…"
                  value={form.riskImpact} onChange={e => set('riskImpact', e.target.value)} maxLength={2000} />
              </div>
              <div>
                <label className="form-label">Tags <span className="text-slate-400 font-normal text-xs">(comma-separated)</span></label>
                <input className="form-input" placeholder="legacy, auth, temp"
                  value={form.tags} onChange={e => set('tags', e.target.value)} />
              </div>
            </div>
          </>)}

          {/* Step 2 */}
          {step === 2 && (<>
            <p className="text-sm text-slate-500">Link to related GRC records — all optional, paste the record UUID.</p>
            <div className="grid grid-cols-2 gap-3">
              {([
                { key: 'controlId',     label: 'Control ID' },
                { key: 'requirementId', label: 'Requirement ID' },
                { key: 'riskId',        label: 'Risk ID' },
                { key: 'policyId',      label: 'Policy ID' },
                { key: 'vendorId',      label: 'Vendor ID' },
                { key: 'assetId',       label: 'Asset ID' },
              ] as { key: keyof FormData; label: string }[]).map(({ key, label }) => (
                <div key={key}>
                  <label className="form-label">{label}</label>
                  <input className={`form-input font-mono text-xs ${errors[key] ? 'border-red-400' : ''}`}
                    placeholder="xxxxxxxx-xxxx-4xxx-…"
                    value={form[key]} onChange={e => set(key, e.target.value)} />
                  {errors[key] && <p className="text-xs text-red-500 mt-1">{errors[key]}</p>}
                </div>
              ))}
            </div>
          </>)}

          {/* Step 3 — Review */}
          {step === 3 && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-slate-700">Review before creating</p>
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
                {[
                  { label: 'Title',         value: form.title },
                  { label: 'Type',          value: EXCEPTION_TYPES.find(t => t.value === form.exceptionType)?.label },
                  { label: 'Category',      value: form.category      || '—' },
                  { label: 'Risk Level',    value: form.riskLevel     || '—' },
                  { label: 'Priority',      value: form.priority      || '—' },
                  { label: 'Expiry',        value: form.expiresAt     || '—' },
                  { label: 'Department',    value: form.department    || '—' },
                  { label: 'Business Unit', value: form.businessUnit  || '—' },
                  { label: 'Tags',          value: form.tags          || '—' },
                  { label: 'Justification', value: form.justification.slice(0, 160) + (form.justification.length > 160 ? '…' : '') },
                ].map(({ label, value }) => (
                  <div key={label} className="flex gap-3 px-4 py-2">
                    <span className="w-32 text-slate-400 flex-shrink-0">{label}</span>
                    <span className="text-slate-800">{value}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-400">Will be saved as <strong>Draft</strong> — submit for approval afterwards.</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-3 bg-slate-50">
          <button onClick={() => setStep(s => s - 1)} disabled={step === 0}
            className="btn btn-ghost text-sm disabled:opacity-40">Back</button>
          <div className="flex gap-2">
            <button onClick={onClose} className="btn btn-ghost text-sm">Cancel</button>
            {step < STEPS.length - 1
              ? <button onClick={handleNext} className="btn btn-primary text-sm">Next</button>
              : <button onClick={handleSubmit} disabled={isPending} className="btn btn-primary text-sm gap-2">
                  {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                  Create Exception
                </button>
            }
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
