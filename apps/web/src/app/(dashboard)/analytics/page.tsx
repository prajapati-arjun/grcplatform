'use client';

import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import {
  ShieldCheck,
  AlertTriangle,
  Bug,
  FileText,
  ClipboardList,
  LayoutGrid,
  RefreshCw,
  PieChart,
} from 'lucide-react';
import { useUIStore } from '@/stores/ui-store';
import { useAnalytics } from '@/hooks/api';

const ReactECharts = dynamic(() => import('echarts-for-react'), { ssr: false });

// ── Stat Card ─────────────────────────────────────────────────

type ColorKey = 'indigo' | 'red' | 'amber' | 'violet' | 'emerald' | 'sky';

interface StatCardProps {
  label: string;
  value: number | undefined;
  icon: React.ElementType;
  color: ColorKey;
  loading: boolean;
}

const colorMap: Record<ColorKey, { bg: string; text: string; accent: string }> = {
  indigo:  { bg: 'bg-indigo-50 dark:bg-indigo-500/15',   text: 'text-indigo-600 dark:text-indigo-400',   accent: '#6366f1' },
  red:     { bg: 'bg-red-50 dark:bg-red-500/15',         text: 'text-red-600 dark:text-red-400',         accent: '#ef4444' },
  amber:   { bg: 'bg-amber-50 dark:bg-amber-500/15',     text: 'text-amber-600 dark:text-amber-400',     accent: '#f59e0b' },
  violet:  { bg: 'bg-violet-50 dark:bg-violet-500/15',   text: 'text-violet-600 dark:text-violet-400',   accent: '#8b5cf6' },
  emerald: { bg: 'bg-emerald-50 dark:bg-emerald-500/15', text: 'text-emerald-600 dark:text-emerald-400', accent: '#10b981' },
  sky:     { bg: 'bg-sky-50 dark:bg-sky-500/15',         text: 'text-sky-600 dark:text-sky-400',         accent: '#0ea5e9' },
};

function StatCard({ label, value, icon: Icon, color, loading }: StatCardProps) {
  const c = colorMap[color];
  return (
    <div className="kpi-card" style={{ '--kpi-accent': c.accent } as React.CSSProperties}>
      <div className="flex items-start justify-between">
        <div>
          <p className="section-label mb-2.5">{label}</p>
          {loading ? (
            <div className="h-8 w-14 rounded animate-pulse bg-slate-200 dark:bg-slate-700" />
          ) : (
            <span className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-text-heading)' }}>
              {value ?? 0}
            </span>
          )}
        </div>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${c.bg}`}>
          <Icon className={`w-5 h-5 ${c.text}`} />
        </div>
      </div>
    </div>
  );
}

// ── Bar Chart ─────────────────────────────────────────────────

function OverviewChart({ labels, values, colors }: { labels: string[]; values: number[]; colors: string[] }) {
  const option = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 16, right: 16, top: 16, bottom: 0, containLabel: true },
    xAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: 'var(--theme-divider)' } },
      axisLabel: { color: 'var(--theme-text-muted)', fontSize: 12 },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLine: { show: false },
      splitLine: { lineStyle: { color: 'var(--theme-divider)', type: 'dashed' } },
      axisLabel: { color: 'var(--theme-text-muted)', fontSize: 12 },
    },
    series: [
      {
        type: 'bar',
        data: values.map((v, i) => ({ value: v, itemStyle: { color: colors[i], borderRadius: [4, 4, 0, 0] } })),
        barMaxWidth: 48,
      },
    ],
  };
  return <ReactECharts option={option} style={{ height: 260 }} />;
}

// ── Page ──────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const { setBreadcrumbs } = useUIStore();
  const { data, isLoading, isError, refetch, isFetching } = useAnalytics();

  useEffect(() => {
    setBreadcrumbs([{ label: 'Analytics', href: '/analytics' }]);
  }, [setBreadcrumbs]);

  const s = data?.summary;

  const stats: StatCardProps[] = [
    { label: 'Controls',   value: s?.controls,   icon: ShieldCheck,   color: 'indigo',  loading: isLoading },
    { label: 'Risks',      value: s?.risks,       icon: AlertTriangle, color: 'red',     loading: isLoading },
    { label: 'Findings',   value: s?.findings,    icon: Bug,           color: 'amber',   loading: isLoading },
    { label: 'Evidence',   value: s?.evidence,    icon: FileText,      color: 'violet',  loading: isLoading },
    { label: 'Audits',     value: s?.audits,      icon: ClipboardList, color: 'sky',     loading: isLoading },
    { label: 'Frameworks', value: s?.frameworks,  icon: LayoutGrid,    color: 'emerald', loading: isLoading },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 flex-shrink-0">
            <PieChart className="w-5 h-5 text-indigo-600" />
          </div>
          <div>
            <h1 className="text-xl font-bold" style={{ color: 'var(--theme-text-heading)' }}>Analytics</h1>
            <p className="text-[12px] mt-0.5" style={{ color: 'var(--theme-text-muted)' }}>
              Aggregate snapshot of your GRC program
            </p>
          </div>
        </div>
        <button
          onClick={() => void refetch()}
          disabled={isFetching}
          className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {isError && (
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-sm text-red-700 dark:text-red-400">
          Failed to load analytics data. Check your connection or try refreshing.
        </div>
      )}

      {/* KPI grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
        {stats.map((st) => (
          <StatCard key={st.label} {...st} />
        ))}
      </div>

      {/* Bar chart */}
      <div className="card p-6">
        <h2 className="text-sm font-semibold mb-4" style={{ color: 'var(--theme-text-heading)' }}>
          Program Overview
        </h2>
        {isLoading ? (
          <div className="h-64 rounded animate-pulse bg-slate-100 dark:bg-slate-800" />
        ) : (
          <OverviewChart
            labels={stats.map((st) => st.label)}
            values={stats.map((st) => st.value ?? 0)}
            colors={stats.map((st) => colorMap[st.color].accent)}
          />
        )}
      </div>
    </div>
  );
}
