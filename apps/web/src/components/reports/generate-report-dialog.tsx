'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import {
  FileText,
  FileSpreadsheet,
  Download,
  Shield,
  AlertTriangle,
  Bug,
  FolderCheck,
  ClipboardList,
  Building2,
  BarChart3,
  Loader2,
  CheckCircle2,
  X,
  Calendar,
  ChevronDown,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { api } from '@/lib/api-client';

// ── Types ────────────────────────────────────────────────────

export type ReportType =
  | 'compliance-posture'
  | 'risk-register'
  | 'audit-summary'
  | 'evidence-status'
  | 'vendor-risk'
  | 'executive-dashboard';

export type ReportFormat = 'PDF' | 'XLSX' | 'CSV';

interface ReportSection {
  id: string;
  label: string;
  description: string;
  defaultChecked: boolean;
}

interface ReportTypeConfig {
  id: ReportType;
  label: string;
  description: string;
  icon: React.ElementType;
  color: string;
  bgColor: string;
  sections: ReportSection[];
  formats: ReportFormat[];
}

interface GenerateReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultReportType?: ReportType;
  onGenerated?: (report: GeneratedReport) => void;
}

export interface GeneratedReport {
  id: string;
  name: string;
  type: ReportType;
  format: ReportFormat;
  dateRange: { from: string; to: string };
  frameworks: string[];
  sections: string[];
  status: 'completed' | 'failed';
  generatedAt: string;
  size: string;
}

// ── Report Type Configurations ───────────────────────────────

const REPORT_TYPES: ReportTypeConfig[] = [
  {
    id: 'compliance-posture',
    label: 'Compliance Posture',
    description: 'Cross-framework compliance status and gap analysis',
    icon: Shield,
    color: 'text-indigo-600',
    bgColor: 'bg-indigo-50',
    formats: ['PDF', 'XLSX'],
    sections: [
      { id: 'framework-summary', label: 'Framework Summary', description: 'Overall posture per framework', defaultChecked: true },
      { id: 'control-mapping', label: 'Control Mapping', description: 'Controls mapped to requirements', defaultChecked: true },
      { id: 'gap-analysis', label: 'Gap Analysis', description: 'Identified gaps and remediation', defaultChecked: true },
      { id: 'trend-charts', label: 'Trend Charts', description: 'Compliance trends over time', defaultChecked: false },
      { id: 'evidence-coverage', label: 'Evidence Coverage', description: 'Evidence completeness per control', defaultChecked: false },
    ],
  },
  {
    id: 'risk-register',
    label: 'Risk Register',
    description: 'Full risk register with scoring and treatment plans',
    icon: AlertTriangle,
    color: 'text-orange-600',
    bgColor: 'bg-orange-50',
    formats: ['PDF', 'XLSX'],
    sections: [
      { id: 'risk-inventory', label: 'Risk Inventory', description: 'All risks with inherent/residual scores', defaultChecked: true },
      { id: 'risk-heatmap', label: 'Risk Heatmap', description: 'Visual likelihood x impact matrix', defaultChecked: true },
      { id: 'treatment-plans', label: 'Treatment Plans', description: 'Mitigation strategies and owners', defaultChecked: true },
      { id: 'risk-trends', label: 'Risk Trends', description: 'Risk score changes over time', defaultChecked: false },
      { id: 'risk-exceptions', label: 'Risk Exceptions', description: 'Accepted risks and justifications', defaultChecked: false },
    ],
  },
  {
    id: 'audit-summary',
    label: 'Audit Summary',
    description: 'Active audit progress and readiness assessment',
    icon: ClipboardList,
    color: 'text-purple-600',
    bgColor: 'bg-purple-50',
    formats: ['PDF'],
    sections: [
      { id: 'audit-overview', label: 'Audit Overview', description: 'Current audit status and timeline', defaultChecked: true },
      { id: 'evidence-requests', label: 'Evidence Requests', description: 'Outstanding evidence items', defaultChecked: true },
      { id: 'findings-summary', label: 'Findings Summary', description: 'Audit findings and responses', defaultChecked: true },
      { id: 'walkthrough-status', label: 'Walkthrough Status', description: 'Walkthrough completion tracking', defaultChecked: false },
    ],
  },
  {
    id: 'evidence-status',
    label: 'Evidence Status',
    description: 'Evidence collection progress and freshness tracking',
    icon: FolderCheck,
    color: 'text-emerald-600',
    bgColor: 'bg-emerald-50',
    formats: ['PDF', 'XLSX', 'CSV'],
    sections: [
      { id: 'collection-progress', label: 'Collection Progress', description: 'Overall evidence completeness', defaultChecked: true },
      { id: 'review-pipeline', label: 'Review Pipeline', description: 'Items pending review/approval', defaultChecked: true },
      { id: 'freshness-status', label: 'Freshness Status', description: 'Stale and expiring evidence', defaultChecked: true },
      { id: 'coverage-gaps', label: 'Coverage Gaps', description: 'Controls missing evidence', defaultChecked: false },
    ],
  },
  {
    id: 'vendor-risk',
    label: 'Vendor Risk',
    description: 'Third-party vendor risk assessments and due diligence',
    icon: Building2,
    color: 'text-amber-600',
    bgColor: 'bg-amber-50',
    formats: ['PDF', 'XLSX'],
    sections: [
      { id: 'vendor-inventory', label: 'Vendor Inventory', description: 'All vendors with risk tiers', defaultChecked: true },
      { id: 'assessment-status', label: 'Assessment Status', description: 'Due diligence completion', defaultChecked: true },
      { id: 'sla-compliance', label: 'SLA Compliance', description: 'Vendor SLA adherence metrics', defaultChecked: true },
      { id: 'risk-concentration', label: 'Risk Concentration', description: 'Single-vendor dependency analysis', defaultChecked: false },
    ],
  },
  {
    id: 'executive-dashboard',
    label: 'Executive Dashboard',
    description: 'High-level GRC posture summary for leadership',
    icon: BarChart3,
    color: 'text-cyan-600',
    bgColor: 'bg-cyan-50',
    formats: ['PDF'],
    sections: [
      { id: 'exec-summary', label: 'Executive Summary', description: 'Key metrics and risk posture', defaultChecked: true },
      { id: 'compliance-scorecard', label: 'Compliance Scorecard', description: 'Framework compliance scores', defaultChecked: true },
      { id: 'risk-overview', label: 'Risk Overview', description: 'Top risks and trends', defaultChecked: true },
      { id: 'audit-status', label: 'Audit Status', description: 'Active audit progress', defaultChecked: true },
      { id: 'action-items', label: 'Action Items', description: 'Outstanding remediation tasks', defaultChecked: false },
    ],
  },
];

