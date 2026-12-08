'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  RefreshCw,
  Trash2,
  Settings,
  MoreVertical,
  AlertCircle,
  CloudOff,
  Plug,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DataTable, type ColumnDef } from '@/components/ui/data-table';
import { useUIStore } from '@/stores/ui-store';
import { formatRelativeTime } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { ProviderIcon, PROVIDER_LABELS } from '@/components/integrations/provider-icon';
import { CapabilityBadges } from '@/components/integrations/capability-badges';
import { SyncStatusIndicator } from '@/components/integrations/sync-status-indicator';
import { ConnectDialog } from '@/components/integrations/connect-dialog';
import {
  useIntegrations,
  useTriggerSync,
  useDeleteIntegration,
} from '@/hooks/use-integrations';
import type { Integration, IntegrationProvider, IntegrationStatus } from '@/types/integrations';

// ── Status Badge ──────────────────────────────────────────────

function IntegrationStatusBadge({ status }: { status: IntegrationStatus }) {
  const config: Record<IntegrationStatus, { label: string; className: string; pulse?: boolean }> = {
    connected: { label: 'Connected', className: 'bg-green-100 text-green-800 border-green-200' },
    syncing: { label: 'Syncing', className: 'bg-blue-100 text-blue-800 border-blue-200', pulse: true },
    error: { label: 'Error', className: 'bg-red-100 text-red-800 border-red-200' },
    pending_setup: { label: 'Pending Setup', className: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
    disconnected: { label: 'Disconnected', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  };
  const c = config[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium',
        c.className
      )}
    >
      {c.pulse ? (
        <span className="relative flex h-1.5 w-1.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-500 opacity-75" />
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-600" />
        </span>
      ) : (
        <span className={cn('w-1.5 h-1.5 rounded-full', {
          'bg-green-500': status === 'connected',
          'bg-red-500': status === 'error',
          'bg-yellow-500': status === 'pending_setup',
          'bg-slate-400': status === 'disconnected',
        })} />
      )}
      {c.label}
    </span>
  );
}

// ── Provider Summary Card ─────────────────────────────────────

interface ProviderCardProps {
  provider: IntegrationProvider;
  integrations: Integration[];
  onConnect: () => void;
}

function ProviderCard({ provider, integrations, onConnect }: ProviderCardProps) {
  const router = useRouter();
  const connected = integrations.filter(
    (i) => i.provider === provider && i.status !== 'pending_setup'
  );
  const hasConnected = connected.length > 0;
  const lastSync = connected
    .map((i) => i.lastSyncAt)
    .filter(Boolean)
    .sort()
    .at(-1);

  const providerDescriptions: Record<IntegrationProvider, string> = {
    aws: 'Automated AWS Config evidence collection',
    oracle_cloud: 'OCI Security Zones evidence collection',
    oracle_db: 'Database activity & audit logs',
    azure: 'Azure Activity Log & Secure Score evidence',
    gcp: 'GCP Cloud Audit Log evidence collection',
  };

  const countLabel: Record<IntegrationProvider, string> = {
    aws: `${connected.length} account${connected.length !== 1 ? 's' : ''}`,
    oracle_cloud: `${connected.length} tenancy`,
    oracle_db: `${connected.length} database${connected.length !== 1 ? 's' : ''}`,
    azure: `${connected.length} subscription${connected.length !== 1 ? 's' : ''}`,
    gcp: `${connected.length} project${connected.length !== 1 ? 's' : ''}`,
  };

  return (
    <div
      className={cn(
        'relative flex flex-col rounded-xl border bg-white p-5 transition-all hover:shadow-md',
        hasConnected ? 'border-slate-200' : 'border-dashed border-slate-300'
      )}
    >
      <div className="flex items-start justify-between mb-4">
        <ProviderIcon provider={provider} size="lg" withBackground />
        {hasConnected && (
          <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
            Active
          </span>
        )}
      </div>

      <h3 className="font-semibold text-slate-900 text-sm mb-0.5">{PROVIDER_LABELS[provider]}</h3>
      <p className="text-xs text-slate-500 mb-4">{providerDescriptions[provider]}</p>

      {hasConnected ? (
        <>
          <div className="space-y-1 mb-4">
            <p className="text-xs text-slate-500">
              <span className="font-semibold text-slate-800">{countLabel[provider]}</span> connected
            </p>
            {lastSync && (
              <p className="text-xs text-slate-400">
                Last sync: {formatRelativeTime(lastSync)}
              </p>
            )}
          </div>
          <div className="flex gap-2 mt-auto">
            <Button
              size="sm"
              variant="outline"
              className="flex-1 text-xs h-8"
              onClick={() => {
                const first = connected[0];
                if (first) router.push(`/settings/integrations/${first.id}`);
              }}
            >
              <Settings className="w-3.5 h-3.5 mr-1.5" />
              Manage
            </Button>
            <Button
              size="sm"
              className="text-xs h-8"
              onClick={onConnect}
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Add
            </Button>
          </div>
        </>
      ) : (
        <div className="mt-auto">
          <Button
            onClick={onConnect}
            className="w-full text-xs h-9 gap-1.5"
          >
            <Plug className="w-3.5 h-3.5" />
            Connect
          </Button>
        </div>
      )}
    </div>
  );
}

