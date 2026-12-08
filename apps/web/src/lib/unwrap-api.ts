/**
 * Normalizes Nest `TransformInterceptor` responses for the web client.
 * Paginated handlers return `{ success, data: T[], meta }` at the HTTP body root.
 */

import type { PaginatedResponse } from '@/types/api';

export interface WrappedApiBody<T> {
  success?: boolean;
  data: T;
  meta?: Record<string, unknown>;
  timestamp?: string;
  requestId?: string;
}

export function unwrapData<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in body && 'success' in body) {
    return (body as WrappedApiBody<T>).data;
  }
  return body as T;
}

export function unwrapPaginated<T>(body: unknown): PaginatedResponse<T> {
  const b = body as WrappedApiBody<T[]>;
  const rows = b?.data;
  const metaRaw = b?.meta;

  if (Array.isArray(rows) && metaRaw && typeof metaRaw === 'object') {
    const page = (metaRaw.page as number) ?? 1;
    const pageSize =
      (metaRaw.limit as number) ??
      (metaRaw.pageSize as number) ??
      20;
    const total = (metaRaw.total as number) ?? rows.length;
    const totalPages =
      (metaRaw.totalPages as number) ?? Math.max(1, Math.ceil(total / pageSize));
    const hasNextPage =
      (metaRaw.hasNextPage as boolean | undefined) ?? page < totalPages;
    const hasPrevPage =
      (metaRaw.hasPrevPage as boolean | undefined) ??
      (metaRaw.hasPreviousPage as boolean | undefined) ??
      page > 1;

    return {
      data: rows,
      meta: {
        total,
        page,
        pageSize,
        totalPages,
        hasNextPage,
        hasPrevPage,
      },
    };
  }

  if (
    body &&
    typeof body === 'object' &&
    'data' in body &&
    'meta' in body &&
    Array.isArray((body as PaginatedResponse<T>).data)
  ) {
    return body as PaginatedResponse<T>;
  }

  return {
    data: [],
    meta: {
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 0,
      hasNextPage: false,
      hasPrevPage: false,
    },
  };
}
