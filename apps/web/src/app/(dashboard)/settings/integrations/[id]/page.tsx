'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  RefreshCw,
  Settings,
  Trash2,
  CheckCircle2,
  XCircle,
  Shield,
  Database,
  Clock,
  AlertCircle,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Tag,
} from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTable, type ColumnDef } from '@/components/ui/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { useUIStore } from '@/stores/ui-store';
import { cn, formatRelativeTime, formatDate } from '@/lib/utils';
import { ProviderIcon, PROVIDER_LABELS } from '@/components/integrations/provider-icon';
import { CapabilityBadge, CapabilityBadges, ALL_CAPABILITIES, CAPABILITY_LABELS } from '@/components/integrations/capability-badges';
import { SyncStatusIndicator, SyncJobBadge } from '@/components/integrations/sync-status-indicator';
import {
  useIntegration,
  useIntegrationFindings,
  useSyncHistory,
  useIntegrationCredentials,
  useStoreCredentials,
  useTriggerSync,
  useTestConnection,
  useDeleteIntegration,
} from '@/hooks/use-integrations';
import type {
  ConnectorFinding,
  SyncJob,
  IntegrationCredential,
  IntegrationProvider,
  ConnectorFindingSeverity,
  ConnectorFindingStatus,
  ConnectorFindingFilters,
} from '@/types/integrations';

// ── Finding Severity Badge ────────────────────────────────────

