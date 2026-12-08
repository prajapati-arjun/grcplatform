'use client';

import { useMemo, useState, useCallback } from 'react';
import Link from 'next/link';
import { useOpenOnParam } from '@/hooks/use-open-on-param';
import {
  Plus,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Activity,
  FileText,
  ClipboardCheck,
  UserCheck,
  AlertTriangle,
  ExternalLink,
  Trash2,
  Archive,
  Loader2,
} from 'lucide-react';
import {
  cn,
  getHealthScoreColor,
  getHealthScoreBarColor,
  formatRelativeTime,
  truncate,
  getStatusLabel,
} from '@/lib/utils';
import { CONTROLS as STATIC_CONTROLS, FINDINGS, EVIDENCE } from '@/data/live-data';
import { useLiveControls, useDemoMode, useDeleteControl, useArchiveControl, useBulkUpdateControls } from '@/hooks/api';
import { useAuth } from '@/hooks/use-auth';
import { CreateControlDialog } from '@/components/controls/create-control-dialog';
import { toast } from '@/components/ui/use-toast';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { FilterBar, type ActiveFilter, type FilterConfig } from '@/components/ui/filter-bar';
import { DataTable, type ColumnDef, type SortState, type PaginationState } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { BulkActionBar } from '@/components/ui/bulk-action-bar';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

// ── Types ─────────────────────────────────────────────────────

type Control = (typeof STATIC_CONTROLS)[number];

type ControlStatus = 'passing' | 'failing' | 'not_tested' | 'disabled';
type AutomationLevel = 'automated' | 'semi_automated' | 'manual';

// ── Subcomponents ─────────────────────────────────────────────

function HealthBar({ score }: { score: number }) {
  if (score === 0) {
    return <span className="text-[11px] text-slate-400">Not tested</span>;
  }
  return (
    <div className="flex items-center gap-2">
      <div className="w-12 sm:w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={cn('h-full rounded-full transition-all', getHealthScoreBarColor(score))}
          style={{ width: `${score}%` }}
        />
      </div>
      <span className={cn('text-[11px] font-semibold tabular-nums', getHealthScoreColor(score))}>
        {score}%
      </span>
    </div>
  );
}

function DrawerField({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-2">
      <span className="text-[12px] text-slate-500 shrink-0">{label}</span>
      <span className="text-[12px] font-medium text-slate-800 text-right">{value}</span>
    </div>
  );
}

// ── Status helpers ────────────────────────────────────────────

function getControlStatusVariant(status: string) {
  switch (status) {
    case 'passing':
      return 'success' as const;
    case 'failing':
      return 'destructive' as const;
    case 'not_tested':
      return 'secondary' as const;
    case 'disabled':
      return 'outline' as const;
    default:
      return 'secondary' as const;
  }
}

function getControlStatusLabel(status: string): string {
  switch (status) {
    case 'passing':
      return 'Passing';
    case 'failing':
      return 'Failing';
    case 'not_tested':
      return 'Not Tested';
    case 'disabled':
      return 'Disabled';
    default:
      return getStatusLabel(status);
  }
}

function getAutomationVariant(level: string) {
  switch (level) {
    case 'automated':
    case 'fully_automated':
      return 'info' as const;
    case 'semi_automated':
      return 'warning' as const;
    case 'manual':
      return 'secondary' as const;
    default:
      return 'secondary' as const;
  }
}

function getAutomationLabel(level: string): string {
  switch (level) {
    case 'automated':
    case 'fully_automated':
      return 'Automated';
    case 'semi_automated':
      return 'Semi-auto';
    case 'manual':
      return 'Manual';
    default:
      return level;
  }
}

// ── Page ──────────────────────────────────────────────────────

