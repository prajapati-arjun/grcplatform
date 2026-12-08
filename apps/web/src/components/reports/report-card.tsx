'use client';

import {
  FileText,
  Clock,
  Layers,
  ArrowRight,
  Zap,
} from 'lucide-react';
import { cn, formatRelativeTime } from '@/lib/utils';

// ── Types ────────────────────────────────────────────────────

interface ReportCardProps {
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
  lastGenerated?: string;
  generatedCount?: number;
  onGenerate: (reportId: string) => void;
  onQuickGenerate?: (reportId: string) => void;
}

// ── Component ────────────────────────────────────────────────

export function ReportCard({
  id,
  title,
  description,
  icon: Icon,
  color,
  bgColor,
  borderColor,
  category,
  dataPoints,
  estimatedTime,
  formats,
  lastGenerated,
  generatedCount = 0,
  onGenerate,
  onQuickGenerate,
}: ReportCardProps) {
  return (
    <div
      className={cn(
        'group relative rounded-xl border bg-white p-5 transition-all',
        'border-slate-200 hover:border-slate-300 hover:shadow-lg hover:shadow-slate-100/80',
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-start gap-3">
          <div className={cn('p-2.5 rounded-xl flex-shrink-0 ring-1', bgColor, borderColor)}>
            <Icon className={cn('w-5 h-5', color)} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[13px] font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors">
                {title}
              </h3>
              <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100">
                {category}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed line-clamp-2">
              {description}
            </p>
          </div>
        </div>
      </div>

      {/* Stats Row */}
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <span className="text-[10px] text-slate-400 flex items-center gap-1">
          <Layers className="w-3 h-3" />
          {dataPoints}
        </span>
        <span className="text-[10px] text-slate-400 flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {estimatedTime}
        </span>
        {generatedCount > 0 && (
          <span className="text-[10px] text-slate-400 flex items-center gap-1">
            <FileText className="w-3 h-3" />
            {generatedCount} generated
          </span>
        )}
        <div className="flex items-center gap-1 ml-auto">
          {formats.map((f) => (
            <span
              key={f}
              className="text-[8px] font-bold uppercase text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded"
            >
              {f}
            </span>
          ))}
        </div>
      </div>

      {/* Last Generated */}
      {lastGenerated && (
        <div className="mb-3 px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-100">
          <p className="text-[10px] text-slate-400">
            Last generated: <span className="text-slate-600 font-medium">{formatRelativeTime(lastGenerated)}</span>
          </p>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => onGenerate(id)}
          className={cn(
            'flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-semibold rounded-lg transition-all',
            'text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm',
          )}
        >
          <FileText className="w-3.5 h-3.5" />
          Configure & Generate
          <ArrowRight className="w-3 h-3 ml-0.5 opacity-60 group-hover:opacity-100 transition-opacity" />
        </button>
        {onQuickGenerate && (
          <button
            onClick={() => onQuickGenerate(id)}
            className={cn(
              'flex items-center gap-1 px-3 py-2 text-[11px] font-medium rounded-lg transition-all',
              'text-slate-600 bg-slate-50 border border-slate-200 hover:bg-slate-100 hover:border-slate-300',
            )}
            title="Quick generate with default settings"
          >
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            Quick
          </button>
        )}
      </div>

      {/* Hover accent line */}
      <div className="absolute bottom-0 left-5 right-5 h-px bg-gradient-to-r from-transparent via-indigo-300/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
    </div>
  );
}