// ── Provider Cards Skeleton ───────────────────────────────────

function ProviderCardSkeleton() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
      <Skeleton className="w-10 h-10 rounded-lg" />
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-3 w-40" />
      <Skeleton className="h-8 w-full rounded-lg" />
    </div>
  );
}

// ── Row Actions ───────────────────────────────────────────────

function RowActions({ integration }: { integration: Integration }) {
  const router = useRouter();
  const syncMutation = useTriggerSync(integration.id);
  const deleteMutation = useDeleteIntegration(integration.id);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors">
          <MoreVertical className="w-4 h-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem
          onClick={() => router.push(`/settings/integrations/${integration.id}`)}
        >
          <Settings className="w-4 h-4 mr-2" />
          View Details
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => syncMutation.mutate()}
          disabled={integration.status === 'syncing' || syncMutation.isPending}
        >
          <RefreshCw className={cn('w-4 h-4 mr-2', syncMutation.isPending && 'animate-spin')} />
          Sync Now
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-red-600 focus:text-red-700 focus:bg-red-50"
          onClick={() => {
            if (confirm(`Disconnect "${integration.name}"? This cannot be undone.`)) {
              deleteMutation.mutate();
            }
          }}
        >
          <Trash2 className="w-4 h-4 mr-2" />
          Disconnect
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ── Columns ───────────────────────────────────────────────────

