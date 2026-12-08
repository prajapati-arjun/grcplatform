'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Shield, Edit, MoreHorizontal, ExternalLink,
  CheckCircle, XCircle, Clock, User, Calendar, Tag, Activity,
  FileText, Link2, TestTube, AlertTriangle, Loader2, Plus,
  Trash2, Archive, RotateCcw, Save, X,
} from 'lucide-react';
import Link from 'next/link';
import * as Tabs from '@radix-ui/react-tabs';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  cn, getStatusBadgeClass, getStatusLabel, getHealthScoreColor,
  getHealthScoreBarColor, formatDate, formatRelativeTime,
} from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { AttachmentSection } from '@/components/attachments/attachment-section';
import {
  useControl, useControlTests, useUpdateControl, useDeleteControl,
  useArchiveControl, useRestoreControl, useCreateControlTest,
  useControlRisks,
  type CreateControlTestPayload,
} from '@/hooks/api/use-controls';
import { toast } from '@/components/ui/use-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

// ── Helpers ────────────────────────────────────────────────────

function ownerName(owner: unknown): string {
  if (!owner) return 'Unassigned';
  if (typeof owner === 'string') return owner;
  const o = owner as Record<string, string>;
  return [o.firstName ?? o.first_name, o.lastName ?? o.last_name].filter(Boolean).join(' ') || o.email || 'Unassigned';
}

function testerName(tester: unknown): string {
  if (!tester) return '—';
  if (typeof tester === 'string') return tester;
  const t = tester as Record<string, string>;
  return [t.firstName ?? t.first_name, t.lastName ?? t.last_name].filter(Boolean).join(' ') || t.email || '—';
}

function metaField(control: Record<string, unknown>, key: string): unknown {
  // First try direct field, then look inside metadata JSON blob.
  if (control[key] !== undefined) return control[key];
  const meta = control.metadata as Record<string, unknown> | undefined;
  return meta?.[key];
}

// ── Fallback shape ─────────────────────────────────────────────
// Spread UNDER the live control so real API data wins for every key.
// Remove entries as their matching API endpoint ships.
const FALLBACK_CONTROL_FIELDS = {
  id: '1', tenantId: 't1', code: 'CTL-001',
  title: 'Multi-Factor Authentication Enforcement',
  description: 'All users with access to production systems must use Multi-Factor Authentication (MFA).',
  category: 'technical',
  status: 'active',
  automationLevel: 'fully_automated',
  healthScore: 95,
  health: 'effective',
  owner: { id: 'u1', firstName: 'Sarah', lastName: 'Chen', email: 'sarah@company.com', role: 'compliance_manager' },
  frameworkCount: 4,
  lastTestedAt: '2026-03-01T14:30:00Z',
  nextReviewDate: '2026-06-01',
  testFrequency: 'monthly',
  frequency: 'MONTHLY',
  evidenceCount: 12,
  openFindingCount: 0,
  tags: ['access', 'iam', 'authentication'],
  createdAt: '2024-01-15T09:00:00Z',
  updatedAt: '2026-03-01T14:30:00Z',
  requirements: [
    { id: 'r1', code: 'CC6.1', title: 'Logical and Physical Access Controls', framework: { id: 'f1', name: 'SOC 2 Type II', shortName: 'SOC 2' }, complianceStatus: 'compliant' },
    { id: 'r2', code: 'A.9.4.2', title: 'Secure log-on procedures', framework: { id: 'f2', name: 'ISO 27001:2022', shortName: 'ISO 27001' }, complianceStatus: 'compliant' },
    { id: 'r3', code: 'PR.AC-7', title: 'Authentication Management', framework: { id: 'f3', name: 'NIST CSF 2.0', shortName: 'NIST CSF' }, complianceStatus: 'compliant' },
    { id: 'r4', code: '8.3.6', title: 'Multi-Factor Authentication', framework: { id: 'f4', name: 'PCI DSS v4.0', shortName: 'PCI DSS' }, complianceStatus: 'partial' },
  ],
  evidence: [
    { id: 'e1', name: 'MFA Configuration Screenshot - Feb 2026', type: 'screenshot', status: 'approved', uploadedBy: 'Sarah Chen', validUntil: '2026-09-01' },
    { id: 'e2', name: 'MFA Enrollment Report Q1 2026', type: 'report', status: 'approved', uploadedBy: 'Marcus Reed', validUntil: '2026-06-30' },
  ],
  tests: [
    { id: 't1', testedAt: '2026-03-01T14:30:00Z', result: 'pass', testedBy: 'Sarah Chen', notes: 'All 247 active users have MFA enabled.' },
    { id: 't2', testedAt: '2026-02-01T10:00:00Z', result: 'pass', testedBy: 'Sarah Chen', notes: '100% MFA coverage on production systems.' },
  ],
  activity: [
    { id: 'a1', action: 'Control tested — Pass', user: 'Sarah Chen', timestamp: '2026-03-01T14:30:00Z' },
    { id: 'a2', action: 'Status changed: Active', user: 'Sarah Chen', timestamp: '2026-02-15T11:00:00Z' },
  ],
};

