// ============================================================
// Evidence API Hooks
// ============================================================
//
// API-first with static fallback. Uses useApiWithFallback for
// read operations so the evidence page works both with a live
// NestJS backend and in demo mode.
//
// Upload flow uses a three-step presigned-URL pattern:
//   1. POST /evidence/upload-url  -> { uploadUrl, s3Key }
//   2. PUT uploadUrl (file body)  -> direct browser -> S3
//   3. POST /evidence/complete-upload { s3Key, ... } -> row

import {
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { useApiWithFallback } from './use-api-with-fallback';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import { EVIDENCE } from '@/data/live-data';
import type {
  Evidence,
  EvidenceQueryParams,
  EvidenceRequest,
  PaginatedResponse,
  ApiResponse,
} from '@/types/api';

// ── Generic snake_case -> camelCase converter ─────────────────

function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function transformKeys(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(transformKeys);
  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      result[snakeToCamel(key)] = transformKeys(value);
    }
    return result;
  }
  return obj;
}

// ── List Evidence Items ──────────────────────────────────────

export function useEvidenceItems(
  params?: EvidenceQueryParams,
  options?: Omit<UseQueryOptions<PaginatedResponse<Evidence>>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.evidence.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>(
        '/evidence',
        { limit: 100, ...(params as unknown as Record<string, unknown>) },
      );
      const raw = data.data ?? data;
      const items = Array.isArray(raw) ? raw : [];
      const transformed = items.map((e: any) => transformKeys(e)) as Evidence[];
      return {
        data: transformed,
        meta: data.meta ?? {
          total: transformed.length,
          page: 1,
          pageSize: transformed.length,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      } as PaginatedResponse<Evidence>;
    },
    fallbackData: {
      data: EVIDENCE as unknown as Evidence[],
      meta: {
        total: EVIDENCE.length,
        page: 1,
        pageSize: EVIDENCE.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    } as PaginatedResponse<Evidence>,
    staleTime: 30_000,
    ...options,
  });
}

// ── Single Evidence Item ─────────────────────────────────────

export function useEvidenceItem(
  id: string | undefined,
  options?: Omit<UseQueryOptions<Evidence>, 'queryKey' | 'queryFn'>,
) {
  return useApiWithFallback({
    queryKey: queryKeys.evidence.detail(id!),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Evidence>>(
        `/evidence/${id}`,
      );
      const raw = data.data ?? data;
      return transformKeys(raw) as Evidence;
    },
    fallbackData: (EVIDENCE.find((e) => e.id === id) ?? EVIDENCE[0]) as unknown as Evidence,
    enabled: !!id,
    staleTime: 30_000,
    ...options,
  });
}

// ── Upload Evidence ──────────────────────────────────────────

interface UploadEvidenceParams {
  file: File;
  name: string;
  description?: string;
  controlId?: string;
  auditRequestId?: string;
  classification?: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
  validUntil?: string; // ISO date (YYYY-MM-DD)
  onProgress?: (progress: number) => void;
}

type UploadUrlResponse = { uploadUrl: string; s3Key: string; expiresAt: string };

/**
 * Compute a SHA-256 digest of the file contents, returned as a 64-character
 * lowercase hex string. Uses Web Crypto which is available in every modern
 * browser. This hash is the chain-of-custody anchor auditors use to verify
 * the evidence they download is the evidence that was uploaded.
 */
async function computeFileSha256(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  const bytes = Array.from(new Uint8Array(digest));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function useUploadEvidence() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      file,
      name,
      description,
      controlId,
      auditRequestId,
      classification,
      validUntil,
      onProgress,
    }: UploadEvidenceParams) => {
      // 0. Compute SHA-256 locally before the upload starts.
      const hashSha256 = await computeFileSha256(file);

      // 1. Ask the API for a presigned PUT URL.
      const { data: urlResp } = await api.post<ApiResponse<UploadUrlResponse>>(
        '/evidence/upload-url',
        {
          fileName: file.name,
          contentType: file.type || 'application/octet-stream',
          fileSize: file.size,
          ...(controlId ? { controlId } : {}),
          ...(auditRequestId ? { auditRequestId } : {}),
        },
      );
      const { uploadUrl, s3Key } = urlResp.data;

      // 2. PUT directly to S3 with native XHR for progress events.
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', uploadUrl, true);
        xhr.setRequestHeader(
          'Content-Type',
          file.type || 'application/octet-stream',
        );
        xhr.upload.onprogress = (ev) => {
          if (onProgress && ev.lengthComputable) {
            onProgress(Math.round((ev.loaded * 100) / ev.total));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Upload failed: ${xhr.status} ${xhr.statusText}`));
        };
        xhr.onerror = () =>
          reject(new Error('Network error during upload. Check CORS on the bucket.'));
        xhr.send(file);
      });

      // 3. Tell Nest the upload is complete.
      const { data: completeResp } = await api.post<ApiResponse<Evidence>>(
        '/evidence/complete-upload',
        {
          s3Key,
          title: name,
          contentType: file.type || 'application/octet-stream',
          fileSize: file.size,
          hashSha256,
          ...(description ? { description } : {}),
          ...(classification ? { classification } : {}),
          ...(validUntil ? { validUntil } : {}),
          ...(controlId ? { controlId } : {}),
          ...(auditRequestId ? { auditRequestId } : {}),
        },
      );

      return completeResp.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.evidence.lists() });
    },
  });
}

// ── Download Evidence ────────────────────────────────────────

export function useDownloadEvidence() {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.get<ApiResponse<{ url: string; expiresAt: string }>>(
        `/evidence/${id}/download-url`,
      );
      return data.data;
    },
    onSuccess: ({ url }) => {
      if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
    },
  });
}

// ── Request Evidence ─────────────────────────────────────────

interface RequestEvidencePayload {
  auditId: string;
  title: string;
  description: string;
  assigneeId?: string;
  dueDate?: string;
  requirementIds?: string[];
}

export function useRequestEvidence() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: RequestEvidencePayload) => {
      const { data } = await api.post<ApiResponse<EvidenceRequest>>(
        '/evidence/requests',
        payload,
      );
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.evidence.lists() });
      queryClient.invalidateQueries({ queryKey: queryKeys.audits.lists() });
    },
  });
}

// ── Review Evidence ─────────────────────────────────────────

export type ReviewDecision = 'APPROVED' | 'REJECTED';

interface ReviewEvidencePayload {
  id: string;
  decision: ReviewDecision;
  notes?: string;
}

export function useReviewEvidence() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, decision, notes }: ReviewEvidencePayload) => {
      const { data } = await api.post<ApiResponse<Evidence>>(
        `/evidence/${id}/review`,
        { decision, ...(notes ? { notes } : {}) },
      );
      return data.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.evidence.lists() });
      queryClient.invalidateQueries({
        queryKey: queryKeys.evidence.detail(variables.id),
      });
    },
  });
}
