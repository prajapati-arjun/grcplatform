'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Shield,
  FileText,
  Eye,
  CheckSquare,
  Activity,
  ExternalLink,
  Gauge,
  Calendar,
  Tag,
  Layers,
  Info,
  Link2,
  User,
  ArrowRight,
  Target,
  ShieldAlert,
  FileCheck2,
  HardDrive,
} from 'lucide-react';
import { useUIStore } from '@/stores/ui-store';
import { cn, formatDate, formatRelativeTime, getDaysUntil, isOverdue as isDateOverdue, getStatusLabel } from '@/lib/utils';
import { useLiveControls, useLiveFindings, useLiveRisks, useLiveEvidence } from '@/hooks/api/use-live-data';
import { PageHeader } from '@/components/ui/page-header';
import { DataTable, type ColumnDef, type SortState, type PaginationState } from '@/components/ui/data-table';
import { FilterBar, type FilterConfig, type ActiveFilter } from '@/components/ui/filter-bar';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
  SheetClose,
} from '@/components/ui/sheet';

// Data is populated from live hooks inside the component (see MyWorkPage).

// ── Constants ───────────────────────────────────────────────────────
const CURRENT_USER = 'Ashish Mathur';

const isMyItem = (owner?: string | { id?: string; fullName?: string } | null): boolean => {
  if (!owner) return false;
  if (typeof owner === 'string') return owner.includes('Ashish') || owner.includes('Mathur');
  return owner.fullName?.includes('Ashish') === true || owner.fullName?.includes('Mathur') === true;
};

// ── Types ───────────────────────────────────────────────────────────
type ItemType = 'finding' | 'control' | 'risk' | 'evidence';

interface ActionItem {
  id: string;
  code: string;
  title: string;
  type: ItemType;
  severity: string;
  status: string;
  dueDate: string | null;
  raw: any;
}

type DueDateFilter = 'overdue' | 'this_week' | 'this_month' | '';

// ── Helper: date range checks ───────────────────────────────────────
function isThisWeek(dateStr: string | null): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  const now = new Date();
  const endOfWeek = new Date(now);
  endOfWeek.setDate(now.getDate() + (7 - now.getDay()));
  endOfWeek.setHours(23, 59, 59, 999);
  return d >= now && d <= endOfWeek;
}

function isThisMonth(dateStr: string | null): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  const now = new Date();
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return d >= now && d <= endOfMonth;
}

function isItemOverdue(dateStr: string | null): boolean {
  if (!dateStr) return false;
  return new Date(dateStr) < new Date();
}

// ── Severity / Status badge helpers ─────────────────────────────────
function severityVariant(severity: string) {
  const map: Record<string, 'critical' | 'high' | 'medium' | 'low' | 'default'> = {
    critical: 'critical',
    high: 'high',
    medium: 'medium',
    low: 'low',
  };
  return map[severity] ?? 'default';
}

function statusVariant(status: string) {
  const map: Record<string, 'success' | 'warning' | 'destructive' | 'default' | 'secondary' | 'info'> = {
    open: 'destructive',
    in_progress: 'default',
    remediated: 'success',
    accepted: 'warning',
    closed: 'secondary',
    pending_review: 'warning',
    approved: 'success',
    rejected: 'destructive',
    active: 'success',
    pending: 'warning',
    failing: 'destructive',
    passing: 'success',
    monitoring: 'info',
    collected: 'default',
    mitigate: 'warning',
  };
  return map[status] ?? 'secondary';
}

function typeColor(type: ItemType): string {
  const map: Record<ItemType, string> = {
    finding: 'border-orange-200 bg-orange-50 text-orange-700',
    control: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    risk: 'border-red-200 bg-red-50 text-red-700',
    evidence: 'border-cyan-200 bg-cyan-50 text-cyan-700',
  };
  return map[type];
}

// ── Due date cell renderer ──────────────────────────────────────────
function DueDateCell({ date }: { date: string | null }) {
  if (!date) return <span className="text-[11px] text-slate-400">--</span>;
  const overdue = isItemOverdue(date);
  const thisWeek = !overdue && isThisWeek(date);
  const days = getDaysUntil(date);

  const label = formatDate(date);
  let suffix = '';
  if (overdue) suffix = `(${Math.abs(days)}d overdue)`;
  else if (days === 0) suffix = '(today)';
  else if (days === 1) suffix = '(tomorrow)';
  else if (thisWeek) suffix = `(${days}d)`;

  return (
    <span
      className={cn(
        'text-[11px]',
        overdue && 'text-red-600 font-semibold',
        thisWeek && !overdue && 'text-amber-600 font-medium',
        !overdue && !thisWeek && 'text-slate-500',
      )}
    >
      {label}
      {suffix && <span className="ml-1">{suffix}</span>}
    </span>
  );
}

// ── Health bar ──────────────────────────────────────────────────────
function HealthBar({ score }: { score: number }) {
  if (score === 0) return <span className="text-[11px] text-slate-400">Not tested</span>;
  const color = score >= 70 ? 'bg-green-500' : score >= 50 ? 'bg-yellow-500' : 'bg-red-500';
  const textColor = score >= 70 ? 'text-green-600' : score >= 50 ? 'text-yellow-600' : 'text-red-600';
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div className={cn('h-full rounded-full', color)} style={{ width: `${score}%` }} />
      </div>
      <span className={cn('text-[11px] font-semibold', textColor)}>{score}%</span>
    </div>
  );
}

