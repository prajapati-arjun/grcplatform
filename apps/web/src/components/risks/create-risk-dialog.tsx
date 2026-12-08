'use client';

import { useState, useCallback } from 'react';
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
import { useCreateRisk } from '@/hooks/api';
import { toast } from '@/components/ui/use-toast';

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
  | 'OPEN'
  | 'ACCEPTED'
  | 'MITIGATED'
  | 'TRANSFERRED'
  | 'CLOSED';

type ApiPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
type ApiTreatment = 'MITIGATE' | 'ACCEPT' | 'TRANSFER' | 'AVOID';

interface FormState {
  code: string;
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
  treatmentStrategy: ApiTreatment;
  inherentLikelihood: number;
  inherentImpact: number;
  residualLikelihood: number;
  residualImpact: number;
  reviewDate: string;
}

interface CreateRiskDialogProps {
  open: boolean;
  onClose: () => void;
}

const EMPTY_FORM: FormState = {
  code: '',
  title: '',
  description: '',
  riskStatement: '',
  businessImpact: '',
  category: 'OPERATIONAL',
  subcategory: '',
  department: '',
  status: 'OPEN',
  priority: 'MEDIUM',
  tags: '',
  treatmentStrategy: 'MITIGATE',
  inherentLikelihood: 3,
  inherentImpact: 3,
  residualLikelihood: 2,
  residualImpact: 2,
  reviewDate: '',
};

const inputCls =
  'w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';
const selectCls =
  'w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';