export default function ControlsPage() {
  // ── Data: live (API) with static fallback ─────────────────
  // `useLiveControls` returns the static CONTROLS array on a cold
  // network or before the API responds, so `CONTROLS` below is never
  // empty — the page renders immediately and swaps to real data.
  const { data: liveControls, isLoading: controlsLoading } = useLiveControls();
  const isDemoMode = useDemoMode();
  const { hasRole } = useAuth();
  const canCreateControl = hasRole('super_admin', 'tenant_admin', 'compliance_manager');
  const CONTROLS = (liveControls as typeof STATIC_CONTROLS | undefined) ?? STATIC_CONTROLS;

  // ── Mutations ─────────────────────────────────────────────
  const deleteMutation = useDeleteControl();
  const archiveMutation = useArchiveControl();
  const bulkUpdateMutation = useBulkUpdateControls();

  // ── State ─────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [sort, setSort] = useState<SortState>({ columnId: 'code', direction: 'asc' });
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pageSize: 10, total: 0 });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [drawerControl, setDrawerControl] = useState<Control | null>(null);
  const [activeTab, setActiveTab] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  useOpenOnParam('new', () => setCreateOpen(true));
  const [deleteTarget, setDeleteTarget] = useState<Control | null>(null);

  // ── Derived unique values for filters ─────────────────────
  const uniqueCategories = useMemo(
    () => [...new Set(CONTROLS.map((c) => c.category))].sort(),
    [CONTROLS]
  );
  const uniqueFrameworks = useMemo(
    () => [...new Set(CONTROLS.map((c) => c.framework))].sort(),
    [CONTROLS]
  );

  // ── Filter configs ────────────────────────────────────────
  const filterConfigs: FilterConfig[] = useMemo(
    () => [
      {
        id: 'status',
        label: 'Status',
        options: [
          { label: 'Passing', value: 'passing' },
          { label: 'Failing', value: 'failing' },
          { label: 'Not Tested', value: 'not_tested' },
          { label: 'Disabled', value: 'disabled' },
        ],
        multi: true,
      },
      {
        id: 'category',
        label: 'Category',
        options: uniqueCategories.map((c) => ({ label: c, value: c })),
        multi: true,
      },
      {
        id: 'framework',
        label: 'Framework',
        options: uniqueFrameworks.map((f) => ({ label: f, value: f })),
        multi: true,
      },
      {
        id: 'automation',
        label: 'Automation',
        options: [
          { label: 'Automated', value: 'automated' },
          { label: 'Semi-automated', value: 'semi_automated' },
          { label: 'Manual', value: 'manual' },
        ],
        multi: true,
      },
    ],
    [uniqueCategories, uniqueFrameworks]
  );

  // ── Filter handlers ───────────────────────────────────────
  const handleFilterChange = useCallback(
    (filterId: string, value: string) => {
      const config = filterConfigs.find((f) => f.id === filterId);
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
      setPagination((p) => ({ ...p, page: 1 }));
    },
    [filterConfigs]
  );

  const handleFilterRemove = useCallback((filterId: string, value: string) => {
    setActiveFilters((prev) =>
      prev.filter((f) => !(f.filterId === filterId && f.value === value))
    );
    setPagination((p) => ({ ...p, page: 1 }));
  }, []);

  const handleClearAll = useCallback(() => {
    setActiveFilters([]);
    setSearch('');
    setPagination((p) => ({ ...p, page: 1 }));
  }, []);

  // ── Filtering ─────────────────────────────────────────────
  const filtered = useMemo(() => {
    const statusFilters = activeFilters.filter((f) => f.filterId === 'status').map((f) => f.value);
    const categoryFilters = activeFilters.filter((f) => f.filterId === 'category').map((f) => f.value);
    const frameworkFilters = activeFilters.filter((f) => f.filterId === 'framework').map((f) => f.value);
    const automationFilters = activeFilters.filter((f) => f.filterId === 'automation').map((f) => f.value);

    return CONTROLS.filter((c) => {
      const q = search.toLowerCase();
      if (q && !c.title.toLowerCase().includes(q) && !c.code.toLowerCase().includes(q)) return false;
      if (statusFilters.length > 0 && !statusFilters.includes(c.status)) return false;
      if (categoryFilters.length > 0 && !categoryFilters.includes(c.category)) return false;
      if (frameworkFilters.length > 0 && !frameworkFilters.includes(c.framework)) return false;
      if (automationFilters.length > 0) {
        const level = (c.automationLevel as string) === 'fully_automated' ? 'automated' : c.automationLevel;
        if (!automationFilters.includes(level)) return false;
      }
      return true;
    });
  }, [search, activeFilters, CONTROLS]);

  // ── Sorting ───────────────────────────────────────────────
  const sorted = useMemo(() => {
    if (!sort.direction) return filtered;
    const dir = sort.direction === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sort.columnId) {
        case 'code':
          return a.code.localeCompare(b.code) * dir;
        case 'title':
          return a.title.localeCompare(b.title) * dir;
        case 'category':
          return a.category.localeCompare(b.category) * dir;
        case 'framework':
          return a.framework.localeCompare(b.framework) * dir;
        case 'healthScore':
          return (a.healthScore - b.healthScore) * dir;
        case 'status':
          return a.status.localeCompare(b.status) * dir;
        case 'automation':
          return a.automationLevel.localeCompare(b.automationLevel) * dir;
        case 'owner':
          return (a.owner ?? '').localeCompare(b.owner ?? '') * dir;
        case 'lastTested':
          return (new Date(a.lastTested).getTime() - new Date(b.lastTested).getTime()) * dir;
        default:
          return 0;
      }
    });
  }, [filtered, sort]);

  // ── Pagination ────────────────────────────────────────────
  const totalFiltered = sorted.length;
  const paginatedData = useMemo(() => {
    const start = (pagination.page - 1) * pagination.pageSize;
    return sorted.slice(start, start + pagination.pageSize);
  }, [sorted, pagination.page, pagination.pageSize]);

  const paginationState: PaginationState = useMemo(
    () => ({ ...pagination, total: totalFiltered }),
    [pagination, totalFiltered]
  );

  const handlePaginationChange = useCallback((page: number, pageSize: number) => {
    setPagination({ page, pageSize, total: 0 });
  }, []);

  // ── KPI stats ─────────────────────────────────────────────
  const stats = useMemo(() => {
    const total = CONTROLS.length;
    const failing = CONTROLS.filter((c) => c.status === 'failing').length;
    const passing = CONTROLS.filter((c) => c.status === 'passing').length;
    const avgHealth =
      total > 0
        ? Math.round(CONTROLS.reduce((sum, c) => sum + c.healthScore, 0) / total)
        : 0;
    return { total, failing, passing, avgHealth };
  }, [CONTROLS]);

  // ── By-category grouping ──────────────────────────────────
  const byCategory = useMemo(() => {
    const map = new Map<string, Control[]>();
    filtered.forEach((c) => {
      const list = map.get(c.category) ?? [];
      list.push(c);
      map.set(c.category, list);
    });
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  // ── By-framework grouping ─────────────────────────────────
  const byFramework = useMemo(() => {
    const map = new Map<string, Control[]>();
    filtered.forEach((c) => {
      const list = map.get(c.framework) ?? [];
      list.push(c);
      map.set(c.framework, list);
    });
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  // ── Table columns ─────────────────────────────────────────
  const columns: ColumnDef<Control>[] = useMemo(
    () => [
      {
        id: 'code',
        header: 'Control Code',
        sortable: true,
        minWidth: 110,
        cell: (row) => (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setDrawerControl(row);
            }}
            className="font-mono text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline transition-colors"
          >
            {row.code}
          </button>
        ),
      },
      {
        id: 'title',
        header: 'Title',
        sortable: true,
        minWidth: 220,
        cell: (row) => (
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-slate-800 leading-snug">
              {truncate(row.title, 50)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              {truncate(row.description, 60)}
            </p>
          </div>
        ),
      },
      {
        id: 'category',
        header: 'Category',
        sortable: true,
        minWidth: 130,
        cell: (row) => (
          <Badge variant="default" className="whitespace-nowrap">
            {row.category}
          </Badge>
        ),
      },
      {
        id: 'framework',
        header: 'Framework',
        sortable: true,
        minWidth: 150,
        cell: (row) => (
          <span className="text-[12px] text-slate-500">{row.framework}</span>
        ),
      },
      {
        id: 'healthScore',
        header: 'Health Score',
        sortable: true,
        minWidth: 130,
        cell: (row) => <HealthBar score={row.healthScore} />,
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        minWidth: 90,
        cell: (row) => (
          <Badge variant={getControlStatusVariant(row.status)} dot>
            {getControlStatusLabel(row.status)}
          </Badge>
        ),
      },
      {
        id: 'automation',
        header: 'Automation',
        sortable: true,
        minWidth: 100,
        cell: (row) => (
          <Badge variant={getAutomationVariant(row.automationLevel)}>
            {getAutomationLabel(row.automationLevel)}
          </Badge>
        ),
      },
      {
        id: 'owner',
        header: 'Owner',
        sortable: true,
        minWidth: 120,
        cell: (row) =>
          row.owner ? (
            <span className="text-[13px] text-slate-600">{row.owner}</span>
          ) : (
            <span className="text-[11px] text-slate-400 italic">Unassigned</span>
          ),
      },
      {
        id: 'lastTested',
        header: 'Last Tested',
        sortable: true,
        minWidth: 110,
        cell: (row) => (
          <span className="text-[12px] text-slate-500 tabular-nums">
            {row.lastTested ? formatRelativeTime(row.lastTested) : '\u2014'}
          </span>
        ),
      },
    ],
    []
  );

  // ── Drawer data lookups ───────────────────────────────────
  const drawerFindings = useMemo(() => {
    if (!drawerControl) return [];
    return drawerControl.findings
      .map((fId) => FINDINGS.find((f) => f.id === fId))
      .filter(Boolean);
  }, [drawerControl]);

  const drawerEvidence = useMemo(() => {
    if (!drawerControl) return [];
    return drawerControl.evidence
      .map((eId) => EVIDENCE.find((e) => e.id === eId))
      .filter(Boolean);
  }, [drawerControl]);

  // ── Render ────────────────────────────────────────────────
  return (
    <div className="page-section space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Controls"
        description="Monitor and manage security controls"
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Controls' },
        ]}
        actions={
          canCreateControl ? (
            <Button className="gap-2 w-full sm:w-auto" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New Control
            </Button>
          ) : null
        }
      />

      {/* Demo-mode banner: API unreachable → showing seed/fallback data. */}
      {isDemoMode && !controlsLoading && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-3 text-amber-900">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
          <div className="text-[13px] leading-snug">
            <span className="font-semibold">Demo mode:</span> showing sample
            controls because the API is unreachable. Counts and statuses will
            switch to live tenant data when the backend comes online.
          </div>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="Total Controls"
          value={stats.total}
          icon={<ShieldCheck className="h-5 w-5 text-indigo-600" />}
          iconClassName="bg-indigo-50"
        />
        <StatCard
          label="Failing"
          value={stats.failing}
          icon={<ShieldX className="h-5 w-5 text-red-600" />}
          iconClassName="bg-red-50"
          className="border-red-100"
        />
        <StatCard
          label="Passing"
          value={stats.passing}
          icon={<ShieldAlert className="h-5 w-5 text-emerald-600" />}
          iconClassName="bg-emerald-50"
          className="border-emerald-100"
        />
        <StatCard
          label="Avg Health Score"
          value={`${stats.avgHealth}%`}
          icon={<Activity className="h-5 w-5 text-indigo-600" />}
          iconClassName="bg-indigo-50"
          description={
            stats.avgHealth >= 80
              ? 'Healthy'
              : stats.avgHealth >= 50
                ? 'Needs attention'
                : 'Critical'
          }
        />
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="all">All Controls</TabsTrigger>
          <TabsTrigger value="category">By Category</TabsTrigger>
          <TabsTrigger value="framework">By Framework</TabsTrigger>
        </TabsList>

        {/* ── All Controls Tab ─────────────────────────────── */}
        <TabsContent value="all" className="space-y-4">
          {/* Filter Bar */}
          <FilterBar
            filters={filterConfigs}
            activeFilters={activeFilters}
            onFilterChange={handleFilterChange}
            onFilterRemove={handleFilterRemove}
            onClearAll={handleClearAll}
            search={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPagination((p) => ({ ...p, page: 1 }));
            }}
            searchPlaceholder="Search by title or code..."
          />

          {/* Data Table */}
          <DataTable
            columns={columns}
            data={paginatedData}
            keyExtractor={(row) => row.id}
            sort={sort}
            onSortChange={setSort}
            pagination={paginationState}
            onPaginationChange={handlePaginationChange}
            pageSizeOptions={[10, 25, 50]}
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onRowClick={(row) => setDrawerControl(row)}
            stickyHeader
            emptyState={
              <EmptyState
                icon={<ShieldCheck className="h-7 w-7" />}
                title="No controls found"
                description="Try adjusting your filters or search terms."
                action={{
                  label: 'Clear Filters',
                  onClick: handleClearAll,
                  variant: 'outline',
                }}
              />
            }
          />
        </TabsContent>

        {/* ── By Category Tab ──────────────────────────────── */}
        <TabsContent value="category" className="space-y-6">
          {/* Filter Bar (shared) */}
          <FilterBar
            filters={filterConfigs}
            activeFilters={activeFilters}
            onFilterChange={handleFilterChange}
            onFilterRemove={handleFilterRemove}
            onClearAll={handleClearAll}
            search={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPagination((p) => ({ ...p, page: 1 }));
            }}
            searchPlaceholder="Search by title or code..."
          />

          {byCategory.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-7 w-7" />}
              title="No controls found"
              description="Try adjusting your filters."
              action={{ label: 'Clear Filters', onClick: handleClearAll, variant: 'outline' }}
            />
          ) : (
            byCategory.map(([category, controls]) => (
              <div key={category} className="card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="heading-3 text-sm font-semibold text-slate-800">{category}</h3>
                  <Badge variant="default">{controls.length}</Badge>
                </div>
                <div className="divide-y divide-slate-100">
                  {controls.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setDrawerControl(c)}
                      className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 py-2.5 w-full text-left hover:bg-slate-50/60 rounded-md px-2 -mx-2 transition-colors"
                    >
                      <span className="font-mono text-[11px] font-semibold text-indigo-600 w-20 shrink-0">
                        {c.code}
                      </span>
                      <span className="text-[13px] text-slate-700 flex-1 min-w-0 truncate">
                        {c.title}
                      </span>
                      <HealthBar score={c.healthScore} />
                      <Badge variant={getControlStatusVariant(c.status)} dot>
                        {getControlStatusLabel(c.status)}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </TabsContent>

        {/* ── By Framework Tab ─────────────────────────────── */}
        <TabsContent value="framework" className="space-y-6">
          <FilterBar
            filters={filterConfigs}
            activeFilters={activeFilters}
            onFilterChange={handleFilterChange}
            onFilterRemove={handleFilterRemove}
            onClearAll={handleClearAll}
            search={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPagination((p) => ({ ...p, page: 1 }));
            }}
            searchPlaceholder="Search by title or code..."
          />

          {byFramework.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-7 w-7" />}
              title="No controls found"
              description="Try adjusting your filters."
              action={{ label: 'Clear Filters', onClick: handleClearAll, variant: 'outline' }}
            />
          ) : (
            byFramework.map(([framework, controls]) => (
              <div key={framework} className="card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="heading-3 text-sm font-semibold text-slate-800">{framework}</h3>
                  <Badge variant="default">{controls.length}</Badge>
                </div>
                <div className="divide-y divide-slate-100">
                  {controls.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setDrawerControl(c)}
                      className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 py-2.5 w-full text-left hover:bg-slate-50/60 rounded-md px-2 -mx-2 transition-colors"
                    >
                      <span className="font-mono text-[11px] font-semibold text-indigo-600 w-20 shrink-0">
                        {c.code}
                      </span>
                      <span className="text-[13px] text-slate-700 flex-1 min-w-0 truncate">
                        {c.title}
                      </span>
                      <HealthBar score={c.healthScore} />
                      <Badge variant={getControlStatusVariant(c.status)} dot>
                        {getControlStatusLabel(c.status)}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </TabsContent>
      </Tabs>

      {/* Bulk Action Bar */}
      <BulkActionBar
        selectedCount={selectedIds.size}
        onDeselectAll={() => setSelectedIds(new Set())}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={bulkUpdateMutation.isPending}
              onClick={async () => {
                try {
                  const result = await bulkUpdateMutation.mutateAsync({
                    ids: Array.from(selectedIds),
                    data: { status: 'UNDER_REVIEW' as never },
                  });
                  toast({ title: `${result.updated} controls set to Under Review`, variant: 'success' });
                  setSelectedIds(new Set());
                } catch {
                  toast({ title: 'Bulk update failed', variant: 'destructive' });
                }
              }}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Set Under Review
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={bulkUpdateMutation.isPending}
              onClick={async () => {
                try {
                  const result = await bulkUpdateMutation.mutateAsync({
                    ids: Array.from(selectedIds),
                    data: { status: 'ACTIVE' as never },
                  });
                  toast({ title: `${result.updated} controls activated`, variant: 'success' });
                  setSelectedIds(new Set());
                } catch {
                  toast({ title: 'Bulk update failed', variant: 'destructive' });
                }
              }}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Activate
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5">
              <ClipboardCheck className="h-3.5 w-3.5" />
              Request Evidence
            </Button>
          </>
        }
      />

      {/* Create Control Dialog */}
      <CreateControlDialog open={createOpen} onClose={() => setCreateOpen(false)} />

      {/* Detail Drawer */}
      <Sheet open={!!drawerControl} onOpenChange={(open) => !open && setDrawerControl(null)}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-[480px] p-0 flex flex-col gap-0"
        >
          {drawerControl && (
            <>
              {/* \u2500\u2500 Sticky header \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */}
              <div className="shrink-0 px-5 pt-5 pb-4 border-b border-slate-100">
                <SheetDescription className="sr-only">
                  Detail view for control {drawerControl.code}
                </SheetDescription>
                {/* Code + status row */}
                <div className="flex items-center justify-between gap-2 mb-2 pr-6">
                  <span className="font-mono text-[11px] font-semibold text-indigo-600 tracking-wide">
                    {drawerControl.code}
                  </span>
                  <Badge
                    variant={getControlStatusVariant(drawerControl.status)}
                    dot
                    className="shrink-0"
                  >
                    {getControlStatusLabel(drawerControl.status)}
                  </Badge>
                </div>
                {/* Title */}
                <SheetTitle className="text-[15px] font-semibold text-slate-900 leading-snug pr-6">
                  {drawerControl.title}
                </SheetTitle>
                {/* Description \u2014 full-width block, NOT a label/value pair */}
                {drawerControl.description && (
                  <p className="mt-2 text-[12px] text-slate-500 leading-relaxed line-clamp-3">
                    {drawerControl.description}
                  </p>
                )}
              </div>

              {/* \u2500\u2500 Scrollable body \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */}
              <div className="flex-1 overflow-y-auto py-5 space-y-5 min-h-0">

                {/* Key details grid */}
                <div className="px-5">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-3">
                    Details
                  </p>
                  <div className="rounded-lg border border-slate-100 overflow-hidden divide-y divide-slate-50">
                    <DrawerField
                      label="Category"
                      value={
                        <Badge variant="default" className="text-[11px]">
                          {drawerControl.category}
                        </Badge>
                      }
                    />
                    <DrawerField label="Framework" value={drawerControl.framework} />
                    <DrawerField label="Owner" value={drawerControl.owner ?? 'Unassigned'} />
                    <DrawerField
                      label="Automation"
                      value={
                        <Badge variant={getAutomationVariant(drawerControl.automationLevel)} className="text-[11px]">
                          {getAutomationLabel(drawerControl.automationLevel)}
                        </Badge>
                      }
                    />
                    <div className="flex items-center justify-between gap-4 px-4 py-2">
                      <span className="text-[12px] text-slate-500 shrink-0">Health Score</span>
                      <HealthBar score={drawerControl.healthScore} />
                    </div>
                    <DrawerField
                      label="Last Tested"
                      value={
                        drawerControl.lastTested
                          ? formatRelativeTime(drawerControl.lastTested)
                          : <span className="text-slate-400 italic">Never</span>
                      }
                    />
                  </div>
                </div>

                {/* Linked Findings */}
                <div className="px-5">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-3">
                    Linked Findings
                    {drawerFindings.length > 0 && (
                      <span className="ml-1.5 text-slate-600 normal-case font-semibold">
                        ({drawerFindings.length})
                      </span>
                    )}
                  </p>
                  {drawerFindings.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 px-4 py-3 text-center">
                      <p className="text-[12px] text-slate-400">No linked findings</p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {drawerFindings.map((f) =>
                        f ? (
                          <div
                            key={f.id}
                            className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-slate-100 bg-red-50/40"
                          >
                            <FileText className="h-3.5 w-3.5 text-red-500 shrink-0" />
                            <p className="text-[12px] text-slate-700 leading-snug min-w-0 truncate">
                              {truncate(f.title, 55)}
                            </p>
                          </div>
                        ) : null
                      )}
                    </div>
                  )}
                </div>

                {/* Evidence */}
                <div className="px-5">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-3">
                    Evidence
                    {drawerEvidence.length > 0 && (
                      <span className="ml-1.5 text-slate-600 normal-case font-semibold">
                        ({drawerEvidence.length})
                      </span>
                    )}
                  </p>
                  {drawerEvidence.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 px-4 py-3 text-center">
                      <p className="text-[12px] text-slate-400">No evidence collected</p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {drawerEvidence.map((e) =>
                        e ? (
                          <div
                            key={e.id}
                            className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-slate-100 bg-emerald-50/40"
                          >
                            <ClipboardCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            <p className="text-[12px] text-slate-700 leading-snug min-w-0 truncate">
                              {truncate(e.title, 55)}
                            </p>
                          </div>
                        ) : null
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* \u2500\u2500 Sticky footer \u2014 actions always visible \u2500\u2500\u2500\u2500\u2500 */}
              <div className="shrink-0 border-t border-slate-100 px-5 py-3 bg-white flex items-center gap-2">
                {/* Navigate to full detail page */}
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 flex-1"
                  onClick={() => setDrawerControl(null)}
                  asChild
                >
                  <Link href={`/controls/${drawerControl.id}`}>
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Details
                  </Link>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-amber-700 border-amber-200 hover:bg-amber-50"
                  disabled={archiveMutation.isPending}
                  onClick={async () => {
                    try {
                      await archiveMutation.mutateAsync(drawerControl.id);
                      toast({ title: `${drawerControl.code} archived`, variant: 'success' });
                      setDrawerControl(null);
                    } catch {
                      toast({ title: 'Failed to archive control', variant: 'destructive' });
                    }
                  }}
                >
                  {archiveMutation.isPending
                    ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    : <Archive className="h-3.5 w-3.5" />}
                  Archive
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
                  onClick={() => setDeleteTarget(drawerControl)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Control?</DialogTitle>
            <DialogDescription>
              This will soft-delete <strong>{deleteTarget?.code}</strong>. The record is preserved
              in audit history but will no longer appear in the controls list.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleteMutation.isPending}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={async () => {
                if (!deleteTarget) return;
                try {
                  await deleteMutation.mutateAsync(deleteTarget.id);
                  toast({ title: `${deleteTarget.code} deleted`, variant: 'success' });
                  setDeleteTarget(null);
                  setDrawerControl(null);
                } catch {
                  toast({ title: 'Failed to delete control', variant: 'destructive' });
                }
              }}
            >
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
