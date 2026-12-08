'use client';

import { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import {
  FileText,
  Download,
  X,
  Shield,
  AlertTriangle,
  CheckCircle2,
  Clock,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Eye,
  Printer,
  Mail,
  ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

const ReactECharts = dynamic(() => import('echarts-for-react'), { ssr: false });

// ── Types ────────────────────────────────────────────────────

interface ReportPreviewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reportType: string;
  reportName: string;
  generatedAt?: string;
  format?: 'PDF' | 'XLSX' | 'CSV';
  onDownload?: () => void;
}

// ── Preview Data (simulated) ─────────────────────────────────

function usePreviewData(reportType: string) {
  return useMemo(() => {
    const baseMetrics = {
      'compliance-posture': {
        headline: '78.4% Overall Compliance',
        headlineColor: 'text-indigo-700',
        headlineTrend: 'up' as const,
        trendValue: '+3.2% from last quarter',
        stats: [
          { label: 'Frameworks Tracked', value: '5', icon: Shield, color: 'text-indigo-600' },
          { label: 'Controls Mapped', value: '142', icon: CheckCircle2, color: 'text-emerald-600' },
          { label: 'Open Gaps', value: '18', icon: AlertTriangle, color: 'text-amber-600' },
          { label: 'Remediation Rate', value: '92%', icon: TrendingUp, color: 'text-cyan-600' },
        ],
        chartData: {
          categories: ['SOC 2', 'ISO 27001', 'NIST CSF', 'HIPAA', 'PCI DSS'],
          values: [85, 72, 81, 68, 76],
          colors: ['#6366f1', '#8b5cf6', '#06b6d4', '#f59e0b', '#ef4444'],
        },
        insights: [
          'SOC 2 Type II compliance improved by 4.5% with new encryption controls',
          'HIPAA gap analysis identified 3 critical findings requiring remediation by Q2',
          'ISO 27001 recertification audit scheduled for April 2026',
        ],
      },
      'risk-register': {
        headline: '24 Active Risks',
        headlineColor: 'text-orange-700',
        headlineTrend: 'down' as const,
        trendValue: '-2 from last month',
        stats: [
          { label: 'Critical Risks', value: '3', icon: AlertTriangle, color: 'text-red-600' },
          { label: 'High Risks', value: '7', icon: AlertTriangle, color: 'text-orange-600' },
          { label: 'Mitigated', value: '12', icon: CheckCircle2, color: 'text-emerald-600' },
          { label: 'Avg Score', value: '14.2', icon: BarChart3, color: 'text-purple-600' },
        ],
        chartData: {
          categories: ['Critical', 'High', 'Medium', 'Low', 'Minimal'],
          values: [3, 7, 8, 4, 2],
          colors: ['#ef4444', '#f97316', '#eab308', '#22c55e', '#86efac'],
        },
        insights: [
          'Cloud misconfiguration remains the top risk category across 3 critical items',
          'Data breach risk score decreased by 4 points after MFA enforcement',
          'New third-party vendor risk identified requiring immediate assessment',
        ],
      },
      'audit-summary': {
        headline: '2 Active Audits',
        headlineColor: 'text-purple-700',
        headlineTrend: 'up' as const,
        trendValue: 'On track for completion',
        stats: [
          { label: 'Evidence Items', value: '48', icon: FileText, color: 'text-indigo-600' },
          { label: 'Completed', value: '36', icon: CheckCircle2, color: 'text-emerald-600' },
          { label: 'Pending', value: '8', icon: Clock, color: 'text-amber-600' },
          { label: 'Overdue', value: '4', icon: AlertTriangle, color: 'text-red-600' },
        ],
        chartData: {
          categories: ['Evidence', 'Walkthroughs', 'Findings', 'Sign-offs'],
          values: [75, 60, 85, 40],
          colors: ['#6366f1', '#8b5cf6', '#22c55e', '#f59e0b'],
        },
        insights: [
          'SOC 2 Type II audit at 75% completion, on track for May deadline',
          '4 evidence requests overdue - assigned to platform engineering team',
          'No critical findings identified during preliminary fieldwork',
        ],
      },
    };

    const defaultData = {
      headline: 'Report Summary',
      headlineColor: 'text-slate-700',
      headlineTrend: 'up' as const,
      trendValue: 'Current data snapshot',
      stats: [
        { label: 'Data Points', value: '156', icon: BarChart3, color: 'text-indigo-600' },
        { label: 'Compliant', value: '128', icon: CheckCircle2, color: 'text-emerald-600' },
        { label: 'Warnings', value: '18', icon: AlertTriangle, color: 'text-amber-600' },
        { label: 'Issues', value: '10', icon: AlertTriangle, color: 'text-red-600' },
      ],
      chartData: {
        categories: ['Category A', 'Category B', 'Category C', 'Category D'],
        values: [72, 85, 64, 91],
        colors: ['#6366f1', '#22c55e', '#f59e0b', '#06b6d4'],
      },
      insights: [
        'Overall posture has improved by 5% since last reporting period',
        'Three areas require immediate attention based on current thresholds',
      ],
    };

    // Normalize the report type to match the keys
    const normalizedType = reportType.toLowerCase().replace(/\s+/g, '-');
    return (baseMetrics as unknown as Record<string, typeof defaultData>)[normalizedType] ?? defaultData;
  }, [reportType]);
}

// ── Component ────────────────────────────────────────────────

export function ReportPreview({
  open,
  onOpenChange,
  reportType,
  reportName,
  generatedAt,
  format = 'PDF',
  onDownload,
}: ReportPreviewProps) {
  const data = usePreviewData(reportType);
  const [activeSection, setActiveSection] = useState<'summary' | 'chart' | 'insights'>('summary');

  const barChartOption = useMemo(() => ({
    tooltip: {
      trigger: 'axis' as const,
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
      textStyle: { color: '#334155', fontSize: 11 },
    },
    grid: { top: 12, right: 16, bottom: 28, left: 44 },
    xAxis: {
      type: 'category' as const,
      data: data.chartData.categories,
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisTick: { show: false },
      axisLabel: { color: '#64748b', fontSize: 10, rotate: 15 },
    },
    yAxis: {
      type: 'value' as const,
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' as const } },
      axisLabel: { color: '#94a3b8', fontSize: 10 },
    },
    series: [{
      type: 'bar',
      data: data.chartData.values.map((v, i) => ({
        value: v,
        itemStyle: { color: data.chartData.colors[i] },
      })),
      barWidth: 28,
      itemStyle: { borderRadius: [4, 4, 0, 0] },
    }],
  }), [data]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-h-[90vh] overflow-y-auto bg-white border-slate-200">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-slate-900 flex items-center gap-2">
                <Eye className="w-4 h-4 text-slate-400" />
                Report Preview
              </DialogTitle>
              <DialogDescription className="text-slate-500">
                {reportName} {generatedAt && `\u00b7 Generated ${new Date(generatedAt).toLocaleDateString()}`}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Preview Header Card */}
        <div className="rounded-xl border border-slate-200 bg-gradient-to-r from-slate-50 to-white p-5 mt-2">
          <div className="flex items-start justify-between">
            <div>
              <h2 className={cn('text-2xl font-bold', data.headlineColor)}>
                {data.headline}
              </h2>
              <div className="flex items-center gap-1.5 mt-1">
                {data.headlineTrend === 'up'
                  ? <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                  : <TrendingDown className="w-3.5 h-3.5 text-red-500" />
                }
                <span className={cn(
                  'text-[11px] font-medium',
                  data.headlineTrend === 'up' ? 'text-emerald-600' : 'text-red-600',
                )}>
                  {data.trendValue}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="Print"
              >
                <Printer className="w-4 h-4" />
              </button>
              <button
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="Email"
              >
                <Mail className="w-4 h-4" />
              </button>
              <button
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="Open in new tab"
              >
                <ExternalLink className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
            {data.stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex items-center gap-2 mb-1">
                    <Icon className={cn('w-3.5 h-3.5', stat.color)} />
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider font-medium">{stat.label}</span>
                  </div>
                  <p className="text-xl font-bold text-slate-900">{stat.value}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-1 border-b border-slate-200 mt-4">
          {([
            { id: 'summary' as const, label: 'Summary' },
            { id: 'chart' as const, label: 'Visualization' },
            { id: 'insights' as const, label: 'Key Insights' },
          ]).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveSection(tab.id)}
              className={cn(
                'px-4 py-2.5 text-[12px] font-medium border-b-2 transition-colors -mb-px',
                activeSection === tab.id
                  ? 'border-indigo-500 text-indigo-600'
                  : 'border-transparent text-slate-400 hover:text-slate-700',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Section Content */}
        <div className="mt-4">
          {activeSection === 'summary' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-[13px] font-semibold text-slate-900 mb-3">Data Breakdown</h3>
              <div className="space-y-2">
                {data.chartData.categories.map((cat, i) => (
                  <div key={cat} className="flex items-center gap-3">
                    <div
                      className="w-3 h-3 rounded-sm flex-shrink-0"
                      style={{ backgroundColor: data.chartData.colors[i] }}
                    />
                    <span className="text-[12px] text-slate-600 flex-1">{cat}</span>
                    <div className="flex-1 max-w-[200px]">
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${(data.chartData.values[i] / Math.max(...data.chartData.values)) * 100}%`,
                            backgroundColor: data.chartData.colors[i],
                          }}
                        />
                      </div>
                    </div>
                    <span className="text-[12px] font-semibold text-slate-900 w-10 text-right">
                      {data.chartData.values[i]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'chart' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-[13px] font-semibold text-slate-900 mb-3">Distribution Chart</h3>
              <ReactECharts option={barChartOption} style={{ height: 240 }} opts={{ renderer: 'svg' }} />
            </div>
          )}

          {activeSection === 'insights' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-[13px] font-semibold text-slate-900 mb-3">Key Insights</h3>
              <div className="space-y-3">
                {data.insights.map((insight, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="p-1 rounded-full bg-indigo-100 flex-shrink-0 mt-0.5">
                      <BarChart3 className="w-3 h-3 text-indigo-600" />
                    </div>
                    <p className="text-[12px] text-slate-600 leading-relaxed">{insight}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Download CTA */}
        <div className="flex items-center justify-between mt-4 pt-4 border-t border-slate-200">
          <p className="text-[10px] text-slate-400">
            This is a preview. Download the full report for complete data and formatting.
          </p>
          <button
            onClick={onDownload}
            className="flex items-center gap-2 px-5 py-2.5 text-[12px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" />
            Download Full Report ({format})
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
