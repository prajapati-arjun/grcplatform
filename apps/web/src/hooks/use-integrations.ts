'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  Integration,
  IntegrationFilters,
  ConnectorFinding,
  ConnectorFindingFilters,
  SyncJob,
  IntegrationCredential,
  CreateIntegrationPayload,
  UpdateIntegrationPayload,
  StoreCredentialsPayload,
  TestConnectionResult,
} from '@/types/integrations';
import type { PaginatedResponse, PaginationParams } from '@/types/api';

// Seed-data fallback removed — was injecting a hardcoded
// "AWS Production" row with id `int_aws_312192174347` into every
// integrations list, which the user could never disconnect because
// the id is not a valid UUID and the backend's DELETE rejects it.
// Live API data is now the only source of truth.

// ── API Base ──────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
const ACCESS_TOKEN_KEY = 'grc_access_token';

type ApiEnvelope<T> = { data?: T; meta?: unknown; message?: string };

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as ApiEnvelope<T>).data as T;
  }
  return payload as T;
}

function toUiStatus(status?: string): Integration['status'] {
  const s = (status ?? '').toUpperCase();
  if (s === 'CONNECTED' || s === 'ACTIVE') return 'connected';
  if (s === 'RUNNING' || s === 'SYNCING') return 'syncing';
  if (s === 'PENDING_CREDENTIALS' || s === 'PENDING_SETUP') return 'pending_setup';
  if (s === 'ERROR' || s === 'FAILED') return 'error';
  return 'disconnected';
}

function toUiIntegration(raw: Record<string, any>): Integration {
  const count = raw._count ?? {};
  const providerMap: Record<string, string> = {
    AWS: 'aws',
    OCI: 'oracle_cloud',
    ORACLE_DB: 'oracle_db',
    AZURE: 'azure',
    GCP: 'gcp',
  };
  const capabilityMap: Record<string, string> = {
    FINDINGS_SYNC: 'control_monitoring',
    EVIDENCE_COLLECTION: 'evidence_collection',
  };
  return {
    id: raw.id,
    tenantId: raw.tenantId,
    name: raw.name,
    provider: providerMap[raw.provider] ?? (raw.provider ?? '').toLowerCase(),
    status: toUiStatus(raw.status),
    capabilities: (raw.enabledCapabilities ?? raw.capabilities ?? []).map(
      (c: string) => capabilityMap[c] ?? c.toLowerCase(),
    ),
    config: raw.config ?? {},
    findingCount: Number(count.findings ?? raw.findingCount ?? 0),
    lastSyncAt: raw.lastSyncAt ?? undefined,
    lastSyncStatus: (raw.lastSyncStatus ?? '').toLowerCase() ?? undefined,
    syncScheduleCron: raw.syncScheduleCron ?? undefined,
    errorMessage: raw.lastErrorMessage ?? raw.errorMessage ?? undefined,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    createdBy: raw.createdBy ?? undefined,
    externalId: raw.externalId ?? undefined,
    iamRoleTrustTemplate: raw.iamRoleTrustTemplate ?? undefined,
  } as Integration;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token =
    typeof window !== 'undefined' ? window.localStorage.getItem(ACCESS_TOKEN_KEY) : null;

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
    credentials: 'include',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message ?? 'Request failed');
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json();
}

function buildQuery(params: Record<string, unknown>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      q.set(key, String(value));
    }
  }
  const qs = q.toString();
  return qs ? `?${qs}` : '';
}

// ── Query Keys ────────────────────────────────────────────────

export const integrationKeys = {
  all: ['integrations'] as const,
  lists: () => [...integrationKeys.all, 'list'] as const,
  list: (filters?: IntegrationFilters) => [...integrationKeys.lists(), filters] as const,
  details: () => [...integrationKeys.all, 'detail'] as const,
  detail: (id: string) => [...integrationKeys.details(), id] as const,
  findings: (id: string, filters?: ConnectorFindingFilters, pagination?: PaginationParams) =>
    [...integrationKeys.detail(id), 'findings', filters, pagination] as const,
  syncHistory: (id: string) => [...integrationKeys.detail(id), 'sync-history'] as const,
  credentials: (id: string) => [...integrationKeys.detail(id), 'credentials'] as const,
};

