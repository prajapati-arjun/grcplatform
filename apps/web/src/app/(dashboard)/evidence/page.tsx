'use client';

import { useState, useMemo, useCallback, Suspense, type JSX } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useOpenOnParam } from '@/hooks/use-open-on-param';
import {
  Upload,
  FileText,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Shield,
  ExternalLink,
  Download,
  Send,
  ThumbsUp,
  ThumbsDown,
  ArrowUpRight,
} from 'lucide-react';

import { cn, formatDate, formatRelativeTime, getDaysUntil, getStatusLabel } from '@/lib/utils';
import {
  EVIDENCE as STATIC_EVIDENCE,
  CONTROLS as STATIC_CONTROLS,
} from '@/data/live-data';
import { useLiveEvidence, useLiveControls, useDemoMode, useDownloadEvidence, useReviewEvidence } from '@/hooks/api';
import { UploadEvidenceDialog } from '@/components/evidence/upload-dialog';

import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type ColumnDef, type SortState, type PaginationState } from '@/components/ui/data-table';
import { FilterBar, type FilterConfig, type ActiveFilter } from '@/components/ui/filter-bar';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';

// ── Types ─────────────────────────────────────────────────────────

type EvidenceItem = (typeof STATIC_EVIDENCE)[number];
type ControlItem = (typeof STATIC_CONTROLS)[number];

// ── Helpers ───────────────────────────────────────────────────────

/**
 * Control lookup still points at the STATIC_CONTROLS dataset — this is used
 * by the "Linked Controls" panel in the drawer and the "By Control" tab
 * summary. When the live API returns a control UUID rather than a CTRL-###
 * short code, the lookup just returns undefined and the UI renders an
 * "Unknown control" fallback.
 */
function getControlById(id: string): ControlItem | undefined {
  return STATIC_CONTROLS.find((c) => c.id === id);
}

function getStatusBadgeVariant(status: string) {
  const map: Record<string, 'success' | 'warning' | 'destructive' | 'info' | 'secondary' | 'default'> = {
    approved: 'success',
    collected: 'info',
    pending_review: 'warning',
    expired: 'destructive',
    rejected: 'destructive',
  };
  return map[status] ?? 'secondary';
}

function getTypeBadgeVariant(type: string) {
  const map: Record<string, 'info' | 'secondary' | 'default' | 'warning'> = {
    automated_scan: 'info',
    manual_upload: 'secondary',
    screenshot: 'default',
    api_response: 'info',
  };
  return map[type] ?? 'secondary';
}

function getTypeLabel(type: string): string {
  const map: Record<string, string> = {
    automated_scan: 'Automated',
    manual_upload: 'Manual',
    screenshot: 'Screenshot',
    api_response: 'API Response',
  };
  return map[type] ?? type;
}

const EXPIRY_THRESHOLD_DAYS = 30;

// ── Filter Configuration ──────────────────────────────────────────

function buildFilterConfigs(evidence: EvidenceItem[]): FilterConfig[] {
  const uniqueSources = Array.from(new Set(evidence.map((e) => e.source))).sort();

  return [
    {
      id: 'status',
      label: 'Status',
      options: [
        { label: 'Collected', value: 'collected' },
        { label: 'Approved', value: 'approved' },
        { label: 'Pending Review', value: 'pending_review' },
        { label: 'Expired', value: 'expired' },
        { label: 'Rejected', value: 'rejected' },
      ],
    },
    {
      id: 'type',
      label: 'Type',
      options: [
        { label: 'Automated Scan', value: 'automated_scan' },
        { label: 'Manual Upload', value: 'manual_upload' },
        { label: 'Screenshot', value: 'screenshot' },
        { label: 'API Response', value: 'api_response' },
      ],
    },
    {
      id: 'source',
      label: 'Source',
      options: uniqueSources.map((s) => ({ label: s, value: s })),
    },
  ];
}

// ── Evidence Detail Drawer ────────────────────────────────────────

