'use client';

import { useState, useCallback, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
  Plus,
  Upload,
  Download,
  SlidersHorizontal,
  Search,
  Edit,
  Trash2,
  Archive,
  RefreshCw,
  Settings2,
  Copy,
  RotateCcw,
  Eye,
  MoreHorizontal,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  useAssets,
  useDeleteAsset,
  useArchiveAsset,
  useRestoreAsset,
  useBulkArchiveAssets,
  useBulkDeleteAssets,
  useCloneAsset,
} from '@/hooks/api';
import { CreateAssetDialog } from '@/components/assets/create-asset-dialog';
import { ImportAssetsDialog } from '@/components/assets/import-assets-dialog';
import { EditAssetDialog } from '@/components/assets/edit-asset-dialog';
import { AssetDetailDrawer } from '@/components/assets/asset-detail-drawer';
import { AssetFilters, type AssetFilterState } from '@/components/assets/asset-filters';
import {
  ASSET_TYPE_SLUGS,
  ASSET_TYPE_LABELS,
  type Asset,
  type AssetType,
} from '@/types/api';
import { api } from '@/lib/api-client';

// ── Column visibility by asset type ──────────────────────────────────────────

const MOBILE_DEVICE_COLUMNS  = ['resourceId', 'resourceName', 'resourceType', 'source', 'riskAssociated', 'owner', 'serialNumber', 'actions'];
const CODE_REPO_COLUMNS      = ['resourceId', 'resourceName', 'link', 'source', 'description', 'owner', 'monitoring', 'criticalData', 'environment', 'actions'];
const IDENTITY_COLUMNS       = ['resourceId', 'resourceName', 'source', 'owner', 'monitoring', 'criticalData', 'environment', 'actions'];
const DEFAULT_COLUMNS        = ['resourceId', 'resourceName', 'source', 'riskAssociated', 'region', 'owner', 'monitoring', 'criticalData', 'environment', 'actions'];

function getDefaultColumns(assetType: AssetType): string[] {
  if (assetType === 'MOBILE_DEVICE')   return MOBILE_DEVICE_COLUMNS;
  if (assetType === 'CODE_REPO')        return CODE_REPO_COLUMNS;
  if (assetType === 'IDENTITY_ROLE' || assetType === 'IDENTITY_GROUP') return IDENTITY_COLUMNS;
  return DEFAULT_COLUMNS;
}

const ALL_COLUMNS = [
  { id: 'resourceId',     label: 'Resource ID' },
  { id: 'resourceName',   label: 'Resource Name' },
  { id: 'link',           label: 'Link' },
  { id: 'source',         label: 'Source' },
  { id: 'riskAssociated', label: 'Risk Associated' },
  { id: 'region',         label: 'Region' },
  { id: 'classification', label: 'Classification' },
  { id: 'owner',          label: 'Owner' },
  { id: 'monitoring',     label: 'Monitoring' },
  { id: 'criticalData',   label: 'Critical Data' },
  { id: 'environment',    label: 'Environment' },
  { id: 'resourceType',   label: 'Resource Type' },
  { id: 'serialNumber',   label: 'Serial Number' },
  { id: 'description',    label: 'Description' },
  { id: 'actions',        label: 'Actions' },
];

// ── Badge helpers ──────────────────────────────────────────────────────────────

function SourceBadge({ source }: { source?: string }) {
  if (!source) return <span className="text-muted-foreground">—</span>;
  const isAws    = source === 'AWS';
  const isGithub = source === 'Github' || source === 'GitHub';
  const isGitlab = source === 'Gitlab' || source === 'GitLab';
  return (
    <span className={cn(
      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
      isAws    ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300' :
      isGithub ? 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200' :
      isGitlab ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/30' :
                 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
    )}>
      {source}
    </span>
  );
}

function EnvBadge({ env }: { env?: string }) {
  if (!env) return <span className="text-muted-foreground">—</span>;
  const label = env === 'DEVELOPMENT' ? 'Dev' : env === 'TEST' ? 'Test' : env === 'UAT' ? 'UAT' : 'Prod';
  return (
    <span className={cn(
      'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
      env === 'PRODUCTION'  ? 'bg-green-100 text-green-800 dark:bg-green-900/30' :
      env === 'TEST'        ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30' :
      env === 'UAT'         ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/30' :
                              'bg-blue-100 text-blue-800 dark:bg-blue-900/30',
    )}>
      {label}
    </span>
  );
}