export function CreateRiskDialog({ open, onClose }: CreateRiskDialogProps) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const createMutation = useCreateRisk();

  const reset = useCallback(() => {
    setForm(EMPTY_FORM);
    setErrors({});
  }, []);

  const handleClose = useCallback(() => {
    if (!createMutation.isPending) {
      reset();
      onClose();
    }
  }, [createMutation.isPending, reset, onClose]);

  const validate = () => {
    const next: Partial<Record<keyof FormState, string>> = {};
    if (!form.code.trim()) next.code = 'Risk code is required';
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
    if (!validate()) return;

    const tagsArray = form.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      await createMutation.mutateAsync({
        code: form.code.trim(),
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
        treatmentStrategy: form.treatmentStrategy as any,
        inherentLikelihood: form.inherentLikelihood,
        inherentImpact: form.inherentImpact,
        residualLikelihood: form.residualLikelihood,
        residualImpact: form.residualImpact,
        reviewDate: form.reviewDate || undefined,
      } as any);
      toast({ title: 'Risk created', description: `${form.code} has been added to the register.`, variant: 'success' });
      reset();
      onClose();
    } catch {
      toast({ title: 'Failed to create risk', description: 'Please try again.', variant: 'destructive' });
    }
  };

  const setField =
    <K extends keyof FormState>(key: K) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value = e.target.type === 'number' ? Number(e.target.value) : e.target.value;
      setForm((prev) => ({ ...prev, [key]: value }));
    };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>New Risk</DialogTitle>
          <DialogDescription>Add a risk to the register to track and manage it.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-1 max-h-[72vh] overflow-y-auto pr-1">
          {/* Code & Status */}
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1">
              <label htmlFor="risk-code" className="text-[13px] font-medium text-slate-700">
                Risk Code <span className="text-red-500">*</span>
              </label>
              <input
                id="risk-code"
                value={form.code}
                onChange={setField('code')}
                placeholder="e.g. RSK-042"
                className={inputCls}
              />
              {errors.code && <p className="text-[12px] text-red-500">{errors.code}</p>}
            </div>

            <div className="space-y-1">
              <label htmlFor="risk-status" className="text-[13px] font-medium text-slate-700">Status</label>
              <select id="risk-status" value={form.status} onChange={setField('status')} className={selectCls}>
                <option value="DRAFT">Draft</option>
                <option value="IDENTIFIED">Identified</option>
                <option value="OPEN">Open</option>
                <option value="ACCEPTED">Accepted</option>
                <option value="MITIGATED">Mitigated</option>
                <option value="TRANSFERRED">Transferred</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="risk-priority" className="text-[13px] font-medium text-slate-700">Priority</label>
              <select id="risk-priority" value={form.priority} onChange={setField('priority')} className={selectCls}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>

          {/* Title */}
          <div className="space-y-1">
            <label htmlFor="risk-title" className="text-[13px] font-medium text-slate-700">
              Title <span className="text-red-500">*</span>
            </label>
            <input
              id="risk-title"
              value={form.title}
              onChange={setField('title')}
              placeholder="Short descriptive title"
              className={inputCls}
            />
            {errors.title && <p className="text-[12px] text-red-500">{errors.title}</p>}
          </div>

          {/* Description */}
          <div className="space-y-1">
            <label htmlFor="risk-description" className="text-[13px] font-medium text-slate-700">Description</label>
            <textarea
              id="risk-description"
              value={form.description}
              onChange={setField('description')}
              rows={2}
              placeholder="What is the nature and potential impact of this risk?"
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* Risk Statement */}
          <div className="space-y-1">
            <label htmlFor="risk-statement" className="text-[13px] font-medium text-slate-700">Risk Statement</label>
            <textarea
              id="risk-statement"
              value={form.riskStatement}
              onChange={setField('riskStatement')}
              rows={2}
              placeholder="Formal statement: due to [cause], [event] may occur, resulting in [consequence]"
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* Business Impact */}
          <div className="space-y-1">
            <label htmlFor="business-impact" className="text-[13px] font-medium text-slate-700">Business Impact</label>
            <textarea
              id="business-impact"
              value={form.businessImpact}
              onChange={setField('businessImpact')}
              rows={2}
              placeholder="Describe potential business impact if the risk materialises"
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* Classification */}
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1">
              <label htmlFor="risk-category" className="text-[13px] font-medium text-slate-700">Category</label>
              <select id="risk-category" value={form.category} onChange={setField('category')} className={selectCls}>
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
              <label htmlFor="risk-subcategory" className="text-[13px] font-medium text-slate-700">Subcategory</label>
              <input
                id="risk-subcategory"
                value={form.subcategory}
                onChange={setField('subcategory')}
                placeholder="Optional subcategory"
                className={inputCls}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="risk-department" className="text-[13px] font-medium text-slate-700">Department</label>
              <input
                id="risk-department"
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
              <label htmlFor="risk-treatment" className="text-[13px] font-medium text-slate-700">Treatment Strategy</label>
              <select id="risk-treatment" value={form.treatmentStrategy} onChange={setField('treatmentStrategy')} className={selectCls}>
                <option value="MITIGATE">Mitigate</option>
                <option value="ACCEPT">Accept</option>
                <option value="TRANSFER">Transfer</option>
                <option value="AVOID">Avoid</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="risk-tags" className="text-[13px] font-medium text-slate-700">Tags</label>
              <input
                id="risk-tags"
                value={form.tags}
                onChange={setField('tags')}
                placeholder="gdpr, pci-dss, sox (comma-separated)"
                className={inputCls}
              />
            </div>
          </div>

          {/* Inherent scores */}
          <div>
            <p className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide mb-2">Inherent Risk</p>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="inherent-likelihood" className="text-[13px] font-medium text-slate-700">
                  Likelihood (1–5)
                </label>
                <input
                  id="inherent-likelihood"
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
                <label htmlFor="inherent-impact" className="text-[13px] font-medium text-slate-700">
                  Impact (1–5)
                </label>
                <input
                  id="inherent-impact"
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

          {/* Residual scores */}
          <div>
            <p className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide mb-2">Residual Risk (after controls)</p>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="residual-likelihood" className="text-[13px] font-medium text-slate-700">
                  Likelihood (1–5)
                </label>
                <input
                  id="residual-likelihood"
                  type="number"
                  min={1}
                  max={5}
                  value={form.residualLikelihood}
                  onChange={setField('residualLikelihood')}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="residual-impact" className="text-[13px] font-medium text-slate-700">
                  Impact (1–5)
                </label>
                <input
                  id="residual-impact"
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

          {/* Review Date */}
          <div className="space-y-1">
            <label htmlFor="review-date" className="text-[13px] font-medium text-slate-700">
              Review Date
            </label>
            <input
              id="review-date"
              type="date"
              value={form.reviewDate}
              onChange={setField('reviewDate')}
              className={inputCls}
            />
          </div>
        </form>

        <DialogFooter className="pt-2">
          <Button type="button" variant="outline" onClick={handleClose} disabled={createMutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" onClick={handleSubmit as any} disabled={createMutation.isPending}>
            {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Create Risk
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
