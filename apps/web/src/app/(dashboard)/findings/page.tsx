'use client';

import { Suspense, useEffect, useState, useMemo, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Bug,
  AlertCircle,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Shield,
  ShieldAlert,
  ShieldX,
  Copy,
  Check,
  Download,
  UserPlus,
  RefreshCw,
  ArrowUpRight,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type ColumnDef, type SortState } from '@/components/ui/data-table';
import { FilterBar, type FilterConfig, type ActiveFilter } from '@/components/ui/filter-bar';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { useUIStore } from '@/stores/ui-store';
import { cn, formatDate, isOverdue as checkOverdue } from '@/lib/utils';
import { useLiveFindings } from '@/hooks/api/use-live-data';

// ── Types ────────────────────────────────────────────────────────────

interface Finding {
  id: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  source: string;
  affectedResource: string;
  resourceType: string;
  owner: string;
  createdAt: string;
  dueDate: string;
  frameworkRefs: string[];
  remediation: string;
  [k: string]: unknown;
}

// FINDINGS is populated from the live hook inside the component (see FindingsPageContent).

// ── Severity Badge ───────────────────────────────────────────────────

const SEVERITY_CONFIG: Record<string, { label: string; variant: 'critical' | 'high' | 'medium' | 'low' }> = {
  critical: { label: 'Critical', variant: 'critical' },
  high: { label: 'High', variant: 'high' },
  medium: { label: 'Medium', variant: 'medium' },
  low: { label: 'Low', variant: 'low' },
};

function SeverityBadge({ severity }: { severity: string }) {
  const config = SEVERITY_CONFIG[String(severity ?? '').toLowerCase()] ?? SEVERITY_CONFIG.medium;
  return <Badge variant={config.variant} dot>{config.label}</Badge>;
}

// ── Status Badge ─────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; icon: React.ElementType; className: string }> = {
  open: { label: 'Open', icon: AlertCircle, className: 'text-red-700 bg-red-50 border-red-200' },
  in_progress: { label: 'In Progress', icon: Clock, className: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
  resolved: { label: 'Resolved', icon: CheckCircle2, className: 'text-green-700 bg-green-50 border-green-200' },
  remediated: { label: 'Remediated', icon: CheckCircle2, className: 'text-green-700 bg-green-50 border-green-200' },
  accepted: { label: 'Accepted', icon: AlertTriangle, className: 'text-yellow-700 bg-yellow-50 border-yellow-200' },
  closed: { label: 'Closed', icon: CheckCircle2, className: 'text-slate-600 bg-slate-50 border-slate-200' },
};

function StatusBadge({ status }: { status: string }) {
  const normalized = String(status ?? '').toLowerCase().replace(/ /g, '_');
  const config = STATUS_CONFIG[normalized] ?? STATUS_CONFIG.open;
  const Icon = config.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium', config.className)}>
      <Icon className="w-3 h-3" />
      {config.label}
    </span>
  );
}