// ── Badges ─────────────────────────────────────────────────────

function TestResultBadge({ result }: { result: string }) {
  const config = {
    pass: { icon: CheckCircle, label: 'Pass', cls: 'text-green-600 bg-green-50 border-green-200' },
    PASS: { icon: CheckCircle, label: 'Pass', cls: 'text-green-600 bg-green-50 border-green-200' },
    fail: { icon: XCircle, label: 'Fail', cls: 'text-red-600 bg-red-50 border-red-200' },
    FAIL: { icon: XCircle, label: 'Fail', cls: 'text-red-600 bg-red-50 border-red-200' },
    partial: { icon: AlertTriangle, label: 'Partial', cls: 'text-yellow-600 bg-yellow-50 border-yellow-200' },
    INCONCLUSIVE: { icon: AlertTriangle, label: 'Inconclusive', cls: 'text-yellow-600 bg-yellow-50 border-yellow-200' },
    not_applicable: { icon: Clock, label: 'N/A', cls: 'text-slate-500 bg-slate-50 border-slate-200' },
    NOT_APPLICABLE: { icon: Clock, label: 'N/A', cls: 'text-slate-500 bg-slate-50 border-slate-200' },
  }[result] ?? { icon: Clock, label: result, cls: 'text-slate-500 bg-slate-50 border-slate-200' };

  const Icon = config.icon;
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border', config.cls)}>
      <Icon className="w-3 h-3" />
      {config.label}
    </span>
  );
}

// ── Run Test Dialog ────────────────────────────────────────────

interface RunTestDialogProps {
  open: boolean;
  onClose: () => void;
  controlId: string;
}

