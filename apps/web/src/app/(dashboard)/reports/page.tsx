'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  FileText,
  Download,
  FileSpreadsheet,
  Shield,
  AlertTriangle,
  Bug,
  FolderCheck,
  ClipboardList,
  BarChart3,
  Eye,
  Plus,
  TrendingUp,
  TrendingDown,
  Calendar,
  Clock,
  Search,
  CheckCircle2,
  Bookmark,
  BookmarkCheck,
  Timer,
  Play,
  Pause,
  RefreshCw,
  Send,
  Settings2,
  Layers,
  Users,
  Building2,
  Scale,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import { cn, formatDate, formatRelativeTime } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useLiveControls,
  useLiveFindings,
  useLiveRisks,
  useLiveEvidence,
  useLiveAudits,
  useLiveFrameworks,
  useLiveExceptions,
} from '@/hooks/api/use-live-data';
import { useDownloadReport } from '@/hooks/api/use-reports';
import { GenerateReportDialog, type ReportType, type GeneratedReport } from '@/components/reports/generate-report-dialog';
import { ReportCard } from '@/components/reports/report-card';
import { ScheduledReports, type ScheduledReportItem } from '@/components/reports/scheduled-reports';
import { ReportPreview } from '@/components/reports/report-preview';

const ReactECharts = dynamic(() => import('echarts-for-react'), { ssr: false });

// All dataset constants (CONTROLS, FINDINGS, RISKS, EVIDENCE, AUDITS, EXCEPTIONS,
// COMPLIANCE_FRAMEWORKS) are populated from the live hooks inside the page
// component so they automatically refresh with the backend.

// ── Report Templates ─────────────────────────────────────────────────────────

interface ReportTemplate {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  color: string;
  bgColor: string;
  borderColor: string;
  category: string;
  dataPoints: string;
  estimatedTime: string;
  formats: string[];
  reportType: ReportType;
  lastGenerated?: string;
  generatedCount: number;
}

interface ReportTemplateCounts {
  frameworks: number;
  openFindings: number;
  risks: number;
  evidence: number;
  controls: number;
  audits: number;
  vendors: number;
  exceptions: number;
}

function makeReportTemplates(counts: ReportTemplateCounts): ReportTemplate[] {
  return [
  {
    id: 'compliance-summary',
    title: 'Compliance Summary',
    description: 'Cross-framework compliance posture, gap analysis, and remediation progress across all active frameworks.',
    icon: Shield,
    color: 'text-indigo-600',
    bgColor: 'bg-indigo-50',
    borderColor: 'border-indigo-200',
    category: 'Compliance',
    dataPoints: `${counts.frameworks} frameworks`,
    estimatedTime: '~15 sec',
    formats: ['PDF', 'XLSX'],
    reportType: 'compliance-posture',
    lastGenerated: '2026-03-15T10:30:00Z',
    generatedCount: 12,
  },
  {
    id: 'open-findings',
    title: 'Open Findings',
    description: 'All active findings by severity, SLA status, ownership, remediation timeline, and source breakdown.',
    icon: Bug,
    color: 'text-red-600',
    bgColor: 'bg-red-50',
    borderColor: 'border-red-200',
    category: 'Security',
    dataPoints: `${counts.openFindings} open`,
    estimatedTime: '~10 sec',
    formats: ['PDF', 'XLSX', 'CSV'],
    reportType: 'evidence-status',
    lastGenerated: '2026-03-14T14:15:00Z',
    generatedCount: 8,
  },
  {
    id: 'risk-register',
    title: 'Risk Register',
    description: 'Full risk register with inherent/residual scoring, treatment plans, risk owners, and heatmap data.',
    icon: AlertTriangle,
    color: 'text-orange-600',
    bgColor: 'bg-orange-50',
    borderColor: 'border-orange-200',
    category: 'Risk',
    dataPoints: `${counts.risks} risks`,
    estimatedTime: '~12 sec',
    formats: ['PDF', 'XLSX'],
    reportType: 'risk-register',
    lastGenerated: '2026-02-28T16:45:00Z',
    generatedCount: 6,
  },
  {
    id: 'evidence-status',
    title: 'Evidence Status',
    description: 'Evidence collection progress, review pipeline, coverage gaps, and freshness windows per control.',
    icon: FolderCheck,
    color: 'text-emerald-600',
    bgColor: 'bg-emerald-50',
    borderColor: 'border-emerald-200',
    category: 'Evidence',
    dataPoints: `${counts.evidence} items`,
    estimatedTime: '~8 sec',
    formats: ['PDF', 'XLSX', 'CSV'],
    reportType: 'evidence-status',
    lastGenerated: '2026-03-12T11:20:00Z',
    generatedCount: 5,
  },
  {
    id: 'control-effectiveness',
    title: 'Control Effectiveness',
    description: 'Control health, test results, automation level, failure trends, and compensating control status.',
    icon: ShieldCheck,
    color: 'text-cyan-600',
    bgColor: 'bg-cyan-50',
    borderColor: 'border-cyan-200',
    category: 'Controls',
    dataPoints: `${counts.controls} controls`,
    estimatedTime: '~10 sec',
    formats: ['PDF', 'XLSX'],
    reportType: 'compliance-posture',
    generatedCount: 3,
  },
  {
    id: 'audit-readiness',
    title: 'Audit Readiness',
    description: 'Active audit progress, evidence requests, walkthrough status, and finding remediation per audit.',
    icon: ClipboardList,
    color: 'text-purple-600',
    bgColor: 'bg-purple-50',
    borderColor: 'border-purple-200',
    category: 'Audit',
    dataPoints: `${counts.audits} audits`,
    estimatedTime: '~12 sec',
    formats: ['PDF'],
    reportType: 'audit-summary',
    lastGenerated: '2026-03-01T11:20:00Z',
    generatedCount: 4,
  },
  {
    id: 'vendor-risk',
    title: 'Vendor Risk',
    description: 'Third-party vendor risk assessments, due diligence status, SLA compliance, and risk concentration.',
    icon: Building2,
    color: 'text-amber-600',
    bgColor: 'bg-amber-50',
    borderColor: 'border-amber-200',
    category: 'Vendor',
    dataPoints: `${counts.vendors} vendors`,
    estimatedTime: '~8 sec',
    formats: ['PDF', 'XLSX'],
    reportType: 'vendor-risk',
    lastGenerated: '2026-02-20T08:00:00Z',
    generatedCount: 2,
  },
  {
    id: 'exception-register',
    title: 'Exception Register',
    description: 'Policy exceptions with business justification, compensating controls, expiry, and renewal status.',
    icon: Scale,
    color: 'text-pink-600',
    bgColor: 'bg-pink-50',
    borderColor: 'border-pink-200',
    category: 'Exceptions',
    dataPoints: `${counts.exceptions} exceptions`,
    estimatedTime: '~6 sec',
    formats: ['PDF', 'CSV'],
    reportType: 'executive-dashboard',
    generatedCount: 1,
  },
  ];
}