// ── Query Hooks ───────────────────────────────────────────────

export function useIntegrations(filters?: IntegrationFilters) {
  return useQuery({
    queryKey: integrationKeys.list(filters),
    queryFn: async () => {
      const payload = await apiFetch<ApiEnvelope<Record<string, any>[]>>(
        `/integrations${buildQuery((filters ?? {}) as Record<string, unknown>)}`
      );
      const rows = unwrap<Record<string, any>[]>(payload) ?? [];
      return rows.map(toUiIntegration);
    },
    staleTime: 30_000,
  });
}

export function useIntegration(id: string) {
  return useQuery({
    queryKey: integrationKeys.detail(id),
    queryFn: async () => {
      const payload = await apiFetch<ApiEnvelope<Record<string, any>>>(`/integrations/${id}`);
      return toUiIntegration(unwrap<Record<string, any>>(payload));
    },
    enabled: Boolean(id),
    staleTime: 30_000,
  });
}

export function useIntegrationFindings(
  id: string,
  filters?: ConnectorFindingFilters,
  pagination?: PaginationParams
) {
  return useQuery({
    queryKey: integrationKeys.findings(id, filters, pagination),
    queryFn: async () => {
      const payload = await apiFetch<ApiEnvelope<PaginatedResponse<ConnectorFinding>>>(
        `/integrations/${id}/findings${buildQuery({ ...filters, ...pagination })}`,
      );
      return unwrap<PaginatedResponse<ConnectorFinding>>(payload);
    },
    enabled: Boolean(id),
    staleTime: 60_000,
  });
}

export function useSyncHistory(id: string) {
  return useQuery({
    queryKey: integrationKeys.syncHistory(id),
    queryFn: async () => {
      const payload = await apiFetch<ApiEnvelope<PaginatedResponse<SyncJob>>>(`/integrations/${id}/sync-history`);
      const unwrapped = unwrap<PaginatedResponse<SyncJob> | SyncJob[]>(payload);
      return Array.isArray(unwrapped) ? unwrapped : (unwrapped?.data ?? []);
    },
    enabled: Boolean(id),
    staleTime: 30_000,
  });
}

export function useIntegrationCredentials(id: string) {
  return useQuery({
    queryKey: integrationKeys.credentials(id),
    queryFn: async () => {
      try {
        const payload = await apiFetch<ApiEnvelope<IntegrationCredential[]>>(`/integrations/${id}/credentials`);
        return unwrap<IntegrationCredential[]>(payload) ?? [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(id),
    staleTime: 120_000,
  });
}

// ── Mutation Hooks ────────────────────────────────────────────

export function useCreateIntegration() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateIntegrationPayload) => {
      const capabilityToApi: Record<string, string> = {
        control_monitoring: 'FINDINGS_SYNC',
        evidence_collection: 'EVIDENCE_COLLECTION',
      };
      const providerToApi: Record<string, string> = {
        aws: 'AWS',
        azure: 'AZURE',
        gcp: 'GCP',
        oracle_cloud: 'OCI',
        oracle_db: 'ORACLE_DB',
      };
      const body = {
        ...payload,
        provider: providerToApi[payload.provider] ?? payload.provider.toUpperCase(),
        enabledCapabilities: (payload.capabilities ?? []).map((c) => capabilityToApi[c] ?? c.toUpperCase()),
      };
      delete (body as any).capabilities;
      const created = await apiFetch<ApiEnvelope<Record<string, any>>>('/integrations', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      return toUiIntegration(unwrap<Record<string, any>>(created));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: integrationKeys.lists() });
    },
  });
}