function ClassificationBadge({ classification }: { classification?: string }) {
  if (!classification) return <span className="text-muted-foreground">—</span>;
  const colors: Record<string, string> = {
    PUBLIC:           'bg-gray-100 text-gray-700',
    INTERNAL:         'bg-blue-100 text-blue-700',
    CONFIDENTIAL:     'bg-yellow-100 text-yellow-800',
    RESTRICTED:       'bg-orange-100 text-orange-800',
    HIGHLY_RESTRICTED:'bg-red-100 text-red-800',
  };
  const labels: Record<string, string> = {
    PUBLIC: 'Public', INTERNAL: 'Internal', CONFIDENTIAL: 'Confidential',
    RESTRICTED: 'Restricted', HIGHLY_RESTRICTED: 'Highly Restricted',
  };
  return (
    <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium', colors[classification] ?? 'bg-gray-100 text-gray-700')}>
      {labels[classification] ?? classification}
    </span>
  );
}

// ── Pagination helper ─────────────────────────────────────────────────────────

function getPaginationWindow(current: number, total: number, window = 5): number[] {
  if (total <= window) return Array.from({ length: total }, (_, i) => i + 1);
  const half = Math.floor(window / 2);
  let start = Math.max(1, current - half);
  const end = Math.min(total, start + window - 1);
  start = Math.max(1, end - window + 1);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function AssetTypePage() {
  const { type } = useParams<{ type: string }>();

  const assetType: AssetType | undefined = ASSET_TYPE_SLUGS[type];
  const assetTypeLabel = assetType ? ASSET_TYPE_LABELS[assetType] : 'Assets';

  const [search, setSearch]         = useState('');
  const [page, setPage]             = useState(1);
  const [pageSize, setPageSize]     = useState(10);
  const [filters, setFilters]       = useState<AssetFilterState>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editAsset, setEditAsset]   = useState<Asset | null>(null);
  const [viewAsset, setViewAsset]   = useState<Asset | null>(null);
  const [selected, setSelected]     = useState<Set<string>>(new Set());
  const [visibleCols, setVisibleCols] = useState<Set<string>>(
    new Set(assetType ? getDefaultColumns(assetType) : DEFAULT_COLUMNS),
  );
  const [colsOpen, setColsOpen]     = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string } | null>(null);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);

  // Reset per-type state when navigating to a different asset type
  useEffect(() => {
    if (assetType) {
      setVisibleCols(new Set(getDefaultColumns(assetType)));
      setSearch('');
      setPage(1);
      setSelected(new Set());
      setFilters({});
    }
  }, [assetType]);

  // ── Data ──────────────────────────────────────────────────────────────────

  const { data, isLoading, refetch } = useAssets({
    assetType: assetType ?? undefined,
    page,
    limit: pageSize,
    search: search.trim() || undefined,
    ...filters,
  });

  const assets: Asset[] = data?.data ?? [];
  const total   = data?.meta?.total ?? 0;
  const totalPg = data?.meta?.totalPages ?? 1;

  const deleteAsset       = useDeleteAsset();
  const archiveAsset      = useArchiveAsset();
  const restoreAsset      = useRestoreAsset();
  const bulkArchiveAssets = useBulkArchiveAssets();
  const bulkDeleteAssets  = useBulkDeleteAssets();
  const cloneAsset        = useCloneAsset();

  // ── Selection helpers ─────────────────────────────────────────────────────

  const allSelected  = assets.length > 0 && assets.every((a) => selected.has(a.id));
  const someSelected = assets.some((a) => selected.has(a.id));
  const selectedIds  = Array.from(selected);

  const toggleAll = () => {
    if (allSelected) {
      const next = new Set(selected);
      assets.forEach((a) => next.delete(a.id));
      setSelected(next);
    } else {
      const next = new Set(selected);
      assets.forEach((a) => next.add(a.id));
      setSelected(next);
    }
  };

  const toggleOne = (id: string) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  // ── Actions ───────────────────────────────────────────────────────────────

  const handleDelete = useCallback(async (id: string) => {
    try {
      await deleteAsset.mutateAsync(id);
      setSelected((s) => { const n = new Set(s); n.delete(id); return n; });
      toast({ title: 'Asset deleted' });
    } catch (err: any) {
      toast({ title: 'Delete failed', description: err.message, variant: 'destructive' });
    } finally {
      setDeleteConfirm(null);
    }
  }, [deleteAsset]);

  const handleArchive = useCallback(async (id: string) => {
    try {
      await archiveAsset.mutateAsync({ id });
      toast({ title: 'Asset archived' });
    } catch (err: any) {
      toast({ title: 'Archive failed', description: err.message, variant: 'destructive' });
    }
  }, [archiveAsset]);

  const handleRestore = useCallback(async (id: string) => {
    try {
      await restoreAsset.mutateAsync(id);
      toast({ title: 'Asset restored to Active' });
    } catch (err: any) {
      toast({ title: 'Restore failed', description: err.message, variant: 'destructive' });
    }
  }, [restoreAsset]);

  const handleClone = useCallback(async (id: string) => {
    try {
      await cloneAsset.mutateAsync(id);
      toast({ title: 'Asset cloned', description: 'A Draft copy has been created.' });
    } catch (err: any) {
      toast({ title: 'Clone failed', description: err.message, variant: 'destructive' });
    }
  }, [cloneAsset]);

  const handleBulkArchive = useCallback(async () => {
    try {
      const result = await bulkArchiveAssets.mutateAsync({ ids: selectedIds });
      toast({ title: `Archived ${result.succeeded} asset(s)`, description: result.failed > 0 ? `${result.failed} failed` : undefined });
      setSelected(new Set());
    } catch (err: any) {
      toast({ title: 'Bulk archive failed', description: err.message, variant: 'destructive' });
    }
  }, [bulkArchiveAssets, selectedIds]);

  const handleBulkDelete = useCallback(async () => {
    try {
      const result = await bulkDeleteAssets.mutateAsync(selectedIds);
      toast({ title: `Deleted ${result.succeeded} asset(s)` });
      setSelected(new Set());
    } catch (err: any) {
      toast({ title: 'Bulk delete failed', description: err.message, variant: 'destructive' });
    } finally {
      setBulkDeleteConfirm(false);
    }
  }, [bulkDeleteAssets, selectedIds]);

  const handleExport = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (assetType) params.set('assetType', assetType);
      if (filters.source) params.set('source', filters.source);
      if (filters.environment) params.set('environment', filters.environment);
      if (search.trim()) params.set('search', search.trim());

      const response = await fetch(
        `/api/v1/assets/export?${params.toString()}`,
        { headers: { Authorization: `Bearer ${localStorage.getItem('access_token') ?? ''}` } },
      );
      if (!response.ok) throw new Error('Export failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `assets-${assetType ?? 'all'}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: 'Export downloaded' });
    } catch (err: any) {
      toast({ title: 'Export failed', description: err.message, variant: 'destructive' });
    }
  }, [assetType, filters, search]);

  // ── Column toggle ─────────────────────────────────────────────────────────

  const toggleColumn = (id: string) => {
    const next = new Set(visibleCols);
    if (next.has(id) && id !== 'actions') next.delete(id);
    else next.add(id);
    setVisibleCols(next);
  };

  // ── Cell renderer ─────────────────────────────────────────────────────────

  const renderCell = useCallback((colId: string, asset: Asset) => {
    switch (colId) {
      case 'resourceId':
        return (
          <button
            onClick={() => setViewAsset(asset)}
            className="font-mono text-xs text-primary truncate max-w-[180px] block hover:underline text-left"
            title={asset.resourceId}
          >
            {asset.resourceId}
          </button>
        );
      case 'resourceName':
        return (
          <button
            onClick={() => setViewAsset(asset)}
            className="font-medium text-sm text-primary truncate max-w-[200px] block hover:underline text-left"
            title={asset.resourceName}
          >
            {asset.resourceName}
          </button>
        );
      case 'link':
        return asset.link ? (
          <a href={asset.link} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline truncate max-w-[160px] block">
            {asset.link}
          </a>
        ) : <span className="text-muted-foreground">—</span>;
      case 'source':
        return <SourceBadge source={asset.source} />;
      case 'riskAssociated':
        return asset.linkedRisk ? (
          <Badge variant="outline" className="text-xs">{asset.linkedRisk.code}</Badge>
        ) : <span className="text-muted-foreground">—</span>;
      case 'region':
        return <span className="text-sm">{asset.region ?? '—'}</span>;
      case 'classification':
        return <ClassificationBadge classification={asset.classification} />;
      case 'owner':
        return asset.owner ? (
          <span className="text-sm">{asset.owner.firstName} {asset.owner.lastName}</span>
        ) : asset.accountIdentityType === 'NON_PERSONNEL' ? (
          <span className="text-sm text-muted-foreground">Non Personnel</span>
        ) : asset.accountIdentityType === 'EXTERNAL_CONTRACTOR' ? (
          <span className="text-sm text-muted-foreground">External Contractor</span>
        ) : <span className="text-muted-foreground">—</span>;
      case 'monitoring':
        return (
          <span className={cn(
            'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
            asset.isMonitoringEnabled
              ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
              : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
          )}>
            {asset.isMonitoringEnabled ? 'Enabled' : 'Disabled'}
          </span>
        );
      case 'criticalData':
        return asset.isCriticalData ? (
          <span className="inline-flex rounded-full px-2 py-0.5 text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300">Yes</span>
        ) : (
          <span className="text-muted-foreground text-sm">No</span>
        );
      case 'environment':
        return <EnvBadge env={asset.environment} />;
      case 'resourceType':
        return <span className="text-sm">{asset.resourceType ?? '—'}</span>;
      case 'serialNumber':
        return <span className="text-sm font-mono">{asset.serialNumber ?? '—'}</span>;
      case 'description':
        return (
          <span className="text-sm text-muted-foreground truncate max-w-[160px] block" title={asset.description}>
            {asset.description ?? '—'}
          </span>
        );
      case 'actions':
        return (
          <div className="flex items-center gap-0.5">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setViewAsset(asset)}>
                    <Eye className="w-3.5 h-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>View</TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditAsset(asset)}>
                    <Edit className="w-3.5 h-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Edit</TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7">
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={() => handleClone(asset.id)}>
                  <Copy className="w-3.5 h-3.5 mr-2" /> Clone
                </DropdownMenuItem>
                {asset.assetStatus === 'ARCHIVED' ? (
                  <DropdownMenuItem onClick={() => handleRestore(asset.id)}>
                    <RotateCcw className="w-3.5 h-3.5 mr-2" /> Restore
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => handleArchive(asset.id)}>
                    <Archive className="w-3.5 h-3.5 mr-2" /> Archive
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => setDeleteConfirm({ id: asset.id, name: asset.resourceName })}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-2" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      default:
        return null;
    }
  }, [handleClone, handleArchive, handleRestore]);

  // ── Render ────────────────────────────────────────────────────────────────

  if (!assetType) {
    return (
      <div className="p-8">
        <EmptyState
          title="Unknown asset type"
          description={`"${type}" is not a recognized asset type.`}
        />
      </div>
    );
  }

  const visibleColDefs = ALL_COLUMNS.filter((c) => visibleCols.has(c.id));
  const activeFilterCount = Object.values(filters).filter((v) => v !== undefined).length;
  const pageWindow = getPaginationWindow(page, totalPg);
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-col h-full">
      {/* ── Unified toolbar ── */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-700 bg-background flex-shrink-0 min-w-0">
        {/* Title + count */}
        <h2 className="text-base font-semibold whitespace-nowrap flex-shrink-0">{assetTypeLabel}</h2>
        {!isLoading && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums flex-shrink-0">
            {total.toLocaleString()}
          </span>
        )}

        {/* Search — grows to fill space */}
        <div className="relative flex-1 min-w-0 max-w-[280px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search assets…"
            className="pl-8 h-8 text-sm"
          />
        </div>

        {/* Right-side controls — push to edge with ml-auto */}
        <div className="flex items-center gap-1.5 ml-auto flex-shrink-0">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => refetch()}>
                  <RefreshCw className="w-3.5 h-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Refresh</TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5"
            onClick={() => setFiltersOpen(true)}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filters
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-primary text-primary-foreground text-[10px] px-1.5 leading-4">
                {activeFilterCount}
              </span>
            )}
          </Button>

          <Popover open={colsOpen} onOpenChange={setColsOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-1.5">
                <Settings2 className="w-3.5 h-3.5" />
                Columns
                <span className="rounded-full bg-muted px-1.5 text-xs">{visibleCols.size}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-3" align="end">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium">Columns</span>
                <div className="flex gap-2">
                  <button onClick={() => setVisibleCols(new Set(ALL_COLUMNS.map((c) => c.id)))} className="text-xs text-primary hover:underline">
                    All
                  </button>
                  <span className="text-muted-foreground">/</span>
                  <button
                    onClick={() => setVisibleCols(new Set(assetType ? getDefaultColumns(assetType) : DEFAULT_COLUMNS))}
                    className="text-xs text-muted-foreground hover:underline"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_COLUMNS.map((col) => (
                  <label key={col.id} className="flex items-center gap-1.5 cursor-pointer text-sm">
                    <Checkbox
                      checked={visibleCols.has(col.id)}
                      onCheckedChange={() => toggleColumn(col.id)}
                      disabled={col.id === 'actions'}
                    />
                    {col.label}
                  </label>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={handleExport}>
            <Download className="w-3.5 h-3.5" />
            Export
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="h-8 gap-1.5">
                <Plus className="w-3.5 h-3.5" />
                Add Asset
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setCreateOpen(true)}>
                <Plus className="w-4 h-4 mr-2" />
                Add Manually
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setImportOpen(true)}>
                <Upload className="w-4 h-4 mr-2" />
                Import from CSV / XLSX
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* ── Bulk action bar ── */}
      {someSelected && (
        <div className="flex items-center gap-2 px-4 sm:px-6 py-2 bg-indigo-50/60 dark:bg-indigo-900/20 border-b border-slate-200 dark:border-slate-700 text-sm flex-wrap">
          <span className="font-medium">{selected.size} selected</span>
          <Button
            variant="outline"
            size="sm"
            className="h-7"
            onClick={handleBulkArchive}
            disabled={bulkArchiveAssets.isPending}
          >
            <Archive className="w-3.5 h-3.5 mr-1.5" />
            Archive
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-destructive border-destructive/30 hover:bg-destructive/10"
            onClick={() => setBulkDeleteConfirm(true)}
            disabled={bulkDeleteAssets.isPending}
          >
            <Trash2 className="w-3.5 h-3.5 mr-1.5" />
            Delete
          </Button>
          <Button variant="ghost" size="sm" className="h-7 ml-auto" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}

      {/* ── Table + Pagination ── */}
      <div className="flex-1 min-h-0 flex flex-col mx-4 mb-4 mt-2 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="flex-1 overflow-auto">
          {isLoading ? (
            <div className="flex items-center justify-center h-64">
              <RefreshCw className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : assets.length === 0 ? (
            <div className="flex items-center justify-center h-64">
              <EmptyState
                title="No Assets Found"
                description={
                  search || activeFilterCount > 0
                    ? 'No assets match your search or filters.'
                    : 'No assets found. Add one manually or import from CSV.'
                }
                action={
                  search || activeFilterCount > 0
                    ? undefined
                    : { label: 'Add Asset', onClick: () => setCreateOpen(true), icon: <Plus className="w-4 h-4" /> }
                }
              />
            </div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="w-9 px-3 py-2 text-left flex-shrink-0">
                    <Checkbox checked={allSelected} onCheckedChange={toggleAll} aria-label="Select all" />
                  </th>
                  {visibleColDefs.map((col) => (
                    <th
                      key={col.id}
                      className={cn(
                        'px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap',
                        col.id === 'actions' && 'w-24',
                        col.id === 'resourceId' && 'min-w-[140px] max-w-[200px]',
                        col.id === 'resourceName' && 'min-w-[140px] max-w-[220px]',
                        col.id === 'source' && 'w-24',
                        col.id === 'region' && 'w-28',
                        col.id === 'monitoring' && 'w-28',
                        col.id === 'criticalData' && 'w-28',
                        col.id === 'environment' && 'w-24',
                        col.id === 'classification' && 'w-32',
                        col.id === 'riskAssociated' && 'w-32',
                        col.id === 'owner' && 'min-w-[120px]',
                      )}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {assets.map((asset) => (
                  <tr
                    key={asset.id}
                    className={cn(
                      'border-b border-slate-100 dark:border-slate-700/50 transition-colors',
                      selected.has(asset.id)
                        ? 'bg-indigo-50/50 dark:bg-indigo-500/10'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/60',
                    )}
                  >
                    <td className="px-3 py-2">
                      <Checkbox checked={selected.has(asset.id)} onCheckedChange={() => toggleOne(asset.id)} />
                    </td>
                    {visibleColDefs.map((col) => (
                      <td key={col.id} className="px-3 py-2">
                        {renderCell(col.id, asset)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* ── Pagination ── */}
        {total > 0 && (
          <div className="flex items-center justify-between px-4 sm:px-6 py-2.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/40 text-sm text-muted-foreground flex-wrap gap-y-2 flex-shrink-0">
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => setPage(1)}
                disabled={page === 1}
                title="First page"
              >
                «
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                title="Previous page"
              >
                ‹
              </Button>
              {pageWindow.map((pg) => (
                <Button
                  key={pg}
                  variant={page === pg ? 'default' : 'outline'}
                  size="icon"
                  className="h-7 w-7 text-xs"
                  onClick={() => setPage(pg)}
                >
                  {pg}
                </Button>
              ))}
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => setPage((p) => Math.min(totalPg, p + 1))}
                disabled={page === totalPg}
                title="Next page"
              >
                ›
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => setPage(totalPg)}
                disabled={page === totalPg}
                title="Last page"
              >
                »
              </Button>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs tabular-nums">
                {rangeStart}–{rangeEnd} of {total.toLocaleString()}
              </span>
              <div className="flex items-center gap-1.5 text-xs">
                <span>Show</span>
                <select
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  className="h-7 rounded border border-slate-200 dark:border-slate-700 px-1.5 text-xs bg-background hover:bg-muted cursor-pointer"
                >
                  {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Dialogs & Drawers ── */}
      <CreateAssetDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        assetType={assetType}
        assetTypeLabel={assetTypeLabel}
      />

      <ImportAssetsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        assetType={assetType}
        assetTypeLabel={assetTypeLabel}
      />

      {editAsset && (
        <EditAssetDialog
          open={!!editAsset}
          onOpenChange={(open) => { if (!open) setEditAsset(null); }}
          asset={editAsset}
        />
      )}

      {viewAsset && (
        <AssetDetailDrawer
          open={!!viewAsset}
          onOpenChange={(open) => { if (!open) setViewAsset(null); }}
          asset={viewAsset}
          onEdit={(a) => { setViewAsset(null); setEditAsset(a); }}
        />
      )}

      <AssetFilters
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        filters={filters}
        onFiltersChange={(f) => { setFilters(f); setPage(1); }}
      />

      {/* Single asset delete confirmation */}
      <AlertDialog open={!!deleteConfirm} onOpenChange={(open: boolean) => { if (!open) setDeleteConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Asset</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <strong>{deleteConfirm?.name}</strong>?
              This is a soft-delete and can be recovered by an administrator.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteConfirm && handleDelete(deleteConfirm.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk delete confirmation */}
      <AlertDialog open={bulkDeleteConfirm} onOpenChange={setBulkDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} Asset{selected.size !== 1 ? 's' : ''}</AlertDialogTitle>
            <AlertDialogDescription>
              This will soft-delete {selected.size} selected asset{selected.size !== 1 ? 's' : ''}.
              Records can be recovered by an administrator.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleBulkDelete}
            >
              Delete All
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