// ── Saved Reports ────────────────────────────────────────────────────────────

interface SavedReport {
  id: string;
  name: string;
  template: string;
  owner: string;
  lastRun: string;
  format: 'PDF' | 'XLSX' | 'CSV';
  scheduled: boolean;
  frequency?: string;
  recipients?: string[];
}

const SAVED_REPORTS: SavedReport[] = [
  { id: 'sr-1', name: 'Q1 2026 Executive Summary', template: 'Compliance Summary', owner: 'Ashish Mathur', lastRun: '2026-03-15T10:30:00Z', format: 'PDF', scheduled: true, frequency: 'Quarterly', recipients: ['CISO', 'CTO', 'VP Eng'] },
  { id: 'sr-2', name: 'Weekly Open Findings Report', template: 'Open Findings', owner: 'Nitish Kumar', lastRun: '2026-03-14T14:15:00Z', format: 'PDF', scheduled: true, frequency: 'Weekly', recipients: ['Security Team'] },
  { id: 'sr-3', name: 'SOC 2 Readiness Assessment', template: 'Compliance Summary', owner: 'Ashish Mathur', lastRun: '2026-03-10T09:00:00Z', format: 'XLSX', scheduled: false },
  { id: 'sr-4', name: 'Monthly Risk Posture Report', template: 'Risk Register', owner: 'Nitish Kumar', lastRun: '2026-02-28T16:45:00Z', format: 'PDF', scheduled: true, frequency: 'Monthly', recipients: ['Risk Committee'] },
  { id: 'sr-5', name: 'Audit Pre-Assessment Pack', template: 'Audit Readiness', owner: 'Ashish Mathur', lastRun: '2026-03-01T11:20:00Z', format: 'PDF', scheduled: false },
  { id: 'sr-6', name: 'Vendor Due Diligence Summary', template: 'Vendor Risk', owner: 'Nitish Kumar', lastRun: '2026-02-20T08:00:00Z', format: 'XLSX', scheduled: true, frequency: 'Monthly', recipients: ['Vendor Manager'] },
];

// ── Recent Exports ───────────────────────────────────────────────────────────

interface RecentExport {
  id: string;
  fileName: string;
  generatedBy: string;
  date: string;
  format: 'PDF' | 'XLSX' | 'CSV';
  size: string;
  template: string;
  status: 'completed' | 'processing' | 'failed';
}

