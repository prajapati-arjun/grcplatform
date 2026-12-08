'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, FileX2, Loader2, User, Calendar, ShieldCheck,
  AlertTriangle, Clock,
} from 'lucide-react';
import { getStatusBadgeClass, getStatusLabel, formatDate } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useException } from '@/hooks/api/use-exceptions';
import { RelatedRecords, type RelatedRecordItem } from '@/components/shared/related-records';

function personName(p: { fullName?: string; firstName?: string; lastName?: string; email?: string } | null | undefined): string {
  if (!p) return '—';
  return p.fullName || [p.firstName, p.lastName].filter(Boolean).join(' ') || p.email || '—';
}

export default function ExceptionDetailPage() {
  const { setBreadcrumbs } = useUIStore();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';

  const { data: exc, isLoading, isError } = useException(id);

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Exceptions', href: '/exceptions' },
      { label: exc?.title ?? 'Exception' },
    ]);
  }, [setBreadcrumbs, exc?.title]);

  if (isLoading) {
    return (
      <div className="page-section flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (isError || !exc) {
    return (
      <div className="max-w-[1000px] space-y-5">
        <Link href="/exceptions" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700">
          <ArrowLeft className="w-4 h-4" />
          Back to Exceptions
        </Link>
        <div className="card p-12 text-center">
          <FileX2 className="w-10 h-10 mx-auto mb-3 text-slate-300" />
          <p className="text-slate-600 font-medium">Exception not found</p>
          <p className="text-sm text-slate-400 mt-1">It may have been deleted or you don&apos;t have access.</p>
        </div>
      </div>
    );
  }

  // Cross-module linked records. Each is rendered only when present and
  // routes to that entity's detail page.
  const linked: RelatedRecordItem[] = [];
  if (exc.controlId) linked.push({ id: `ctl-${exc.controlId}`, href: `/controls/${exc.controlId}`, title: exc.control?.title ?? 'Linked control', code: exc.control?.code, tag: 'Control', tagClassName: 'bg-indigo-50 text-indigo-600' });
  if (exc.riskId) linked.push({ id: `rsk-${exc.riskId}`, href: `/risks/${exc.riskId}`, title: 'Linked risk', code: exc.riskId.slice(0, 8), tag: 'Risk', tagClassName: 'bg-orange-50 text-orange-600' });
  if (exc.policyId) linked.push({ id: `pol-${exc.policyId}`, href: `/policies/${exc.policyId}`, title: 'Linked policy', code: exc.policyId.slice(0, 8), tag: 'Policy', tagClassName: 'bg-violet-50 text-violet-600' });
  if (exc.vendorId) linked.push({ id: `ven-${exc.vendorId}`, href: `/vendors/${exc.vendorId}`, title: 'Linked vendor', code: exc.vendorId.slice(0, 8), tag: 'Vendor', tagClassName: 'bg-cyan-50 text-cyan-600' });
  if (exc.assetId) linked.push({ id: `ast-${exc.assetId}`, href: `/assets/${exc.assetId}`, title: 'Linked asset', code: exc.assetId.slice(0, 8), tag: 'Asset', tagClassName: 'bg-emerald-50 text-emerald-600' });
  if (exc.requirementId) linked.push({ id: `req-${exc.requirementId}`, href: `/compliance`, title: exc.requirement?.title ?? 'Compliance requirement', code: exc.requirement?.code, tag: 'Req', tagClassName: 'bg-blue-50 text-blue-600' });

  const fields: { label: string; value: string }[] = [
    { label: 'Type', value: exc.exceptionType?.replace(/_/g, ' ') ?? '—' },
    { label: 'Category', value: exc.category ?? '—' },
    { label: 'Priority', value: exc.priority ?? '—' },
    { label: 'Risk Level', value: exc.riskLevel ?? '—' },
    { label: 'Department', value: exc.department ?? '—' },
    { label: 'Business Unit', value: exc.businessUnit ?? '—' },
    { label: 'Valid From', value: exc.validFrom ? formatDate(exc.validFrom) : '—' },
    { label: 'Valid Until', value: exc.validUntil ? formatDate(exc.validUntil) : (exc.expiryDate ? formatDate(exc.expiryDate) : '—') },
  ];

  return (
    <div className="max-w-[1100px] space-y-5">
      <Link href="/exceptions" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back to Exceptions
      </Link>

      {/* Header */}
      <div className="card p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center flex-shrink-0">
              <FileX2 className="w-5 h-5 text-purple-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className={getStatusBadgeClass(exc.status)}>{getStatusLabel(exc.status)}</span>
                {exc.priority && (
                  <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5 capitalize">{exc.priority}</span>
                )}
              </div>
              <h1 className="heading-2">{exc.title}</h1>
            </div>
          </div>
          <div className="flex items-center gap-4 flex-wrap text-sm text-slate-600 flex-shrink-0">
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-slate-400" />
              {personName(exc.requestedBy)}
            </div>
            {exc.expiryDate && (
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                Expires {formatDate(exc.expiryDate)}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          {exc.description && (
            <div className="card p-5">
              <h3 className="heading-3 mb-3">Description</h3>
              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{exc.description}</p>
            </div>
          )}
          <div className="card p-5">
            <h3 className="heading-3 mb-3">Justification</h3>
            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{exc.justification || '—'}</p>
          </div>
          {exc.compensatingControls && (
            <div className="card p-5">
              <h3 className="heading-3 mb-3 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                Compensating Controls
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{exc.compensatingControls}</p>
            </div>
          )}
          {exc.riskImpact && (
            <div className="card p-5">
              <h3 className="heading-3 mb-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                Risk Impact
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{exc.riskImpact}</p>
            </div>
          )}

          <RelatedRecords title="Linked Records" items={linked} emptyText="This exception isn't linked to any other records." />
        </div>

        <div className="space-y-4">
          <div className="card p-5 space-y-4">
            <h3 className="heading-3">Details</h3>
            {fields.map(({ label, value }) => (
              <div key={label}>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-0.5">{label}</p>
                <p className="text-sm text-slate-800 capitalize">{value}</p>
              </div>
            ))}
            {exc.approvedBy && (
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-0.5">Approved By</p>
                <p className="text-sm text-slate-800">{personName(exc.approvedBy)}{exc.approvedAt ? ` · ${formatDate(exc.approvedAt)}` : ''}</p>
              </div>
            )}
            {exc.tags.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Tags</p>
                <div className="flex flex-wrap gap-1.5">
                  {exc.tags.map((t) => (
                    <span key={t} className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5">{t}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="card p-5 space-y-3">
            <h3 className="heading-3">Timeline</h3>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              Created {formatDate(exc.createdAt)}
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              Updated {formatDate(exc.updatedAt)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