const AVAILABLE_FRAMEWORKS = [
  'SOC 2 Type II',
  'ISO 27001:2022',
  'NIST CSF 2.0',
  'HIPAA',
  'PCI DSS 4.0',
  'GDPR',
  'CIS Controls v8',
  'AWS Well-Architected',
];

// ── Report Sizing / Type Mapping ─────────────────────────────

/**
 * Map the dialog's kebab-case ReportType to the NestJS API's
 * Prisma `report_type` enum (SCREAMING_SNAKE_CASE). The API rejects
 * anything else with a 400 from the `@IsEnum(ReportType)` validator.
 */
const API_REPORT_TYPE_MAP: Record<ReportType, string> = {
  'compliance-posture': 'COMPLIANCE_POSTURE',
  'risk-register': 'RISK_REGISTER',
  'audit-summary': 'AUDIT_SUMMARY',
  'evidence-status': 'EVIDENCE_STATUS',
  'vendor-risk': 'VENDOR_RISK',
  'executive-dashboard': 'EXECUTIVE_DASHBOARD',
};

function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '\u2014';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

// Response shapes from the reports API (wrapped by TransformInterceptor).
interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  meta?: unknown;
  timestamp: string;
  requestId?: string;
}
interface ApiReportRecord {
  id: string;
  name: string;
  title?: string;
  type: string;
  format: string;
  status: 'GENERATING' | 'COMPLETED' | 'FAILED';
  fileSize?: number | null;
  generatedAt?: string | null;
  message?: string;
}
interface ApiDownloadUrl {
  url: string;
  expiresAt: string;
  contentType: string;
  fileName: string;
}