const INITIAL_EXPORTS: RecentExport[] = [
  { id: 'exp-1', fileName: 'Q1_2026_Executive_Summary.pdf', generatedBy: 'Ashish Mathur', date: '2026-03-15T10:30:00Z', format: 'PDF', size: '2.4 MB', template: 'Compliance Summary', status: 'completed' },
  { id: 'exp-2', fileName: 'AWS_Security_Findings_Mar2026.pdf', generatedBy: 'Nitish Kumar', date: '2026-03-14T14:15:00Z', format: 'PDF', size: '1.8 MB', template: 'Open Findings', status: 'completed' },
  { id: 'exp-3', fileName: 'SOC2_Gap_Analysis.xlsx', generatedBy: 'Ashish Mathur', date: '2026-03-10T09:00:00Z', format: 'XLSX', size: '945 KB', template: 'Compliance Summary', status: 'completed' },
  { id: 'exp-4', fileName: 'Risk_Register_Feb2026.pdf', generatedBy: 'Nitish Kumar', date: '2026-02-28T16:45:00Z', format: 'PDF', size: '1.2 MB', template: 'Risk Register', status: 'completed' },
  { id: 'exp-5', fileName: 'Evidence_Status_Feb2026.csv', generatedBy: 'Ashish Mathur', date: '2026-02-15T11:20:00Z', format: 'CSV', size: '324 KB', template: 'Evidence Status', status: 'completed' },
  { id: 'exp-6', fileName: 'Control_Effectiveness_Q1.pdf', generatedBy: 'System (Scheduled)', date: '2026-03-01T06:00:00Z', format: 'PDF', size: '3.1 MB', template: 'Control Effectiveness', status: 'completed' },
  { id: 'exp-7', fileName: 'Exception_Register_Snapshot.csv', generatedBy: 'Ashish Mathur', date: '2026-03-12T15:00:00Z', format: 'CSV', size: '118 KB', template: 'Exception Register', status: 'completed' },
];

// ── Scheduled Reports ────────────────────────────────────────────────────────

const INITIAL_SCHEDULED: ScheduledReportItem[] = [
  { id: 'sch-1', reportName: 'Weekly Open Findings Digest', template: 'Open Findings', frequency: 'Every Monday 8:00 AM', nextRun: '2026-03-24T08:00:00Z', recipients: ['Security Team', 'CISO'], format: 'PDF', status: 'active', lastRun: '2026-03-17T08:00:00Z' },
  { id: 'sch-2', reportName: 'Monthly Executive Risk Report', template: 'Risk Register', frequency: '1st of each month', nextRun: '2026-04-01T06:00:00Z', recipients: ['Risk Committee', 'Board'], format: 'PDF', status: 'active', lastRun: '2026-03-01T06:00:00Z' },
  { id: 'sch-3', reportName: 'Quarterly Compliance Posture', template: 'Compliance Summary', frequency: 'Quarterly', nextRun: '2026-04-01T09:00:00Z', recipients: ['CISO', 'CTO', 'VP Eng', 'Legal'], format: 'PDF', status: 'active', lastRun: '2026-01-01T09:00:00Z' },
  { id: 'sch-4', reportName: 'Monthly Vendor Risk Summary', template: 'Vendor Risk', frequency: '15th of each month', nextRun: '2026-04-15T06:00:00Z', recipients: ['Vendor Manager', 'Procurement'], format: 'XLSX', status: 'active', lastRun: '2026-03-15T06:00:00Z' },
  { id: 'sch-5', reportName: 'Evidence Freshness Check', template: 'Evidence Status', frequency: 'Every Friday 5:00 PM', nextRun: '2026-03-21T17:00:00Z', recipients: ['Compliance Team'], format: 'CSV', status: 'paused', lastRun: '2026-03-07T17:00:00Z' },
];

// ── Sub-components ───────────────────────────────────────────────────────────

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

function StatusBadge({ status }: { status: 'completed' | 'processing' | 'failed' }) {
  const config = {
    completed: { dot: 'bg-emerald-400 shadow-emerald-400/40', text: 'text-emerald-600', label: 'Completed' },
    processing: { dot: 'bg-blue-400 shadow-blue-400/40 animate-pulse', text: 'text-blue-600', label: 'Generating' },
    failed: { dot: 'bg-red-400 shadow-red-400/40', text: 'text-red-600', label: 'Failed' },
  };
  const c = config[status];
  return (
    <div className="flex items-center gap-1.5">
      <div className={cn('w-2 h-2 rounded-full shadow-sm', c.dot)} />
      <span className={cn('text-[10px] font-medium capitalize', c.text)}>{c.label}</span>
    </div>
  );
}

function StatusDot({ status }: { status: 'active' | 'paused' | 'completed' | 'processing' | 'failed' }) {
  const config: Record<string, string> = {
    active: 'bg-emerald-400 shadow-emerald-400/40',
    paused: 'bg-amber-400 shadow-amber-400/40',
    completed: 'bg-emerald-400 shadow-emerald-400/40',
    processing: 'bg-blue-400 shadow-blue-400/40 animate-pulse',
    failed: 'bg-red-400 shadow-red-400/40',
  };
  return <div className={cn('w-2 h-2 rounded-full shadow-sm', config[status])} />;
}

// ── KPI Card ─────────────────────────────────────────────────────────────────