function EvidenceDrawer({
  evidence,
  open,
  onOpenChange,
}: {
  evidence: EvidenceItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [activeSection, setActiveSection] = useState<'overview' | 'controls' | 'review'>('overview');
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const downloadEvidence = useDownloadEvidence();
  const reviewEvidence = useReviewEvidence();

  if (!evidence) return null;

  const daysUntilExpiry = evidence.validUntil ? getDaysUntil(evidence.validUntil) : null;
  const controlIds = Array.isArray(evidence.controlIds) ? evidence.controlIds : [];
  const linkedControls = controlIds
    .map((cid) => getControlById(cid))
    .filter(Boolean) as ControlItem[];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-[640px] overflow-y-auto"
      >
        <SheetHeader className="pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-100">
              <FileText className="h-5 w-5 text-violet-600" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="font-mono text-xs text-indigo-600 font-semibold"
                  title={evidence.id}
                >
                  {/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(evidence.id)
                    ? `EVD-${evidence.id.slice(0, 8).toUpperCase()}`
                    : evidence.id}
                </span>
                <Badge variant={getStatusBadgeVariant(evidence.status)} dot>
                  {getStatusLabel(evidence.status)}
                </Badge>
              </div>
              <SheetTitle className="mt-1 text-base leading-snug">
                {evidence.title}
              </SheetTitle>
            </div>
          </div>
          <SheetDescription className="sr-only">
            Details for evidence {evidence.id}
          </SheetDescription>
        </SheetHeader>

        <Separator />

        {/* Section Tabs */}
        <div className="flex items-center gap-1 mt-4 mb-4 bg-slate-100 rounded-lg p-1">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'controls', label: `Linked Controls (${linkedControls.length})` },
              { id: 'review', label: 'Review' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveSection(tab.id)}
              className={cn(
                'flex-1 px-3 py-1.5 rounded-md text-xs font-medium transition-all',
                activeSection === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Overview Section */}
        {activeSection === 'overview' && (
          <div className="space-y-4">
            {evidence.description && (
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                  Description
                </h4>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {evidence.description}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                  Type
                </h4>
                <Badge variant={getTypeBadgeVariant(evidence.type)}>
                  {getTypeLabel(evidence.type)}
                </Badge>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                  Source
                </h4>
                <p className="text-sm text-slate-700 font-mono text-xs">
                  {evidence.source}
                </p>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                  Uploaded By
                </h4>
                <p className="text-sm text-slate-700">{evidence.uploadedBy}</p>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                  Upload Date
                </h4>
                <p className="text-sm text-slate-700">
                  {formatDate(evidence.uploadedAt)}
                </p>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                  Valid Until
                </h4>
                <p
                  className={cn(
                    'text-sm',
                    daysUntilExpiry !== null && daysUntilExpiry < 0
                      ? 'text-red-600 font-medium'
                      : daysUntilExpiry !== null && daysUntilExpiry <= EXPIRY_THRESHOLD_DAYS
                        ? 'text-amber-600 font-medium'
                        : 'text-slate-700'
                  )}
                >
                  {evidence.validUntil ? formatDate(evidence.validUntil) : 'No expiry'}
                  {daysUntilExpiry !== null && daysUntilExpiry < 0 && ' (Expired)'}
                  {daysUntilExpiry !== null &&
                    daysUntilExpiry >= 0 &&
                    daysUntilExpiry <= EXPIRY_THRESHOLD_DAYS &&
                    ` (${daysUntilExpiry}d left)`}
                </p>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                  File Size
                </h4>
                <p className="text-sm text-slate-700">{evidence.size}</p>
              </div>
            </div>
          </div>
        )}

        {/* Linked Controls Section */}
        {activeSection === 'controls' && (
          <div className="space-y-3">
            {linkedControls.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">
                No linked controls.
              </p>
            ) : (
              linkedControls.map((ctrl) => (
                <Link
                  key={ctrl.id}
                  href={`/controls/${ctrl.id}`}
                  className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition-all group"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-indigo-100">
                    <Shield className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-indigo-600">
                        {ctrl.code}
                      </span>
                      <span className="text-xs text-slate-400">{ctrl.id}</span>
                    </div>
                    <p className="text-sm text-slate-700 truncate">{ctrl.title}</p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-500 transition-colors shrink-0" />
                </Link>
              ))
            )}
          </div>
        )}

        {/* Review Section */}
        {activeSection === 'review' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 p-4">
              <h4 className="text-sm font-semibold text-slate-700 mb-2">
                Current Status
              </h4>
              <div className="flex items-center gap-2">
                <Badge variant={getStatusBadgeVariant(evidence.status)} dot>
                  {getStatusLabel(evidence.status)}
                </Badge>
                <span className="text-xs text-slate-500">
                  Last updated {formatRelativeTime(evidence.uploadedAt)}
                </span>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-3">
                Review Actions
              </h4>
              <div className="mb-3">
                <textarea
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Review notes (required for Reject / Request Info)..."
                  rows={2}
                  disabled={reviewEvidence.isPending}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none"
                />
              </div>
              {reviewError && (
                <p className="text-xs text-red-600 mb-2">{reviewError}</p>
              )}
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                  disabled={reviewEvidence.isPending}
                  onClick={() => {
                    setReviewError(null);
                    reviewEvidence.mutate(
                      { id: evidence.id, decision: 'APPROVED', notes: reviewNotes.trim() || undefined },
                      {
                        onSuccess: () => { setReviewNotes(''); onOpenChange(false); },
                        onError: (err: any) => setReviewError(err?.message ?? 'Approval failed'),
                      },
                    );
                  }}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  {reviewEvidence.isPending ? 'Submitting...' : 'Approve'}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className="gap-1.5"
                  disabled={reviewEvidence.isPending || !reviewNotes.trim()}
                  onClick={() => {
                    setReviewError(null);
                    reviewEvidence.mutate(
                      { id: evidence.id, decision: 'REJECTED', notes: reviewNotes.trim() },
                      {
                        onSuccess: () => { setReviewNotes(''); onOpenChange(false); },
                        onError: (err: any) => setReviewError(err?.message ?? 'Rejection failed'),
                      },
                    );
                  }}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  Reject
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={reviewEvidence.isPending || !reviewNotes.trim()}
                  onClick={() => {
                    setReviewError(null);
                    reviewEvidence.mutate(
                      {
                        id: evidence.id,
                        decision: 'REJECTED',
                        notes: `[Request for Information] ${reviewNotes.trim()}`,
                      },
                      {
                        onSuccess: () => { setReviewNotes(''); onOpenChange(false); },
                        onError: (err: any) => setReviewError(err?.message ?? 'Request failed'),
                      },
                    );
                  }}
                >
                  <Send className="h-3.5 w-3.5" />
                  Request Info
                </Button>
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-4">
              <h4 className="text-sm font-semibold text-slate-700 mb-2">
                Review History
              </h4>
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 mt-0.5">
                    <Upload className="h-3 w-3 text-indigo-600" />
                  </div>
                  <div>
                    <p className="text-sm text-slate-700">
                      Evidence uploaded by{' '}
                      <span className="font-medium">{evidence.uploadedBy}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatRelativeTime(evidence.uploadedAt)}
                    </p>
                  </div>
                </div>
                {evidence.status === 'approved' && (
                  <div className="flex items-start gap-3">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 mt-0.5">
                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    </div>
                    <div>
                      <p className="text-sm text-slate-700">
                        Evidence approved
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatRelativeTime(evidence.uploadedAt)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <SheetFooter className="mt-6">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onOpenChange(false)}>
            <ExternalLink className="h-3.5 w-3.5" />
            Open Full Detail
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={downloadEvidence.isPending}
            onClick={() => downloadEvidence.mutate(evidence.id)}
          >
            <Download className="h-3.5 w-3.5" />
            {downloadEvidence.isPending ? 'Preparing…' : 'Download'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

// ── Main Page Content ─────────────────────────────────────────────

function EvidencePageContent() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get('status') ?? '';

  // Live data + demo-mode banner — falls back to static dataset if the API
  // is unreachable so the page is still navigable in offline/preview mode.
  const { data: liveEvidence } = useLiveEvidence();
  useLiveControls();
  const isDemoMode = useDemoMode();
  const EVIDENCE = (liveEvidence as typeof STATIC_EVIDENCE | undefined) ?? STATIC_EVIDENCE;

  // State
  const [activeTab, setActiveTab] = useState(
    initialStatus === 'pending_review' ? 'pending' : 'all'
  );
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>(() => {
    if (initialStatus) {
      return [
        {
          filterId: 'status',
          filterLabel: 'Status',
          value: initialStatus,
          valueLabel: getStatusLabel(initialStatus),
        },
      ];
    }
    return [];
  });
  const [sort, setSort] = useState<SortState>({ columnId: 'uploadedAt', direction: 'desc' });
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  useOpenOnParam('upload', () => setUploadDialogOpen(true));
  const [pagination, setPagination] = useState<PaginationState>({
    page: 1,
    pageSize: 10,
    total: 0,
  });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceItem | null>(null);

  const filterConfigs = useMemo(() => buildFilterConfigs(EVIDENCE), [EVIDENCE]);

  // ── KPI counts ──────────────────────────────────────────────
  const kpis = useMemo(() => {
    const total = EVIDENCE.length;
    const collected = EVIDENCE.filter((e) => e.status === 'collected').length;
    const approved = EVIDENCE.filter((e) => e.status === 'approved').length;
    const pendingReview = EVIDENCE.filter((e) => String(e.status) === 'pending_review').length;
    return { total, collected, approved, pendingReview };
  }, [EVIDENCE]);

  // ── Expiring soon count ─────────────────────────────────────
  const expiringSoonCount = useMemo(() => {
    return EVIDENCE.filter((e) => {
      if (!e.validUntil) return false;
      const d = getDaysUntil(e.validUntil);
      return d >= 0 && d <= EXPIRY_THRESHOLD_DAYS;
    }).length;
  }, [EVIDENCE]);

  // ── By-control grouping ─────────────────────────────────────
  const byControlData = useMemo(() => {
    const map = new Map<string, EvidenceItem[]>();
    for (const ev of EVIDENCE) {
      const cids = Array.isArray(ev.controlIds) ? ev.controlIds : [];
      for (const cid of cids) {
        if (!map.has(cid)) map.set(cid, []);
        map.get(cid)!.push(ev);
      }
    }
    return Array.from(map.entries()).map(([controlId, items]) => {
      const ctrl = getControlById(controlId);
      return { controlId, control: ctrl, items };
    });
  }, [EVIDENCE]);

  // ── Filtering ───────────────────────────────────────────────
  const filtered = useMemo(() => {
    let result = [...EVIDENCE];

    // Tab filter
    if (activeTab === 'pending') {
      result = result.filter((e) => String(e.status) === 'pending_review');
    } else if (activeTab === 'expiring') {
      result = result.filter((e) => {
        if (!e.validUntil) return false;
        const d = getDaysUntil(e.validUntil);
        return d >= 0 && d <= EXPIRY_THRESHOLD_DAYS;
      });
    }

    // Search
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.id.toLowerCase().includes(q)
      );
    }

    // Active filters
    const statusFilters = activeFilters
      .filter((f) => f.filterId === 'status')
      .map((f) => f.value);
    const typeFilters = activeFilters
      .filter((f) => f.filterId === 'type')
      .map((f) => f.value);
    const sourceFilters = activeFilters
      .filter((f) => f.filterId === 'source')
      .map((f) => f.value);

    if (statusFilters.length > 0) {
      result = result.filter((e) => statusFilters.includes(e.status));
    }
    if (typeFilters.length > 0) {
      result = result.filter((e) => typeFilters.includes(e.type));
    }
    if (sourceFilters.length > 0) {
      result = result.filter((e) => sourceFilters.includes(e.source));
    }

    return result;
  }, [EVIDENCE, search, activeFilters, activeTab]);

  // ── Sorting ─────────────────────────────────────────────────
  const sorted = useMemo(() => {
    if (!sort.direction) return filtered;

    const result = [...filtered];
    const dir = sort.direction === 'asc' ? 1 : -1;

    result.sort((a, b) => {
      switch (sort.columnId) {
        case 'id':
          return a.id.localeCompare(b.id) * dir;
        case 'title':
          return a.title.localeCompare(b.title) * dir;
        case 'type':
          return a.type.localeCompare(b.type) * dir;
        case 'status':
          return a.status.localeCompare(b.status) * dir;
        case 'uploadedBy':
          return a.uploadedBy.localeCompare(b.uploadedBy) * dir;
        case 'uploadedAt':
          return (
            (new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime()) * dir
          );
        case 'validUntil': {
          const aDate = a.validUntil ? new Date(a.validUntil).getTime() : 0;
          const bDate = b.validUntil ? new Date(b.validUntil).getTime() : 0;
          return (aDate - bDate) * dir;
        }
        default:
          return 0;
      }
    });

    return result;
  }, [filtered, sort]);

  // ── Pagination ──────────────────────────────────────────────
  const paginatedData = useMemo(() => {
    const total = sorted.length;
    const start = (pagination.page - 1) * pagination.pageSize;
    const end = start + pagination.pageSize;
    return { data: sorted.slice(start, end), total };
  }, [sorted, pagination.page, pagination.pageSize]);

  const currentPagination: PaginationState = {
    ...pagination,
    total: paginatedData.total,
  };

  // ── Filter Handlers ─────────────────────────────────────────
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

  const handlePaginationChange = useCallback((page: number, pageSize: number) => {
    setPagination((p) => ({ ...p, page, pageSize }));
  }, []);

  const handleRowClick = useCallback((row: EvidenceItem) => {
    setSelectedEvidence(row);
    setDrawerOpen(true);
  }, []);

  // ── Table Columns ───────────────────────────────────────────
  const columns: ColumnDef<EvidenceItem>[] = useMemo(
    () => [
      {
        id: 'id',
        header: 'Evidence ID',
        sortable: true,
        minWidth: 100,
        cell: (row) => {
          // Static dataset uses EVD-### short codes; live DB rows only have
          // UUIDs. Abbreviate UUIDs to the first 8 chars for display — the
          // full id is still in the DOM title attribute for copy-paste.
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(row.id);
          const display = isUuid ? `EVD-${row.id.slice(0, 8).toUpperCase()}` : row.id;
          return (
            <span
              className="font-mono text-xs font-semibold text-indigo-600"
              title={row.id}
            >
              {display}
            </span>
          );
        },
      },
      {
        id: 'title',
        header: 'Title',
        sortable: true,
        minWidth: 240,
        cell: (row) => (
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-800 truncate max-w-[280px]">
              {row.title}
            </p>
            <p className="text-xs text-slate-400 font-mono truncate max-w-[280px]">
              {row.source}
            </p>
          </div>
        ),
      },
      {
        id: 'type',
        header: 'Type',
        sortable: true,
        minWidth: 100,
        cell: (row) => (
          <Badge variant={getTypeBadgeVariant(row.type)}>
            {getTypeLabel(row.type)}
          </Badge>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        minWidth: 120,
        cell: (row) => (
          <Badge variant={getStatusBadgeVariant(row.status)} dot>
            {getStatusLabel(row.status)}
          </Badge>
        ),
      },
      {
        id: 'controls',
        header: 'Linked Controls',
        minWidth: 140,
        cell: (row) => {
          const cids = Array.isArray(row.controlIds) ? row.controlIds : [];
          const controls = cids
            .map((cid) => getControlById(cid))
            .filter(Boolean) as ControlItem[];
          return (
            <div className="flex items-center gap-1 flex-wrap">
              {controls.slice(0, 2).map((ctrl) => (
                <span
                  key={ctrl.id}
                  className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-indigo-50 text-indigo-600 border border-indigo-200"
                >
                  {ctrl.code}
                </span>
              ))}
              {controls.length > 2 && (
                <span className="text-[10px] text-slate-400 font-medium">
                  +{controls.length - 2}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: 'uploadedBy',
        header: 'Uploaded By',
        sortable: true,
        minWidth: 140,
        cell: (row) => (
          <span className="text-sm text-slate-600 truncate block max-w-[160px]">
            {row.uploadedBy}
          </span>
        ),
      },
      {
        id: 'uploadedAt',
        header: 'Upload Date',
        sortable: true,
        minWidth: 110,
        cell: (row) => (
          <span className="text-xs text-slate-500">
            {formatRelativeTime(row.uploadedAt)}
          </span>
        ),
      },
      {
        id: 'validUntil',
        header: 'Valid Until',
        sortable: true,
        minWidth: 120,
        cell: (row) => {
          if (!row.validUntil) {
            return <span className="text-xs text-slate-400">No expiry</span>;
          }
          const daysLeft = getDaysUntil(row.validUntil);
          return (
            <div>
              <p
                className={cn(
                  'text-xs',
                  daysLeft < 0
                    ? 'text-red-600 font-semibold'
                    : daysLeft <= EXPIRY_THRESHOLD_DAYS
                      ? 'text-amber-600 font-semibold'
                      : 'text-slate-600'
                )}
              >
                {formatDate(row.validUntil)}
              </p>
              {daysLeft < 0 && (
                <p className="text-[10px] text-red-500 flex items-center gap-0.5 mt-0.5">
                  <AlertTriangle className="h-3 w-3" />
                  Expired
                </p>
              )}
              {daysLeft >= 0 && daysLeft <= EXPIRY_THRESHOLD_DAYS && (
                <p className="text-[10px] text-amber-500 flex items-center gap-0.5 mt-0.5">
                  <Clock className="h-3 w-3" />
                  {daysLeft}d left
                </p>
              )}
            </div>
          );
        },
      },
    ],
    []
  );

  // ── Bulk Actions ────────────────────────────────────────────
  const bulkActions = (
    <>
      <Button
        size="sm"
        variant="outline"
        className="gap-1.5 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        Approve
      </Button>
      <Button size="sm" variant="outline" className="gap-1.5">
        <Send className="h-3.5 w-3.5" />
        Request Review
      </Button>
      <Button size="sm" variant="outline" className="gap-1.5">
        <Download className="h-3.5 w-3.5" />
        Export
      </Button>
    </>
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Evidence Library"
        description="Collect, manage, and review compliance evidence"
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Evidence Library' },
        ]}
        actions={
          <Button
            className="gap-2 w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700"
            onClick={() => setUploadDialogOpen(true)}
          >
            <Upload className="h-4 w-4" />
            Upload Evidence
          </Button>
        }
      />

      {/* Upload dialog — real POST /evidence/upload-url + direct-to-S3 PUT
          + POST /evidence/complete-upload. See hooks/api/use-evidence.ts
          for the full 3-step flow. */}
      <UploadEvidenceDialog
        open={uploadDialogOpen}
        onClose={() => setUploadDialogOpen(false)}
      />

      {/* Demo-mode banner — shown when live API is unreachable and we fell
          back to the bundled static dataset. */}
      {isDemoMode && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          <span className="font-semibold">Demo mode:</span> live API is
          unreachable, showing the bundled demonstration dataset. Evidence
          uploads will not persist until the API is back online.
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Evidence"
          value={kpis.total}
          icon={<FileText className="h-5 w-5 text-indigo-600" />}
          iconClassName="bg-indigo-100"
          description="All evidence items"
        />
        <StatCard
          label="Collected"
          value={kpis.collected}
          icon={<Upload className="h-5 w-5 text-violet-600" />}
          iconClassName="bg-violet-100"
          description="Awaiting review"
        />
        <StatCard
          label="Approved"
          value={kpis.approved}
          icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />}
          iconClassName="bg-emerald-100"
          className="border-emerald-100"
          description="Verified evidence"
        />
        <StatCard
          label="Pending Review"
          value={kpis.pendingReview}
          icon={<Clock className="h-5 w-5 text-amber-600" />}
          iconClassName="bg-amber-100"
          className="border-amber-100"
          description="Needs attention"
        />
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => { setActiveTab(v); setPagination((p) => ({ ...p, page: 1 })); }}>
        <TabsList>
          <TabsTrigger value="all">
            All Evidence
            <span className="ml-1.5 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-slate-600">
              {kpis.total}
            </span>
          </TabsTrigger>
          <TabsTrigger value="bycontrol">By Control</TabsTrigger>
          <TabsTrigger value="expiring">
            Expiring Soon
            {expiringSoonCount > 0 && (
              <span className="ml-1.5 rounded-full bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-700">
                {expiringSoonCount}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* All Evidence Tab */}
        <TabsContent value="all" className="mt-4 space-y-4">
          <FilterBar
            filters={filterConfigs}
            activeFilters={activeFilters}
            onFilterChange={handleFilterChange}
            onFilterRemove={handleFilterRemove}
            onClearAll={handleClearAll}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPagination((p) => ({ ...p, page: 1 })); }}
            searchPlaceholder="Search by title or evidence ID..."
          />

          <DataTable
            columns={columns}
            data={paginatedData.data}
            keyExtractor={(row) => row.id}
            sort={sort}
            onSortChange={setSort}
            pagination={currentPagination}
            onPaginationChange={handlePaginationChange}
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onRowClick={handleRowClick}
            bulkActions={bulkActions}
            emptyState={
              <div className="flex flex-col items-center gap-2 py-8">
                <FileText className="h-10 w-10 text-slate-300" />
                <p className="text-sm text-slate-500">No evidence matches your filters</p>
                <Button variant="outline" size="sm" onClick={handleClearAll}>
                  Clear filters
                </Button>
              </div>
            }
          />
        </TabsContent>

        {/* Pending Review (reuse the all tab filter with pending set) */}
        <TabsContent value="pending" className="mt-4 space-y-4">
          <FilterBar
            filters={filterConfigs}
            activeFilters={activeFilters}
            onFilterChange={handleFilterChange}
            onFilterRemove={handleFilterRemove}
            onClearAll={handleClearAll}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPagination((p) => ({ ...p, page: 1 })); }}
            searchPlaceholder="Search pending evidence..."
          />

          <DataTable
            columns={columns}
            data={paginatedData.data}
            keyExtractor={(row) => row.id}
            sort={sort}
            onSortChange={setSort}
            pagination={currentPagination}
            onPaginationChange={handlePaginationChange}
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onRowClick={handleRowClick}
            bulkActions={bulkActions}
            emptyState={
              <div className="flex flex-col items-center gap-2 py-8">
                <CheckCircle2 className="h-10 w-10 text-emerald-300" />
                <p className="text-sm text-slate-500">No evidence pending review</p>
              </div>
            }
          />
        </TabsContent>

        {/* By Control Tab */}
        <TabsContent value="bycontrol" className="mt-4 space-y-4">
          {byControlData.map(({ controlId, control, items }) => (
            <div
              key={controlId}
              className="rounded-lg border border-slate-200 overflow-hidden"
            >
              <div className="flex items-center gap-3 px-4 py-3 bg-slate-50/80 border-b">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-100">
                  <Shield className="h-3.5 w-3.5 text-indigo-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-indigo-600">
                      {control?.code ?? controlId}
                    </span>
                    <span className="text-sm font-medium text-slate-700 truncate">
                      {control?.title ?? 'Unknown Control'}
                    </span>
                  </div>
                </div>
                <Badge variant="secondary">{items.length} evidence</Badge>
              </div>
              <div className="divide-y">
                {items.map((ev) => (
                  <button
                    key={ev.id}
                    onClick={() => handleRowClick(ev)}
                    className="flex items-center gap-3 px-4 py-2.5 w-full text-left hover:bg-slate-50/60 transition-colors"
                  >
                    <span className="font-mono text-xs font-semibold text-indigo-600 w-16 shrink-0">
                      {ev.id}
                    </span>
                    <span className="text-sm text-slate-700 truncate flex-1">
                      {ev.title}
                    </span>
                    <Badge variant={getStatusBadgeVariant(ev.status)} dot>
                      {getStatusLabel(ev.status)}
                    </Badge>
                    <Badge variant={getTypeBadgeVariant(ev.type)}>
                      {getTypeLabel(ev.type)}
                    </Badge>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </TabsContent>

        {/* Expiring Soon Tab */}
        <TabsContent value="expiring" className="mt-4 space-y-4">
          <FilterBar
            filters={filterConfigs}
            activeFilters={activeFilters}
            onFilterChange={handleFilterChange}
            onFilterRemove={handleFilterRemove}
            onClearAll={handleClearAll}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPagination((p) => ({ ...p, page: 1 })); }}
            searchPlaceholder="Search expiring evidence..."
          />

          <DataTable
            columns={columns}
            data={paginatedData.data}
            keyExtractor={(row) => row.id}
            sort={sort}
            onSortChange={setSort}
            pagination={currentPagination}
            onPaginationChange={handlePaginationChange}
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onRowClick={handleRowClick}
            bulkActions={bulkActions}
            emptyState={
              <div className="flex flex-col items-center gap-2 py-8">
                <CheckCircle2 className="h-10 w-10 text-emerald-300" />
                <p className="text-sm text-slate-500">No evidence expiring within {EXPIRY_THRESHOLD_DAYS} days</p>
              </div>
            }
          />
        </TabsContent>
      </Tabs>

      {/* Detail Drawer */}
      <EvidenceDrawer
        evidence={selectedEvidence}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </div>
  );
}

// ── Page Export ────────────────────────────────────────────────────

export default function EvidencePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-64">
          <div className="text-sm text-slate-400">Loading evidence...</div>
        </div>
      }
    >
      <EvidencePageContent />
    </Suspense>
  );
}
