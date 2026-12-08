'use client';

import { useState, useCallback, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { useUpdateRisk } from '@/hooks/api';
import { toast } from '@/components/ui/use-toast';
import type { Risk } from '@/types/api';

type ApiCategory =
  | 'STRATEGIC'
  | 'OPERATIONAL'
  | 'FINANCIAL'
  | 'COMPLIANCE'
  | 'TECHNOLOGY'
  | 'CYBERSECURITY'
  | 'REPUTATIONAL'
  | 'LEGAL'
  | 'THIRD_PARTY'
  | 'IT'
  | 'PROJECT'
  | 'ENVIRONMENTAL';

type ApiStatus =
  | 'DRAFT'
  | 'IDENTIFIED'
  | 'UNDER_ASSESSMENT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'OPEN'
  | 'UNDER_TREATMENT'
  | 'ACCEPTED'
  | 'MITIGATED'
  | 'TRANSFERRED'
  | 'CLOSED'
  | 'ARCHIVED';

type ApiPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
type ApiTreatment = 'MITIGATE' | 'ACCEPT' | 'TRANSFER' | 'AVOID';

interface FormState {
  title: string;
  description: string;
  riskStatement: string;
  businessImpact: string;
  category: ApiCategory;
  subcategory: string;
  department: string;
  status: ApiStatus;
  priority: ApiPriority;
  tags: string;
  treatmentStrategy: ApiTreatment | '';
  inherentLikelihood: number;
  inherentImpact: number;
  residualLikelihood: number;
  residualImpact: number;
  targetLikelihood: number | '';
  targetImpact: number | '';
  reviewDate: string;
}

interface EditRiskDialogProps {
  risk: Risk | null;
  open: boolean;
  onClose: () => void;
}

const inputCls =
  'w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';
const selectCls =
  'w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';

function riskToForm(risk: Risk): FormState {
  return {
    title: risk.title ?? '',
    description: (risk as any).description ?? '',
    riskStatement: (risk as any).riskStatement ?? (risk as any).risk_statement ?? '',
    businessImpact: (risk as any).businessImpact ?? (risk as any).business_impact ?? '',
    category: ((risk as any).category?.toUpperCase() ?? 'OPERATIONAL') as ApiCategory,
    subcategory: (risk as any).subcategory ?? '',
    department: (risk as any).department ?? '',
    status: ((risk as any).status?.toUpperCase() ?? 'OPEN') as ApiStatus,
    priority: ((risk as any).priority?.toUpperCase() ?? 'MEDIUM') as ApiPriority,
    tags: Array.isArray((risk as any).tags) ? (risk as any).tags.join(', ') : '',
    treatmentStrategy: ((risk as any).treatmentStrategy?.toUpperCase() ?? '') as ApiTreatment | '',
    inherentLikelihood: (risk as any).inherentLikelihood ?? (risk as any).inherent_likelihood ?? 3,
    inherentImpact: (risk as any).inherentImpact ?? (risk as any).inherent_impact ?? 3,
    residualLikelihood: (risk as any).residualLikelihood ?? (risk as any).residual_likelihood ?? 2,
    residualImpact: (risk as any).residualImpact ?? (risk as any).residual_impact ?? 2,
    targetLikelihood: (risk as any).targetLikelihood ?? (risk as any).target_likelihood ?? '',
    targetImpact: (risk as any).targetImpact ?? (risk as any).target_impact ?? '',
    reviewDate: (risk as any).reviewDate
      ? new Date((risk as any).reviewDate).toISOString().slice(0, 10)
      : '',
  };
}

export function EditRiskDialog({ risk, open, onClose }: EditRiskDialogProps) {
  const [form, setForm] = useState<FormState | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const updateMutation = useUpdateRisk();

  useEffect(() => {
    if (risk) setForm(riskToForm(risk));
  }, [risk]);

  const handleClose = useCallback(() => {
    if (!updateMutation.isPending) {
      setErrors({});
      onClose();
    }
  }, [updateMutation.isPending, onClose]);

  const validate = (): boolean => {
    if (!form) return false;
    const next: Partial<Record<keyof FormState, string>> = {};
    if (!form.title.trim()) next.title = 'Title is required';
    if (form.inherentLikelihood < 1 || form.inherentLikelihood > 5)
      next.inherentLikelihood = 'Must be 1–5';
    if (form.inherentImpact < 1 || form.inherentImpact > 5)
      next.inherentImpact = 'Must be 1–5';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !risk || !validate()) return;

    const tagsArray = form.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      await updateMutation.mutateAsync({
        id: risk.id,
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        riskStatement: form.riskStatement.trim() || undefined,
        businessImpact: form.businessImpact.trim() || undefined,
        category: form.category as any,
        subcategory: form.subcategory.trim() || undefined,
        department: form.department.trim() || undefined,
        status: form.status as any,
        priority: form.priority as any,
        tags: tagsArray,
        treatmentStrategy: form.treatmentStrategy || undefined,
        inherentLikelihood: form.inherentLikelihood,
        inherentImpact: form.inherentImpact,
        residualLikelihood: form.residualLikelihood,
        residualImpact: form.residualImpact,
        targetLikelihood: form.targetLikelihood !== '' ? Number(form.targetLikelihood) : undefined,
        targetImpact: form.targetImpact !== '' ? Number(form.targetImpact) : undefined,
        reviewDate: form.reviewDate || undefined,
      } as any);
      toast({ title: 'Risk updated', description: `"${form.title}" has been saved.`, variant: 'success' });
      onClose();
    } catch {
      toast({ title: 'Failed to update risk', description: 'Please check your input and try again.', variant: 'destructive' });
    }
  };

  const setField =
    <K extends keyof FormState>(key: K) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value = e.target.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value;
      setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    };

  if (!form) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>Edit Risk</DialogTitle>
          <DialogDescription>Update risk details. Lifecycle transitions are validated server-side.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 pt-1 max-h-[70vh] overflow-y-auto pr-1">
          {/* Identity */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1 col-span-2">
              <label className="text-[13px] font-medium text-slate-700">
                Title <span className="text-red-500">*</span>
              </label>
              <input
                value={form.title}
                onChange={setField('title')}
                placeholder="Short descriptive title"
                className={inputCls}
              />
              {errors.title && <p className="text-[12px] text-red-500">{errors.title}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Status</label>
              <select value={form.status} onChange={setField('status')} className={selectCls}>
                <option value="DRAFT">Draft</option>
                <option value="IDENTIFIED">Identified</option>
                <option value="UNDER_ASSESSMENT">Under Assessment</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="APPROVED">Approved</option>
                <option value="OPEN">Open</option>
                <option value="UNDER_TREATMENT">Under Treatment</option>
                <option value="ACCEPTED">Accepted</option>
                <option value="MITIGATED">Mitigated</option>
                <option value="TRANSFERRED">Transferred</option>
                <option value="CLOSED">Closed</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Priority</label>
              <select value={form.priority} onChange={setField('priority')} className={selectCls}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Description</label>
            <textarea
              value={form.description}
              onChange={setField('description')}
              rows={2}
              placeholder="Detailed description of the risk"
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* Risk Statement */}
          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Risk Statement</label>
            <textarea
              value={form.riskStatement}
              onChange={setField('riskStatement')}
              rows={2}
              placeholder="Formal statement: cause → event → consequence"
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* Business Impact */}
          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Business Impact</label>
            <textarea
              value={form.businessImpact}
              onChange={setField('businessImpact')}
              rows={2}
              placeholder="Potential impact on the business if this risk materialises"
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* Classification */}
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Category</label>
              <select value={form.category} onChange={setField('category')} className={selectCls}>
                <option value="STRATEGIC">Strategic</option>
                <option value="OPERATIONAL">Operational</option>
                <option value="FINANCIAL">Financial</option>
                <option value="COMPLIANCE">Compliance</option>
                <option value="TECHNOLOGY">Technology</option>
                <option value="CYBERSECURITY">Cybersecurity</option>
                <option value="REPUTATIONAL">Reputational</option>
                <option value="LEGAL">Legal</option>
                <option value="THIRD_PARTY">Third Party</option>
                <option value="IT">IT</option>
                <option value="PROJECT">Project</option>
                <option value="ENVIRONMENTAL">Environmental</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Subcategory</label>
              <input
                value={form.subcategory}
                onChange={setField('subcategory')}
                placeholder="Optional subcategory"
                className={inputCls}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Department</label>
              <input
                value={form.department}
                onChange={setField('department')}
                placeholder="Owning department"
                className={inputCls}
              />
            </div>
          </div>

          {/* Treatment & Tags */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Treatment Strategy</label>
              <select value={form.treatmentStrategy} onChange={setField('treatmentStrategy')} className={selectCls}>
                <option value="">— None —</option>
                <option value="MITIGATE">Mitigate</option>
                <option value="ACCEPT">Accept</option>
                <option value="TRANSFER">Transfer</option>
                <option value="AVOID">Avoid</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Tags</label>
              <input
                value={form.tags}
                onChange={setField('tags')}
                placeholder="gdpr, pci-dss, sox (comma-separated)"
                className={inputCls}
              />
            </div>
          </div>

          {/* Inherent Risk */}
          <div>
            <p className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide mb-2">Inherent Risk</p>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">Likelihood (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.inherentLikelihood}
                  onChange={setField('inherentLikelihood')}
                  className={inputCls}
                />
                {errors.inherentLikelihood && (
                  <p className="text-[12px] text-red-500">{errors.inherentLikelihood}</p>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">Impact (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.inherentImpact}
                  onChange={setField('inherentImpact')}
                  className={inputCls}
                />
                {errors.inherentImpact && (
                  <p className="text-[12px] text-red-500">{errors.inherentImpact}</p>
                )}
              </div>
            </div>
          </div>

          {/* Residual Risk */}
          <div>
            <p className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide mb-2">
              Residual Risk (after controls)
            </p>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">Likelihood (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.residualLikelihood}
                  onChange={setField('residualLikelihood')}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">Impact (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.residualImpact}
                  onChange={setField('residualImpact')}
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* Target Risk */}
          <div>
            <p className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide mb-2">
              Target Risk (desired level)
            </p>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">Target Likelihood (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.targetLikelihood}
                  onChange={setField('targetLikelihood')}
                  placeholder="Optional"
                  className={inputCls}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">Target Impact (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.targetImpact}
                  onChange={setField('targetImpact')}
                  placeholder="Optional"
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* Review Date */}
          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Review Date</label>
            <input
              type="date"
              value={form.reviewDate}
              onChange={setField('reviewDate')}
              className={inputCls}
            />
          </div>
        </form>

        <DialogFooter className="pt-4">
          <Button type="button" variant="outline" onClick={handleClose} disabled={updateMutation.isPending}>
            Cancel
          </Button>
          <Button onClick={handleSubmit as any} disabled={updateMutation.isPending}>
            {updateMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
