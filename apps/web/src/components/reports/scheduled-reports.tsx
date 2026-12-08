'use client';

import { useState, useCallback } from 'react';
import {
  Timer,
  Calendar,
  Clock,
  Users,
  Play,
  Pause,
  Settings2,
  Plus,
  CheckCircle2,
  Mail,
  FileText,
  FileSpreadsheet,
  Trash2,
  X,
  ChevronDown,
} from 'lucide-react';
import { cn, formatDate, formatRelativeTime } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

// ── Types ────────────────────────────────────────────────────

export interface ScheduledReportItem {
  id: string;
  reportName: string;
  template: string;
  frequency: string;
  nextRun: string;
  recipients: string[];
  format: 'PDF' | 'XLSX' | 'CSV';
  status: 'active' | 'paused';
  lastRun?: string;
}

interface ScheduledReportsProps {
  reports: ScheduledReportItem[];
  searchQuery: string;
  onToggleStatus?: (id: string) => void;
  onRunNow?: (id: string) => void;
  onDelete?: (id: string) => void;
  onEdit?: (id: string) => void;
  onCreateNew?: () => void;
}

// ── Status Dot ───────────────────────────────────────────────

function StatusDot({ status }: { status: 'active' | 'paused' }) {
  return (
    <div className={cn(
      'w-2 h-2 rounded-full shadow-sm',
      status === 'active' ? 'bg-emerald-400 shadow-emerald-400/40' : 'bg-amber-400 shadow-amber-400/40',
    )} />
  );
}

// ── Format Badge ─────────────────────────────────────────────