const columns: ColumnDef<Integration>[] = [
  {
    id: 'name',
    header: 'Name',
    sortable: true,
    minWidth: 180,
    cell: (row) => (
      <div>
        <p className="font-medium text-slate-900 text-sm">{row.name}</p>
        {row.status === 'error' && row.errorMessage && (
          <p className="text-xs text-red-600 mt-0.5 flex items-center gap-1">
            <AlertCircle className="w-3 h-3 flex-shrink-0" />
            {row.errorMessage}
          </p>
        )}
      </div>
    ),
  },
  {
    id: 'provider',
    header: 'Provider',
    cell: (row) => (
      <div className="flex items-center gap-2">
        <ProviderIcon provider={row.provider} size="sm" />
        <span className="text-sm text-slate-600">{PROVIDER_LABELS[row.provider]}</span>
      </div>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    cell: (row) => <IntegrationStatusBadge status={row.status} />,
  },
  {
    id: 'findings',
    header: 'Findings',
    sortable: true,
    cell: (row) => (
      <span className={cn('text-sm font-semibold', row.findingCount > 0 ? 'text-red-600' : 'text-slate-400')}>
        {row.findingCount.toLocaleString()}
      </span>
    ),
  },
  {
    id: 'lastSync',
    header: 'Last Sync',
    sortable: true,
    cell: (row) =>
      row.lastSyncAt ? (
        <span className="text-xs text-slate-500">{formatRelativeTime(row.lastSyncAt)}</span>
      ) : (
        <span className="text-xs text-slate-400">Never</span>
      ),
  },
  {
    id: 'capabilities',
    header: 'Capabilities',
    minWidth: 200,
    cell: (row) => <CapabilityBadges capabilities={row.capabilities} max={2} />,
  },
  {
    id: 'actions',
    header: '',
    width: 48,
    cell: (row) => <RowActions integration={row} />,
  },
];

// ── Page ──────────────────────────────────────────────────────

export default function IntegrationsPage() {
  const { setBreadcrumbs } = useUIStore();
  const [connectOpen, setConnectOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const { data: integrations, isLoading, error, refetch } = useIntegrations();

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Settings', href: '/settings' },
      { label: 'Integrations', href: '/settings/integrations' },
    ]);
  }, [setBreadcrumbs]);

  const providers: IntegrationProvider[] = ['aws', 'azure', 'gcp', 'oracle_cloud', 'oracle_db'];
  const allIntegrations = integrations ?? [];

  const paginatedData = allIntegrations.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="heading-1">Cloud Integrations</h1>
          <p className="text-sm text-slate-500 mt-1">
            Connect your cloud accounts for automated compliance evidence collection
          </p>
        </div>
        <Button onClick={() => setConnectOpen(true)} className="gap-2">
          <Plus className="w-4 h-4" />
          Connect
        </Button>
      </div>

      {/* Provider Cards */}
      <div>
        <h2 className="text-sm font-semibold text-slate-700 mb-3 uppercase tracking-wide">Providers</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {isLoading
            ? Array.from({ length: 3 }).map((_, i) => <ProviderCardSkeleton key={i} />)
            : providers.map((p) => (
                <ProviderCard
                  key={p}
                  provider={p}
                  integrations={allIntegrations}
                  onConnect={() => setConnectOpen(true)}
                />
              ))}
        </div>
      </div>

      {/* Connected Integrations Table */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">
            Connected Accounts
            {!isLoading && (
              <span className="ml-2 text-slate-400 font-normal normal-case">
                ({allIntegrations.length})
              </span>
            )}
          </h2>
          <button
            onClick={() => refetch()}
            className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {error ? (
          <div className="flex flex-col items-center justify-center py-16 text-center rounded-xl border border-dashed border-red-200 bg-red-50">
            <AlertCircle className="w-10 h-10 text-red-400 mb-3" />
            <p className="text-sm font-medium text-red-700">Failed to load integrations</p>
            <p className="text-xs text-red-500 mt-1 mb-4">{(error as Error).message}</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
          </div>
        ) : !isLoading && allIntegrations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50">
            <CloudOff className="w-12 h-12 text-slate-300 mb-4" />
            <h3 className="text-base font-semibold text-slate-700 mb-1">No integrations connected</h3>
            <p className="text-sm text-slate-500 mb-6 max-w-xs">
              Connect your cloud accounts to start collecting compliance evidence automatically.
            </p>
            <Button onClick={() => setConnectOpen(true)} className="gap-2">
              <Plus className="w-4 h-4" />
              Connect Your First Integration
            </Button>
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={paginatedData}
            keyExtractor={(row) => row.id}
            isLoading={isLoading}
            stickyHeader
            pagination={{
              page,
              pageSize,
              total: allIntegrations.length,
            }}
            onPaginationChange={(p, ps) => {
              setPage(p);
              setPageSize(ps);
            }}
            emptyState={
              <div className="py-8 text-center text-slate-500 text-sm">No integrations found</div>
            }
          />
        )}
      </div>

      <ConnectDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        onSuccess={() => refetch()}
      />
    </div>
  );
}
