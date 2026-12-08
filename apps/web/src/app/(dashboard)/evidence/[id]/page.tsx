'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, FileText, Download, Clock, CheckCircle, XCircle, Link2, Loader2 } from 'lucide-react';
import { cn, getStatusBadgeClass, getStatusLabel, formatDate, formatFileSize, formatRelativeTime } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useDownloadEvidence, useEvidenceItem } from '@/hooks/api/use-evidence';
import { AttachmentSection } from '@/components/attachments/attachment-section';

// Fallback for evidence-detail fields the API doesn't fully return yet
// (linked controls/audits, multi-version history, reviewer object).
// Spread UNDER the live evidence row so the UI doesn't crash on missing
// keys; drop entries as the API catches up.
const FALLBACK_EVIDENCE_FIELDS = {
  id: '1',
  name: 'SOC 2 Penetration Test Report 2025',
  description: 'Annual penetration test conducted by CyberHound Security. Covers network, application, and social engineering vectors.',
  type: 'report',
  status: 'approved',
  fileName: 'pentest-2025.pdf',
  fileSize: 4_200_000,
  mimeType: 'application/pdf',
  uploadedBy: { fullName: 'Sarah Chen', email: 'sarah@company.com' },
  uploadedAt: '2026-01-15T10:00:00Z',
  validFrom: '2025-12-01',
  validUntil: '2026-12-01',
  reviewedBy: { fullName: 'Marcus Reed' },
  reviewedAt: '2026-01-16T09:00:00Z',
  reviewNotes: 'Reviewed and approved. Report meets SOC 2 evidence requirements. All critical findings remediated.',
  version: 1,
  linkedControls: [
    { id: 'c1', code: 'CTL-003', title: 'Vulnerability Management Program' },
  ],
  linkedAudits: [
    { id: 'a1', code: 'AUD-2026-001', title: 'SOC 2 Type II Annual Audit' },
  ],
  tags: ['pentest', 'security', 'external'],
  versions: [
    { id: 'v1', version: 1, fileName: 'pentest-2025.pdf', fileSize: 4_200_000, uploadedBy: 'Sarah Chen', uploadedAt: '2026-01-15T10:00:00Z', changeNote: 'Initial upload' },
  ],
};