// ── Copy Button ──────────────────────────────────────────────────────

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: silently fail
    }
  }, [text]);

  return (
    <button
      onClick={handleCopy}
      className="ml-2 inline-flex items-center justify-center rounded-md p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
      aria-label="Copy to clipboard"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

// ── Detail Drawer ────────────────────────────────────────────────────

function FindingDetailDrawer({
  finding,
  open,
  onOpenChange,
}: {
  finding: Finding | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!finding) return null;

  const overdue = finding.dueDate && String(finding.status ?? '').toLowerCase() === 'open' && checkOverdue(finding.dueDate);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        variant="light"
        showClose={false}
        className="w-full sm:max-w-[700px] overflow-hidden p-0"
      >
        {/* ── Sticky Header ─────────────────────────────── */}
        <div className="sticky top-0 z-10 flex-shrink-0 border-b border-slate-200 bg-white px-6 py-5">
          <div className="flex items-start justify-between gap-3">
            <SheetHeader className="space-y-2.5 flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs text-indigo-600 font-semibold bg-indigo-50 border border-indigo-200 rounded px-2 py-0.5">
                  {finding.id}
                </span>
                <SeverityBadge severity={finding.severity} />
                <StatusBadge status={finding.status} />
              </div>
              <SheetTitle className="text-[17px] font-bold text-slate-900 leading-snug pr-4">
                {finding.title}
              </SheetTitle>
              <SheetDescription className="sr-only">
                Detail view for finding {finding.id}
              </SheetDescription>
            </SheetHeader>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="flex-shrink-0 inline-flex items-center justify-center rounded-lg p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50"
              aria-label="Close drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* ── Scrollable Body ───────────────────────────── */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {/* Overview Section */}
          <section>
            <h3 className="text-[13px] font-semibold text-slate-800 mb-3">
              Overview
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {finding.description}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
              {[
                { label: 'Source', value: finding.source },
                { label: 'Owner', value: finding.owner },
                { label: 'Created', value: formatDate(finding.createdAt) },
                {
                  label: 'Due Date',
                  value: formatDate(finding.dueDate),
                  overdue,
                },
                { label: 'Resource Type', value: finding.resourceType },
              ].map(({ label, value, overdue: isOverdueField }) => (
                <div key={label}>
                  <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wide">{label}</p>
                  <p
                    className={cn(
                      'text-sm mt-0.5 font-medium',
                      isOverdueField ? 'text-red-600' : 'text-slate-900'
                    )}
                  >
                    {value}
                    {isOverdueField && <span className="ml-1 text-[10px] font-normal text-red-500">(overdue)</span>}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Remediation Section */}
          <section className="pt-6 border-t border-slate-100">
            <h3 className="text-[13px] font-semibold text-slate-800 mb-3">
              Remediation
            </h3>
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-4">
              <p className="text-sm text-slate-800 leading-relaxed">
                {finding.remediation}
              </p>
            </div>
          </section>

          {/* Framework References Section */}
          <section className="pt-6 border-t border-slate-100">
            <h3 className="text-[13px] font-semibold text-slate-800 mb-3">
              Framework References
            </h3>
            <div className="flex flex-wrap gap-2">
              {(finding.frameworkRefs ?? []).length > 0 ? (
                (finding.frameworkRefs ?? []).map((ref) => (
                  <Badge key={ref} variant="secondary" className="text-[11px]">
                    {ref}
                  </Badge>
                ))
              ) : (
                <span className="text-xs text-slate-400">No framework references</span>
              )}
            </div>
          </section>

          {/* Affected Resource Section */}
          <section className="pt-6 border-t border-slate-100">
            <h3 className="text-[13px] font-semibold text-slate-800 mb-3">
              Affected Resource
            </h3>
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <code className="text-xs font-mono text-slate-700 break-all flex-1">
                {finding.affectedResource ?? 'N/A'}
              </code>
              <CopyButton text={finding.affectedResource ?? ''} />
            </div>
          </section>

          {/* Comments Section (placeholder) */}
          <section className="pt-6 border-t border-slate-100">
            <h3 className="text-[13px] font-semibold text-slate-800 mb-3">
              Comments
            </h3>
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
              <p className="text-sm text-slate-400">No comments yet.</p>
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── Table Columns ────────────────────────────────────────────────────

const columns: ColumnDef<Finding>[] = [
  {
    id: 'id',
    header: 'Finding ID',
    sortable: true,
    width: 110,
    cell: (row) => (
      <span className="font-mono text-[11px] text-indigo-600 font-semibold">{row.id}</span>
    ),
  },
  {
    id: 'title',
    header: 'Title',
    sortable: true,
    minWidth: 280,
    cell: (row) => (
      <div className="max-w-sm">
        <p className="text-[13px] font-medium text-slate-900 truncate">{row.title ?? ''}</p>
        <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">{row.affectedResource ?? 'N/A'}</p>
      </div>
    ),
  },
  {
    id: 'severity',
    header: 'Severity',
    sortable: true,
    width: 110,
    cell: (row) => <SeverityBadge severity={row.severity} />,
  },
  {
    id: 'status',
    header: 'Status',
    width: 120,
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    id: 'source',
    header: 'Source',
    width: 160,
    cell: (row) => (
      <span className="text-[11px] bg-slate-100 text-slate-600 rounded-md px-2 py-0.5 font-medium whitespace-nowrap">
        {row.source ?? 'Unknown'}
      </span>
    ),
  },
  {
    id: 'frameworkRefs',
    header: 'Framework Refs',
    width: 180,
    cell: (row) => {
      const refs = Array.isArray(row.frameworkRefs) ? row.frameworkRefs : [];
      const visible = refs.slice(0, 2);
      const remaining = refs.length - 2;
      return (
        <div className="flex items-center gap-1 flex-wrap">
          {visible.map((ref) => (
            <span key={ref} className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
              {ref}
            </span>
          ))}
          {remaining > 0 && (
            <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
              +{remaining} more
            </span>
          )}
        </div>
      );
    },
  },
  {
    id: 'owner',
    header: 'Owner',
    width: 140,
    cell: (row) => (
      <span className="text-[13px] text-slate-600 whitespace-nowrap">{row.owner ?? 'Unassigned'}</span>
    ),
  },
  {
    id: 'dueDate',
    header: 'Due Date',
    sortable: true,
    width: 130,
    cell: (row) => {
      const overdue = row.dueDate && String(row.status ?? '').toLowerCase() === 'open' && checkOverdue(row.dueDate);
      return (
        <span className={cn('text-[11px]', overdue ? 'text-red-600 font-semibold' : 'text-slate-500')}>
          {row.dueDate ? formatDate(row.dueDate) : '--'}
          {overdue && <span className="ml-1">(overdue)</span>}
        </span>
      );
    },
  },
];

// ── Helpers ──────────────────────────────────────────────────────────

function getUniqueSources(findings: Finding[]): string[] {
  return Array.from(new Set(findings.map((f) => String(f.source ?? 'Unknown')))).sort();
}

function buildFilterConfigs(findings: Finding[]): FilterConfig[] {
  const sources = getUniqueSources(findings);
  return [
    {
      id: 'severity',
      label: 'Severity',
      options: [
        { label: 'Critical', value: 'critical' },
        { label: 'High', value: 'high' },
        { label: 'Medium', value: 'medium' },
        { label: 'Low', value: 'low' },
      ],
    },
    {
      id: 'status',
      label: 'Status',
      options: [
        { label: 'Open', value: 'open' },
        { label: 'In Progress', value: 'in_progress' },
        { label: 'Resolved', value: 'resolved' },
        { label: 'Accepted', value: 'accepted' },
      ],
    },
    {
      id: 'source',
      label: 'Source',
      options: sources.map((s) => ({ label: s, value: s })),
    },
  ];
}

const SEVERITY_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

function sortFindings(findings: Finding[], sort: SortState | null): Finding[] {
  if (!sort || !sort.direction) return findings;
  const sorted = [...findings];
  const dir = sort.direction === 'asc' ? 1 : -1;

  sorted.sort((a, b) => {
    switch (sort.columnId) {
      case 'id':
        return dir * String(a.id ?? '').localeCompare(String(b.id ?? ''));
      case 'title':
        return dir * String(a.title ?? '').localeCompare(String(b.title ?? ''));
      case 'severity':
        return dir * ((SEVERITY_ORDER[String(a.severity ?? '').toLowerCase()] ?? 99) - (SEVERITY_ORDER[String(b.severity ?? '').toLowerCase()] ?? 99));
      case 'dueDate': {
        const aDate = a.dueDate ? new Date(a.dueDate).getTime() : 0;
        const bDate = b.dueDate ? new Date(b.dueDate).getTime() : 0;
        return dir * (aDate - bDate);
      }
      default:
        return 0;
    }
  });
  return sorted;
}

// ── Page ─────────────────────────────────────────────────────────────

export default function FindingsPageWrapper() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-400">Loading findings...</div>}>
      <FindingsPageContent />
    </Suspense>
  );
}

function FindingsPageContent() {
  const { setBreadcrumbs } = useUIStore();
  const searchParams = useSearchParams();
  const router = useRouter();

  // Live findings (API first, falls back to seeded static data).
  // We expose isLoading/isError/refetch so the table can render a
  // skeleton on first paint and surface a retryable banner if the
  // backend errors out instead of silently falling back to mock data.
  const {
    data: rawFindings = [],
    isLoading: findingsLoading,
    isError: findingsError,
    refetch: refetchFindings,
  } = useLiveFindings();
  const FINDINGS: Finding[] = rawFindings as unknown as Finding[];

  // ── State ──────────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [sort, setSort] = useState<SortState>({ columnId: 'severity', direction: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);

  // ── Breadcrumbs ────────────────────────────────────────────────
  useEffect(() => {
    setBreadcrumbs([{ label: 'Findings', href: '/findings' }]);
  }, [setBreadcrumbs]);

  // ── Sync severity from URL search params ───────────────────────
  useEffect(() => {
    const severity = searchParams.get('severity');
    if (severity && ['critical', 'high', 'medium', 'low'].includes(severity)) {
      const alreadyActive = activeFilters.some(
        (f) => f.filterId === 'severity' && f.value === severity
      );
      if (!alreadyActive) {
        setActiveFilters((prev) => [
          ...prev.filter((f) => f.filterId !== 'severity'),
          {
            filterId: 'severity',
            filterLabel: 'Severity',
            value: severity,
            valueLabel: severity.charAt(0).toUpperCase() + severity.slice(1),
          },
        ]);
        setPage(1);
      }
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Filter configs ─────────────────────────────────────────────
  const filterConfigs = useMemo(() => buildFilterConfigs(FINDINGS), [FINDINGS]);

  // ── Filtering ──────────────────────────────────────────────────
  const filteredFindings = useMemo(() => {
    const severityFilters = activeFilters.filter((f) => f.filterId === 'severity').map((f) => f.value);
    const statusFilters = activeFilters.filter((f) => f.filterId === 'status').map((f) => f.value);
    const sourceFilters = activeFilters.filter((f) => f.filterId === 'source').map((f) => f.value);

    return FINDINGS.filter((f) => {
      if (severityFilters.length > 0 && !severityFilters.includes(String(f.severity ?? '').toLowerCase())) return false;
      if (statusFilters.length > 0 && !statusFilters.includes(String(f.status ?? '').toLowerCase())) return false;
      if (sourceFilters.length > 0 && !sourceFilters.includes(String(f.source ?? ''))) return false;
      if (search) {
        const q = search.toLowerCase();
        return (
          String(f.title ?? '').toLowerCase().includes(q) ||
          String(f.id ?? '').toLowerCase().includes(q) ||
          String(f.affectedResource ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [FINDINGS, search, activeFilters]);

  // ── Sorting ────────────────────────────────────────────────────
  const sortedFindings = useMemo(
    () => sortFindings(filteredFindings, sort),
    [filteredFindings, sort]
  );

  // ── Pagination ─────────────────────────────────────────────────
  const paginatedData = useMemo(
    () => sortedFindings.slice((page - 1) * pageSize, page * pageSize),
    [sortedFindings, page, pageSize]
  );

  // ── KPI Counts ─────────────────────────────────────────────────
  const totalCount = FINDINGS.length;
  const criticalCount = FINDINGS.filter((f) => String(f.severity ?? '').toLowerCase() === 'critical').length;
  const highCount = FINDINGS.filter((f) => String(f.severity ?? '').toLowerCase() === 'high').length;
  const openCount = FINDINGS.filter((f) => String(f.status ?? '').toLowerCase() === 'open').length;

  // ── Filter Handlers ────────────────────────────────────────────
  const handleFilterChange = useCallback(
    (filterId: string, value: string) => {
      const config = filterConfigs.find((c) => c.id === filterId);
      const option = config?.options.find((o) => o.value === value);
      if (!config || !option) return;

      setActiveFilters((prev) => [
        ...prev,
        {
          filterId,
          filterLabel: config.label,
          value,
          valueLabel: option.label,
        },
      ]);
      setPage(1);
    },
    [filterConfigs]
  );

  const handleFilterRemove = useCallback((filterId: string, value: string) => {
    setActiveFilters((prev) =>
      prev.filter((f) => !(f.filterId === filterId && f.value === value))
    );
    setPage(1);
  }, []);

  const handleClearAll = useCallback(() => {
    setActiveFilters([]);
    setSearch('');
    setPage(1);
  }, []);

  const handleSearchChange = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);

  // ── Row Click ──────────────────────────────────────────────────
  const handleRowClick = useCallback((row: Finding) => {
    setSelectedFinding(row);
    setDrawerOpen(true);
  }, []);

  // ── Bulk Actions ───────────────────────────────────────────────
  const bulkActions = (
    <>
      <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5">
        <RefreshCw className="w-3 h-3" />
        Change Status
      </Button>
      <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5">
        <UserPlus className="w-3 h-3" />
        Assign
      </Button>
      <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5">
        <Download className="w-3 h-3" />
        Export Selected
      </Button>
    </>
  );

  return (
    <div className="page-section space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Findings"
        description="Security findings from scans and assessments"
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Findings' },
        ]}
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <Button variant="outline" size="sm" className="gap-1.5 w-full sm:w-auto">
              <Download className="w-3.5 h-3.5" />
              Export
            </Button>
            <Button size="sm" className="gap-1.5 w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white">
              <ArrowUpRight className="w-3.5 h-3.5" />
              Run Scan
            </Button>
          </div>
        }
      />

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Findings"
          value={totalCount}
          icon={<Shield className="w-5 h-5 text-indigo-600" />}
          iconClassName="bg-indigo-100"
          description={`${openCount} currently open`}
        />
        <StatCard
          label="Critical"
          value={criticalCount}
          icon={<ShieldX className="w-5 h-5 text-red-600" />}
          iconClassName="bg-red-100"
          className="border-red-200"
          description={`${FINDINGS.filter((f) => String(f.severity ?? '').toLowerCase() === 'critical' && String(f.status ?? '').toLowerCase() === 'open').length} open`}
        />
        <StatCard
          label="High"
          value={highCount}
          icon={<ShieldAlert className="w-5 h-5 text-orange-600" />}
          iconClassName="bg-orange-100"
          className="border-orange-200"
          description={`${FINDINGS.filter((f) => String(f.severity ?? '').toLowerCase() === 'high' && String(f.status ?? '').toLowerCase() === 'open').length} open`}
        />
        <StatCard
          label="Open"
          value={openCount}
          icon={<AlertCircle className="w-5 h-5 text-amber-600" />}
          iconClassName="bg-amber-100"
          description="Requiring attention"
        />
      </div>

      {/* Filter Bar */}
      <FilterBar
        filters={filterConfigs}
        activeFilters={activeFilters}
        onFilterChange={handleFilterChange}
        onFilterRemove={handleFilterRemove}
        onClearAll={handleClearAll}
        search={search}
        onSearchChange={handleSearchChange}
        searchPlaceholder="Search by title, ID, or resource..."
      />

      {/* Error banner — surfaced when /findings returns a 4xx/5xx so
       *  users see a clear "retry" affordance instead of an empty table. */}
      {findingsError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 flex items-center justify-between gap-3 text-sm text-red-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>Failed to load findings. The findings service may be unavailable.</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetchFindings()}>Retry</Button>
        </div>
      )}

      {/* Findings Table */}
      <DataTable
        columns={columns}
        data={paginatedData}
        keyExtractor={(row) => row.id}
        stickyHeader
        selectable
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        bulkActions={bulkActions}
        sort={sort}
        onSortChange={setSort}
        onRowClick={handleRowClick}
        isLoading={findingsLoading && FINDINGS.length === 0}
        pagination={{
          page,
          pageSize,
          total: sortedFindings.length,
        }}
        onPaginationChange={(p, ps) => {
          setPage(p);
          setPageSize(ps);
        }}
        emptyState={
          activeFilters.length > 0 || search.length > 0 ? (
            <div className="py-16 text-center">
              <Bug className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-500">No findings match your filters</p>
              <p className="text-xs text-slate-400 mt-1">Try adjusting your search or filter criteria</p>
            </div>
          ) : (
            <div className="py-16 text-center">
              <Bug className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">No findings yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                Connect a cloud account from Settings → Integrations to start scanning.
              </p>
              <Button
                size="sm"
                className="mt-4 gap-1.5"
                onClick={() => router.push('/settings/integrations')}
              >
                Connect Cloud Account
              </Button>
            </div>
          )
        }
      />

      {/* Detail Drawer */}
      <FindingDetailDrawer
        finding={selectedFinding}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </div>
  );
}
