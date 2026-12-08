// ============================================================
// Reports API Hooks
// ============================================================
//
// Backend contract (apps/api/src/modules/reports):
//   POST   /reports               → kicks off async generation, returns Report row (status=GENERATING)
//   GET    /reports               → paginated list
//   GET    /reports/:id           → poll single report (status flips to COMPLETED or FAILED)
//   GET    /reports/:id/download  → presigned S3 GET URL, only when status=COMPLETED
//   DELETE /reports/:id           → soft delete
//
// Types and formats are SCREAMING_SNAKE_CASE on the wire because the
// backend DTOs mirror the Prisma `report_type` / `report_format` enums
// verbatim — don't send lowercase, Nest's ValidationPipe rejects it.

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import type {
  ApiResponse,
  PaginatedResponse,
  BaseQueryParams,
} from '@/types/api';

// ── Types ────────────────────────────────────────────────────

export type ReportType =
  | 'COMPLIANCE_POSTURE'
  | 'RISK_REGISTER'
  | 'AUDIT_SUMMARY'
  | 'EVIDENCE_STATUS'
  | 'VENDOR_RISK'
  | 'EXECUTIVE_DASHBOARD';

export type ReportFormat = 'PDF' | 'XLSX' | 'CSV';

export type ReportStatus = 'GENERATING' | 'COMPLETED' | 'FAILED';

export interface Report {
  id: string;
  title: string;
  type: ReportType;
  format: ReportFormat;
  status: ReportStatus;
  generatedBy: string;
  generatedAt?: string;
  expiresAt?: string;
  downloadUrl?: string;
  parameters: Record<string, unknown>;
  fileSize?: number;
}

export interface ReportParameters {
  startDate?: string;
  endDate?: string;
  frameworkIds?: string[];
  riskIds?: string[];
  auditIds?: string[];
  vendorIds?: string[];
  includeDetails?: boolean;
}

export interface GenerateReportPayload {
  type: ReportType;
  format: ReportFormat;
  title?: string;
  parameters?: ReportParameters;
}

export interface ReportDownloadUrl {
  url: string;
  expiresAt: string;
  contentType: string;
  fileName: string;
}

// ── Query Params ─────────────────────────────────────────────

export interface ReportQueryParams extends BaseQueryParams {
  type?: ReportType;
  status?: ReportStatus;
  format?: ReportFormat;
}

// ── snake_case → camelCase helper ───────────────────────────

function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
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

/**
 * Map the backend serialized report to the frontend Report shape.
 * Backend `serializeReport` already uses camelCase, but field names
 * differ slightly:
 *   backend `generatedByName` / `name` →  frontend `generatedBy` / `title`
 */
function normalizeReport(raw: Record<string, unknown>): Report {
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? raw.name ?? ''),
    type: (raw.type as ReportType) ?? 'COMPLIANCE_POSTURE',
    format: (raw.format as ReportFormat) ?? 'PDF',
    status: (raw.status as ReportStatus) ?? 'GENERATING',
    generatedBy: String(raw.generatedByName ?? raw.generatedBy ?? raw.generatedById ?? ''),
    generatedAt: raw.generatedAt ? String(raw.generatedAt) : undefined,
    expiresAt: raw.expiresAt ? String(raw.expiresAt) : undefined,
    downloadUrl: raw.downloadUrl ? String(raw.downloadUrl) : (raw.fileUrl ? String(raw.fileUrl) : undefined),
    parameters: (raw.parameters ?? {}) as Record<string, unknown>,
    fileSize: raw.fileSize != null ? Number(raw.fileSize) : undefined,
  };
}

// ── List Reports ─────────────────────────────────────────────
//
// GET /reports → TransformInterceptor produces:
//   { success, data: SerializedReport[], meta: { total, page, ... } }

export function useReports(
  params?: ReportQueryParams,
  options?: Omit<
    UseQueryOptions<PaginatedResponse<Report>>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery({
    queryKey: queryKeys.reports.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>(
        '/reports',
        params as unknown as Record<string, unknown>,
      );
      // TransformInterceptor flattens paginated: { success, data: [...], meta }
      const items = (data.data ?? data) as unknown[];
      const meta = (data as any).meta ?? {
        total: Array.isArray(items) ? items.length : 0,
        page: 1,
        pageSize: 20,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      };
      return {
        data: (Array.isArray(items) ? items : []).map((r) => {
          const transformed = transformKeys(r) as Record<string, unknown>;
          return normalizeReport(transformed);
        }),
        meta,
      } as PaginatedResponse<Report>;
    },
    staleTime: 30_000,
    ...options,
  });
}

// ── Single Report (polling) ──────────────────────────────────
//
// GET /reports/:id → { success, data: SerializedReport }

export function useReport(
  id: string | undefined,
  options?: Omit<UseQueryOptions<Report>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.reports.detail(id ?? ''),
    queryFn: async () => {
      const { data } = await api.get<any>(`/reports/${id}`);
      const raw = transformKeys(data.data ?? data) as Record<string, unknown>;
      return normalizeReport(raw);
    },
    enabled: !!id,
    ...options,
  });
}

// ── Generate Report ──────────────────────────────────────────
//
// POST /reports → { success, data: { id, name, type, format, status, message } }

export function useGenerateReport() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: GenerateReportPayload) => {
      const { data } = await api.post<any>('/reports', payload);
      const raw = transformKeys(data.data ?? data) as Record<string, unknown>;
      return normalizeReport(raw);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.reports.lists() });
    },
  });
}

// ── Download Report ──────────────────────────────────────────
//
// GET /reports/:id/download → { success, data: { url, expiresAt, contentType, fileName } }
//
// Mutation rather than query because the presigned URL is a
// short-lived artefact -- caching it via React Query would invite
// expired-link bugs. Consumer calls .mutate(id) on click and the
// browser navigates to the signed URL.

export function useDownloadReport() {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.get<any>(
        `/reports/${id}/download`,
      );
      const raw = transformKeys(data.data ?? data) as Record<string, unknown>;
      return {
        url: String(raw.url ?? ''),
        expiresAt: String(raw.expiresAt ?? ''),
        contentType: String(raw.contentType ?? 'application/octet-stream'),
        fileName: String(raw.fileName ?? 'report'),
      } as ReportDownloadUrl;
    },
    onSuccess: (signed) => {
      if (typeof window === 'undefined') return;
      // Trigger an actual download rather than a new tab -- PDFs/XLSX
      // would otherwise open inline and force the user to save manually.
      const a = document.createElement('a');
      a.href = signed.url;
      a.download = signed.fileName;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    },
  });
}

// ── Delete Report ────────────────────────────────────────────
//
// DELETE /reports/:id → 200 OK

export function useDeleteReport() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/reports/${id}`);
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.reports.lists() });
    },
  });
}
