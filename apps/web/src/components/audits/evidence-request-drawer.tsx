'use client';

import { X, Clock, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { cn, formatDate } from '@/lib/utils';
import type { AuditEvidenceRequest } from '@/hooks/api/use-audits';

interface EvidenceRequestDrawerProps {
  request: AuditEvidenceRequest | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const STATUS_CONFIG: Record<string, { icon: React.ElementType; label: string; cls: string }> = {
  approved: { icon: CheckCircle, label: 'Approved', cls: 'text-green-600 bg-green-50 border-green-200' },
  submitted: { icon: Clock, label: 'Submitted', cls: 'text-blue-600 bg-blue-50 border-blue-200' },
  open: { icon: Clock, label: 'Open', cls: 'text-slate-500 bg-slate-50 border-slate-200' },
  rejected: { icon: XCircle, label: 'Rejected', cls: 'text-red-600 bg-red-50 border-red-200' },
  not_applicable: { icon: AlertTriangle, label: 'N/A', cls: 'text-slate-400 bg-slate-50 border-slate-200' },
};

function displayName(
  user: { firstName?: string; lastName?: string; fullName?: string } | string | null | undefined,
): string {
  if (!user) return '—';
  if (typeof user === 'string') return user || '—';
  return (user.fullName || `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()) || '—';
}

export function EvidenceRequestDrawer({ request, open, onOpenChange }: EvidenceRequestDrawerProps) {
  if (!request) return null;

  const cfg = STATUS_CONFIG[request.status] ?? STATUS_CONFIG['open'];
  const Icon = cfg.icon;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" variant="light" showClose={false} className="w-full sm:max-w-[520px] overflow-hidden p-0 flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 border-b border-slate-200 bg-white px-6 py-5">
          <div className="flex items-start justify-between gap-3">
            <SheetHeader className="flex-1 min-w-0 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border', cfg.cls)}>
                  <Icon className="w-3 h-3" />
                  {cfg.label}
                </span>
              </div>
              <SheetTitle className="text-base font-bold text-slate-900 leading-snug pr-2">
                {request.title}
              </SheetTitle>
              <SheetDescription className="sr-only">Evidence request details</SheetDescription>
            </SheetHeader>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="flex-shrink-0 rounded-lg p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {request.description && (
            <section>
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-2">Description</p>
              <p className="text-sm text-slate-700 leading-relaxed">{request.description}</p>
            </section>
          )}

          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            {[
              { label: 'Assignee', value: displayName(request.assignee as any) },
              { label: 'Due Date', value: formatDate(request.dueDate) || '—' },
              { label: 'Submitted', value: request.submittedAt ? formatDate(request.submittedAt) : '—' },
              { label: 'Status', value: cfg.label },
            ].map(({ label, value }) => (
              <div key={label}>
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mb-1">{label}</p>
                <p className="text-sm font-medium text-slate-800">{value}</p>
              </div>
            ))}
          </div>

          {request.notes && (
            <section className="pt-4 border-t border-slate-100">
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-2">Notes</p>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm text-slate-700 leading-relaxed">{request.notes}</p>
              </div>
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