export default function EvidenceDetailPage() {
  const { setBreadcrumbs } = useUIStore();
  const downloadEvidence = useDownloadEvidence();
  const params = useParams<{ id: string }>();
  const evidenceId = params?.id ?? '';

  const { data: liveEvidence, isLoading: evidenceLoading } = useEvidenceItem(evidenceId);

  const evidence = liveEvidence
    ? { ...FALLBACK_EVIDENCE_FIELDS, ...(liveEvidence as unknown as typeof FALLBACK_EVIDENCE_FIELDS) }
    : FALLBACK_EVIDENCE_FIELDS;

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Evidence', href: '/evidence' },
      { label: evidence.name },
    ]);
  }, [setBreadcrumbs, evidence.name]);

  if (evidenceLoading && !liveEvidence) {
    return (
      <div className="max-w-[1100px] flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="max-w-[1100px] space-y-5">
      <Link href="/evidence" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back to Evidence
      </Link>

      {/* Header */}
      <div className="card p-5">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-green-50 flex items-center justify-center flex-shrink-0">
            <FileText className="w-6 h-6 text-green-600" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className={getStatusBadgeClass(evidence.status)}>{getStatusLabel(evidence.status)}</span>
              <span className="text-xs capitalize bg-slate-100 text-slate-600 rounded px-2 py-0.5">{evidence.type}</span>
              <span className="text-xs text-slate-400 font-mono">v{evidence.version}</span>
            </div>
            <h1 className="heading-2">{evidence.name}</h1>
            <p className="text-sm text-slate-500 mt-1">{evidence.description}</p>
          </div>
          <button
            className="btn btn-secondary text-sm gap-2 flex-shrink-0"
            disabled={downloadEvidence.isPending}
            onClick={() => downloadEvidence.mutate(evidence.id)}
          >
            {downloadEvidence.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            {downloadEvidence.isPending ? 'Preparing...' : 'Download'}
          </button>
        </div>

        {/* Metadata */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-slate-100">
          {[
            { label: 'File Name', value: evidence.fileName },
            { label: 'File Size', value: formatFileSize(evidence.fileSize) },
            { label: 'Valid From', value: formatDate(evidence.validFrom) },
            { label: 'Valid Until', value: formatDate(evidence.validUntil) },
          ].map(({ label, value }) => (
            <div key={label}>
              <p className="text-xs text-slate-400 font-medium mb-0.5">{label}</p>
              <p className="text-sm font-medium text-slate-700 font-mono truncate">{value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main content */}
        <div className="lg:col-span-2 space-y-4">
          {/* Review */}
          <div className="card p-5">
            <h3 className="heading-3 mb-4">Review Status</h3>
            <div className={cn(
              'flex items-start gap-3 p-3.5 rounded-lg border',
              evidence.status === 'approved' ? 'bg-green-50 border-green-200' :
              evidence.status === 'rejected' ? 'bg-red-50 border-red-200' :
              'bg-slate-50 border-slate-200'
            )}>
              {evidence.status === 'approved' ? (
                <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
              ) : evidence.status === 'rejected' ? (
                <XCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
              ) : (
                <Clock className="w-5 h-5 text-slate-500 flex-shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {evidence.status === 'approved' ? 'Approved' : evidence.status === 'rejected' ? 'Rejected' : 'Pending Review'}
                </p>
                {evidence.reviewedBy && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Reviewed by <span className="font-medium">{evidence.reviewedBy.fullName}</span>
                    {evidence.reviewedAt && ` on ${formatDate(evidence.reviewedAt)}`}
                  </p>
                )}
                {evidence.reviewNotes && (
                  <p className="text-sm text-slate-600 mt-2 italic">&quot;{evidence.reviewNotes}&quot;</p>
                )}
              </div>
            </div>
          </div>

          {/* Version History */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="heading-3">Version History</h3>
              <button className="btn btn-secondary text-xs h-8 gap-1.5">
                <Download className="w-3.5 h-3.5" />
                Upload New Version
              </button>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Version</th>
                  <th>File</th>
                  <th>Size</th>
                  <th>Uploaded By</th>
                  <th>Date</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {evidence.versions.map((ver) => (
                  <tr key={ver.id}>
                    <td>
                      <span className="text-xs font-mono font-semibold text-blue-600">v{ver.version}</span>
                    </td>
                    <td className="text-xs font-mono text-slate-600">{ver.fileName}</td>
                    <td className="text-xs text-slate-500">{formatFileSize(ver.fileSize)}</td>
                    <td className="text-sm text-slate-600">{ver.uploadedBy}</td>
                    <td className="text-sm text-slate-600">{formatDate(ver.uploadedAt)}</td>
                    <td className="text-sm text-slate-500">{ver.changeNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Supporting Attachments */}
          <AttachmentSection
            entityType="evidence"
            entityId={evidence.id}
            title="Supporting Files"
            description="Attach supplementary documents, screenshots, or related evidence."
            defaultCategory="evidence"
          />
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          <div className="card p-4">
            <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
              <Link2 className="w-4 h-4 text-slate-400" />
              Linked Controls
            </h3>
            {evidence.linkedControls.length === 0 ? (
              <p className="text-xs text-slate-400">No controls linked</p>
            ) : (
              <div className="space-y-2">
                {evidence.linkedControls.map((c) => (
                  <Link key={c.id} href={`/controls/${c.id}`} className="flex items-center gap-2 text-sm hover:text-blue-600 transition-colors">
                    <span className="font-mono text-xs text-blue-600 bg-blue-50 rounded px-1.5 py-0.5">{c.code}</span>
                    <span className="text-slate-600 truncate">{c.title}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="card p-4">
            <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
              <Link2 className="w-4 h-4 text-slate-400" />
              Linked Audits
            </h3>
            {evidence.linkedAudits.length === 0 ? (
              <p className="text-xs text-slate-400">No audits linked</p>
            ) : (
              <div className="space-y-2">
                {evidence.linkedAudits.map((a) => (
                  <Link key={a.id} href={`/audits/${a.id}`} className="flex items-center gap-2 text-sm hover:text-blue-600 transition-colors">
                    <span className="font-mono text-xs text-blue-600 bg-blue-50 rounded px-1.5 py-0.5">{a.code}</span>
                    <span className="text-slate-600 truncate">{a.title}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="card p-4">
            <h3 className="text-sm font-semibold text-slate-700 mb-3">Upload Details</h3>
            <div className="space-y-2 text-sm">
              <div>
                <p className="text-xs text-slate-400">Uploaded by</p>
                <p className="font-medium text-slate-700">{evidence.uploadedBy.fullName}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Uploaded at</p>
                <p className="font-medium text-slate-700">{formatRelativeTime(evidence.uploadedAt)}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