// ── Drawer primitives ───────────────────────────────────────────────
// Keep visual language consistent across finding / control / risk /
// evidence: each block is a vertical stack of DrawerSection cards,
// each card has an icon + uppercase eyebrow + rounded surface.

type SectionTone = 'slate' | 'indigo' | 'orange' | 'red' | 'emerald' | 'amber';

const sectionToneMap: Record<SectionTone, { icon: string; eyebrow: string }> = {
  slate: { icon: 'bg-slate-100 text-slate-600', eyebrow: 'text-slate-500' },
  indigo: { icon: 'bg-indigo-50 text-indigo-600', eyebrow: 'text-indigo-700' },
  orange: { icon: 'bg-orange-50 text-orange-600', eyebrow: 'text-orange-700' },
  red: { icon: 'bg-red-50 text-red-600', eyebrow: 'text-red-700' },
  emerald: { icon: 'bg-emerald-50 text-emerald-600', eyebrow: 'text-emerald-700' },
  amber: { icon: 'bg-amber-50 text-amber-700', eyebrow: 'text-amber-700' },
};

function DrawerSection({
  icon: Icon,
  title,
  tone = 'slate',
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  tone?: SectionTone;
  children: React.ReactNode;
}) {
  const t = sectionToneMap[tone];
  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div className={cn('h-6 w-6 rounded-md flex items-center justify-center', t.icon)}>
          <Icon className="h-3.5 w-3.5" />
        </div>
        <h3 className={cn('text-[11px] font-semibold uppercase tracking-wider', t.eyebrow)}>
          {title}
        </h3>
      </div>
      {children}
    </section>
  );
}

function MetaGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 divide-y divide-slate-100">
      {children}
    </div>
  );
}

function MetaRow({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-3.5 py-2.5">
      <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500 shrink-0 pt-0.5">
        {Icon && <Icon className="h-3 w-3 text-slate-400" />}
        {label}
      </span>
      <div className="text-[13px] text-slate-800 text-right font-medium min-w-0 break-words leading-snug">
        {children}
      </div>
    </div>
  );
}

function DescriptionCard({ text }: { text?: string | null }) {
  if (!text) return <p className="text-[13px] text-slate-400 italic">No description provided.</p>;
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-3.5">
      <p className="text-[13px] text-slate-700 leading-relaxed">{text}</p>
    </div>
  );
}

function HighlightCard({
  text,
  tone = 'amber',
}: {
  text?: string | null;
  tone?: 'amber' | 'indigo' | 'emerald';
}) {
  if (!text) return null;
  const toneMap = {
    amber: 'border-amber-100 bg-amber-50/70 text-amber-900',
    indigo: 'border-indigo-100 bg-indigo-50/70 text-indigo-900',
    emerald: 'border-emerald-100 bg-emerald-50/70 text-emerald-900',
  };
  return (
    <div className={cn('rounded-xl border p-3.5', toneMap[tone])}>
      <p className="text-[13px] leading-relaxed">{text}</p>
    </div>
  );
}

function LinkedChip({
  id,
  tone = 'indigo',
}: {
  id: string;
  tone?: 'indigo' | 'orange' | 'emerald' | 'red';
}) {
  const tones = {
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-100 hover:bg-indigo-100',
    orange: 'bg-orange-50 text-orange-700 border-orange-100 hover:bg-orange-100',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100 hover:bg-emerald-100',
    red: 'bg-red-50 text-red-700 border-red-100 hover:bg-red-100',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-semibold transition-colors',
        tones[tone]
      )}
    >
      {id}
    </span>
  );
}

// Map item type to the best-fit full-page route so the drawer footer
// can offer "Open in module" without stubbing navigation.
function moduleHrefFor(type: ItemType, id: string): string {
  switch (type) {
    case 'control':
      return `/controls/${id}`;
    case 'evidence':
      return `/evidence/${id}`;
    case 'risk':
      return `/risks/${id}`;
    case 'finding':
    default:
      return `/findings`;
  }
}