function KPICard({
  label,
  value,
  icon: Icon,
  color,
  bgColor,
  subLabel,
  trend,
}: {
  label: string;
  value: number | string;
  icon: React.ElementType;
  color: string;
  bgColor: string;
  subLabel?: string;
  trend?: 'up' | 'down';
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 transition-all hover:border-slate-300 hover:bg-slate-50">
      <div className="flex items-start justify-between">
        <div className={cn('p-2 rounded-lg', bgColor)}>
          <Icon className={cn('w-4 h-4', color)} />
        </div>
        {trend && (
          <div className={cn('flex items-center gap-0.5 text-[10px] font-semibold', trend === 'up' ? 'text-emerald-600' : 'text-red-600')}>
            {trend === 'up' ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          </div>
        )}
      </div>
      <p className="text-2xl font-bold text-slate-900 mt-3">{value}</p>
      <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">{label}</p>
      {subLabel && <p className="text-[10px] text-slate-400 mt-0.5">{subLabel}</p>}
    </div>
  );
}

// ── Report Activity Chart ────────────────────────────────────────────────────

function ReportActivityChart() {
  const option = useMemo(() => ({
    tooltip: { trigger: 'axis' as const, backgroundColor: '#ffffff', borderColor: '#e2e8f0', textStyle: { color: '#334155', fontSize: 11 } },
    grid: { top: 10, right: 16, bottom: 28, left: 36 },
    xAxis: {
      type: 'category' as const,
      data: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisTick: { show: false },
      axisLabel: { color: '#64748b', fontSize: 10 },
    },
    yAxis: {
      type: 'value' as const,
      splitLine: { lineStyle: { color: '#e2e8f0', type: 'dashed' as const } },
      axisLabel: { color: '#64748b', fontSize: 10 },
    },
    series: [
      {
        name: 'Reports Generated',
        type: 'bar',
        data: [8, 12, 15, 10, 14, 18, 12, 16, 20, 22, 19, 24],
        itemStyle: { color: '#6366f1', borderRadius: [4, 4, 0, 0] },
        barWidth: 16,
      },
      {
        name: 'Scheduled',
        type: 'bar',
        data: [4, 4, 5, 4, 5, 6, 4, 5, 6, 7, 6, 8],
        itemStyle: { color: '#22c55e', borderRadius: [4, 4, 0, 0] },
        barWidth: 16,
      },
    ],
  }), []);

  return <ReactECharts option={option} style={{ height: 180 }} opts={{ renderer: 'svg' }} />;
}

// ── Category Distribution Chart ──────────────────────────────────────────────

function CategoryPieChart() {
  const option = useMemo(() => ({
    tooltip: { backgroundColor: '#ffffff', borderColor: '#e2e8f0', textStyle: { color: '#334155', fontSize: 11 } },
    series: [{
      type: 'pie',
      radius: ['45%', '75%'],
      center: ['50%', '50%'],
      avoidLabelOverlap: true,
      label: { show: false },
      emphasis: { label: { show: true, color: '#fff', fontSize: 11, fontWeight: 'bold' as const } },
      data: [
        { name: 'Compliance', value: 4, itemStyle: { color: '#6366f1' } },
        { name: 'Security', value: 3, itemStyle: { color: '#ef4444' } },
        { name: 'Risk', value: 2, itemStyle: { color: '#f97316' } },
        { name: 'Audit', value: 2, itemStyle: { color: '#8b5cf6' } },
        { name: 'Evidence', value: 1, itemStyle: { color: '#22c55e' } },
        { name: 'Vendor', value: 1, itemStyle: { color: '#eab308' } },
      ],
    }],
  }), []);

  return <ReactECharts option={option} style={{ height: 180 }} opts={{ renderer: 'svg' }} />;
}

// ── Computed Stats ───────────────────────────────────────────────────────────

function useReportStats() {
  return useMemo(() => {
    const totalSavedReports = SAVED_REPORTS.length;
    const scheduledCount = INITIAL_SCHEDULED.filter((s) => s.status === 'active').length;
    const recentExportsCount = INITIAL_EXPORTS.length;
    const complianceReports = SAVED_REPORTS.filter((r) => r.template === 'Compliance Summary').length;
    const executiveReports = SAVED_REPORTS.filter((r) => r.scheduled && r.recipients && r.recipients.some((re) => re.includes('CISO') || re.includes('CTO') || re.includes('Board'))).length;
    const last30DaysCount = INITIAL_EXPORTS.filter((e) => new Date(e.date) > new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)).length;

    return {
      totalSavedReports,
      scheduledCount,
      recentExportsCount,
      complianceReports,
      executiveReports,
      last30DaysCount,
    };
  }, []);
}

// ── Page Component ───────────────────────────────────────────────────────────