export function useUpdateIntegration(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: UpdateIntegrationPayload) => {
      const capabilityToApi: Record<string, string> = {
        control_monitoring: 'FINDINGS_SYNC',
        evidence_collection: 'EVIDENCE_COLLECTION',
      };
      const body = {
        ...payload,
        enabledCapabilities: payload.capabilities?.map((c) => capabilityToApi[c] ?? c.toUpperCase()),
      };
      delete (body as any).capabilities;
      const updated = await apiFetch<ApiEnvelope<Record<string, any>>>(`/integrations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      return toUiIntegration(unwrap<Record<string, any>>(updated));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: integrationKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: integrationKeys.lists() });
    },
  });
}

export function useStoreCredentials(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: StoreCredentialsPayload) => {
      // Handle file upload via FormData
      if (payload.walletFile) {
        const form = new FormData();
        Object.entries(payload).forEach(([key, value]) => {
          if (value !== undefined) form.append(key, value as string | Blob);
        });
        return fetch(`${API_BASE}/integrations/${id}/credentials`, {
          method: 'POST',
          body: form,
          headers:
            typeof window !== 'undefined' && window.localStorage.getItem(ACCESS_TOKEN_KEY)
              ? { Authorization: `Bearer ${window.localStorage.getItem(ACCESS_TOKEN_KEY)}` }
              : undefined,
          credentials: 'include',
        }).then((r) => r.json());
      }
      const credentialTypeMap: Record<string, string> = {
        aws_assume_role: 'assume_role',
        aws_access_key: 'access_key',
        azure_service_principal: 'service_principal',
        gcp_service_account: 'service_account',
        oracle_cloud_api_key: 'api_key',
        oracle_db_password: 'basic',
      };
      const credentials: Record<string, unknown> = {};
      if (payload.roleArn) credentials.roleArn = payload.roleArn;
      if (payload.externalId) credentials.externalId = payload.externalId;
      if (payload.accessKeyId) credentials.accessKeyId = payload.accessKeyId;
      if (payload.secretAccessKey) credentials.secretAccessKey = payload.secretAccessKey;
      if (payload.sessionToken?.trim()) credentials.sessionToken = payload.sessionToken.trim();
      if (payload.tenantId) credentials.tenantId = payload.tenantId;
      if (payload.clientId) credentials.clientId = payload.clientId;
      if (payload.clientSecret) credentials.clientSecret = payload.clientSecret;
      if (payload.subscriptionId) credentials.subscriptionId = payload.subscriptionId;
      if (payload.projectId) credentials.projectId = payload.projectId;
      if (payload.serviceAccountKey) credentials.serviceAccountKey = payload.serviceAccountKey;
      if (payload.userOcid) credentials.userOcid = payload.userOcid;
      if (payload.fingerprint) credentials.fingerprint = payload.fingerprint;
      if (payload.privateKey) credentials.privateKey = payload.privateKey;
      if (payload.username) credentials.username = payload.username;
      if (payload.password) credentials.password = payload.password;

      return apiFetch(`/integrations/${id}/credentials`, {
        method: 'POST',
        body: JSON.stringify({
          label: payload.label,
          credentialType: credentialTypeMap[payload.type],
          credentials,
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: integrationKeys.credentials(id) });
      queryClient.invalidateQueries({ queryKey: integrationKeys.detail(id) });
    },
  });
}

export function useTestConnection(id: string) {
  return useMutation({
    mutationFn: async () => {
      const payload = await apiFetch<ApiEnvelope<any>>(`/integrations/${id}/test-connection`, {
        method: 'POST',
      });
      const out = unwrap<any>(payload) ?? {};
      return {
        success: Boolean(out.success),
        message: out.success
          ? 'Connection test succeeded.'
          : String(out.error ?? out.detail?.error ?? 'Connection test failed'),
        details: (out.detail ?? {}) as Record<string, string>,
      } satisfies TestConnectionResult;
    },
  });
}

export function useTriggerSync(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<SyncJob>(`/integrations/${id}/sync`, {
        method: 'POST',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: integrationKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: integrationKeys.syncHistory(id) });
    },
  });
}

export function useDeleteIntegration(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch(`/integrations/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: integrationKeys.lists() });
      queryClient.removeQueries({ queryKey: integrationKeys.detail(id) });
    },
  });
}