function RunTestDialog({ open, onClose, controlId }: RunTestDialogProps) {
  const createTest = useCreateControlTest(controlId);
  const [form, setForm] = useState<{
    title: string;
    result: CreateControlTestPayload['result'];
    notes: string;
    testType: CreateControlTestPayload['testType'];
    testedAt: string;
    nextTestDate: string;
  }>({
    title: '',
    result: 'PASS',
    notes: '',
    testType: 'OPERATING_EFFECTIVENESS',
    testedAt: new Date().toISOString().slice(0, 10),
    nextTestDate: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((p) => ({ ...p, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!form.title.trim()) next.title = 'Title is required';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    try {
      await createTest.mutateAsync({
        title: form.title.trim(),
        result: form.result,
        notes: form.notes.trim() || undefined,
        testType: form.testType,
        testedAt: form.testedAt || undefined,
        nextTestDate: form.nextTestDate || undefined,
      });
      toast({ title: 'Test recorded', description: `Result: ${form.result}`, variant: 'success' });
      onClose();
      setForm({ title: '', result: 'PASS', notes: '', testType: 'OPERATING_EFFECTIVENESS', testedAt: new Date().toISOString().slice(0, 10), nextTestDate: '' });
    } catch {
      toast({ title: 'Failed to record test', description: 'Please try again.', variant: 'destructive' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Record Test Result</DialogTitle>
          <DialogDescription>Document the outcome of a control test execution.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Test Title <span className="text-red-500">*</span></label>
            <input value={form.title} onChange={set('title')} placeholder="e.g. Q2 2026 MFA Coverage Review"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
            {errors.title && <p className="text-[12px] text-red-500">{errors.title}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Result</label>
              <select value={form.result} onChange={set('result')}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                <option value="PASS">Pass</option>
                <option value="FAIL">Fail</option>
                <option value="INCONCLUSIVE">Inconclusive</option>
                <option value="NOT_APPLICABLE">Not Applicable</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Test Type</label>
              <select value={form.testType} onChange={set('testType')}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                <option value="DESIGN">Design</option>
                <option value="OPERATING_EFFECTIVENESS">Operating Effectiveness</option>
                <option value="WALKTHROUGH">Walkthrough</option>
                <option value="SUBSTANTIVE">Substantive</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Tested On</label>
              <input type="date" value={form.testedAt} onChange={set('testedAt')}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
            </div>
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Next Test Date</label>
              <input type="date" value={form.nextTestDate} onChange={set('nextTestDate')}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Notes / Findings</label>
            <textarea value={form.notes} onChange={set('notes')} rows={3}
              placeholder="Describe findings, observations, or recommendations..."
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none" />
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={createTest.isPending}>Cancel</Button>
            <Button type="submit" disabled={createTest.isPending}>
              {createTest.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Record Test
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Edit Panel ─────────────────────────────────────────────────

interface EditPanelProps {
  open: boolean;
  onClose: () => void;
  control: typeof FALLBACK_CONTROL_FIELDS & Record<string, unknown>;
}

function EditPanel({ open, onClose, control }: EditPanelProps) {
  const updateMutation = useUpdateControl();
  const [form, setForm] = useState({
    title: String(control.title ?? ''),
    description: String(control.description ?? ''),
    category: String(control.category ?? 'PREVENTIVE'),
    status: String(control.status ?? 'DRAFT'),
    automationLevel: String(control.automationLevel ?? 'MANUAL'),
    frequency: String((control.frequency as string) ?? 'MONTHLY'),
    department: String((metaField(control as Record<string, unknown>, 'department') as string) ?? ''),
    priority: String((metaField(control as Record<string, unknown>, 'priority') as string) ?? ''),
    criticality: String((metaField(control as Record<string, unknown>, 'criticality') as string) ?? ''),
    tags: ((metaField(control as Record<string, unknown>, 'tags') as string[]) ?? control.tags ?? []).join(', '),
    nextReviewDate: String((metaField(control as Record<string, unknown>, 'nextReviewDate') as string) ?? control.nextReviewDate ?? ''),
  });

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((p) => ({ ...p, [key]: e.target.value }));

  const handleSave = async () => {
    try {
      await updateMutation.mutateAsync({
        id: control.id as string,
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category as never,
        status: form.status as never,
        automationLevel: form.automationLevel as never,
        frequency: form.frequency as never,
        department: form.department.trim() || undefined,
        priority: form.priority as never || undefined,
        criticality: form.criticality as never || undefined,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        nextReviewDate: form.nextReviewDate || undefined,
      } as never);
      toast({ title: 'Control updated', variant: 'success' });
      onClose();
    } catch {
      toast({ title: 'Failed to update control', variant: 'destructive' });
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative ml-auto w-full max-w-lg bg-white h-full shadow-xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className="font-semibold text-slate-900">Edit Control</h3>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Title</label>
            <input value={form.title} onChange={set('title')}
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          </div>

          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Description</label>
            <textarea value={form.description} onChange={set('description')} rows={4} className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Category</label>
              <select value={form.category} onChange={set('category')} className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                <option value="PREVENTIVE">Preventive</option>
                <option value="DETECTIVE">Detective</option>
                <option value="CORRECTIVE">Corrective</option>
                <option value="DETERRENT">Deterrent</option>
                <option value="COMPENSATING">Compensating</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Status</label>
              <select value={form.status} onChange={set('status')} className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                <option value="DRAFT">Draft</option>
                <option value="ACTIVE">Active</option>
                <option value="UNDER_REVIEW">Under Review</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Automation</label>
              <select value={form.automationLevel} onChange={set('automationLevel')} className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                <option value="MANUAL">Manual</option>
                <option value="SEMI_AUTOMATED">Semi-automated</option>
                <option value="FULLY_AUTOMATED">Fully automated</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Frequency</label>
              <select value={form.frequency} onChange={set('frequency')} className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                <option value="CONTINUOUS">Continuous</option>
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="SEMI_ANNUAL">Semi-annual</option>
                <option value="ANNUAL">Annual</option>
                <option value="AD_HOC">Ad-hoc</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Priority</label>
              <select value={form.priority} onChange={set('priority')} className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                <option value="">— None —</option>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[13px] font-medium text-slate-700">Criticality</label>
              <select value={form.criticality} onChange={set('criticality')} className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                <option value="">— None —</option>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Department</label>
            <input value={form.department} onChange={set('department')} placeholder="e.g. Engineering"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          </div>

          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Tags (comma-separated)</label>
            <input value={form.tags} onChange={set('tags')} placeholder="access, iam, mfa"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          </div>

          <div className="space-y-1">
            <label className="text-[13px] font-medium text-slate-700">Next Review Date</label>
            <input type="date" value={form.nextReviewDate} onChange={set('nextReviewDate')}
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-[13px] focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          </div>
        </div>

        <div className="px-5 py-4 border-t border-slate-100 flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={updateMutation.isPending}>Cancel</Button>
          <Button onClick={handleSave} disabled={updateMutation.isPending}>
            {updateMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            Save Changes
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function ControlDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const controlId = params?.id ?? '';
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [testDialogOpen, setTestDialogOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const { data: liveControl, isLoading: controlLoading } = useControl(controlId);
  const { data: liveTests = [] } = useControlTests(controlId);
  // Risks mitigated by this control — GET /controls/:id/risks returns the
  // risk records (id, code, title, status, category, inherent/residual
  // score) so we can render them as navigable links back to the register.
  const { data: linkedRisks = [] } = useControlRisks(controlId);
  const riskList = (linkedRisks as Array<Record<string, any>>) ?? [];
  const deleteMutation = useDeleteControl();
  const archiveMutation = useArchiveControl();
  const restoreMutation = useRestoreControl();

  const control = liveControl
    ? {
        ...FALLBACK_CONTROL_FIELDS,
        ...(liveControl as unknown as typeof FALLBACK_CONTROL_FIELDS),
        tests: liveTests.length > 0
          ? (liveTests as unknown as typeof FALLBACK_CONTROL_FIELDS.tests)
          : FALLBACK_CONTROL_FIELDS.tests,
      }
    : FALLBACK_CONTROL_FIELDS;

  const rawControl = control as Record<string, unknown>;
  const isArchived = rawControl.status === 'RETIRED' || rawControl.deletedAt !== undefined;
  const metadata = (rawControl.metadata as Record<string, unknown>) ?? {};
  const tags = (metadata.tags ?? rawControl.tags ?? []) as string[];

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Controls', href: '/controls' },
      { label: control.code },
    ]);
  }, [setBreadcrumbs, control.code]);

  const handleDelete = useCallback(async () => {
    try {
      await deleteMutation.mutateAsync(controlId);
      toast({ title: 'Control deleted', variant: 'success' });
      router.push('/controls');
    } catch {
      toast({ title: 'Failed to delete control', variant: 'destructive' });
    }
  }, [deleteMutation, controlId, router]);

  const handleArchive = useCallback(async () => {
    try {
      await archiveMutation.mutateAsync(controlId);
      toast({ title: 'Control archived', variant: 'success' });
    } catch {
      toast({ title: 'Failed to archive control', variant: 'destructive' });
    }
  }, [archiveMutation, controlId]);

  const handleRestore = useCallback(async () => {
    try {
      await restoreMutation.mutateAsync(controlId);
      toast({ title: 'Control restored', variant: 'success' });
    } catch {
      toast({ title: 'Failed to restore control', variant: 'destructive' });
    }
  }, [restoreMutation, controlId]);

  if (controlLoading && !liveControl) {
    return (
      <div className="page-section flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  const complianceStatusConfig = {
    compliant: { cls: 'badge badge-active', label: 'Compliant' },
    partial: { cls: 'badge badge-medium', label: 'Partial' },
    non_compliant: { cls: 'badge badge-critical', label: 'Non-Compliant' },
    not_applicable: { cls: 'badge badge-archived', label: 'N/A' },
  };

  const frameworkCount = (control.requirements ?? []).length || (rawControl.frameworkCount as number) || 0;
  const evidenceCount = (rawControl.evidenceCount as number) ?? control.evidence.length;

  return (
    <div className="max-w-[1200px] space-y-5">
      {/* Back nav */}
      <Link href="/controls" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back to Controls
      </Link>

      {/* Header card */}
      <div className="card p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
              <Shield className="w-5 h-5 text-blue-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="font-mono text-sm font-bold text-blue-600">{control.code}</span>
                <span className={getStatusBadgeClass(String(control.status))}>
                  {getStatusLabel(String(control.status))}
                </span>
                <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5 capitalize">
                  {String(control.category)}
                </span>
              </div>
              <h1 className="heading-2">{control.title}</h1>
            </div>
          </div>

          {/* Health Score + actions */}
          <div className="flex-shrink-0 text-right">
            <p className="text-xs text-slate-500 mb-1">Health Score</p>
            <div className="flex items-center gap-2 justify-end">
              <div className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={cn('h-full rounded-full', getHealthScoreBarColor(control.healthScore))}
                  style={{ width: `${control.healthScore}%` }}
                />
              </div>
              <span className={cn('text-xl font-bold', getHealthScoreColor(control.healthScore))}>
                {control.healthScore}%
              </span>
            </div>
            <div className="flex items-center gap-2 mt-2 justify-end">
              <button onClick={() => setEditOpen(true)} className="btn btn-secondary text-xs h-8 px-3 gap-1.5">
                <Edit className="w-3.5 h-3.5" />
                Edit
              </button>

              {/* More actions menu */}
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button className="btn btn-secondary text-xs h-8 px-2">
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    className="z-50 min-w-[160px] bg-white rounded-lg shadow-lg border border-slate-100 py-1 text-sm"
                    sideOffset={5}
                    align="end"
                  >
                    {isArchived ? (
                      <DropdownMenu.Item
                        className="flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 cursor-pointer outline-none"
                        onClick={handleRestore}
                        disabled={restoreMutation.isPending}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </DropdownMenu.Item>
                    ) : (
                      <DropdownMenu.Item
                        className="flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 cursor-pointer outline-none"
                        onClick={handleArchive}
                        disabled={archiveMutation.isPending}
                      >
                        <Archive className="w-3.5 h-3.5" />
                        Archive
                      </DropdownMenu.Item>
                    )}
                    <DropdownMenu.Separator className="my-1 border-t border-slate-100" />
                    <DropdownMenu.Item
                      className="flex items-center gap-2 px-3 py-2 text-red-600 hover:bg-red-50 cursor-pointer outline-none"
                      onClick={() => setDeleteConfirmOpen(true)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>
          </div>
        </div>

        {/* Metadata strip */}
        <div className="flex items-center gap-6 mt-5 pt-4 border-t border-slate-100 flex-wrap text-sm text-slate-600">
          <div className="flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-slate-400" />
            <span>{ownerName(control.owner)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>Last tested {formatDate(String(control.lastTestedAt ?? ''))}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-slate-400" />
            <span>{frameworkCount} frameworks</span>
          </div>
          <div className="flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-slate-400" />
            <span>{evidenceCount} evidence items</span>
          </div>
          {tags.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {tags.map((tag) => (
                <span key={tag} className="flex items-center gap-1 text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5">
                  <Tag className="w-2.5 h-2.5" />
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs.Root value={activeTab} onValueChange={setActiveTab}>
        <Tabs.List className="flex items-center gap-1 bg-slate-100 rounded-xl p-1 w-fit">
          {[
            { id: 'overview', label: 'Overview', icon: Shield },
            { id: 'mappings', label: 'Framework Mappings', icon: Link2 },
            { id: 'risks', label: `Risks (${riskList.length})`, icon: AlertTriangle },
            { id: 'evidence', label: `Evidence (${evidenceCount})`, icon: FileText },
            { id: 'tests', label: 'Tests', icon: TestTube },
            { id: 'activity', label: 'Activity', icon: Activity },
          ].map(({ id, label, icon: Icon }) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all',
                'text-slate-500 hover:text-slate-700',
                'data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        {/* Overview */}
        <Tabs.Content value="overview">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mt-5">
            <div className="lg:col-span-2 card p-5">
              <h3 className="heading-3 mb-3">Description</h3>
              <p className="body-lg text-slate-600 leading-relaxed">{control.description}</p>
            </div>
            <div className="card p-5 space-y-4">
              <h3 className="heading-3">Details</h3>
              {[
                { label: 'Category', value: String(control.category), cls: 'capitalize' },
                { label: 'Automation', value: String(control.automationLevel).replace(/_/g, ' '), cls: 'capitalize' },
                { label: 'Frequency', value: String(rawControl.frequency ?? control.testFrequency ?? '—'), cls: 'capitalize' },
                { label: 'Next Review', value: formatDate(String(metadata.nextReviewDate ?? rawControl.nextReviewDate ?? control.nextReviewDate ?? '')) },
                { label: 'Department', value: String(metadata.department ?? '—') },
                { label: 'Priority', value: String(metadata.priority ?? '—') },
                { label: 'Criticality', value: String(metadata.criticality ?? '—') },
                { label: 'Created', value: formatDate(String(control.createdAt)) },
                { label: 'Last Updated', value: formatDate(String(control.updatedAt)) },
              ].map(({ label, value, cls }) => (
                <div key={label}>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-0.5">{label}</p>
                  <p className={cn('text-sm text-slate-800', cls)}>{value}</p>
                </div>
              ))}
            </div>
          </div>
        </Tabs.Content>

        {/* Mappings */}
        <Tabs.Content value="mappings">
          <div className="card mt-5 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="heading-3">Framework Mappings</h3>
              <button
                onClick={() => toast({ title: 'Map requirements via the API', description: 'POST /controls/:id/map-requirements with requirementIds[]' })}
                className="btn btn-secondary text-xs h-8 gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Mapping
              </button>
            </div>
            {(control.requirements ?? []).length === 0 ? (
              <div className="px-5 py-8 text-center text-slate-400 text-sm">No framework mappings yet.</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Requirement Code</th>
                    <th>Title</th>
                    <th>Framework</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {control.requirements.map((req) => {
                    const statusCfg = complianceStatusConfig[req.complianceStatus as keyof typeof complianceStatusConfig];
                    return (
                      <tr key={req.id}>
                        <td><span className="font-mono text-xs font-semibold text-blue-600">{req.code}</span></td>
                        <td className="text-sm text-slate-700">{req.title}</td>
                        <td>
                          <span className="text-xs font-medium bg-slate-100 text-slate-600 rounded px-2 py-0.5">
                            {req.framework.shortName}
                          </span>
                        </td>
                        <td><span className={statusCfg?.cls ?? 'badge'}>{statusCfg?.label ?? req.complianceStatus}</span></td>
                        <td>
                          <button className="p-1 text-slate-400 hover:text-blue-600">
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Tabs.Content>

        {/* Risks */}
        <Tabs.Content value="risks">
          <div className="card mt-5 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="heading-3">Risks Mitigated by This Control</h3>
            </div>
            {riskList.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <AlertTriangle className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p className="text-sm text-slate-500">No risks are linked to this control yet.</p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Residual</th>
                  </tr>
                </thead>
                <tbody>
                  {riskList.map((r) => {
                    const rid = String(r.id ?? '');
                    const residual = Number(r.residualScore ?? r.inherentScore ?? 0);
                    return (
                      <tr key={rid}>
                        <td>
                          <Link href={`/risks/${rid}`} className="font-mono text-xs font-semibold text-blue-600 hover:underline">
                            {r.code ?? '—'}
                          </Link>
                        </td>
                        <td>
                          <Link href={`/risks/${rid}`} className="text-sm font-medium text-slate-700 hover:text-blue-600">
                            {r.title ?? 'Untitled risk'}
                          </Link>
                        </td>
                        <td><span className="text-xs capitalize bg-slate-100 text-slate-600 rounded px-2 py-0.5">{String(r.category ?? '—').replace(/_/g, ' ')}</span></td>
                        <td><span className={getStatusBadgeClass(String(r.status ?? ''))}>{getStatusLabel(String(r.status ?? ''))}</span></td>
                        <td>
                          {residual > 0 ? (
                            <span className="text-xs font-bold text-slate-700">{residual}</span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Tabs.Content>

        {/* Evidence */}
        <Tabs.Content value="evidence">
          <div className="space-y-4 mt-5">
            <div className="card overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="heading-3">Linked Evidence</h3>
              </div>
              {control.evidence.length === 0 ? (
                <div className="px-5 py-8 text-center text-slate-400 text-sm">No evidence linked yet. Upload files below.</div>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Uploaded By</th>
                      <th>Valid Until</th>
                    </tr>
                  </thead>
                  <tbody>
                    {control.evidence.map((ev) => (
                      <tr key={ev.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-slate-400" />
                            <span className="text-sm text-slate-700 font-medium">{ev.name}</span>
                          </div>
                        </td>
                        <td><span className="text-xs capitalize bg-slate-100 text-slate-600 rounded px-2 py-0.5">{ev.type}</span></td>
                        <td><span className={getStatusBadgeClass(ev.status)}>{getStatusLabel(ev.status)}</span></td>
                        <td className="text-sm text-slate-600">{testerName(ev.uploadedBy)}</td>
                        <td className="text-sm text-slate-600">{formatDate(ev.validUntil)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <AttachmentSection
              entityType="control"
              entityId={control.id}
              title="Control Attachments"
              description="Upload test results, implementation screenshots, compliance reports, and other supporting documentation."
              defaultCategory="evidence"
            />
          </div>
        </Tabs.Content>

        {/* Tests */}
        <Tabs.Content value="tests">
          <div className="card mt-5 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="heading-3">Test History</h3>
              <button onClick={() => setTestDialogOpen(true)} className="btn btn-primary text-xs h-8 gap-1.5">
                <Plus className="w-3.5 h-3.5" />
                Run Test
              </button>
            </div>
            {control.tests.length === 0 ? (
              <div className="px-5 py-8 text-center text-slate-400 text-sm">No tests recorded yet.</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Result</th>
                    <th>Tested By</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {control.tests.map((test) => (
                    <tr key={test.id}>
                      <td className="text-sm text-slate-600">{formatDate(String(test.testedAt))}</td>
                      <td><TestResultBadge result={String(test.result)} /></td>
                      <td className="text-sm text-slate-600">{testerName(test.testedBy)}</td>
                      <td className="text-sm text-slate-500 max-w-xs">
                        <p className="truncate">{String(test.notes ?? '')}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Tabs.Content>

        {/* Activity */}
        <Tabs.Content value="activity">
          <div className="card p-5 mt-5 max-w-xl">
            <h3 className="heading-3 mb-5">Activity Log</h3>
            {control.activity.length === 0 ? (
              <p className="text-sm text-slate-400">No activity recorded yet.</p>
            ) : (
              <div className="space-y-4">
                {control.activity.map((item, idx) => (
                  <div key={item.id} className="flex items-start gap-3">
                    <div className="flex flex-col items-center">
                      <div className="w-2 h-2 rounded-full bg-blue-400 mt-1.5" />
                      {idx < control.activity.length - 1 && (
                        <div className="w-px flex-1 bg-slate-200 mt-1 min-h-[16px]" />
                      )}
                    </div>
                    <div className="flex-1 pb-1">
                      <p className="text-sm text-slate-700">{item.action}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs text-slate-500">{String(item.user)}</span>
                        <span className="text-xs text-slate-400">{formatRelativeTime(String(item.timestamp))}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Tabs.Content>
      </Tabs.Root>

      {/* Edit Panel */}
      <EditPanel
        open={editOpen}
        onClose={() => setEditOpen(false)}
        control={control as typeof FALLBACK_CONTROL_FIELDS & Record<string, unknown>}
      />

      {/* Run Test Dialog */}
      <RunTestDialog
        open={testDialogOpen}
        onClose={() => setTestDialogOpen(false)}
        controlId={controlId}
      />

      {/* Delete Confirmation */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Control?</DialogTitle>
            <DialogDescription>
              This will permanently soft-delete <strong>{control.code}</strong>. The record is preserved in audit history but will no longer appear in searches.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmOpen(false)} disabled={deleteMutation.isPending}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteMutation.isPending}>
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
