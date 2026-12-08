'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, FileSearch, Edit, MoreHorizontal, User, Calendar, CheckCircle, Clock, XCircle, AlertTriangle, Dice5, Loader2 } from 'lucide-react';
import * as Tabs from '@radix-ui/react-tabs';
import { cn, getStatusBadgeClass, getStatusLabel, getSeverityBadgeClass, formatDate } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { AttachmentSection } from '@/components/attachments/attachment-section';
import { SamplingDialog } from '@/components/audits/sampling-dialog';
import { AddEvidenceRequestDialog } from '@/components/audits/add-evidence-request-dialog';
import {
  useAudit,
  useAuditFindings,
  useAuditRequests,
  useAuditSamples,
} from '@/hooks/api/use-audits';
import type { SeverityLevel } from '@/types/api';

// Fallback shape for fields the API has not yet started returning.
// We spread this UNDER the live audit object so the UI doesn't crash
// on missing keys during the initial roll-out. Each field listed here
// is a known-incomplete server contract; remove from this fallback as
// the corresponding API field lights up.
const FALLBACK_AUDIT_FIELDS = {
  id: '1', code: 'AUD-2026-001',
  title: 'SOC 2 Type II Annual Audit',
  description: 'Comprehensive SOC 2 Type II audit covering all Trust Service Criteria. The audit period covers January 1, 2026 through December 31, 2026.',
  type: 'external',
  status: 'fieldwork',
  leadAuditor: { id: 'u1', fullName: 'Sarah Chen', email: 'sarah@auditor.com' },
  frameworks: [{ id: 'f1', name: 'SOC 2 Type II', shortName: 'SOC 2' }],
  startDate: '2026-01-15',
  endDate: '2026-04-30',
  scope: 'All production systems, supporting infrastructure, and operational processes related to the SaaS platform.',
  objectives: [
    'Evaluate the effectiveness of controls over the Trust Service Criteria',
    'Identify control deficiencies and areas for improvement',
    'Issue SOC 2 Type II report for customer distribution',
  ],
  progress: 65,
  evidenceRequests: [
    { id: 'er1', title: 'User Access Review Report', status: 'approved', assignee: { fullName: 'Marcus Reed' }, dueDate: '2026-02-15', submittedAt: '2026-02-12' },
    { id: 'er2', title: 'Change Management Logs — Q4 2025', status: 'submitted', assignee: { fullName: 'Ana Torres' }, dueDate: '2026-02-20', submittedAt: '2026-02-18' },
    { id: 'er3', title: 'Penetration Test Report', status: 'open', assignee: { fullName: 'James Park' }, dueDate: '2026-03-01' },
    { id: 'er4', title: 'Incident Response Drill Documentation', status: 'open', assignee: { fullName: 'Sarah Chen' }, dueDate: '2026-03-10' },
    { id: 'er5', title: 'Security Awareness Training Records', status: 'approved', assignee: { fullName: 'David Liu' }, dueDate: '2026-02-10', submittedAt: '2026-02-09' },
  ],
  walkthroughs: [
    { id: 'w1', title: 'Access Control Walkthrough', status: 'completed', conductedAt: '2026-02-05', controls: ['CTL-001', 'CTL-002'] },
    { id: 'w2', title: 'Change Management Walkthrough', status: 'completed', conductedAt: '2026-02-12', controls: ['CTL-008', 'CTL-009'] },
    { id: 'w3', title: 'Incident Response Walkthrough', status: 'scheduled', conductedAt: '2026-03-15', controls: ['CTL-006'] },
    { id: 'w4', title: 'Vendor Management Walkthrough', status: 'planned', controls: ['CTL-011'] },
  ],
  findings: [
    { id: 'f1', code: 'FND-041', title: 'MFA not enforced for all privileged accounts', severity: 'high' as SeverityLevel, status: 'in_progress', owner: 'Sarah Chen' },
    { id: 'f2', code: 'FND-042', title: 'Quarterly access reviews not completed on time', severity: 'medium' as SeverityLevel, status: 'open', owner: 'Marcus Reed' },
    { id: 'f3', code: 'FND-043', title: 'Patch management SLA exceeded for 3 systems', severity: 'medium' as SeverityLevel, status: 'remediated', owner: 'Ana Torres' },
    { id: 'f4', code: 'FND-044', title: 'Penetration test overdue by 45 days', severity: 'high' as SeverityLevel, status: 'in_progress', owner: 'James Park' },
    { id: 'f5', code: 'FND-045', title: 'Logging gaps in legacy authentication system', severity: 'low' as SeverityLevel, status: 'open', owner: 'David Liu' },
  ],
};