// ── Component ────────────────────────────────────────────────

export function GenerateReportDialog({
  open,
  onOpenChange,
  defaultReportType,
  onGenerated,
}: GenerateReportDialogProps) {
  // Form state
  const [selectedType, setSelectedType] = useState<ReportType>(defaultReportType ?? 'compliance-posture');
  const [selectedFormat, setSelectedFormat] = useState<ReportFormat>('PDF');
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 3);
    return d.toISOString().split('T')[0];
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedFrameworks, setSelectedFrameworks] = useState<string[]>(['SOC 2 Type II', 'ISO 27001:2022']);
  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [showFrameworkDropdown, setShowFrameworkDropdown] = useState(false);

  // Generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [generationStep, setGenerationStep] = useState('');
  const [generatedReport, setGeneratedReport] = useState<GeneratedReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentTypeConfig = REPORT_TYPES.find((t) => t.id === selectedType);

  // Initialize sections when type changes
  const handleTypeChange = useCallback((typeId: ReportType) => {
    setSelectedType(typeId);
    setGeneratedReport(null);
    setError(null);
    const config = REPORT_TYPES.find((t) => t.id === typeId);
    if (config) {
      setSelectedSections(config.sections.filter((s) => s.defaultChecked).map((s) => s.id));
      // Reset format if current format isn't supported
      if (!config.formats.includes(selectedFormat)) {
        setSelectedFormat(config.formats[0]);
      }
    }
  }, [selectedFormat]);

  // Initialize sections on first render
  useState(() => {
    if (currentTypeConfig) {
      setSelectedSections(currentTypeConfig.sections.filter((s) => s.defaultChecked).map((s) => s.id));
    }
  });

  const toggleSection = (sectionId: string) => {
    setSelectedSections((prev) =>
      prev.includes(sectionId) ? prev.filter((s) => s !== sectionId) : [...prev, sectionId]
    );
  };

  const toggleFramework = (framework: string) => {
    setSelectedFrameworks((prev) =>
      prev.includes(framework) ? prev.filter((f) => f !== framework) : [...prev, framework]
    );
  };

  // Abort flag so we don't keep polling after the dialog closes or the user
  // starts a second generation.
  const pollAbortedRef = useRef(false);
  useEffect(() => {
    return () => {
      pollAbortedRef.current = true;
    };
  }, []);

  /**
   * Poll `GET /reports/:id` until the report reaches a terminal status
   * (COMPLETED or FAILED) or we hit the timeout. The backend generates
   * asynchronously, so this is how we know when the file is on MinIO/S3.
   */
  const pollReportStatus = useCallback(
    async (reportId: string): Promise<ApiReportRecord> => {
      const stepMessages = [
        'Aggregating tenant data\u2026',
        'Building control mapping\u2026',
        'Rendering charts and tables\u2026',
        'Composing final document\u2026',
        'Uploading to storage\u2026',
      ];
      const maxAttempts = 60; // 60s upper bound
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (pollAbortedRef.current) {
          throw new Error('Generation aborted');
        }
        const { data } = await api.get<ApiEnvelope<ApiReportRecord>>(
          `/reports/${reportId}`,
        );
        const record = data.data;
        setProgress(Math.min(95, 15 + attempt * 4));
        setGenerationStep(
          stepMessages[Math.min(attempt, stepMessages.length - 1)],
        );
        if (record.status === 'COMPLETED') {
          setProgress(100);
          return record;
        }
        if (record.status === 'FAILED') {
          throw new Error('Report generation failed on the server');
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      throw new Error('Report generation timed out after 60s');
    },
    [],
  );

  /**
   * Kick off a real report generation via POST /reports, then poll until the
   * backend marks it COMPLETED. Falls back to simulation only if the API call
   * fails up front (e.g. no NEXT_PUBLIC_API_URL configured in a demo deploy).
   */
  const handleGenerate = useCallback(async () => {
    if (!currentTypeConfig || selectedSections.length === 0) return;

    setIsGenerating(true);
    setProgress(5);
    setGenerationStep('Submitting generation request\u2026');
    setError(null);
    setGeneratedReport(null);
    pollAbortedRef.current = false;

    try {
      const apiType = API_REPORT_TYPE_MAP[selectedType];
      const title = `${currentTypeConfig.label} \u00b7 ${dateFrom} \u2192 ${dateTo}`;
      const payload = {
        type: apiType,
        format: selectedFormat,
        title,
        parameters: {
          startDate: new Date(dateFrom).toISOString(),
          endDate: new Date(dateTo).toISOString(),
          // Frameworks are free-form display labels in the dialog; the API
          // expects IDs. We only forward them when the user customised the
          // selection and they happen to be UUIDs — otherwise we skip the
          // filter so the report aggregates across all active frameworks.
          ...(selectedFrameworks.length > 0 &&
          selectedFrameworks.every((f) =>
            /^[0-9a-f-]{36}$/i.test(f),
          )
            ? { frameworkIds: selectedFrameworks }
            : {}),
          includeDetails: true,
        },
      };

      const { data: createEnvelope } = await api.post<
        ApiEnvelope<ApiReportRecord>
      >('/reports', payload);
      const created = createEnvelope.data;
      setProgress(15);
      setGenerationStep('Generating on server\u2026');

      const finalRecord = await pollReportStatus(created.id);

      const fileName = `${currentTypeConfig.label.replace(/\s+/g, '_')}_${dateTo.replace(/-/g, '')}.${selectedFormat.toLowerCase()}`;
      const report: GeneratedReport = {
        id: finalRecord.id,
        name: fileName,
        type: selectedType,
        format: selectedFormat,
        dateRange: { from: dateFrom, to: dateTo },
        frameworks: selectedFrameworks,
        sections: selectedSections,
        status: 'completed',
        generatedAt: finalRecord.generatedAt ?? new Date().toISOString(),
        size: formatFileSize(finalRecord.fileSize ?? 0),
      };

      setGeneratedReport(report);
      onGenerated?.(report);
    } catch (err: unknown) {
      // Surface a compact, user-friendly error while preserving the detail
      // in the console for debugging.
      // eslint-disable-next-line no-console
      console.error('[reports] generation failed:', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Report generation failed. Please try again.';
      setError(message);
    } finally {
      setIsGenerating(false);
    }
  }, [
    currentTypeConfig,
    selectedSections,
    selectedType,
    selectedFormat,
    dateFrom,
    dateTo,
    selectedFrameworks,
    onGenerated,
    pollReportStatus,
  ]);

  /**
   * Request a pre-signed download URL from `GET /reports/:id/download` and
   * redirect the browser to it. The API returns a short-lived MinIO/S3
   * URL with `response-content-disposition` set so the browser saves the
   * file under a sensible name.
   */
  const handleDownload = useCallback(async () => {
    if (!generatedReport) return;
    try {
      const { data } = await api.get<ApiEnvelope<ApiDownloadUrl>>(
        `/reports/${generatedReport.id}/download`,
      );
      const signed = data.data;
      // Trigger the download by opening the signed URL. Using an anchor tag
      // with `download` preserves the filename hint for same-origin
      // responses; for cross-origin (MinIO) the Content-Disposition
      // header on the signed URL does the work.
      const link = document.createElement('a');
      link.href = signed.url;
      link.rel = 'noopener noreferrer';
      link.download = signed.fileName;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        document.body.removeChild(link);
      }, 150);
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error('[reports] download failed:', err);
      setError(
        err instanceof Error ? err.message : 'Failed to fetch download URL',
      );
    }
  }, [generatedReport]);

  const handleReset = () => {
    setGeneratedReport(null);
    setError(null);
    setProgress(0);
    setGenerationStep('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-h-[90vh] overflow-y-auto bg-white border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-slate-900 text-lg">Generate Report</DialogTitle>
          <DialogDescription className="text-slate-500">
            Configure and generate a new report from your GRC data
          </DialogDescription>
        </DialogHeader>

        {/* Completed State */}
        {generatedReport && (
          <div className="py-6">
            <div className="flex flex-col items-center text-center">
              <div className="p-3 rounded-full bg-emerald-50 border border-emerald-200 mb-4">
                <CheckCircle2 className="w-8 h-8 text-emerald-600" />
              </div>
              <h3 className="text-[15px] font-semibold text-slate-900 mb-1">Report Generated Successfully</h3>
              <p className="text-[12px] text-slate-500 mb-6">Your report is ready for download</p>

              <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-slate-50 p-4 mb-6">
                <div className="flex items-center gap-3">
                  <div className={cn(
                    'p-2 rounded-lg',
                    generatedReport.format === 'PDF' ? 'bg-red-50' : generatedReport.format === 'XLSX' ? 'bg-emerald-50' : 'bg-blue-50',
                  )}>
                    {generatedReport.format === 'XLSX'
                      ? <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                      : <FileText className={cn('w-5 h-5', generatedReport.format === 'PDF' ? 'text-red-600' : 'text-blue-600')} />
                    }
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <p className="text-[12px] font-medium text-slate-900 truncate">{generatedReport.name}</p>
                    <p className="text-[10px] text-slate-400">{generatedReport.size} &middot; {generatedReport.format}</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={handleDownload}
                  className="flex items-center gap-2 px-5 py-2.5 text-[12px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  Download Report
                </button>
                <button
                  onClick={handleReset}
                  className="flex items-center gap-2 px-5 py-2.5 text-[12px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Generate Another
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Generating State */}
        {isGenerating && !generatedReport && (
          <div className="py-10">
            <div className="flex flex-col items-center text-center">
              <div className="p-3 rounded-full bg-indigo-50 border border-indigo-200 mb-4">
                <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
              </div>
              <h3 className="text-[15px] font-semibold text-slate-900 mb-1">Generating Report</h3>
              <p className="text-[12px] text-slate-500 mb-6">{generationStep}</p>
              <div className="w-full max-w-xs">
                <Progress value={progress} variant="default" size="default" showLabel />
              </div>
            </div>
          </div>
        )}

        {/* Error State */}
        {error && !isGenerating && !generatedReport && (
          <div className="py-6">
            <div className="flex flex-col items-center text-center">
              <div className="p-3 rounded-full bg-red-50 border border-red-200 mb-4">
                <X className="w-8 h-8 text-red-600" />
              </div>
              <h3 className="text-[15px] font-semibold text-slate-900 mb-1">Generation Failed</h3>
              <p className="text-[12px] text-slate-500 mb-6">{error}</p>
              <button
                onClick={handleReset}
                className="flex items-center gap-2 px-5 py-2.5 text-[12px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Try Again
              </button>
            </div>
          </div>
        )}

        {/* Form State */}
        {!isGenerating && !generatedReport && !error && (
          <div className="space-y-5 mt-2">
            {/* Report Type Selection */}
            <div>
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2 block">
                Report Type
              </label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {REPORT_TYPES.map((type) => {
                  const Icon = type.icon;
                  const isSelected = selectedType === type.id;
                  return (
                    <button
                      key={type.id}
                      onClick={() => handleTypeChange(type.id)}
                      className={cn(
                        'flex items-start gap-2.5 p-3 rounded-lg border text-left transition-all',
                        isSelected
                          ? 'border-indigo-300 bg-indigo-50 ring-1 ring-indigo-200'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
                      )}
                    >
                      <div className={cn('p-1.5 rounded-md flex-shrink-0', type.bgColor)}>
                        <Icon className={cn('w-3.5 h-3.5', type.color)} />
                      </div>
                      <div className="min-w-0">
                        <p className={cn(
                          'text-[11px] font-semibold',
                          isSelected ? 'text-indigo-700' : 'text-slate-700',
                        )}>{type.label}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{type.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Format Selection */}
            <div>
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2 block">
                Output Format
              </label>
              <div className="flex items-center gap-2">
                {currentTypeConfig?.formats.map((format) => (
                  <button
                    key={format}
                    onClick={() => setSelectedFormat(format)}
                    className={cn(
                      'flex items-center gap-1.5 px-4 py-2 rounded-lg border text-[12px] font-medium transition-all',
                      selectedFormat === format
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                    )}
                  >
                    {format === 'XLSX'
                      ? <FileSpreadsheet className="w-3.5 h-3.5" />
                      : <FileText className="w-3.5 h-3.5" />
                    }
                    {format}
                  </button>
                ))}
              </div>
            </div>

            {/* Date Range */}
            <div>
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2 block">
                Date Range
              </label>
              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-700 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all"
                  />
                </div>
                <span className="text-[11px] text-slate-400 font-medium">to</span>
                <div className="relative flex-1">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-700 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Framework Filter (only for compliance-related reports) */}
            {(selectedType === 'compliance-posture' || selectedType === 'executive-dashboard') && (
              <div>
                <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2 block">
                  Frameworks
                </label>
                <div className="relative">
                  <button
                    onClick={() => setShowFrameworkDropdown(!showFrameworkDropdown)}
                    className="w-full flex items-center justify-between px-3 py-2 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 transition-all"
                  >
                    <span>
                      {selectedFrameworks.length === 0
                        ? 'Select frameworks...'
                        : `${selectedFrameworks.length} framework${selectedFrameworks.length > 1 ? 's' : ''} selected`
                      }
                    </span>
                    <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform', showFrameworkDropdown && 'rotate-180')} />
                  </button>
                  {showFrameworkDropdown && (
                    <div className="absolute z-50 top-full left-0 right-0 mt-1 rounded-lg border border-slate-200 bg-white shadow-lg max-h-48 overflow-y-auto">
                      {AVAILABLE_FRAMEWORKS.map((fw) => (
                        <button
                          key={fw}
                          onClick={() => toggleFramework(fw)}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-[12px] text-slate-700 hover:bg-slate-50 transition-colors text-left"
                        >
                          <div className={cn(
                            'w-4 h-4 rounded border flex items-center justify-center flex-shrink-0',
                            selectedFrameworks.includes(fw)
                              ? 'bg-indigo-600 border-indigo-600'
                              : 'border-slate-300',
                          )}>
                            {selectedFrameworks.includes(fw) && (
                              <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>
                          {fw}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {selectedFrameworks.length > 0 && (
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                    {selectedFrameworks.map((fw) => (
                      <span
                        key={fw}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[10px] font-medium text-indigo-700"
                      >
                        {fw}
                        <button
                          onClick={() => toggleFramework(fw)}
                          className="ml-0.5 text-indigo-400 hover:text-indigo-700"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Include Sections */}
            <div>
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2 block">
                Include Sections
              </label>
              <div className="space-y-1.5">
                {currentTypeConfig?.sections.map((section) => {
                  const isChecked = selectedSections.includes(section.id);
                  return (
                    <button
                      key={section.id}
                      onClick={() => toggleSection(section.id)}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-all',
                        isChecked
                          ? 'border-indigo-200 bg-indigo-50/50'
                          : 'border-slate-200 bg-white hover:bg-slate-50',
                      )}
                    >
                      <div className={cn(
                        'w-4 h-4 rounded border flex items-center justify-center flex-shrink-0',
                        isChecked
                          ? 'bg-indigo-600 border-indigo-600'
                          : 'border-slate-300',
                      )}>
                        {isChecked && (
                          <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </div>
                      <div>
                        <p className={cn('text-[12px] font-medium', isChecked ? 'text-slate-900' : 'text-slate-600')}>
                          {section.label}
                        </p>
                        <p className="text-[10px] text-slate-400">{section.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <p className="text-[10px] text-slate-400">
                {selectedSections.length} section{selectedSections.length !== 1 ? 's' : ''} selected
                {currentTypeConfig && ` \u00b7 Est. ~${8 + selectedSections.length * 2} sec`}
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onOpenChange(false)}
                  className="px-4 py-2 text-[12px] font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleGenerate}
                  disabled={selectedSections.length === 0}
                  className={cn(
                    'flex items-center gap-2 px-5 py-2 text-[12px] font-semibold rounded-lg transition-all shadow-sm',
                    selectedSections.length > 0
                      ? 'text-white bg-indigo-600 hover:bg-indigo-700'
                      : 'text-slate-400 bg-slate-100 cursor-not-allowed',
                  )}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Generate Report
                </button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