// ── Page Component ──────────────────────────────────────────────────
export default function MyWorkPage() {
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState('action-items');
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [selectedItem, setSelectedItem] = useState<ActionItem | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Live data (with static fallback) aggregated across all action surfaces.
  const { data: rawControls = [] } = useLiveControls();
  const { data: rawFindings = [] } = useLiveFindings();
  const { data: rawRisks = [] } = useLiveRisks();
  const { data: rawEvidence = [] } = useLiveEvidence();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const CONTROLS = rawControls as Record<string, any>[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const FINDINGS = rawFindings as Record<string, any>[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const RISKS = rawRisks as Record<string, any>[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const EVIDENCE = rawEvidence as Record<string, any>[];

  useEffect(() => {
    setBreadcrumbs([{ label: 'My Work', href: '/my-work' }]);
  }, [setBreadcrumbs]);

  // ── Derived data from all sources ──────────────────────────────────
  const myFindings = useMemo(() => FINDINGS.filter((f) => isMyItem(f.owner)), [FINDINGS]);
  const myControls = useMemo(() => CONTROLS.filter((c) => isMyItem(c.owner)), [CONTROLS]);
  const myRisks = useMemo(() => RISKS.filter((r) => isMyItem(r.owner)), [RISKS]);
  const myEvidence = useMemo(
    () => EVIDENCE.filter((e) => isMyItem(e.uploadedBy) || isMyItem(e.reviewedBy)),
    [EVIDENCE],
  );

  const now = new Date();

  // ── Build unified action items ─────────────────────────────────────
  const actionItems: ActionItem[] = useMemo(() => {
    const items: ActionItem[] = [];

    myFindings.forEach((f) => {
      items.push({
        id: f.id,
        code: f.id,
        title: f.title,
        type: 'finding',
        severity: f.severity,
        status: f.status,
        dueDate: f.dueDate ?? null,
        raw: f,
      });
    });

    myControls.forEach((c) => {
      items.push({
        id: c.id,
        code: c.code,
        title: c.title,
        type: 'control',
        severity: c.healthScore < 40 ? 'critical' : c.healthScore < 70 ? 'high' : 'low',
        status: c.status,
        dueDate: c.nextReviewDate ?? null,
        raw: c,
      });
    });

    myRisks.forEach((r) => {
      items.push({
        id: r.id,
        code: r.id,
        title: r.title,
        type: 'risk',
        severity:
          r.residualScore >= 20 ? 'critical' : r.residualScore >= 15 ? 'high' : r.residualScore >= 10 ? 'medium' : 'low',
        status: r.status,
        dueDate: r.reviewDate ?? null,
        raw: r,
      });
    });

    myEvidence.forEach((e) => {
      items.push({
        id: e.id,
        code: e.id,
        title: e.title,
        type: 'evidence',
        severity: 'info',
        status: e.status,
        dueDate: e.validUntil ?? null,
        raw: e,
      });
    });

    // Sort: overdue first, then by severity
    const sevOrder: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
    items.sort((a, b) => {
      const aOverdue = a.dueDate && isItemOverdue(a.dueDate) ? 1 : 0;
      const bOverdue = b.dueDate && isItemOverdue(b.dueDate) ? 1 : 0;
      if (bOverdue !== aOverdue) return bOverdue - aOverdue;
      return (sevOrder[a.severity] ?? 4) - (sevOrder[b.severity] ?? 4);
    });

    return items;
  }, [myFindings, myControls, myRisks, myEvidence]);

  // ── Summary counts ─────────────────────────────────────────────────
  const totalCount = actionItems.length;
  const overdueCount = actionItems.filter((i) => i.dueDate && isItemOverdue(i.dueDate)).length;
  const dueThisWeekCount = actionItems.filter((i) => i.dueDate && !isItemOverdue(i.dueDate) && isThisWeek(i.dueDate)).length;
  const findingsCount = myFindings.length;
  const controlsCount = myControls.length;

  // ── Summary chips config ───────────────────────────────────────────
  const summaryChips = [
    { label: 'Action Items', count: totalCount, color: 'bg-indigo-50 text-indigo-700 border-indigo-200', tab: 'action-items' },
    { label: 'Overdue', count: overdueCount, color: 'bg-red-50 text-red-700 border-red-200', tab: 'action-items' },
    { label: 'Due This Week', count: dueThisWeekCount, color: 'bg-amber-50 text-amber-700 border-amber-200', tab: 'action-items' },
    { label: 'My Findings', count: findingsCount, color: 'bg-orange-50 text-orange-700 border-orange-200', tab: 'findings' },
    { label: 'My Controls', count: controlsCount, color: 'bg-indigo-50 text-indigo-700 border-indigo-200', tab: 'controls' },
  ];

  // ── Filter config ──────────────────────────────────────────────────
  const filterConfigs: FilterConfig[] = [
    {
      id: 'severity',
      label: 'Priority / Severity',
      options: [
        { label: 'Critical', value: 'critical' },
        { label: 'High', value: 'high' },
        { label: 'Medium', value: 'medium' },
        { label: 'Low', value: 'low' },
      ],
      multi: true,
    },
    {
      id: 'status',
      label: 'Status',
      options: [
        { label: 'Open', value: 'open' },
        { label: 'In Progress', value: 'in_progress' },
        { label: 'Active', value: 'active' },
        { label: 'Failing', value: 'failing' },
        { label: 'Passing', value: 'passing' },
        { label: 'Collected', value: 'collected' },
        { label: 'Approved', value: 'approved' },
        { label: 'Monitoring', value: 'monitoring' },
      ],
      multi: true,
    },
    {
      id: 'type',
      label: 'Type',
      options: [
        { label: 'Finding', value: 'finding' },
        { label: 'Control', value: 'control' },
        { label: 'Risk', value: 'risk' },
        { label: 'Evidence', value: 'evidence' },
      ],
      multi: true,
    },
    {
      id: 'dueDate',
      label: 'Due Date',
      options: [
        { label: 'Overdue', value: 'overdue' },
        { label: 'This Week', value: 'this_week' },
        { label: 'This Month', value: 'this_month' },
      ],
    },
  ];

  // ── Filter handlers ────────────────────────────────────────────────
  const handleFilterChange = useCallback((filterId: string, value: string) => {
    const config = filterConfigs.find((f) => f.id === filterId);
    setActiveFilters((prev) => {
      // For single-select filters, replace existing
      if (!config?.multi) {
        const filtered = prev.filter((f) => f.filterId !== filterId);
        return [
          ...filtered,
          { filterId, filterLabel: config?.label ?? filterId, value, valueLabel: config?.options.find((o) => o.value === value)?.label ?? value },
        ];
      }
      // For multi, toggle
      const exists = prev.find((f) => f.filterId === filterId && f.value === value);
      if (exists) return prev.filter((f) => !(f.filterId === filterId && f.value === value));
      return [
        ...prev,
        { filterId, filterLabel: config?.label ?? filterId, value, valueLabel: config?.options.find((o) => o.value === value)?.label ?? value },
      ];
    });
  }, [filterConfigs]);

  const handleFilterRemove = useCallback((filterId: string, value: string) => {
    setActiveFilters((prev) => prev.filter((f) => !(f.filterId === filterId && f.value === value)));
  }, []);

  const handleClearAll = useCallback(() => setActiveFilters([]), []);

  // ── Apply filters to items ─────────────────────────────────────────
  function applyFilters<T extends { title?: string; code?: string; id?: string }>(
    items: T[],
    getSeverity: (item: T) => string,
    getStatus: (item: T) => string,
    getType: (item: T) => string,
    getDueDate: (item: T) => string | null,
  ): T[] {
    let filtered = items;

    // Search
    if (search.trim()) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          (item.title && item.title.toLowerCase().includes(q)) ||
          (item.code && item.code.toLowerCase().includes(q)) ||
          (item.id && item.id.toLowerCase().includes(q)),
      );
    }

    // Severity filter
    const sevFilters = activeFilters.filter((f) => f.filterId === 'severity').map((f) => f.value);
    if (sevFilters.length > 0) {
      filtered = filtered.filter((item) => sevFilters.includes(getSeverity(item)));
    }

    // Status filter
    const statusFilters = activeFilters.filter((f) => f.filterId === 'status').map((f) => f.value);
    if (statusFilters.length > 0) {
      filtered = filtered.filter((item) => statusFilters.includes(getStatus(item)));
    }

    // Type filter
    const typeFilters = activeFilters.filter((f) => f.filterId === 'type').map((f) => f.value);
    if (typeFilters.length > 0) {
      filtered = filtered.filter((item) => typeFilters.includes(getType(item)));
    }

    // Due date filter
    const dueDateFilter = activeFilters.find((f) => f.filterId === 'dueDate');
    if (dueDateFilter) {
      const dv = dueDateFilter.value as DueDateFilter;
      filtered = filtered.filter((item) => {
        const dd = getDueDate(item);
        if (!dd) return false;
        if (dv === 'overdue') return isItemOverdue(dd);
        if (dv === 'this_week') return isThisWeek(dd);
        if (dv === 'this_month') return isThisMonth(dd);
        return true;
      });
    }

    return filtered;
  }

  // ── Filtered data for each tab ─────────────────────────────────────
  const filteredActionItems = useMemo(
    () =>
      applyFilters(
        actionItems,
        (i) => i.severity,
        (i) => i.status,
        (i) => i.type,
        (i) => i.dueDate,
      ),
    [actionItems, search, activeFilters],
  );

  const filteredFindings = useMemo(
    () =>
      applyFilters(
        myFindings,
        (f) => f.severity,
        (f) => f.status,
        () => 'finding',
        (f) => f.dueDate ?? null,
      ),
    [myFindings, search, activeFilters],
  );

  const filteredControls = useMemo(
    () =>
      applyFilters(
        myControls,
        (c) => (c.healthScore < 40 ? 'critical' : c.healthScore < 70 ? 'high' : 'low'),
        (c) => c.status,
        () => 'control',
        (c) => c.nextReviewDate ?? null,
      ),
    [myControls, search, activeFilters],
  );

  const filteredEvidence = useMemo(
    () =>
      applyFilters(
        myEvidence,
        () => 'info',
        (e) => e.status,
        () => 'evidence',
        (e) => e.validUntil ?? null,
      ),
    [myEvidence, search, activeFilters],
  );

  // ── Open detail drawer ─────────────────────────────────────────────
  const openDrawer = useCallback((item: ActionItem) => {
    setSelectedItem(item);
    setDrawerOpen(true);
  }, []);

  const openDrawerFromRaw = useCallback((raw: any, type: ItemType) => {
    const item: ActionItem = {
      id: raw.id,
      code: raw.code ?? raw.id,
      title: raw.title ?? raw.name,
      type,
      severity: raw.severity ?? 'info',
      status: raw.status,
      dueDate: raw.dueDate ?? raw.validUntil ?? raw.reviewDate ?? null,
      raw,
    };
    setSelectedItem(item);
    setDrawerOpen(true);
  }, []);

  // ── Action Items columns ───────────────────────────────────────────
  const actionColumns: ColumnDef<ActionItem>[] = useMemo(
    () => [
      {
        id: 'type',
        header: 'Type',
        cell: (row) => (
          <span className={cn('inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold capitalize', typeColor(row.type))}>
            {row.type}
          </span>
        ),
        width: 100,
      },
      {
        id: 'code',
        header: 'Reference',
        sortable: true,
        cell: (row) => (
          <span className="font-mono text-[11px] text-indigo-600 font-semibold">{row.code}</span>
        ),
        width: 110,
      },
      {
        id: 'title',
        header: 'Title',
        sortable: true,
        cell: (row) => (
          <p className="text-[13px] font-medium text-slate-900 truncate max-w-md">{row.title}</p>
        ),
      },
      {
        id: 'severity',
        header: 'Priority',
        sortable: true,
        cell: (row) => <Badge variant={severityVariant(row.severity)} dot>{row.severity === 'info' ? 'Info' : row.severity.charAt(0).toUpperCase() + row.severity.slice(1)}</Badge>,
        width: 110,
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        cell: (row) => <Badge variant={statusVariant(row.status)}>{getStatusLabel(row.status)}</Badge>,
        width: 120,
      },
      {
        id: 'dueDate',
        header: 'Due Date',
        sortable: true,
        cell: (row) => <DueDateCell date={row.dueDate} />,
        width: 160,
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: (row) => (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={(e) => {
                e.stopPropagation();
                openDrawer(row);
              }}
              aria-label="View details"
            >
              <Eye className="h-3.5 w-3.5 text-slate-500" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={(e) => e.stopPropagation()}
              aria-label="Mark complete"
            >
              <CheckSquare className="h-3.5 w-3.5 text-slate-500" />
            </Button>
          </div>
        ),
        width: 90,
      },
    ],
    [openDrawer],
  );

  // ── Findings columns ───────────────────────────────────────────────
  const findingColumns: ColumnDef<any>[] = useMemo(
    () => [
      {
        id: 'code',
        header: 'ID',
        sortable: true,
        cell: (row: any) => (
          <span className="font-mono text-[11px] text-indigo-600 font-semibold">{row.id}</span>
        ),
        width: 110,
      },
      {
        id: 'title',
        header: 'Title',
        sortable: true,
        cell: (row: any) => (
          <p className="text-[13px] font-medium text-slate-900 truncate max-w-md">{row.title}</p>
        ),
      },
      {
        id: 'severity',
        header: 'Severity',
        sortable: true,
        cell: (row: any) => <Badge variant={severityVariant(row.severity)} dot>{row.severity.charAt(0).toUpperCase() + row.severity.slice(1)}</Badge>,
        width: 110,
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        cell: (row: any) => <Badge variant={statusVariant(row.status)}>{getStatusLabel(row.status)}</Badge>,
        width: 120,
      },
      {
        id: 'dueDate',
        header: 'Due Date',
        sortable: true,
        cell: (row: any) => <DueDateCell date={row.dueDate} />,
        width: 160,
      },
    ],
    [],
  );

  // ── Controls columns ───────────────────────────────────────────────
  const controlColumns: ColumnDef<any>[] = useMemo(
    () => [
      {
        id: 'code',
        header: 'Code',
        sortable: true,
        cell: (row: any) => (
          <span className="font-mono text-[11px] text-indigo-600 font-semibold">{row.code}</span>
        ),
        width: 100,
      },
      {
        id: 'title',
        header: 'Title',
        sortable: true,
        cell: (row: any) => (
          <p className="text-[13px] font-medium text-slate-900 truncate max-w-sm">{row.title}</p>
        ),
      },
      {
        id: 'healthScore',
        header: 'Health Score',
        sortable: true,
        cell: (row: any) => <HealthBar score={row.healthScore} />,
        width: 140,
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        cell: (row: any) => <Badge variant={statusVariant(row.status)}>{getStatusLabel(row.status)}</Badge>,
        width: 110,
      },
      {
        id: 'lastTested',
        header: 'Last Tested',
        sortable: true,
        cell: (row: any) => (
          <span className="text-[11px] text-slate-500">
            {row.lastTested ? formatDate(row.lastTested) : '--'}
          </span>
        ),
        width: 130,
      },
    ],
    [],
  );

  // ── Evidence columns ───────────────────────────────────────────────
  const evidenceColumns: ColumnDef<any>[] = useMemo(
    () => [
      {
        id: 'id',
        header: 'ID',
        sortable: true,
        cell: (row: any) => (
          <span className="font-mono text-[11px] text-indigo-600 font-semibold">{row.id}</span>
        ),
        width: 100,
      },
      {
        id: 'title',
        header: 'Title',
        sortable: true,
        cell: (row: any) => (
          <p className="text-[13px] font-medium text-slate-900 truncate max-w-sm">{row.title}</p>
        ),
      },
      {
        id: 'type',
        header: 'Type',
        cell: (row: any) => (
          <span className="text-[10px] bg-slate-100 text-slate-600 rounded-md px-2 py-0.5 capitalize font-semibold">
            {(row.type ?? '').replace(/_/g, ' ')}
          </span>
        ),
        width: 130,
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        cell: (row: any) => <Badge variant={statusVariant(row.status)}>{getStatusLabel(row.status)}</Badge>,
        width: 120,
      },
      {
        id: 'validUntil',
        header: 'Valid Until',
        sortable: true,
        cell: (row: any) => <DueDateCell date={row.validUntil} />,
        width: 150,
      },
    ],
    [],
  );

  // ── Detail Drawer Content ──────────────────────────────────────────
  function renderDrawerContent() {
    if (!selectedItem) return null;
    const { raw, type } = selectedItem;

    if (type === 'finding') {
      const severityLabel = raw.severity.charAt(0).toUpperCase() + raw.severity.slice(1);
      return (
        <div className="space-y-5">
          {/* Hero: severity + status */}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={severityVariant(raw.severity)} dot>
              {severityLabel}
            </Badge>
            <Badge variant={statusVariant(raw.status)}>{getStatusLabel(raw.status)}</Badge>
            {raw.dueDate && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Clock className="h-3 w-3" />
                <DueDateCell date={raw.dueDate} />
              </span>
            )}
          </div>

          <DrawerSection icon={Info} title="Description">
            <DescriptionCard text={raw.description} />
          </DrawerSection>

          {raw.remediation && (
            <DrawerSection icon={ShieldAlert} title="Remediation" tone="emerald">
              <HighlightCard text={raw.remediation} tone="emerald" />
            </DrawerSection>
          )}

          <DrawerSection icon={Target} title="Details">
            <MetaGrid>
              {raw.affectedResource && (
                <MetaRow label="Affected" icon={HardDrive}>
                  <span className="font-mono text-[11.5px] break-all">{raw.affectedResource}</span>
                </MetaRow>
              )}
              {raw.source && (
                <MetaRow label="Source" icon={Tag}>
                  {raw.source}
                </MetaRow>
              )}
              {raw.dueDate && (
                <MetaRow label="Due" icon={Calendar}>
                  {formatDate(raw.dueDate)}
                </MetaRow>
              )}
            </MetaGrid>
          </DrawerSection>

          {raw.frameworkRefs && raw.frameworkRefs.length > 0 && (
            <DrawerSection icon={Layers} title="Framework References" tone="indigo">
              <div className="flex flex-wrap gap-1.5">
                {raw.frameworkRefs.map((ref: string) => (
                  <LinkedChip key={ref} id={ref} tone="indigo" />
                ))}
              </div>
            </DrawerSection>
          )}
        </div>
      );
    }

    if (type === 'control') {
      const automationLabel =
        raw.automationLevel === 'automated'
          ? 'Automated'
          : raw.automationLevel === 'semi_automated'
          ? 'Semi-auto'
          : 'Manual';
      const automationTone =
        raw.automationLevel === 'automated'
          ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
          : raw.automationLevel === 'semi_automated'
          ? 'bg-amber-50 text-amber-700 border-amber-100'
          : 'bg-slate-100 text-slate-600 border-slate-200';
      const findings = (raw.findings ?? []) as string[];
      return (
        <div className="space-y-5">
          {/* Hero: status + automation */}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={statusVariant(raw.status)} dot>
              {getStatusLabel(raw.status)}
            </Badge>
            <span
              className={cn(
                'inline-flex items-center gap-1 text-[10.5px] font-semibold rounded-md border px-2 py-0.5',
                automationTone
              )}
            >
              <Activity className="h-3 w-3" />
              {automationLabel}
            </span>
            {findings.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold rounded-md border border-red-100 bg-red-50 text-red-700 px-2 py-0.5">
                <AlertTriangle className="h-3 w-3" />
                {findings.length} open
              </span>
            )}
          </div>

          {/* Health score hero */}
          <div className="rounded-xl border border-slate-200/80 bg-gradient-to-br from-slate-50 to-white p-4">
            <div className="flex items-center gap-2 mb-2.5">
              <div className="h-6 w-6 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Gauge className="h-3.5 w-3.5" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                Health Score
              </span>
            </div>
            <HealthBar score={raw.healthScore} />
          </div>

          <DrawerSection icon={Info} title="Description">
            <DescriptionCard text={raw.description} />
          </DrawerSection>

          <DrawerSection icon={Target} title="Details">
            <MetaGrid>
              <MetaRow label="Category" icon={Tag}>
                {raw.category}
              </MetaRow>
              <MetaRow label="Framework" icon={Layers}>
                {raw.framework}
              </MetaRow>
              <MetaRow label="Last Tested" icon={Calendar}>
                {raw.lastTested ? (
                  <span>
                    {formatDate(raw.lastTested)}
                    <span className="ml-1.5 text-[11px] text-slate-400 font-normal">
                      ({formatRelativeTime(raw.lastTested)})
                    </span>
                  </span>
                ) : (
                  <span className="text-slate-400">Not tested</span>
                )}
              </MetaRow>
              <MetaRow label="Open Findings" icon={AlertTriangle}>
                {findings.length > 0 ? (
                  <span className={findings.length > 0 ? 'text-red-600' : undefined}>
                    {findings.length}
                  </span>
                ) : (
                  <span className="text-emerald-600">None</span>
                )}
              </MetaRow>
            </MetaGrid>
          </DrawerSection>

          {findings.length > 0 && (
            <DrawerSection icon={Link2} title="Linked Findings" tone="orange">
              <div className="flex flex-wrap gap-1.5">
                {findings.map((fid: string) => (
                  <LinkedChip key={fid} id={fid} tone="orange" />
                ))}
              </div>
            </DrawerSection>
          )}
        </div>
      );
    }

    if (type === 'risk') {
      const riskSeverity =
        raw.residualScore >= 20
          ? 'critical'
          : raw.residualScore >= 15
          ? 'high'
          : raw.residualScore >= 10
          ? 'medium'
          : 'low';
      const linkedFindings = (raw.linkedFindings ?? []) as string[];
      return (
        <div className="space-y-5">
          {/* Hero: status + residual score */}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={statusVariant(raw.status)} dot>
              {getStatusLabel(raw.status)}
            </Badge>
            <Badge variant={severityVariant(riskSeverity)} dot>
              Residual: {raw.residualScore}
            </Badge>
          </div>

          <DrawerSection icon={Info} title="Description">
            <DescriptionCard text={raw.description} />
          </DrawerSection>

          {/* Risk score breakdown */}
          <DrawerSection icon={Gauge} title="Risk Score" tone="red">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-slate-200/80 bg-white p-3 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Likelihood
                </p>
                <p className="mt-1 text-[18px] font-bold tabular-nums text-slate-900">
                  {raw.likelihood}
                  <span className="text-[11px] text-slate-400 font-normal">/5</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Impact
                </p>
                <p className="mt-1 text-[18px] font-bold tabular-nums text-slate-900">
                  {raw.impact}
                  <span className="text-[11px] text-slate-400 font-normal">/5</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Treatment
                </p>
                <p className="mt-1 text-[13px] font-semibold text-slate-900 capitalize leading-tight pt-1">
                  {raw.treatment ?? '—'}
                </p>
              </div>
            </div>
          </DrawerSection>

          <DrawerSection icon={Target} title="Details">
            <MetaGrid>
              <MetaRow label="Category" icon={Tag}>
                {raw.category}
              </MetaRow>
              <MetaRow label="Review Date" icon={Calendar}>
                {formatDate(raw.reviewDate)}
              </MetaRow>
              {raw.owner && (
                <MetaRow label="Owner" icon={User}>
                  {typeof raw.owner === 'string' ? raw.owner : raw.owner?.fullName ?? '—'}
                </MetaRow>
              )}
            </MetaGrid>
          </DrawerSection>

          {linkedFindings.length > 0 && (
            <DrawerSection icon={Link2} title="Linked Findings" tone="orange">
              <div className="flex flex-wrap gap-1.5">
                {linkedFindings.map((fid: string) => (
                  <LinkedChip key={fid} id={fid} tone="orange" />
                ))}
              </div>
            </DrawerSection>
          )}
        </div>
      );
    }

    if (type === 'evidence') {
      const controlIds = (raw.controlIds ?? []) as string[];
      const uploadedBy = typeof raw.uploadedBy === 'string' ? raw.uploadedBy : raw.uploadedBy?.fullName;
      return (
        <div className="space-y-5">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={statusVariant(raw.status)} dot>
              {getStatusLabel(raw.status)}
            </Badge>
            {raw.type && (
              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold rounded-md border border-cyan-100 bg-cyan-50 text-cyan-700 px-2 py-0.5 capitalize">
                <FileCheck2 className="h-3 w-3" />
                {(raw.type as string).replace(/_/g, ' ')}
              </span>
            )}
          </div>

          <DrawerSection icon={Info} title="Description">
            <DescriptionCard text={raw.description} />
          </DrawerSection>

          <DrawerSection icon={Target} title="Details">
            <MetaGrid>
              <MetaRow label="Uploaded By" icon={User}>
                {uploadedBy ?? '—'}
              </MetaRow>
              <MetaRow label="Uploaded" icon={Calendar}>
                {formatDate(raw.uploadedAt)}
              </MetaRow>
              <MetaRow label="Valid Until" icon={Calendar}>
                {raw.validUntil ? (
                  <DueDateCell date={raw.validUntil} />
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </MetaRow>
              <MetaRow label="Size" icon={HardDrive}>
                {raw.size ?? '—'}
              </MetaRow>
              {raw.source && (
                <MetaRow label="Source" icon={Tag}>
                  <span className="font-mono text-[11.5px]">{raw.source}</span>
                </MetaRow>
              )}
            </MetaGrid>
          </DrawerSection>

          {controlIds.length > 0 && (
            <DrawerSection icon={Link2} title="Linked Controls" tone="indigo">
              <div className="flex flex-wrap gap-1.5">
                {controlIds.map((cid: string) => (
                  <LinkedChip key={cid} id={cid} tone="indigo" />
                ))}
              </div>
            </DrawerSection>
          )}
        </div>
      );
    }

    return null;
  }

  // ── Render ─────────────────────────────────────────────────────────
  return (
    <div className="page-section space-y-5 max-w-[1400px]">
      {/* Page Header */}
      <PageHeader
        title="My Work"
        description="Your assigned tasks and action items"
        withSeparator={false}
      />

      {/* Summary Chips */}
      <div className="flex flex-wrap items-center gap-2">
        {summaryChips.map((chip) => (
          <button
            key={chip.label}
            onClick={() => setActiveTab(chip.tab)}
            className={cn(
              'h-auto rounded-lg border px-4 py-2.5 text-left transition-all hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20',
              chip.color,
              activeTab === chip.tab && 'ring-2 ring-indigo-400 shadow-sm',
            )}
          >
            <div className="flex items-center gap-2.5">
              <span className="text-xl font-bold leading-none">{chip.count}</span>
              <span className="text-[11px] font-medium leading-tight">{chip.label}</span>
            </div>
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <FilterBar
        filters={filterConfigs}
        activeFilters={activeFilters}
        onFilterChange={handleFilterChange}
        onFilterRemove={handleFilterRemove}
        onClearAll={handleClearAll}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search tasks, findings, controls..."
      />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-slate-100/80 border border-slate-200">
          <TabsTrigger value="action-items" className="gap-1.5 data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-sm">
            <AlertCircle className="h-3.5 w-3.5" />
            Action Items
            <span className="ml-1 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold leading-none data-[state=active]:bg-indigo-100 data-[state=active]:text-indigo-700">
              {filteredActionItems.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="findings" className="gap-1.5 data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-sm">
            <AlertTriangle className="h-3.5 w-3.5" />
            My Findings
            <span className="ml-1 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold leading-none">
              {filteredFindings.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="controls" className="gap-1.5 data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-sm">
            <Shield className="h-3.5 w-3.5" />
            My Controls
            <span className="ml-1 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold leading-none">
              {filteredControls.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="evidence" className="gap-1.5 data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-sm">
            <FileText className="h-3.5 w-3.5" />
            My Evidence
            <span className="ml-1 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold leading-none">
              {filteredEvidence.length}
            </span>
          </TabsTrigger>
        </TabsList>

        {/* ── Action Items Tab ──────────────────────────────────────── */}
        <TabsContent value="action-items" className="mt-4">
          <DataTable
            columns={actionColumns}
            data={filteredActionItems}
            keyExtractor={(row) => `${row.type}-${row.id}`}
            onRowClick={(row) => openDrawer(row)}
            compact
            emptyState={
              <div className="py-12 text-center">
                <CheckCircle2 className="w-10 h-10 text-green-300 mx-auto mb-3" />
                <p className="text-[13px] text-slate-500">No action items -- you are all caught up!</p>
              </div>
            }
          />
        </TabsContent>

        {/* ── My Findings Tab ───────────────────────────────────────── */}
        <TabsContent value="findings" className="mt-4">
          <DataTable
            columns={findingColumns}
            data={filteredFindings}
            keyExtractor={(row) => row.id}
            onRowClick={(row) => openDrawerFromRaw(row, 'finding')}
            compact
            emptyState={
              <div className="py-12 text-center">
                <p className="text-[13px] text-slate-500">No findings assigned to you</p>
              </div>
            }
          />
        </TabsContent>

        {/* ── My Controls Tab ───────────────────────────────────────── */}
        <TabsContent value="controls" className="mt-4">
          <DataTable
            columns={controlColumns}
            data={filteredControls}
            keyExtractor={(row) => row.id}
            onRowClick={(row) => openDrawerFromRaw(row, 'control')}
            compact
            emptyState={
              <div className="py-12 text-center">
                <p className="text-[13px] text-slate-500">No controls owned by you</p>
              </div>
            }
          />
        </TabsContent>

        {/* ── My Evidence Tab ───────────────────────────────────────── */}
        <TabsContent value="evidence" className="mt-4">
          <DataTable
            columns={evidenceColumns}
            data={filteredEvidence}
            keyExtractor={(row) => row.id}
            onRowClick={(row) => openDrawerFromRaw(row, 'evidence')}
            compact
            emptyState={
              <div className="py-12 text-center">
                <p className="text-[13px] text-slate-500">No evidence items linked to you</p>
              </div>
            }
          />
        </TabsContent>
      </Tabs>

      {/* ── Detail Drawer ───────────────────────────────────────────── */}
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-hidden p-0">
          {selectedItem && (
            <>
              <SheetHeader className="px-6 pt-6 pb-4 border-b border-slate-200">
                <div className="flex items-center gap-2 pr-8">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold capitalize',
                      typeColor(selectedItem.type)
                    )}
                  >
                    {selectedItem.type}
                  </span>
                  <span className="font-mono text-[11px] text-indigo-600 font-semibold">
                    {selectedItem.code}
                  </span>
                </div>
                <SheetTitle className="text-[17px] font-bold leading-snug text-slate-900">
                  {selectedItem.title}
                </SheetTitle>
                <SheetDescription className="sr-only">
                  Details for {selectedItem.type} {selectedItem.code}
                </SheetDescription>
              </SheetHeader>
              <div className="flex-1 overflow-y-auto px-6 py-5">{renderDrawerContent()}</div>
              <SheetFooter className="px-6 pt-3 pb-5 border-t border-slate-200 bg-slate-50/50 flex-row-reverse gap-2 sm:flex-row-reverse sm:space-x-0">
                <Link
                  href={moduleHrefFor(selectedItem.type, selectedItem.id)}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-md text-[12.5px] font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-sm shadow-indigo-500/20"
                >
                  Open in {selectedItem.type}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <SheetClose asChild>
                  <Button variant="outline" size="sm">
                    Close
                  </Button>
                </SheetClose>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
