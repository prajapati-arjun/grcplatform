'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, AlertTriangle, Edit, MoreHorizontal, User, Calendar, Activity, Shield, Tag, Paperclip, Loader2 } from 'lucide-react';
import { AttachmentSection } from '@/components/attachments/attachment-section';
import * as Tabs from '@radix-ui/react-tabs';
import { cn, getStatusBadgeClass, getStatusLabel, getRiskScoreColor, getRiskScoreLabel, formatDate, formatRelativeTime } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useRisk } from '@/hooks/api/use-risks';

// Fallback shape for fields the API doesn't yet return (linked controls,
// score history timeline, per-row activity log). Spread UNDER the live
// risk so the UI doesn't crash on missing keys.
const FALLBACK_RISK_FIELDS = {
  id: '1', code: 'RSK-001',
  title: 'Ransomware Attack on Core Infrastructure',
  description: 'Sophisticated ransomware attacks could encrypt core business systems and databases, causing significant operational disruption, data loss, and financial damage. The risk includes both opportunistic attacks (commodity malware) and targeted attacks by advanced threat actors. The threat landscape has intensified with ransomware-as-a-service models lowering the barrier for attackers.',
  category: 'technology', status: 'open',
  owner: { id: 'u1', fullName: 'Sarah Chen', email: 'sarah@company.com' },
  inherentLikelihood: 4, inherentImpact: 5, inherentScore: 20,
  residualLikelihood: 2, residualImpact: 5, residualScore: 10,
  targetLikelihood: 1, targetImpact: 5,
  treatmentStrategy: 'mitigate',
  treatmentPlan: 'Implement endpoint detection and response (EDR), offline backups, network segmentation, and security awareness training. Conduct quarterly incident response drills.',
  reviewDate: '2026-06-01',
  tags: ['ransomware', 'infrastructure', 'critical'],
  createdAt: '2024-01-01T09:00:00Z',
  updatedAt: '2026-02-01T11:00:00Z',
  controls: [
    { id: 'c1', code: 'CTL-001', title: 'Multi-Factor Authentication Enforcement', health: 95 },
    { id: 'c2', code: 'CTL-003', title: 'Vulnerability Management Program', health: 61 },
    { id: 'c3', code: 'CTL-006', title: 'Incident Response Plan', health: 45 },
  ],
  history: [
    { date: '2026-02-01', inherentScore: 20, residualScore: 10, note: 'Q1 2026 review — EDR implemented.' },
    { date: '2025-11-01', inherentScore: 20, residualScore: 14, note: 'Q4 2025 review.' },
    { date: '2025-08-01', inherentScore: 20, residualScore: 16, note: 'Q3 2025 review.' },
  ],
  activity: [
    { id: 'a1', action: 'Residual score updated: 14 → 10', user: 'Sarah Chen', timestamp: '2026-02-01T11:00:00Z' },
    { id: 'a2', action: 'Control linked: CTL-006 Incident Response Plan', user: 'Sarah Chen', timestamp: '2026-01-15T09:00:00Z' },
    { id: 'a3', action: 'Treatment plan updated', user: 'James Park', timestamp: '2025-12-01T14:00:00Z' },
    { id: 'a4', action: 'Risk created', user: 'Admin', timestamp: '2024-01-01T09:00:00Z' },
  ],
};

function ScoreMatrix({ likelihood, impact, label }: { likelihood: number; impact: number; label: string }) {
  const score = likelihood * impact;
  const color = getRiskScoreColor(score);

  return (
    <div className="text-center">
      <p className="text-xs text-slate-400 mb-2">{label}</p>
      <div className="inline-flex flex-col gap-1">
        <div
          className="w-16 h-16 rounded-xl flex flex-col items-center justify-center text-white font-bold shadow-sm"
          style={{ backgroundColor: color }}
        >
          <span className="text-2xl">{score}</span>
          <span className="text-xs opacity-80">{likelihood}×{impact}</span>
        </div>
        <p className="text-xs font-medium" style={{ color }}>{getRiskScoreLabel(score)}</p>
      </div>
    </div>
  );
}

