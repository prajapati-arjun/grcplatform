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
import { useCreateControl } from '@/hooks/api/use-controls';
import { toast } from '@/components/ui/use-toast';

// Enums must match the backend DTO (apps/api/src/modules/controls/dto/create-control.dto.ts)
type ApiCategory = 'PREVENTIVE' | 'DETECTIVE' | 'CORRECTIVE' | 'DETERRENT' | 'COMPENSATING';
type ApiStatus = 'DRAFT' | 'ACTIVE' | 'INACTIVE' | 'UNDER_REVIEW' | 'RETIRED';
type ApiAutomation = 'MANUAL' | 'SEMI_AUTOMATED' | 'FULLY_AUTOMATED';

interface FormState {
  code: string;
  title: string;
  description: string;
  category: ApiCategory;
  status: ApiStatus;
  automationLevel: ApiAutomation;
}

interface CreateControlDialogProps {
  open: boolean;
  onClose: () => void;
}

const EMPTY_FORM: FormState = {
  code: '',
  title: '',
  description: '',
  category: 'PREVENTIVE',
  status: 'DRAFT',
  automationLevel: 'MANUAL',
};

export function CreateControlDialog({ open, onClose }: CreateControlDialogProps) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const createMutation = useCreateControl();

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
    if (!form.code.trim()) next.code = 'Control code is required';
    if (!form.title.trim()) next.title = 'Title is required';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await createMutation.mutateAsync({
        code: form.code.trim(),
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category as any,
        status: form.status as any,
        automationLevel: form.automationLevel as any,
      });
      toast({ title: 'Control created', description: `${form.code} has been added.`, variant: 'success' });
      reset();
      onClose();
    } catch {
      toast({ title: 'Failed to create control', description: 'Please try again.', variant: 'destructive' });
    }
  };

  const set = <K extends keyof FormState>(key: K) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>New Control</DialogTitle>
          <DialogDescription>Add a security control to track compliance and testing.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <div className="grid grid-cols-2 gap-4">
            {/* Code */}
            <div className="space-y-1">
              <label htmlFor="code" className="text-[13px] font-medium text-slate-700">
                Control Code <span className="text-red-500">*</span>
              </label>
              <input
                id="code"
                value={form.code}
                onChange={set('code')}
                placeholder="e.g. IAM-10"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {errors.code && <p className="text-[12px] text-red-500">{errors.code}</p>}
            </div>

            {/* Status */}
            <div className="space-y-1">
              <label htmlFor="status" className="text-[13px] font-medium text-slate-700">
                Status
              </label>
              <select
                id="status"
                value={form.status}
                onChange={set('status')}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="DRAFT">Draft</option>
                <option value="ACTIVE">Active</option>
                <option value="UNDER_REVIEW">Under Review</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
          </div>

          {/* Title */}
          <div className="space-y-1">
            <label htmlFor="title" className="text-[13px] font-medium text-slate-700">
              Title <span className="text-red-500">*</span>
            </label>
            <input
              id="title"
              value={form.title}
              onChange={set('title')}
              placeholder="Short descriptive title"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {errors.title && <p className="text-[12px] text-red-500">{errors.title}</p>}
          </div>

          {/* Description */}
          <div className="space-y-1">
            <label htmlFor="description" className="text-[13px] font-medium text-slate-700">
              Description
            </label>
            <textarea
              id="description"
              value={form.description}
              onChange={set('description')}
              rows={3}
              placeholder="What does this control enforce or verify?"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            {/* Category */}
            <div className="space-y-1">
              <label htmlFor="category" className="text-[13px] font-medium text-slate-700">
                Category
              </label>
              <select
                id="category"
                value={form.category}
                onChange={set('category')}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="PREVENTIVE">Preventive</option>
                <option value="DETECTIVE">Detective</option>
                <option value="CORRECTIVE">Corrective</option>
                <option value="DETERRENT">Deterrent</option>
                <option value="COMPENSATING">Compensating</option>
              </select>
            </div>

            {/* Automation Level */}
            <div className="space-y-1">
              <label htmlFor="automationLevel" className="text-[13px] font-medium text-slate-700">
                Automation
              </label>
              <select
                id="automationLevel"
                value={form.automationLevel}
                onChange={set('automationLevel')}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="MANUAL">Manual</option>
                <option value="SEMI_AUTOMATED">Semi-automated</option>
                <option value="FULLY_AUTOMATED">Fully automated</option>
              </select>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={handleClose} disabled={createMutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create Control
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