export default function ReportsPage() {
  const { setBreadcrumbs } = useUIStore();
  const stats = useReportStats();
  const downloadReport = useDownloadReport();

  // Live datasets (API → static fallback) for report-template counts.
  const { data: rawControls = [] } = useLiveControls();
  const { data: rawFindings = [] } = useLiveFindings();
  const { data: rawRisks = [] } = useLiveRisks();
  const { data: rawEvidence = [] } = useLiveEvidence();
  const { data: rawAudits = [] } = useLiveAudits();
  const { data: rawFrameworks = [] } = useLiveFrameworks();
  const { data: rawExceptions = [] } = useLiveExceptions();

  const CONTROLS = rawControls as Record<string, unknown>[];
  const FINDINGS = rawFindings as Record<string, unknown>[];
  const RISKS = rawRisks as Record<string, unknown>[];
  const EVIDENCE = rawEvidence as Record<string, unknown>[];
  const AUDITS = rawAudits as Record<string, unknown>[];
  const COMPLIANCE_FRAMEWORKS = rawFrameworks as Record<string, unknown>[];
  const EXCEPTIONS = rawExceptions as Record<string, unknown>[];

  const REPORT_TEMPLATES = useMemo(
    () =>
      makeReportTemplates({
        frameworks: COMPLIANCE_FRAMEWORKS.length,
        openFindings: FINDINGS.filter((f) => String(f.status ?? '').toLowerCase() === 'open').length,
        risks: RISKS.length,
        evidence: EVIDENCE.length,
        controls: CONTROLS.length,
        audits: AUDITS.length,
        vendors: 4, // vendors page lists 4 seeded providers; refine when vendor count hook is added
        exceptions: EXCEPTIONS.length,
      }),
    [COMPLIANCE_FRAMEWORKS.length, FINDINGS, RISKS.length, EVIDENCE.length, CONTROLS.length, AUDITS.length, EXCEPTIONS.length],
  );

  const [activeTab, setActiveTab] = useState<'templates' | 'saved' | 'exports' | 'scheduled'>('templates');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedFormat, setSelectedFormat] = useState<string | null>(null);

  // Dialog states
  const [showGenerateDialog, setShowGenerateDialog] = useState(false);
  const [generateDialogType, setGenerateDialogType] = useState<ReportType | undefined>(undefined);
  const [showPreview, setShowPreview] = useState(false);
  const [previewReport, setPreviewReport] = useState<{ type: string; name: string; format: 'PDF' | 'XLSX' | 'CSV'; generatedAt?: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTargetExport, setDeleteTargetExport] = useState<string | null>(null);

  // Mutable exports list (to allow adding new ones from generation)
  const [recentExports, setRecentExports] = useState<RecentExport[]>(INITIAL_EXPORTS);

  useEffect(() => {
    setBreadcrumbs([{ label: 'Reports', href: '/reports' }]);
  }, [setBreadcrumbs]);

  // Open generate dialog with specific type
  const openGenerateDialog = useCallback((reportType?: ReportType) => {
    setGenerateDialogType(reportType);
    setShowGenerateDialog(true);
  }, []);

  // Handle template card generate click
  const handleTemplateGenerate = useCallback((templateId: string) => {
    const template = REPORT_TEMPLATES.find((t) => t.id === templateId);
    if (template) {
      openGenerateDialog(template.reportType);
    }
  }, [openGenerateDialog]);

  // Handle quick generate (uses defaults)
  const handleQuickGenerate = useCallback((templateId: string) => {
    const template = REPORT_TEMPLATES.find((t) => t.id === templateId);
    if (template) {
      openGenerateDialog(template.reportType);
    }
  }, [openGenerateDialog]);

  // Handle report generated from dialog
  const handleReportGenerated = useCallback((report: GeneratedReport) => {
    const newExport: RecentExport = {
      id: report.id,
      fileName: report.name,
      generatedBy: 'Current User',
      date: report.generatedAt,
      format: report.format,
      size: report.size,
      template: REPORT_TEMPLATES.find((t) => t.reportType === report.type)?.title ?? report.type,
      status: report.status,
    };
    setRecentExports((prev) => [newExport, ...prev]);
  }, []);

  // Handle preview
  const handlePreview = useCallback((exp: RecentExport) => {
    setPreviewReport({
      type: exp.template.toLowerCase().replace(/\s+/g, '-'),
      name: exp.fileName,
      format: exp.format,
      generatedAt: exp.date,
    });
    setShowPreview(true);
  }, []);

  // Handle delete export
  const handleDeleteExport = useCallback((id: string) => {
    setDeleteTargetExport(id);
    setShowDeleteConfirm(true);
  }, []);

  const confirmDeleteExport = useCallback(() => {
    if (deleteTargetExport) {
      setRecentExports((prev) => prev.filter((e) => e.id !== deleteTargetExport));
      setDeleteTargetExport(null);
      setShowDeleteConfirm(false);
    }
  }, [deleteTargetExport]);

  // Filter templates
  const filteredTemplates = useMemo(() => {
    let result = [...REPORT_TEMPLATES];
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter((t) => t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q) || t.category.toLowerCase().includes(q));
    }
    if (selectedCategory) {
      result = result.filter((t) => t.category === selectedCategory);
    }
    return result;
  }, [searchQuery, selectedCategory]);

  // Filter saved reports
  const filteredSaved = useMemo(() => {
    let result = [...SAVED_REPORTS];
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter((r) => r.name.toLowerCase().includes(q) || r.template.toLowerCase().includes(q));
    }
    if (selectedFormat) {
      result = result.filter((r) => r.format === selectedFormat);
    }
    return result;
  }, [searchQuery, selectedFormat]);

  // Filter exports
  const filteredExports = useMemo(() => {
    let result = [...recentExports];
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter((e) => e.fileName.toLowerCase().includes(q) || e.template.toLowerCase().includes(q));
    }
    if (selectedFormat) {
      result = result.filter((e) => e.format === selectedFormat);
    }
    return result;
  }, [searchQuery, selectedFormat, recentExports]);

  const categories = useMemo(() => [...new Set(REPORT_TEMPLATES.map((t) => t.category))], []);

  return (
    <div className="space-y-5">
      {/* ── Page Header ──────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 flex-shrink-0">
            <BarChart3 className="w-5 h-5 text-indigo-600" />
          </div>
          <div>
            <h1 className="text-xl font-bold" style={{ color: 'var(--theme-text-heading)' }}>Reports</h1>
            <p className="text-[12px] mt-0.5" style={{ color: 'var(--theme-text-muted)' }}>
              Generate, schedule, and export compliance reports for auditors, executives, and stakeholders
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setActiveTab('saved')}
            className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-all"
          >
            <Bookmark className="w-3.5 h-3.5" />
            Saved Reports
          </button>
          <button
            onClick={() => setActiveTab('scheduled')}
            className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-all"
          >
            <Timer className="w-3.5 h-3.5" />
            Schedule Report
          </button>
          <button
            onClick={() => setActiveTab('exports')}
            className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          <button
            onClick={() => openGenerateDialog()}
            className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-200/50"
          >
            <Plus className="w-3.5 h-3.5" />
            Generate New Report
          </button>
        </div>
      </div>

      {/* ── KPI Summary Row ──────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <KPICard label="Total Reports" value={stats.totalSavedReports} icon={FileText} color="text-indigo-600" bgColor="bg-indigo-50" subLabel={`${stats.last30DaysCount} generated this month`} trend="up" />
        <KPICard label="Scheduled" value={stats.scheduledCount} icon={Timer} color="text-emerald-600" bgColor="bg-emerald-50" subLabel="Active schedules" />
        <KPICard label="Recent Exports" value={recentExports.length} icon={Download} color="text-blue-600" bgColor="bg-blue-50" subLabel="Last 30 days" />
        <KPICard label="Compliance Reports" value={stats.complianceReports} icon={Shield} color="text-cyan-600" bgColor="bg-cyan-50" subLabel="Cross-framework" />
        <KPICard label="Executive Reports" value={stats.executiveReports} icon={BarChart3} color="text-purple-600" bgColor="bg-purple-50" subLabel="For leadership" />
      </div>

      {/* ── Report Activity + Category Split ─────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Report Generation Activity</h3>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-sm bg-indigo-500" />
                <span className="text-[10px] text-slate-400 font-medium">Manual</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-sm bg-emerald-500" />
                <span className="text-[10px] text-slate-400 font-medium">Scheduled</span>
              </div>
            </div>
          </div>
          <ReportActivityChart />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-3">Reports by Category</h3>
          <CategoryPieChart />
          <div className="grid grid-cols-3 gap-2 mt-2">
            {[
              { label: 'Compliance', color: 'bg-indigo-500', count: 4 },
              { label: 'Security', color: 'bg-red-500', count: 3 },
              { label: 'Risk', color: 'bg-orange-500', count: 2 },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-1.5">
                <div className={cn('w-2 h-2 rounded-full', item.color)} />
                <span className="text-[10px] text-slate-400">{item.label} ({item.count})</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Tabs ──────────────────────────────────────────────────── */}
      <div className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto">
        {[
          { id: 'templates' as const, label: 'Report Templates', count: REPORT_TEMPLATES.length, icon: Layers },
          { id: 'saved' as const, label: 'Saved Reports', count: SAVED_REPORTS.length, icon: BookmarkCheck },
          { id: 'exports' as const, label: 'Recent Exports', count: recentExports.length, icon: Download },
          { id: 'scheduled' as const, label: 'Scheduled Reports', count: INITIAL_SCHEDULED.length, icon: Timer },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              'flex items-center gap-1.5 px-4 py-2.5 text-[12px] font-medium border-b-2 transition-colors -mb-px',
              activeTab === tab.id
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-slate-400 hover:text-slate-700'
            )}
          >
            <tab.icon className="w-3.5 h-3.5" />
            {tab.label}
            <span className={cn(
              'inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
              activeTab === tab.id ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-100 text-slate-400'
            )}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* ── Filter Bar ────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[260px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder={
              activeTab === 'templates' ? 'Search templates...' :
              activeTab === 'saved' ? 'Search saved reports...' :
              activeTab === 'exports' ? 'Search exports...' :
              'Search scheduled reports...'
            }
            className="w-full pl-10 pr-4 py-2 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-900 placeholder-slate-500 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {activeTab === 'templates' && (
          <select
            className="px-3 py-2 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-700 focus:border-indigo-400 outline-none cursor-pointer"
            value={selectedCategory ?? ''}
            onChange={(e) => setSelectedCategory(e.target.value || null)}
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        )}

        {(activeTab === 'saved' || activeTab === 'exports') && (
          <select
            className="px-3 py-2 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-700 focus:border-indigo-400 outline-none cursor-pointer"
            value={selectedFormat ?? ''}
            onChange={(e) => setSelectedFormat(e.target.value || null)}
          >
            <option value="">All Formats</option>
            <option value="PDF">PDF</option>
            <option value="XLSX">XLSX</option>
            <option value="CSV">CSV</option>
          </select>
        )}

        <div className="flex items-center gap-1 text-[10px] text-slate-400 ml-auto">
          <RefreshCw className="w-3 h-3" />
          Updated just now
        </div>
      </div>

      {/* ── Tab Content ───────────────────────────────────────────── */}

      {/* Report Templates - now using ReportCard component */}
      {activeTab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filteredTemplates.length === 0 ? (
            <div className="col-span-2 py-16 text-center rounded-xl border border-slate-200 bg-white">
              <Layers className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-[13px] text-slate-500 font-medium">No templates match your search</p>
              <p className="text-[11px] text-slate-400 mt-1">Try adjusting filters or search terms</p>
            </div>
          ) : (
            filteredTemplates.map((template) => (
              <ReportCard
                key={template.id}
                id={template.id}
                title={template.title}
                description={template.description}
                icon={template.icon}
                color={template.color}
                bgColor={template.bgColor}
                borderColor={template.borderColor}
                category={template.category}
                dataPoints={template.dataPoints}
                estimatedTime={template.estimatedTime}
                formats={template.formats}
                lastGenerated={template.lastGenerated}
                generatedCount={template.generatedCount}
                onGenerate={handleTemplateGenerate}
                onQuickGenerate={handleQuickGenerate}
              />
            ))
          )}
        </div>
      )}

      {/* Saved Reports */}
      {activeTab === 'saved' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="min-w-[700px]">
          {/* Table header */}
          <div className="grid grid-cols-12 gap-3 px-5 py-3 border-b border-slate-200 bg-slate-50">
            <div className="col-span-4 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Report Name</div>
            <div className="col-span-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Owner</div>
            <div className="col-span-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Last Run</div>
            <div className="col-span-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Format</div>
            <div className="col-span-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Schedule</div>
            <div className="col-span-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider text-right">Actions</div>
          </div>
          {filteredSaved.length === 0 ? (
            <div className="py-16 text-center">
              <BookmarkCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-[13px] text-slate-500 font-medium">No saved reports found</p>
              <p className="text-[11px] text-slate-400 mt-1 mb-4">Create a report from a template to save it here</p>
              <button
                onClick={() => openGenerateDialog()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Generate First Report
              </button>
            </div>
          ) : (
            filteredSaved.map((report) => (
              <div
                key={report.id}
                className="grid grid-cols-12 gap-3 px-5 py-3.5 border-b border-slate-200 hover:bg-slate-50/50 transition-colors cursor-pointer group"
              >
                <div className="col-span-4 flex items-center gap-3">
                  <div className="p-1.5 rounded-lg bg-indigo-50 flex-shrink-0">
                    <FileText className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-slate-900 group-hover:text-indigo-700 transition-colors truncate">{report.name}</p>
                    <p className="text-[10px] text-slate-400">{report.template}</p>
                  </div>
                </div>
                <div className="col-span-2 flex items-center">
                  <span className="text-[12px] text-slate-500">{report.owner}</span>
                </div>
                <div className="col-span-2 flex items-center">
                  <span className="text-[11px] text-slate-400">{formatRelativeTime(report.lastRun)}</span>
                </div>
                <div className="col-span-1 flex items-center">
                  <FormatBadge format={report.format} />
                </div>
                <div className="col-span-2 flex items-center gap-2">
                  {report.scheduled ? (
                    <>
                      <StatusDot status="active" />
                      <div>
                        <p className="text-[11px] text-emerald-600 font-medium">{report.frequency}</p>
                        {report.recipients && (
                          <p className="text-[9px] text-slate-400">{report.recipients.join(', ')}</p>
                        )}
                      </div>
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-400">Manual</span>
                  )}
                </div>
                <div className="col-span-1 flex items-center justify-end gap-1">
                  <button
                    onClick={() => openGenerateDialog(REPORT_TEMPLATES.find((t) => t.title === report.template)?.reportType)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                    title="Run now"
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => downloadReport.mutate(report.id)}
                    disabled={downloadReport.isPending}
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                    title="Download"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
          </div>
        </div>
      )}

      {/* Recent Exports - Enhanced with Status, Preview, Delete */}
      {activeTab === 'exports' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="min-w-[700px]">
          {/* Table header */}
          <div className="grid grid-cols-12 gap-3 px-5 py-3 border-b border-slate-200 bg-slate-50">
            <div className="col-span-3 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">File Name</div>
            <div className="col-span-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Generated By</div>
            <div className="col-span-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Date / Time</div>
            <div className="col-span-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Format</div>
            <div className="col-span-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Size</div>
            <div className="col-span-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Status</div>
            <div className="col-span-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider text-right">Actions</div>
          </div>
          {filteredExports.length === 0 ? (
            <div className="py-16 text-center">
              <Download className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-[13px] text-slate-500 font-medium">No exports found</p>
              <p className="text-[11px] text-slate-400 mt-1 mb-4">Generate a report to see it here</p>
              <button
                onClick={() => openGenerateDialog()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Generate First Report
              </button>
            </div>
          ) : (
            filteredExports.map((exp) => (
              <div
                key={exp.id}
                className="grid grid-cols-12 gap-3 px-5 py-3.5 border-b border-slate-200 hover:bg-slate-50/50 transition-colors group"
              >
                <div className="col-span-3 flex items-center gap-3">
                  <div className={cn(
                    'p-1.5 rounded-lg flex-shrink-0',
                    exp.format === 'PDF' ? 'bg-red-50' : exp.format === 'XLSX' ? 'bg-emerald-50' : 'bg-blue-50',
                  )}>
                    {exp.format === 'XLSX' ? <FileSpreadsheet className={cn('w-4 h-4', 'text-emerald-600')} /> : <FileText className={cn('w-4 h-4', exp.format === 'PDF' ? 'text-red-600' : 'text-blue-600')} />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-slate-900 group-hover:text-indigo-700 transition-colors truncate">{exp.fileName}</p>
                    <p className="text-[10px] text-slate-400">{exp.template}</p>
                  </div>
                </div>
                <div className="col-span-2 flex items-center">
                  <span className="text-[12px] text-slate-500">{exp.generatedBy}</span>
                </div>
                <div className="col-span-2 flex items-center">
                  <div>
                    <p className="text-[11px] text-slate-700">{formatDate(exp.date)}</p>
                    <p className="text-[10px] text-slate-400">{formatRelativeTime(exp.date)}</p>
                  </div>
                </div>
                <div className="col-span-1 flex items-center">
                  <FormatBadge format={exp.format} />
                </div>
                <div className="col-span-1 flex items-center">
                  <span className="text-[11px] text-slate-500">{exp.size}</span>
                </div>
                <div className="col-span-1 flex items-center">
                  <StatusBadge status={exp.status} />
                </div>
                <div className="col-span-2 flex items-center justify-end gap-1">
                  {exp.status === 'completed' && (
                    <>
                      <button
                        onClick={() => handlePreview(exp)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                        title="Preview"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => downloadReport.mutate(exp.id)}
                        disabled={downloadReport.isPending}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                        title="Download"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors" title="Share">
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {exp.status === 'failed' && (
                    <button
                      onClick={() => openGenerateDialog()}
                      className="p-1.5 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                      title="Retry"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => handleDeleteExport(exp.id)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
          </div>
        </div>
      )}

      {/* Scheduled Reports - using the ScheduledReports component */}
      {activeTab === 'scheduled' && (
        <ScheduledReports
          reports={INITIAL_SCHEDULED}
          searchQuery={searchQuery}
        />
      )}

      {/* ── Dialogs ──────────────────────────────────────────────── */}

      {/* Generate Report Dialog */}
      <GenerateReportDialog
        open={showGenerateDialog}
        onOpenChange={setShowGenerateDialog}
        defaultReportType={generateDialogType}
        onGenerated={handleReportGenerated}
      />

      {/* Report Preview Dialog */}
      {previewReport && (
        <ReportPreview
          open={showPreview}
          onOpenChange={setShowPreview}
          reportType={previewReport.type}
          reportName={previewReport.name}
          format={previewReport.format}
          generatedAt={previewReport.generatedAt}
          onDownload={() => setShowPreview(false)}
        />
      )}

      {/* Delete Confirmation */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/50" onClick={() => setShowDeleteConfirm(false)} />
          <div className="relative z-50 w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-[15px] font-semibold text-slate-900 mb-2">Delete Export</h3>
            <p className="text-[12px] text-slate-500 mb-5">
              Are you sure you want to delete this export? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 text-[12px] font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeleteExport}
                className="flex items-center gap-1.5 px-4 py-2 text-[12px] font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