function FormatBadge({ format }: { format: string }) {
  const config: Record<string, { color: string; bg: string; border: string }> = {
    PDF: { color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200' },
    XLSX: { color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
    CSV: { color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
  };
  const c = config[format] ?? config.PDF;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider', c.color, c.bg, c.border)}>
      {format === 'XLSX' ? <FileSpreadsheet className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
      {format}
    </span>
  );
}

// ── Create Schedule Dialog ───────────────────────────────────

interface CreateScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (schedule: ScheduledReportItem) => void;
}

const REPORT_TEMPLATES = [
  'Compliance Summary',
  'Open Findings',
  'Risk Register',
  'Evidence Status',
  'Control Effectiveness',
  'Audit Readiness',
  'Vendor Risk',
  'Executive Dashboard',
];

const FREQUENCY_OPTIONS = [
  { id: 'daily', label: 'Daily', description: 'Every day at specified time' },
  { id: 'weekly', label: 'Weekly', description: 'Every week on specified day' },
  { id: 'biweekly', label: 'Bi-weekly', description: 'Every two weeks' },
  { id: 'monthly', label: 'Monthly', description: '1st of each month' },
  { id: 'quarterly', label: 'Quarterly', description: 'Every 3 months' },
];

function CreateScheduleDialog({ open, onOpenChange, onCreated }: CreateScheduleDialogProps) {
  const [reportName, setReportName] = useState('');
  const [template, setTemplate] = useState(REPORT_TEMPLATES[0]);
  const [frequency, setFrequency] = useState('weekly');
  const [format, setFormat] = useState<'PDF' | 'XLSX' | 'CSV'>('PDF');
  const [recipients, setRecipients] = useState('');
  const [showTemplateDropdown, setShowTemplateDropdown] = useState(false);

  const handleCreate = useCallback(() => {
    if (!reportName.trim()) return;

    const schedule: ScheduledReportItem = {
      id: `sch-${Date.now()}`,
      reportName: reportName.trim(),
      template,
      frequency: FREQUENCY_OPTIONS.find((f) => f.id === frequency)?.label ?? 'Weekly',
      nextRun: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      recipients: recipients.split(',').map((r) => r.trim()).filter(Boolean),
      format,
      status: 'active',
    };

    onCreated?.(schedule);
    onOpenChange(false);

    // Reset form
    setReportName('');
    setTemplate(REPORT_TEMPLATES[0]);
    setFrequency('weekly');
    setFormat('PDF');
    setRecipients('');
  }, [reportName, template, frequency, format, recipients, onCreated, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="bg-white border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-slate-900">Schedule Recurring Report</DialogTitle>
          <DialogDescription className="text-slate-500">
            Configure automated report generation and delivery
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          {/* Report Name */}
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 block">
              Report Name
            </label>
            <input
              type="text"
              placeholder="e.g., Weekly Security Digest"
              value={reportName}
              onChange={(e) => setReportName(e.target.value)}
              className="w-full px-3 py-2 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-700 placeholder-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all"
            />
          </div>

          {/* Template */}
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 block">
              Report Template
            </label>
            <div className="relative">
              <button
                onClick={() => setShowTemplateDropdown(!showTemplateDropdown)}
                className="w-full flex items-center justify-between px-3 py-2 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 transition-all"
              >
                {template}
                <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform', showTemplateDropdown && 'rotate-180')} />
              </button>
              {showTemplateDropdown && (
                <div className="absolute z-50 top-full left-0 right-0 mt-1 rounded-lg border border-slate-200 bg-white shadow-lg max-h-48 overflow-y-auto">
                  {REPORT_TEMPLATES.map((t) => (
                    <button
                      key={t}
                      onClick={() => { setTemplate(t); setShowTemplateDropdown(false); }}
                      className={cn(
                        'w-full px-3 py-2 text-[12px] text-left hover:bg-slate-50 transition-colors',
                        t === template ? 'text-indigo-600 bg-indigo-50/50 font-medium' : 'text-slate-700',
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Frequency */}
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 block">
              Frequency
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {FREQUENCY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setFrequency(opt.id)}
                  className={cn(
                    'px-3 py-2 rounded-lg border text-[11px] font-medium transition-all text-center',
                    frequency === opt.id
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Format */}
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 block">
              Format
            </label>
            <div className="flex items-center gap-2">
              {(['PDF', 'XLSX', 'CSV'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFormat(f)}
                  className={cn(
                    'flex items-center gap-1.5 px-4 py-2 rounded-lg border text-[12px] font-medium transition-all',
                    format === f
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                  )}
                >
                  {f === 'XLSX'
                    ? <FileSpreadsheet className="w-3.5 h-3.5" />
                    : <FileText className="w-3.5 h-3.5" />
                  }
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Recipients */}
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 block">
              Email Recipients
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="e.g., security@company.com, ciso@company.com"
                value={recipients}
                onChange={(e) => setRecipients(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-700 placeholder-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all"
              />
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Separate multiple addresses with commas</p>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              onClick={() => onOpenChange(false)}
              className="px-4 py-2 text-[12px] font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleCreate}
              disabled={!reportName.trim()}
              className={cn(
                'flex items-center gap-2 px-5 py-2 text-[12px] font-semibold rounded-lg transition-all shadow-sm',
                reportName.trim()
                  ? 'text-white bg-indigo-600 hover:bg-indigo-700'
                  : 'text-slate-400 bg-slate-100 cursor-not-allowed',
              )}
            >
              <Timer className="w-3.5 h-3.5" />
              Create Schedule
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Delete Confirmation Dialog ───────────────────────────────

interface DeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scheduleName: string;
  onConfirm: () => void;
}

function DeleteConfirmDialog({ open, onOpenChange, scheduleName, onConfirm }: DeleteDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" className="bg-white border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-slate-900">Delete Scheduled Report</DialogTitle>
          <DialogDescription className="text-slate-500">
            Are you sure you want to delete &quot;{scheduleName}&quot;? This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-end gap-2 mt-4">
          <button
            onClick={() => onOpenChange(false)}
            className="px-4 py-2 text-[12px] font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => { onConfirm(); onOpenChange(false); }}
            className="flex items-center gap-1.5 px-4 py-2 text-[12px] font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Component ───────────────────────────────────────────

export function ScheduledReports({
  reports,
  searchQuery,
  onToggleStatus,
  onRunNow,
  onDelete,
  onCreateNew,
}: ScheduledReportsProps) {
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScheduledReportItem | null>(null);
  const [localReports, setLocalReports] = useState<ScheduledReportItem[]>(reports);

  const filteredReports = searchQuery
    ? localReports.filter((s) =>
        s.reportName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.template.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : localReports;

  const handleToggle = (id: string) => {
    setLocalReports((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, status: r.status === 'active' ? 'paused' as const : 'active' as const } : r
      )
    );
    onToggleStatus?.(id);
  };

  const handleDelete = (report: ScheduledReportItem) => {
    setDeleteTarget(report);
  };

  const confirmDelete = () => {
    if (deleteTarget) {
      setLocalReports((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      onDelete?.(deleteTarget.id);
      setDeleteTarget(null);
    }
  };

  const handleCreated = (schedule: ScheduledReportItem) => {
    setLocalReports((prev) => [schedule, ...prev]);
  };

  return (
    <>
      {/* Add New Schedule Button */}
      <div className="flex items-center justify-between mb-3">
        <p className="text-[10px] text-slate-400">
          {filteredReports.filter((r) => r.status === 'active').length} active schedules
        </p>
        <button
          onClick={() => { setShowCreateDialog(true); onCreateNew?.(); }}
          className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-indigo-600 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          New Schedule
        </button>
      </div>

      {/* Scheduled Reports List */}
      <div className="space-y-3">
        {filteredReports.length === 0 ? (
          <div className="py-16 text-center rounded-xl border border-slate-200 bg-white">
            <Timer className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-[13px] text-slate-500 font-medium">No scheduled reports</p>
            <p className="text-[11px] text-slate-400 mt-1 mb-4">Set up automated report delivery to stakeholders</p>
            <button
              onClick={() => setShowCreateDialog(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Schedule
            </button>
          </div>
        ) : (
          filteredReports.map((schedule) => (
            <div
              key={schedule.id}
              className={cn(
                'rounded-xl border p-4 transition-all hover:shadow-md',
                schedule.status === 'active'
                  ? 'border-slate-200 bg-white hover:border-slate-300'
                  : 'border-slate-200 bg-white opacity-70 hover:opacity-100',
              )}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 flex-1">
                  <div className={cn(
                    'p-2 rounded-lg flex-shrink-0',
                    schedule.status === 'active' ? 'bg-emerald-50' : 'bg-amber-50',
                  )}>
                    <Timer className={cn('w-4 h-4', schedule.status === 'active' ? 'text-emerald-600' : 'text-amber-600')} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-[13px] font-semibold text-slate-900">{schedule.reportName}</h4>
                      <div className="flex items-center gap-1">
                        <StatusDot status={schedule.status} />
                        <span className={cn(
                          'text-[10px] font-semibold uppercase tracking-wider',
                          schedule.status === 'active' ? 'text-emerald-600' : 'text-amber-600',
                        )}>{schedule.status}</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">Template: {schedule.template}</p>
                    <div className="flex items-center gap-4 mt-2 flex-wrap">
                      <span className="text-[10px] text-slate-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {schedule.frequency}
                      </span>
                      <span className="text-[10px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Next: {formatDate(schedule.nextRun)}
                      </span>
                      <span className="text-[10px] text-slate-500 flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {schedule.recipients.join(', ')}
                      </span>
                      <FormatBadge format={schedule.format} />
                    </div>
                    {schedule.lastRun && (
                      <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                        Last run: {formatRelativeTime(schedule.lastRun)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => onRunNow?.(schedule.id)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                    title="Run now"
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleToggle(schedule.id)}
                    className={cn(
                      'p-1.5 rounded-md transition-colors',
                      schedule.status === 'active'
                        ? 'text-slate-400 hover:text-amber-600 hover:bg-amber-50'
                        : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50',
                    )}
                    title={schedule.status === 'active' ? 'Pause' : 'Resume'}
                  >
                    {schedule.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                    title="Settings"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(schedule)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create Schedule Dialog */}
      <CreateScheduleDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        onCreated={handleCreated}
      />

      {/* Delete Confirmation */}
      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        scheduleName={deleteTarget?.reportName ?? ''}
        onConfirm={confirmDelete}
      />
    </>
  );
}