export default function RiskDetailPage() {
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState('overview');
  const params = useParams<{ id: string }>();
  const riskId = params?.id ?? '';

  const { data: liveRisk, isLoading: riskLoading } = useRisk(riskId);

  const risk = liveRisk
    ? { ...FALLBACK_RISK_FIELDS, ...(liveRisk as unknown as typeof FALLBACK_RISK_FIELDS) }
    : FALLBACK_RISK_FIELDS;

  // Linked controls come from the live `risk_control_links` relation
  // (GET /risks/:id includes them; snake→camel makes it `riskControlLinks`,
  // each link nesting the control). We map those to real control IDs so
  // the links navigate to actual controls — the old code rendered static
  // sample controls (CTL-001…) whose fake ids 404'd on click. Only fall
  // back to the sample set when there is no live risk at all (pure demo).
  const linkedControls = (() => {
    const links = (liveRisk as unknown as { riskControlLinks?: unknown })?.riskControlLinks;
    if (Array.isArray(links)) {
      return links
        .map((l: Record<string, any>) => ({
          id: String(l.control?.id ?? l.controlId ?? ''),
          code: l.control?.code ?? '—',
          title: l.control?.title ?? 'Untitled control',
          health: Number(l.control?.healthScore ?? l.control?.health_score ?? 0),
        }))
        .filter((c) => c.id);
    }
    return liveRisk ? [] : FALLBACK_RISK_FIELDS.controls;
  })();

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Risks', href: '/risks' },
      { label: risk.code },
    ]);
  }, [setBreadcrumbs, risk.code]);

  if (riskLoading && !liveRisk) {
    return (
      <div className="page-section flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] space-y-5">
      <Link href="/risks" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back to Risk Register
      </Link>

      {/* Header */}
      <div className="card p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-5 h-5 text-orange-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="font-mono text-sm font-bold text-blue-600">{risk.code}</span>
                <span className={getStatusBadgeClass(risk.status)}>{getStatusLabel(risk.status)}</span>
                <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5 capitalize">
                  {risk.category.replace('_', ' ')}
                </span>
              </div>
              <h1 className="heading-2">{risk.title}</h1>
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

        {/* Score strip */}
        <div className="flex items-center gap-8 mt-5 pt-4 border-t border-slate-100 flex-wrap">
          <ScoreMatrix likelihood={risk.inherentLikelihood} impact={risk.inherentImpact} label="Inherent Risk" />
          <div className="text-slate-300 text-2xl">→</div>
          <ScoreMatrix likelihood={risk.residualLikelihood} impact={risk.residualImpact} label="Residual Risk" />
          {risk.targetLikelihood && (
            <>
              <div className="text-slate-300 text-2xl">→</div>
              <ScoreMatrix likelihood={risk.targetLikelihood} impact={risk.targetImpact ?? 1} label="Target Risk" />
            </>
          )}

          <div className="ml-auto flex items-center gap-4 flex-wrap text-sm text-slate-600">
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-slate-400" />
              {risk.owner.fullName}
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              Review: {formatDate(risk.reviewDate)}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs.Root value={activeTab} onValueChange={setActiveTab}>
        <Tabs.List className="flex items-center gap-1 bg-slate-100 rounded-xl p-1 w-fit">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'controls', label: `Controls (${linkedControls.length})` },
            { id: 'attachments', label: 'Attachments' },
            { id: 'history', label: 'Score History' },
            { id: 'activity', label: 'Activity' },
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
                <p className="body-lg text-slate-600 leading-relaxed">{risk.description}</p>
              </div>
              <div className="card p-5">
                <h3 className="heading-3 mb-3">Treatment Plan</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{risk.treatmentPlan}</p>
                <div className="mt-3 flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Strategy:</span>
                  <span className="text-xs bg-blue-100 text-blue-700 rounded px-2 py-0.5 capitalize font-medium">
                    {risk.treatmentStrategy}
                  </span>
                </div>
              </div>
            </div>
            <div className="card p-5 space-y-4">
              <h3 className="heading-3">Details</h3>
              {[
                { label: 'Category', value: risk.category.replace('_', ' '), cls: 'capitalize' },
                { label: 'Treatment Strategy', value: risk.treatmentStrategy, cls: 'capitalize' },
                { label: 'Review Date', value: formatDate(risk.reviewDate) },
                { label: 'Created', value: formatDate(risk.createdAt) },
                { label: 'Last Updated', value: formatDate(risk.updatedAt) },
              ].map(({ label, value, cls }) => (
                <div key={label}>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-0.5">{label}</p>
                  <p className={cn('text-sm text-slate-800', cls)}>{value}</p>
                </div>
              ))}
              {risk.tags.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Tags</p>
                  <div className="flex flex-wrap gap-1.5">
                    {risk.tags.map((tag) => (
                      <span key={tag} className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5 flex items-center gap-1">
                        <Tag className="w-2.5 h-2.5" />
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </Tabs.Content>

        <Tabs.Content value="controls">
          <div className="card mt-5 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="heading-3">Linked Controls</h3>
              <button className="btn btn-secondary text-xs h-8 gap-1.5">
                <Shield className="w-3.5 h-3.5" />
                Link Control
              </button>
            </div>
            {linkedControls.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <Shield className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p className="text-sm text-slate-500">No controls linked to this risk yet.</p>
                <p className="text-xs text-slate-400 mt-1">Link a control to track how this risk is mitigated.</p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Title</th>
                    <th>Health</th>
                  </tr>
                </thead>
                <tbody>
                  {linkedControls.map((ctrl) => (
                    <tr key={ctrl.id}>
                      <td>
                        <Link href={`/controls/${ctrl.id}`} className="font-mono text-xs font-semibold text-blue-600 hover:underline">
                          {ctrl.code}
                        </Link>
                      </td>
                      <td>
                        <Link href={`/controls/${ctrl.id}`} className="text-sm font-medium text-slate-700 hover:text-blue-600">
                          {ctrl.title}
                        </Link>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={cn('h-full rounded-full', ctrl.health >= 80 ? 'bg-green-500' : ctrl.health >= 60 ? 'bg-yellow-400' : 'bg-red-500')}
                              style={{ width: `${ctrl.health}%` }}
                            />
                          </div>
                          <span className={cn('text-xs font-semibold', ctrl.health >= 80 ? 'text-green-600' : ctrl.health >= 60 ? 'text-yellow-600' : 'text-red-600')}>
                            {ctrl.health}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Tabs.Content>

        <Tabs.Content value="attachments">
          <div className="mt-5">
            <AttachmentSection
              entityType="risk"
              entityId={risk.id}
              title="Risk Documentation"
              description="Attach risk assessments, mitigation plans, treatment evidence, and supporting analysis."
              defaultCategory="assessment"
            />
          </div>
        </Tabs.Content>

        <Tabs.Content value="history">
          <div className="card p-5 mt-5 max-w-2xl">
            <h3 className="heading-3 mb-4">Risk Score History</h3>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Inherent Score</th>
                  <th>Residual Score</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {risk.history.map((h, idx) => (
                  <tr key={idx}>
                    <td className="text-sm text-slate-600">{formatDate(h.date)}</td>
                    <td>
                      <span className="font-bold text-sm" style={{ color: getRiskScoreColor(h.inherentScore) }}>
                        {h.inherentScore}
                      </span>
                    </td>
                    <td>
                      <span className="font-bold text-sm" style={{ color: getRiskScoreColor(h.residualScore) }}>
                        {h.residualScore}
                      </span>
                    </td>
                    <td className="text-sm text-slate-500">{h.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tabs.Content>

        <Tabs.Content value="activity">
          <div className="card p-5 mt-5 max-w-xl">
            <h3 className="heading-3 mb-5">Activity Log</h3>
            <div className="space-y-4">
              {risk.activity.map((item, idx) => (
                <div key={item.id} className="flex items-start gap-3">
                  <div className="flex flex-col items-center">
                    <div className="w-2 h-2 rounded-full bg-orange-400 mt-1.5" />
                    {idx < risk.activity.length - 1 && (
                      <div className="w-px flex-1 bg-slate-200 mt-1 min-h-[16px]" />
                    )}
                  </div>
                  <div className="flex-1 pb-1">
                    <p className="text-sm text-slate-700">{item.action}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-slate-500">{item.user}</span>
                      <span className="text-xs text-slate-400">{formatRelativeTime(item.timestamp)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