function SeverityBadge({ severity }: { severity: ConnectorFindingSeverity }) {
  const cfg: Record<ConnectorFindingSeverity, { label: string; className: string }> = {
    critical: { label: 'Critical', className: 'bg-red-100 text-red-800 border-red-200' },
    high: { label: 'High', className: 'bg-orange-100 text-orange-800 border-orange-200' },
    medium: { label: 'Medium', className: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
    low: { label: 'Low', className: 'bg-green-100 text-green-800 border-green-200' },
    info: { label: 'Info', className: 'bg-blue-100 text-blue-800 border-blue-200' },
  };
  const c = cfg[severity];
  return (
    <span className={cn('inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium', c.className)}>
      {c.label}
    </span>
  );
}

// ── Finding Status Badge ──────────────────────────────────────

function FindingStatusBadge({ status }: { status: ConnectorFindingStatus }) {
  const cfg: Record<ConnectorFindingStatus, { label: string; className: string }> = {
    open: { label: 'Open', className: 'bg-red-100 text-red-700 border-red-200' },
    resolved: { label: 'Resolved', className: 'bg-green-100 text-green-700 border-green-200' },
    suppressed: { label: 'Suppressed', className: 'bg-slate-100 text-slate-600 border-slate-200' },
    linked: { label: 'Linked to GRC', className: 'bg-purple-100 text-purple-800 border-purple-200' },
  };
  const c = cfg[status];
  return (
    <span className={cn('inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium', c.className)}>
      {c.label}
    </span>
  );
}

// ── Overview Tab ──────────────────────────────────────────────

function OverviewTab({ integrationId }: { integrationId: string }) {
  const { data: integration, refetch } = useIntegration(integrationId);
  const syncMutation = useTriggerSync(integrationId);
  const testMutation = useTestConnection(integrationId);
  const deleteMutation = useDeleteIntegration(integrationId);
  const router = useRouter();
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [testOpen, setTestOpen] = useState(false);

  if (!integration) return null;

  async function handleTestConnection() {
    setTestOpen(true);
    setTestResult(null);
    try {
      const r = await testMutation.mutateAsync();
      setTestResult(r);
    } catch {
      setTestResult({ success: false, message: 'Connection test failed. Check your credentials.' });
    }
  }

  const configEntries = getConfigEntries(integration);

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left column — Status & Actions */}
        <div className="space-y-4">
          {/* Status Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-4">Connection Status</h3>
            <div className="flex flex-col items-center py-4">
              <SyncStatusIndicator
                status={integration.status}
                lastSyncAt={integration.lastSyncAt}
                onRefresh={() => refetch()}
                className="justify-center"
              />
              {integration.status === 'error' && integration.errorMessage && (
                <div className="mt-4 w-full p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  {integration.errorMessage}
                </div>
              )}
            </div>

            {/* Stats */}
            <div className="grid grid-cols-1 gap-3 mt-2">
              <div className="text-center p-3 bg-slate-50 rounded-lg">
                <p className={cn('text-2xl font-bold', integration.findingCount > 0 ? 'text-red-600' : 'text-slate-800')}>
                  {integration.findingCount.toLocaleString()}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">Findings</p>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Quick Actions</h3>
            <div className="flex flex-col gap-2">
              <Button
                variant="outline"
                className="w-full justify-start gap-2 text-sm h-9"
                onClick={() => syncMutation.mutate()}
                disabled={integration.status === 'syncing' || syncMutation.isPending}
              >
                <RefreshCw className={cn('w-4 h-4', syncMutation.isPending && 'animate-spin')} />
                {syncMutation.isPending ? 'Triggering Sync…' : 'Sync Now'}
              </Button>
              <Button
                variant="outline"
                className="w-full justify-start gap-2 text-sm h-9"
                onClick={handleTestConnection}
                disabled={testMutation.isPending}
              >
                {testMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Shield className="w-4 h-4" />
                )}
                Test Connection
              </Button>
              <Button
                variant="outline"
                className="w-full justify-start gap-2 text-sm h-9"
              >
                <Settings className="w-4 h-4" />
                Edit Configuration
              </Button>
              <Button
                variant="outline"
                className="w-full justify-start gap-2 text-sm h-9 text-red-600 hover:text-red-700 hover:bg-red-50 hover:border-red-300"
                onClick={() => {
                  if (confirm(`Disconnect "${integration.name}"?`)) {
                    deleteMutation.mutate();
                    router.push('/settings/integrations');
                  }
                }}
              >
                <Trash2 className="w-4 h-4" />
                Disconnect
              </Button>
            </div>
          </div>
        </div>

        {/* Right column — Config & Capabilities */}
        <div className="lg:col-span-2 space-y-4">
          {/* Config */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-4">Configuration</h3>
            <dl className="divide-y divide-slate-100">
              {configEntries.map(({ label, value, mono }) => (
                <div key={label} className="py-3 flex items-start justify-between gap-4">
                  <dt className="text-sm text-slate-500 min-w-[140px] flex-shrink-0">{label}</dt>
                  <dd className={cn('text-sm font-medium text-slate-800 text-right', mono && 'font-mono text-xs')}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Capabilities */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-4">Enabled Capabilities</h3>
            <div className="space-y-2">
              {ALL_CAPABILITIES.map((cap) => {
                const enabled = integration.capabilities.includes(cap);
                return (
                  <div key={cap} className="flex items-center gap-3">
                    <div className={cn('w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0', enabled ? 'bg-green-500' : 'bg-slate-200')}>
                      {enabled && <CheckCircle2 className="w-3 h-3 text-white" />}
                      {!enabled && <XCircle className="w-3 h-3 text-slate-400" />}
                    </div>
                    <CapabilityBadge capability={cap} />
                    {!enabled && <span className="text-xs text-slate-400">Disabled</span>}
                  </div>
                );
              })}
            </div>
          </div>

        </div>
      </div>

      {/* Test Result Dialog */}
      <Dialog open={testOpen} onOpenChange={setTestOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Connection Test</DialogTitle>
          </DialogHeader>
          {testMutation.isPending || !testResult ? (
            <div className="flex flex-col items-center py-8 gap-3">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              <p className="text-sm text-slate-600">Testing connection…</p>
            </div>
          ) : testResult.success ? (
            <div className="flex flex-col items-center py-6 text-center gap-3">
              <CheckCircle2 className="w-12 h-12 text-green-500" />
              <p className="font-semibold text-green-800">Connection Successful</p>
              <p className="text-sm text-slate-600">{testResult.message}</p>
            </div>
          ) : (
            <div className="flex flex-col items-center py-6 text-center gap-3">
              <XCircle className="w-12 h-12 text-red-500" />
              <p className="font-semibold text-red-800">Connection Failed</p>
              <p className="text-sm text-slate-600">{testResult.message}</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setTestOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Findings Tab ──────────────────────────────────────────────

function FindingsTab({ integrationId }: { integrationId: string }) {
  const [filters, setFilters] = useState<ConnectorFindingFilters>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const { data, isLoading } = useIntegrationFindings(integrationId, filters, { page, pageSize });

  const findings = data?.data ?? [];
  const total = data?.meta.total ?? 0;

  const columns: ColumnDef<ConnectorFinding>[] = [
    {
      id: 'title',
      header: 'Finding',
      sortable: true,
      minWidth: 240,
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900 text-sm leading-snug">{row.title}</p>
          {row.affectedResource && (
            <p className="text-xs text-slate-400 font-mono mt-0.5 truncate max-w-[220px]">
              {row.affectedResource}
            </p>
          )}
        </div>
      ),
    },
    {
      id: 'severity',
      header: 'Severity',
      sortable: true,
      cell: (row) => <SeverityBadge severity={row.severity} />,
    },
    {
      id: 'source',
      header: 'Source',
      cell: (row) => (
        <span className="text-xs text-slate-600">{row.source}</span>
      ),
    },
    {
      id: 'category',
      header: 'Category',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5">
          <Tag className="w-3 h-3" />
          {row.category}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (row) => <FindingStatusBadge status={row.status} />,
    },
    {
      id: 'linkedGrc',
      header: 'GRC Finding',
      cell: (row) =>
        row.linkedGrcFindingCode ? (
          <span className="text-xs font-mono text-purple-700 bg-purple-50 rounded px-1.5 py-0.5">
            {row.linkedGrcFindingCode}
          </span>
        ) : (
          <span className="text-slate-400 text-xs">—</span>
        ),
    },
    {
      id: 'firstSeen',
      header: 'First Seen',
      sortable: true,
      cell: (row) => (
        <span className="text-xs text-slate-500">{formatDate(row.firstSeenAt)}</span>
      ),
    },
    {
      id: 'lastSeen',
      header: 'Last Seen',
      sortable: true,
      cell: (row) => (
        <span className="text-xs text-slate-500">{formatRelativeTime(row.lastSeenAt)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <select
          className="form-input w-36 text-sm h-9 py-1"
          value={filters.severity ?? ''}
          onChange={(e) =>
            setFilters((f) => ({
              ...f,
              severity: (e.target.value as ConnectorFindingSeverity) || undefined,
            }))
          }
        >
          <option value="">All Severity</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
          <option value="info">Info</option>
        </select>

        <select
          className="form-input w-36 text-sm h-9 py-1"
          value={filters.status ?? ''}
          onChange={(e) =>
            setFilters((f) => ({
              ...f,
              status: (e.target.value as ConnectorFindingStatus) || undefined,
            }))
          }
        >
          <option value="">All Status</option>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
          <option value="linked">Linked to GRC</option>
          <option value="suppressed">Suppressed</option>
        </select>

        <input
          type="text"
          className="form-input flex-1 min-w-[180px] text-sm h-9 py-1"
          placeholder="Search findings…"
          value={filters.search ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value || undefined }))}
        />

        {Object.values(filters).some(Boolean) && (
          <button
            onClick={() => setFilters({})}
            className="text-xs text-slate-500 hover:text-slate-700 underline"
          >
            Clear
          </button>
        )}
      </div>

      <DataTable
        columns={columns}
        data={findings}
        keyExtractor={(r) => r.id}
        isLoading={isLoading}
        selectable
        pagination={{ page, pageSize, total }}
        onPaginationChange={(p, ps) => { setPage(p); setPageSize(ps); }}
        stickyHeader
        emptyState={
          <div className="py-12 text-center">
            <Shield className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm text-slate-500">No findings for this integration.</p>
          </div>
        }
      />
    </div>
  );
}

// ── Sync History Tab ──────────────────────────────────────────

function SyncHistoryTab({ integrationId }: { integrationId: string }) {
  const { data: jobs, isLoading } = useSyncHistory(integrationId);
  const [errorLogJob, setErrorLogJob] = useState<SyncJob | null>(null);

  const columns: ColumnDef<SyncJob>[] = [
    {
      id: 'type',
      header: 'Type',
      cell: (row) => (
        <span className="text-sm capitalize font-medium text-slate-700">{row.type}</span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (row) => <SyncJobBadge status={row.status} />,
    },
    {
      id: 'startedAt',
      header: 'Started',
      sortable: true,
      cell: (row) => (
        <div>
          <p className="text-xs text-slate-700">{formatDate(row.startedAt)}</p>
          <p className="text-xs text-slate-400">{new Date(row.startedAt).toLocaleTimeString()}</p>
        </div>
      ),
    },
    {
      id: 'duration',
      header: 'Duration',
      cell: (row) =>
        row.durationSeconds ? (
          <span className="text-xs text-slate-600 flex items-center gap-1">
            <Clock className="w-3 h-3 text-slate-400" />
            {formatDuration(row.durationSeconds)}
          </span>
        ) : (
          <span className="text-slate-400 text-xs">—</span>
        ),
    },
    {
      id: 'discovered',
      header: 'Discovered',
      cell: (row) => (
        <span className="text-sm font-semibold text-slate-800">{row.itemsDiscovered.toLocaleString()}</span>
      ),
    },
    {
      id: 'synced',
      header: 'Synced',
      cell: (row) => (
        <span className="text-sm font-semibold text-green-700">{row.itemsSynced.toLocaleString()}</span>
      ),
    },
    {
      id: 'failed',
      header: 'Failed',
      cell: (row) => (
        <span className={cn('text-sm font-semibold', row.itemsFailed > 0 ? 'text-red-600' : 'text-slate-400')}>
          {row.itemsFailed.toLocaleString()}
        </span>
      ),
    },
    {
      id: 'triggeredBy',
      header: 'Triggered By',
      cell: (row) => (
        <span className="text-xs text-slate-500 capitalize">
          {row.triggeredByUser ?? row.triggeredBy}
        </span>
      ),
    },
    {
      id: 'actions',
      header: '',
      width: 80,
      cell: (row) =>
        (row.status === 'failed' || row.errorLog) ? (
          <button
            onClick={() => setErrorLogJob(row)}
            className="text-xs text-red-600 hover:text-red-800 underline"
          >
            View Log
          </button>
        ) : null,
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        data={jobs ?? []}
        keyExtractor={(r) => r.id}
        isLoading={isLoading}
        stickyHeader
        striped
        emptyState={
          <div className="py-12 text-center">
            <Clock className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm text-slate-500">No sync history yet.</p>
          </div>
        }
      />

      {/* Error Log Dialog */}
      <Dialog open={!!errorLogJob} onOpenChange={() => setErrorLogJob(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Sync Error Log</DialogTitle>
          </DialogHeader>
          {errorLogJob && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500 mb-1">Started</p>
                  <p className="font-medium">{formatDate(errorLogJob.startedAt)}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500 mb-1">Items Failed</p>
                  <p className="font-bold text-red-600">{errorLogJob.itemsFailed}</p>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Error Output</p>
                <pre className="bg-slate-900 text-green-400 rounded-lg p-4 text-xs font-mono overflow-x-auto max-h-64 overflow-y-auto whitespace-pre-wrap">
                  {errorLogJob.errorLog ?? 'No detailed error log available.'}
                </pre>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setErrorLogJob(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Credentials Tab ───────────────────────────────────────────

function CredentialsTab({
  integrationId,
  provider,
}: {
  integrationId: string;
  provider: IntegrationProvider;
}) {
  const { data: credentials, isLoading } = useIntegrationCredentials(integrationId);
  const storeCredentials = useStoreCredentials(integrationId);
  const [showForm, setShowForm] = useState(false);
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secretAccessKey, setSecretAccessKey] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  async function handleSaveCredentials() {
    setSaveError(null);
    setSaveSuccess(null);

    if (accessKeyId.trim().length <= 10 || secretAccessKey.trim().length <= 10) {
      setSaveError('Enter a valid AWS Access Key ID and Secret Access Key.');
      return;
    }

    const needsSession =
      accessKeyId.trim().toUpperCase().startsWith('ASIA') && sessionToken.trim().length < 20;
    if (needsSession) {
      setSaveError(
        'Temporary AWS keys (Access Key ID starting with ASIA) require a session token from STS.',
      );
      return;
    }

    try {
      await storeCredentials.mutateAsync({
        type: 'aws_access_key',
        label: 'AWS Access Key (manual update)',
        accessKeyId: accessKeyId.trim(),
        secretAccessKey: secretAccessKey.trim(),
        ...(sessionToken.trim() ? { sessionToken: sessionToken.trim() } : {}),
      });
      setSaveSuccess('Credentials updated successfully.');
      setAccessKeyId('');
      setSecretAccessKey('');
      setSessionToken('');
      setShowForm(false);
    } catch (error) {
      setSaveError((error as Error)?.message ?? 'Failed to save credentials.');
    }
  }

  const typeLabels: Record<string, string> = {
    aws_assume_role: 'IAM Role (Assume Role)',
    aws_access_key: 'AWS Access Key',
    azure_service_principal: 'Azure Service Principal',
    gcp_service_account: 'GCP Service Account',
    oracle_cloud_api_key: 'OCI API Key',
    oracle_db_password: 'Database Password',
  };

  const typeIcons: Record<string, React.ElementType> = {
    aws_assume_role: Shield,
    aws_access_key: KeyRound,
    azure_service_principal: KeyRound,
    gcp_service_account: KeyRound,
    oracle_cloud_api_key: KeyRound,
    oracle_db_password: Database,
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          Credentials are stored encrypted and are never exposed in logs or the UI.
        </p>
        {provider === 'aws' ? (
          <Button size="sm" variant="outline" onClick={() => setShowForm(!showForm)} className="gap-2">
            <KeyRound className="w-3.5 h-3.5" />
            Update Credentials
          </Button>
        ) : (
          <span className="text-xs text-slate-400 max-w-xs text-right">
            Credential rotation for this provider is not available in this form yet.
          </span>
        )}
      </div>

      {showForm && provider === 'aws' && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
          <h4 className="text-sm font-semibold text-slate-700 mb-3">Update Credentials</h4>
          <p className="text-xs text-slate-500 mb-4">
            Entering new credentials will replace the existing ones. Old credentials are securely deleted.
          </p>
          <div className="space-y-3">
            <div>
              <label className="form-label">New Access Key ID</label>
              <input
                type="text"
                className="form-input font-mono"
                placeholder="AKIA…"
                value={accessKeyId}
                onChange={(e) => setAccessKeyId(e.target.value)}
                disabled={storeCredentials.isPending}
              />
            </div>
            <div>
              <label className="form-label">New Secret Access Key</label>
              <input
                type="password"
                className="form-input font-mono"
                placeholder="••••••••••••••••••••••••"
                value={secretAccessKey}
                onChange={(e) => setSecretAccessKey(e.target.value)}
                disabled={storeCredentials.isPending}
              />
            </div>
            <div>
              <label className="form-label">
                Session token{' '}
                <span className="text-slate-400 font-normal">
                  {accessKeyId.trim().toUpperCase().startsWith('ASIA')
                    ? '(required for ASIA keys)'
                    : '(optional — temporary STS keys only)'}
                </span>
              </label>
              <textarea
                className="form-input font-mono text-xs min-h-[72px] resize-y"
                placeholder="Paste STS session token when using temporary credentials (ASIA…)"
                value={sessionToken}
                onChange={(e) => setSessionToken(e.target.value)}
                disabled={storeCredentials.isPending}
                spellCheck={false}
              />
            </div>
          </div>
          {saveError && (
            <p className="text-xs text-red-600 mt-3">{saveError}</p>
          )}
          {saveSuccess && (
            <p className="text-xs text-green-700 mt-3">{saveSuccess}</p>
          )}
          <div className="flex gap-2 mt-4">
            <Button
              size="sm"
              onClick={handleSaveCredentials}
              disabled={storeCredentials.isPending}
            >
              {storeCredentials.isPending ? 'Saving…' : 'Save Credentials'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowForm(false)}
              disabled={storeCredentials.isPending}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-slate-200 p-5 space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          ))}
        </div>
      ) : (credentials ?? []).length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center">
          <KeyRound className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <p className="text-sm text-slate-500">No credentials stored yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {(credentials ?? []).map((cred) => {
            const Icon = typeIcons[cred.type] ?? KeyRound;
            return (
              <div
                key={cred.id}
                className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
                  <Icon className="w-5 h-5 text-slate-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800 text-sm">{cred.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{typeLabels[cred.type] ?? cred.type}</p>
                  <div className="flex items-center gap-4 mt-2 text-xs text-slate-400">
                    <span>Version {cred.keyVersion}</span>
                    {cred.lastUsedAt && (
                      <span>Last used {formatRelativeTime(cred.lastUsedAt)}</span>
                    )}
                    <span>Added {formatDate(cred.createdAt)}</span>
                  </div>
                </div>
                <div className="flex-shrink-0">
                  <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-mono text-slate-500">
                    ••••••••
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────

export default function IntegrationDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState('overview');

  const { data: integration, isLoading, error } = useIntegration(id);

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Settings', href: '/settings' },
      { label: 'Integrations', href: '/settings/integrations' },
      { label: integration?.name ?? 'Loading…', href: `/settings/integrations/${id}` },
    ]);
  }, [setBreadcrumbs, id, integration?.name]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-5 w-5 rounded" />
          <Skeleton className="h-6 w-48" />
        </div>
        <div className="grid grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="rounded-xl border border-slate-200 p-5 space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !integration) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <AlertCircle className="w-12 h-12 text-red-400 mb-4" />
        <h2 className="text-lg font-semibold text-slate-800 mb-2">Integration Not Found</h2>
        <p className="text-sm text-slate-500 mb-6">
          {error ? (error as Error).message : 'This integration does not exist or has been removed.'}
        </p>
        <Button onClick={() => router.push('/settings/integrations')}>
          Back to Integrations
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start gap-4">
        <button
          onClick={() => router.push('/settings/integrations')}
          className="mt-1 p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors flex-shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-3 flex-1">
          <ProviderIcon provider={integration.provider} size="lg" withBackground />
          <div>
            <h1 className="heading-1">{integration.name}</h1>
            <div className="flex items-center gap-3 mt-1">
              <span className="text-sm text-slate-500">{PROVIDER_LABELS[integration.provider]}</span>
              <span className="text-slate-300">·</span>
              <SyncStatusIndicator
                status={integration.status}
                lastSyncAt={integration.lastSyncAt}
                compact
              />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <CapabilityBadges capabilities={integration.capabilities} max={2} />
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-slate-100 p-1 rounded-xl w-fit">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'findings', label: `Findings (${integration.findingCount.toLocaleString()})` },
            { id: 'sync-history', label: 'Sync History' },
            { id: 'credentials', label: 'Credentials' },
          ].map(({ id: tabId, label }) => (
            <TabsTrigger
              key={tabId}
              value={tabId}
              className={cn(
                'px-3 py-1.5 rounded-lg text-sm font-medium transition-all',
                'data-[state=active]:bg-white data-[state=active]:shadow-sm data-[state=active]:text-slate-900',
                'text-slate-500 hover:text-slate-700'
              )}
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <OverviewTab integrationId={id} />
        </TabsContent>
        <TabsContent value="findings">
          <FindingsTab integrationId={id} />
        </TabsContent>
        <TabsContent value="sync-history">
          <SyncHistoryTab integrationId={id} />
        </TabsContent>
        <TabsContent value="credentials">
          <CredentialsTab integrationId={id} provider={integration.provider} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────

function getConfigEntries(integration: ReturnType<typeof useIntegration>['data']) {
  if (!integration) return [];
  const cfg = integration.config as unknown as Record<string, unknown>;
  const provider = integration.provider;

  if (provider === 'aws') {
    return [
      { label: 'Account Name', value: String(cfg.accountName ?? '—') },
      { label: 'Account ID', value: String(cfg.accountId ?? '—'), mono: true },
      { label: 'Primary Region', value: String(cfg.region ?? '—'), mono: true },
      { label: 'Auth Method', value: cfg.authMethod === 'assume_role' ? 'IAM Role (Assume Role)' : 'Access Key' },
      ...(cfg.assumeRoleArn ? [{ label: 'Role ARN', value: String(cfg.assumeRoleArn), mono: true }] : []),
      { label: 'Created', value: formatDate(integration.createdAt) },
    ];
  }
  if (provider === 'oracle_cloud') {
    return [
      { label: 'Account Name', value: String(cfg.accountName ?? '—') },
      { label: 'Tenancy OCID', value: String(cfg.tenancyOcid ?? '—'), mono: true },
      { label: 'Home Region', value: String(cfg.region ?? '—'), mono: true },
      { label: 'Compartment OCID', value: String(cfg.compartmentOcid ?? '—'), mono: true },
      { label: 'Created', value: formatDate(integration.createdAt) },
    ];
  }
  if (provider === 'azure') {
    return [
      { label: 'Tenant ID', value: String(cfg.tenantId ?? '—'), mono: true },
      { label: 'Subscription ID', value: String(cfg.subscriptionId ?? '—'), mono: true },
      { label: 'Created', value: formatDate(integration.createdAt) },
    ];
  }
  if (provider === 'gcp') {
    return [
      { label: 'Project ID', value: String(cfg.projectId ?? '—'), mono: true },
      { label: 'Created', value: formatDate(integration.createdAt) },
    ];
  }
  return [
    { label: 'Connection Name', value: String(cfg.connectionName ?? '—') },
    { label: 'Host', value: String(cfg.host ?? '—'), mono: true },
    { label: 'Port', value: String(cfg.port ?? '—'), mono: true },
    { label: 'Service Name', value: String(cfg.serviceName ?? '—'), mono: true },
    { label: 'TLS Enabled', value: cfg.useTls ? 'Yes' : 'No' },
    { label: 'Created', value: formatDate(integration.createdAt) },
  ];
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}
