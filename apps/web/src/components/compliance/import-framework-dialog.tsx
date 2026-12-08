'use client';

import { useState, useCallback } from 'react';
import { Loader2, Plus, Trash2, Upload, BookOpen, Settings2, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { useImportFramework } from '@/hooks/api';
import { toast } from '@/components/ui/use-toast';
import { FRAMEWORK_CATALOG, CATEGORY_COLORS, type CatalogFramework } from '@/data/framework-catalog';
import { useLiveFrameworks } from '@/hooks/api';
import { cn } from '@/lib/utils';

// ── Types ─────────────────────────────────────────────────────

interface RequirementRow {
  code: string;
  title: string;
  description: string;
}

interface FormState {
  name: string;
  shortName: string;
  version: string;
  description: string;
  referenceUrl: string;
  requirements: RequirementRow[];
}

interface ImportFrameworkDialogProps {
  open: boolean;
  onClose: () => void;
}

// ── Constants ─────────────────────────────────────────────────

const EMPTY_REQ: RequirementRow = { code: '', title: '', description: '' };

const EMPTY_FORM: FormState = {
  name: '',
  shortName: '',
  version: '',
  description: '',
  referenceUrl: '',
  requirements: [{ ...EMPTY_REQ }],
};

const inputCls =
  'w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';

// ── Library Card ──────────────────────────────────────────────

function FrameworkLibraryCard({
  fw,
  importing,
  imported,
  alreadyActive,
  onImport,
}: {
  fw: CatalogFramework;
  importing: boolean;
  imported: boolean;
  alreadyActive: boolean;
  onImport: () => void;
}) {
  const categoryColor =
    CATEGORY_COLORS[fw.category] ?? 'text-slate-700 bg-slate-50 border-slate-200';
  const done = imported || alreadyActive;

  return (
    <div
      className={cn(
        'relative flex flex-col gap-3 rounded-xl border p-4 transition-colors',
        done
          ? 'border-green-200 bg-green-50/50'
          : 'border-slate-200 bg-white hover:border-indigo-200 hover:bg-indigo-50/20',
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <h3 className="text-[13px] font-semibold text-slate-800 leading-snug truncate">
            {fw.name}
          </h3>
          <span
            className={cn(
              'mt-1 inline-block text-[10px] font-semibold border rounded px-1.5 py-0.5',
              categoryColor,
            )}
          >
            {fw.category}
          </span>
        </div>
      </div>

      {/* Description */}
      <p className="text-[11px] text-slate-500 leading-relaxed line-clamp-2">
        {fw.description}
      </p>

      {/* Footer */}
      <div className="flex items-center justify-between mt-auto pt-1">
        <span className="text-[11px] text-slate-400 font-medium">
          {fw.requirements.length} controls · v{fw.version}
        </span>
        {alreadyActive || imported ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-green-600 bg-green-50 border border-green-200 rounded-md px-2 py-1">
            <CheckCircle2 className="w-3 h-3" />
            {alreadyActive ? 'In platform' : 'Imported'}
          </span>
        ) : (
          <Button
            size="sm"
            className="h-7 text-xs gap-1 shrink-0"
            onClick={onImport}
            disabled={importing}
          >
            {importing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <>
                <Upload className="w-3 h-3" />
                Import
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Main Dialog ───────────────────────────────────────────────

export function ImportFrameworkDialog({ open, onClose }: ImportFrameworkDialogProps) {
  const [tab, setTab] = useState<'library' | 'custom'>('library');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [importingCode, setImportingCode] = useState<string | null>(null);
  const [importedCodes, setImportedCodes] = useState<Set<string>>(new Set());

  const importMutation = useImportFramework();
  const { data: existingFrameworks = [] } = useLiveFrameworks();
  const activeNames = new Set(
    (existingFrameworks as any[]).map((f: any) => (f.name ?? '').toLowerCase()),
  );

  const reset = useCallback(() => {
    setForm({ ...EMPTY_FORM, requirements: [{ ...EMPTY_REQ }] });
    setErrors({});
  }, []);

  const handleClose = useCallback(() => {
    if (!importMutation.isPending && !importingCode) {
      reset();
      setImportedCodes(new Set());
      setTab('library');
      onClose();
    }
  }, [importMutation.isPending, importingCode, reset, onClose]);

  // ── Library Import ────────────────────────────────────────

  const handleLibraryImport = useCallback(
    async (fw: CatalogFramework) => {
      setImportingCode(fw.code);
      try {
        await importMutation.mutateAsync({
          name: fw.name,
          shortName: fw.shortName,
          version: fw.version,
          description: fw.description,
          referenceUrl: fw.referenceUrl,
          category: fw.category,
          requirements: fw.requirements.map((r) => ({
            code: r.code,
            title: r.title,
            description: r.description,
            domain: r.domain,
          })),
        });
        setImportedCodes((prev) => new Set([...prev, fw.code]));
        toast({
          title: 'Framework imported',
          description: `${fw.name} (${fw.requirements.length} controls) has been added to the platform.`,
          variant: 'success',
        });
      } catch {
        toast({
          title: 'Import failed',
          description: 'This framework may already exist or the server is unavailable.',
          variant: 'destructive',
        });
      } finally {
        setImportingCode(null);
      }
    },
    [importMutation],
  );

  // ── Custom Import ─────────────────────────────────────────

  const setField =
    (key: keyof Omit<FormState, 'requirements'>) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const setReqField =
    (index: number, key: keyof RequirementRow) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setForm((prev) => {
        const reqs = [...prev.requirements];
        reqs[index] = { ...reqs[index], [key]: e.target.value };
        return { ...prev, requirements: reqs };
      });
    };

  const addRequirement = () =>
    setForm((prev) => ({ ...prev, requirements: [...prev.requirements, { ...EMPTY_REQ }] }));

  const removeRequirement = (index: number) =>
    setForm((prev) => ({
      ...prev,
      requirements: prev.requirements.filter((_, i) => i !== index),
    }));

  const validate = () => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = 'Name is required';
    if (!form.shortName.trim()) next.shortName = 'Short name is required';
    if (!form.version.trim()) next.version = 'Version is required';
    if (form.requirements.length === 0) next.requirements = 'At least one requirement is needed';
    form.requirements.forEach((req, i) => {
      if (!req.code.trim()) next[`req_${i}_code`] = 'Required';
      if (!req.title.trim()) next[`req_${i}_title`] = 'Required';
    });
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    try {
      await importMutation.mutateAsync({
        name: form.name.trim(),
        shortName: form.shortName.trim(),
        version: form.version.trim(),
        description: form.description.trim() || undefined,
        referenceUrl: form.referenceUrl.trim() || undefined,
        requirements: form.requirements.map((r) => ({
          code: r.code.trim(),
          title: r.title.trim(),
          description: r.description.trim() || undefined,
        })),
      });
      toast({
        title: 'Framework imported',
        description: `${form.name} has been added to the platform.`,
        variant: 'success',
      });
      reset();
      onClose();
    } catch {
      toast({
        title: 'Import failed',
        description: 'Please check your input and try again.',
        variant: 'destructive',
      });
    }
  };

  // ── Render ────────────────────────────────────────────────

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent size="xl" className="max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>Import Compliance Framework</DialogTitle>
          <DialogDescription>
            Choose a pre-built framework from the library or define a custom one.
          </DialogDescription>
        </DialogHeader>

        {/* Tab Bar */}
        <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1 shrink-0">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors flex-1 justify-center',
              tab === 'library'
                ? 'bg-white text-slate-800 shadow-sm'
                : 'text-slate-500 hover:text-slate-700',
            )}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Library
            <span className="text-[10px] bg-indigo-100 text-indigo-600 rounded px-1 font-semibold">
              {FRAMEWORK_CATALOG.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('custom')}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors flex-1 justify-center',
              tab === 'custom'
                ? 'bg-white text-slate-800 shadow-sm'
                : 'text-slate-500 hover:text-slate-700',
            )}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Custom
          </button>
        </div>

        {/* ── Library Tab ── */}
        {tab === 'library' && (
          <div className="overflow-y-auto flex-1 min-h-0 pr-1">
            {FRAMEWORK_CATALOG.every((fw) => activeNames.has(fw.name.toLowerCase())) && (
              <div className="mb-3 rounded-lg bg-green-50 border border-green-200 px-4 py-3 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
                <p className="text-[13px] text-green-700">
                  All pre-built frameworks are already active in your platform. Use the{' '}
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() => setTab('custom')}
                  >
                    Custom tab
                  </button>{' '}
                  to add a new framework.
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 pb-2">
              {FRAMEWORK_CATALOG.map((fw) => (
                <FrameworkLibraryCard
                  key={fw.code}
                  fw={fw}
                  importing={importingCode === fw.code}
                  imported={importedCodes.has(fw.code)}
                  alreadyActive={activeNames.has(fw.name.toLowerCase())}
                  onImport={() => handleLibraryImport(fw)}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── Custom Tab ── */}
        {tab === 'custom' && (
          <form
            onSubmit={handleCustomSubmit}
            className="flex flex-col gap-4 overflow-y-auto flex-1 min-h-0 pr-1"
          >
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">
                  Name <span className="text-red-500">*</span>
                </label>
                <input
                  value={form.name}
                  onChange={setField('name')}
                  placeholder="e.g. SOC 2 Type II"
                  className={inputCls}
                />
                {errors.name && <p className="text-[12px] text-red-500">{errors.name}</p>}
              </div>
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">
                  Short Name <span className="text-red-500">*</span>
                </label>
                <input
                  value={form.shortName}
                  onChange={setField('shortName')}
                  placeholder="e.g. SOC2"
                  className={inputCls}
                />
                {errors.shortName && (
                  <p className="text-[12px] text-red-500">{errors.shortName}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">
                  Version <span className="text-red-500">*</span>
                </label>
                <input
                  value={form.version}
                  onChange={setField('version')}
                  placeholder="e.g. 2022"
                  className={inputCls}
                />
                {errors.version && <p className="text-[12px] text-red-500">{errors.version}</p>}
              </div>
              <div className="space-y-1">
                <label className="text-[13px] font-medium text-slate-700">Reference URL</label>
                <input
                  value={form.referenceUrl}
                  onChange={setField('referenceUrl')}
                  placeholder="https://..."
                  className={inputCls}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Description</label>
              <textarea
                value={form.description}
                onChange={setField('description')}
                rows={2}
                placeholder="Brief description of the framework..."
                className={`${inputCls} resize-none`}
              />
            </div>

            {/* Requirements */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide">
                  Requirements <span className="text-red-500">*</span>
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addRequirement}
                  className="h-7 text-xs gap-1"
                >
                  <Plus className="w-3 h-3" />
                  Add Row
                </Button>
              </div>
              {errors.requirements && (
                <p className="text-[12px] text-red-500">{errors.requirements}</p>
              )}

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-[12px]">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold text-slate-500 w-28">
                        Code *
                      </th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-500 w-56">
                        Title *
                      </th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-500">
                        Description
                      </th>
                      <th className="px-3 py-2 w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {form.requirements.map((req, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="px-2 py-1.5">
                          <input
                            value={req.code}
                            onChange={setReqField(i, 'code')}
                            placeholder="CC6.1"
                            className={`${inputCls} font-mono`}
                          />
                          {errors[`req_${i}_code`] && (
                            <p className="text-[11px] text-red-500 mt-0.5">
                              {errors[`req_${i}_code`]}
                            </p>
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            value={req.title}
                            onChange={setReqField(i, 'title')}
                            placeholder="Requirement title"
                            className={inputCls}
                          />
                          {errors[`req_${i}_title`] && (
                            <p className="text-[11px] text-red-500 mt-0.5">
                              {errors[`req_${i}_title`]}
                            </p>
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            value={req.description}
                            onChange={setReqField(i, 'description')}
                            placeholder="Optional"
                            className={inputCls}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <button
                            type="button"
                            onClick={() => removeRequirement(i)}
                            disabled={form.requirements.length === 1}
                            className="text-slate-300 hover:text-red-500 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <DialogFooter className="pt-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={importMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={importMutation.isPending} className="gap-1.5">
                {importMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Import Framework
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