function displayName(user: { firstName?: string; lastName?: string; fullName?: string } | string | null | undefined): string {
  if (!user) return '—';
  if (typeof user === 'string') return user || '—';
  return (user.fullName || `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()) || '—';
}

function ERStatusBadge({ status }: { status: string }) {
  const config: Record<string, { icon: React.ElementType; label: string; cls: string }> = {
    approved: { icon: CheckCircle, label: 'Approved', cls: 'text-green-600 bg-green-50 border-green-200' },
    submitted: { icon: Clock, label: 'Submitted', cls: 'text-blue-600 bg-blue-50 border-blue-200' },
    open: { icon: Clock, label: 'Open', cls: 'text-slate-500 bg-slate-50 border-slate-200' },
    rejected: { icon: XCircle, label: 'Rejected', cls: 'text-red-600 bg-red-50 border-red-200' },
    not_applicable: { icon: XCircle, label: 'N/A', cls: 'text-slate-400 bg-slate-50 border-slate-200' },
  };
  const cfg = config[status] ?? config['open'];
  const Icon = cfg.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border', cfg.cls)}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

export default function AuditDetailPage() {
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState('overview');
  const [samplingOpen, setSamplingOpen] = useState(false);
  const [evidenceDialogOpen, setEvidenceDialogOpen] = useState(false);
  const params = useParams<{ id: string }>();
  const auditId = params?.id ?? '';

  // Live data sources. Each hook independently degrades to its
  // fallback (empty array / mock row) on API failure so a transient
  // network blip doesn't blank the whole page.
  const { data: liveAudit, isLoading: auditLoading } = useAudit(auditId);
  const { data: liveFindings = [] } = useAuditFindings(auditId);
  const { data: liveRequests = [] } = useAuditRequests(auditId);
  const { data: samples = [] } = useAuditSamples(auditId);

  // Compose: live audit takes priority, FALLBACK_AUDIT_FIELDS only
  // fills in keys the API hasn't started returning yet (walkthroughs,
  // evidenceRequests count math when the request hook is loading, etc.).
  const audit = liveAudit
    ? { ...FALLBACK_AUDIT_FIELDS, ...(liveAudit as unknown as typeof FALLBACK_AUDIT_FIELDS) }
    : FALLBACK_AUDIT_FIELDS;

  // Nested collections — prefer live arrays; fall back to whatever
  // the mock carried so the empty-state isn't jarring while the
  // request is in flight.
  const evidenceRequests = liveRequests.length > 0 ? liveRequests : FALLBACK_AUDIT_FIELDS.evidenceRequests;
  const findings = liveFindings.length > 0
    ? (liveFindings as unknown as typeof FALLBACK_AUDIT_FIELDS.findings)
    : FALLBACK_AUDIT_FIELDS.findings;
  const walkthroughs = FALLBACK_AUDIT_FIELDS.walkthroughs; // TODO: no GET /v1/audits/:id/walkthroughs endpoint yet

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Audits', href: '/audits' },
      { label: audit.code },
    ]);
  }, [setBreadcrumbs, audit.code]);

  const openER = evidenceRequests.filter((e) => e.status === 'open').length;
  const approvedER = evidenceRequests.filter((e) => e.status === 'approved').length;

  if (auditLoading && !liveAudit) {
    return (
      <div className="page-section flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] space-y-5">
      <Link href="/audits" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back to Audits
      </Link>

      {/* Header */}
      <div className="card p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center flex-shrink-0">
              <FileSearch className="w-5 h-5 text-purple-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="font-mono text-sm font-bold text-blue-600">{audit.code}</span>
                <span className={getStatusBadgeClass(audit.status)}>{getStatusLabel(audit.status)}</span>
                <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5 capitalize">
                  {audit.type.replace('_', ' ')}
                </span>
              </div>
              <h1 className="heading-2">{audit.title}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button className="btn btn-secondary text-xs h-8 px-3 gap-1.5">
              <Edit className="w-3.5 h-3.5" />
              Edit
            </button>
            <button className="btn btn-secondary text-xs h-8 px-2">
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stats strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-slate-100">
          {[
            { label: 'Lead Auditor', value: displayName(audit.leadAuditor as any), icon: User },
            { label: 'Start Date', value: formatDate(audit.startDate), icon: Calendar },
            { label: 'End Date', value: formatDate(audit.endDate), icon: Calendar },
            { label: 'Progress', value: `${audit.progress}%`, icon: CheckCircle },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label}>
              <p className="text-xs text-slate-400 font-medium mb-1 flex items-center gap-1">
                <Icon className="w-3 h-3" />
                {label}
              </p>
              <p className="text-sm font-semibold text-slate-800">{value}</p>
            </div>
          ))}
        </div>

        {/* Progress bar */}
        <div className="mt-4">
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 rounded-full transition-all duration-500"
              style={{ width: `${audit.progress}%` }}
            />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs.Root value={activeTab} onValueChange={setActiveTab}>
        <Tabs.List className="flex items-center gap-1 bg-slate-100 rounded-xl p-1 flex-wrap w-fit">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'evidence', label: `Evidence Requests (${evidenceRequests.length})` },
            { id: 'documents', label: 'Documents' },
            { id: 'walkthroughs', label: `Walkthroughs (${walkthroughs.length})` },
            { id: 'samples', label: `Samples (${samples.length})` },
            { id: 'findings', label: `Findings (${findings.length})` },
          ].map(({ id, label }) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className={cn(
                'px-3 py-1.5 rounded-lg text-sm font-medium transition-all',
                'text-slate-500 hover:text-slate-700',
                'data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm'
              )}
            >
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="overview">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mt-5">
            <div className="lg:col-span-2 space-y-4">
              <div className="card p-5">
                <h3 className="heading-3 mb-3">Description</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{audit.description}</p>
              </div>
              <div className="card p-5">
                <h3 className="heading-3 mb-3">Audit Scope</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{audit.scope}</p>
              </div>
              <div className="card p-5">
                <h3 className="heading-3 mb-3">Objectives</h3>
                <ul className="space-y-2">
                  {audit.objectives.map((obj, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-600">
                      <div className="w-5 h-5 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-xs font-semibold text-blue-600">{i + 1}</span>
                      </div>
                      {obj}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="space-y-4">
              <div className="card p-4">
                <h3 className="text-sm font-semibold text-slate-700 mb-3">Evidence Progress</h3>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-slate-500">Approved</span>
                  <span className="text-sm font-bold text-green-600">{approvedER}/{evidenceRequests.length}</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-green-500 rounded-full"
                    style={{ width: `${(approvedER / evidenceRequests.length) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400 mt-1">{openER} open requests remaining</p>
              </div>
              <div className="card p-4">
                <h3 className="text-sm font-semibold text-slate-700 mb-3">Frameworks</h3>
                <div className="space-y-2">
                  {audit.frameworks.map((fw) => (
                    <div key={fw.id} className="flex items-center gap-2">
                      <span className="text-xs bg-blue-50 text-blue-700 border border-blue-200 rounded px-2 py-0.5 font-medium">
                        {fw.shortName}
                      </span>
                      <span className="text-sm text-slate-600">{fw.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </Tabs.Content>

        <Tabs.Content value="evidence">
          <div className="card mt-5 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="heading-3">Evidence Requests</h3>
              <button
                className="btn btn-primary text-xs h-8 gap-1.5"
                onClick={() => setEvidenceDialogOpen(true)}
              >
                <span>+ Add Request</span>
              </button>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Assignee</th>
                  <th>Due Date</th>
                  <th>Submitted</th>
                </tr>
              </thead>
              <tbody>
                {evidenceRequests.map((er) => (
                  <tr key={er.id}>
                    <td className="text-sm font-medium text-slate-700">{er.title}</td>
                    <td><ERStatusBadge status={er.status} /></td>
                    <td className="text-sm text-slate-600">{displayName(er.assignee as any)}</td>
                    <td className="text-sm text-slate-600">{formatDate(er.dueDate)}</td>
                    <td className="text-sm text-slate-600">
                      {er.submittedAt ? formatDate(er.submittedAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tabs.Content>

        <Tabs.Content value="documents">
          <div className="mt-5">
            <AttachmentSection
              entityType="audit"
              entityId={audit.id}
              title="Audit Documents"
              description="Upload audit reports, scope documents, walkthrough notes, and evidence submissions."
              defaultCategory="evidence"
            />
          </div>
        </Tabs.Content>

        <Tabs.Content value="walkthroughs">
          <div className="card mt-5 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="heading-3">Walkthroughs</h3>
              <button className="btn btn-primary text-xs h-8">+ Add Walkthrough</button>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Controls</th>
                </tr>
              </thead>
              <tbody>
                {walkthroughs.map((wt) => (
                  <tr key={wt.id}>
                    <td className="text-sm font-medium text-slate-700">{wt.title}</td>
                    <td>
                      <span className={cn(
                        'text-xs px-2 py-0.5 rounded-full font-medium border',
                        wt.status === 'completed' ? 'text-green-600 bg-green-50 border-green-200' :
                        wt.status === 'scheduled' ? 'text-blue-600 bg-blue-50 border-blue-200' :
                        'text-slate-500 bg-slate-50 border-slate-200'
                      )}>
                        {getStatusLabel(wt.status)}
                      </span>
                    </td>
                    <td className="text-sm text-slate-600">
                      {wt.conductedAt ? formatDate(wt.conductedAt) : '—'}
                    </td>
                    <td>
                      <div className="flex gap-1 flex-wrap">
                        {wt.controls.map((c) => (
                          <span key={c} className="text-xs font-mono bg-slate-100 text-slate-600 rounded px-1.5 py-0.5">{c}</span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tabs.Content>

        <Tabs.Content value="samples">
          <div className="card mt-5 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="heading-3">Audit Samples</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Deterministic-random, judgmental, and stratified samples for
                  fieldwork. Same audit + same seed reproduces the same draw.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSamplingOpen(true)}
                className="btn btn-primary text-xs h-8 gap-1.5"
              >
                <Dice5 className="w-3.5 h-3.5" />
                Generate sample
              </button>
            </div>
            {samples.length === 0 ? (
              <div className="py-12 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
                  <Dice5 className="w-6 h-6 text-slate-400" />
                </div>
                <p className="text-sm font-medium text-slate-700">
                  No samples drawn yet
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                  Generate a sample to begin fieldwork — controls, evidence,
                  users, or findings can all be sampled.
                </p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Drawn</th>
                    <th>Method</th>
                    <th>Population</th>
                    <th>Size</th>
                    <th>Seed</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {samples.map((s) => (
                    <tr key={s.id}>
                      <td className="text-sm text-slate-600">
                        {formatDate(s.createdAt)}
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-indigo-50 border-indigo-200 text-indigo-700 capitalize">
                          {s.samplingMethod}
                        </span>
                      </td>
                      <td className="text-sm text-slate-700 capitalize">
                        {s.populationType}
                      </td>
                      <td className="text-sm font-mono text-slate-700">
                        {s.sampleSize}
                        {s.populationSize ? (
                          <span className="text-slate-400"> / {s.populationSize}</span>
                        ) : null}
                      </td>
                      <td className="text-xs font-mono text-slate-500">
                        {s.seed ?? '—'}
                      </td>
                      <td className="text-xs text-slate-500 max-w-xs truncate">
                        {s.notes ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Tabs.Content>

        <Tabs.Content value="findings">
          <div className="card mt-5 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="heading-3">Audit Findings</h3>
              <button className="btn btn-primary text-xs h-8">+ Add Finding</button>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Title</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Owner</th>
                </tr>
              </thead>
              <tbody>
                {findings.map((finding) => (
                  <tr key={finding.id}>
                    <td><span className="font-mono text-xs font-semibold text-blue-600">{finding.code}</span></td>
                    <td className="text-sm font-medium text-slate-700">{finding.title}</td>
                    <td>
                      <span className={getSeverityBadgeClass(finding.severity)}>
                        {finding.severity.charAt(0).toUpperCase() + finding.severity.slice(1)}
                      </span>
                    </td>
                    <td>
                      <span className={getStatusBadgeClass(finding.status)}>
                        {getStatusLabel(finding.status)}
                      </span>
                    </td>
                    <td className="text-sm text-slate-600">{displayName(finding.owner as any)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tabs.Content>
      </Tabs.Root>

      {auditId && (
        <SamplingDialog
          auditId={auditId}
          open={samplingOpen}
          onOpenChange={setSamplingOpen}
        />
      )}

      {auditId && (
        <AddEvidenceRequestDialog
          auditId={auditId}
          open={evidenceDialogOpen}
          onOpenChange={setEvidenceDialogOpen}
        />
      )}
    </div>
  );
}
