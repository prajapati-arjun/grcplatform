// ============================================================
// Global Search API Hook
// ============================================================
//
// Backend contract (apps/api/src/modules/search):
//   GET /search?q=...&type[]=controls&limit=20&page=1&sort=relevance
//
// The controller returns SearchResultDto:
//   { data: SearchResultItem[], meta: SearchResultMeta }
//
// The NestJS TransformInterceptor rewrites paginated responses
// (objects with both `data` and `meta` keys) into the envelope:
//   { success: true, data: SearchResultItem[], meta: { page, limit, total, ... took } }
//
// We map the backend shape into the frontend SearchResponse:
//   { results: SearchResult[], total, query, took }

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';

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

// ── Types ────────────────────────────────────────────────────

export interface SearchResult {
  id: string;
  type:
    | 'control'
    | 'risk'
    | 'finding'
    | 'audit'
    | 'evidence'
    | 'vendor'
    | 'framework'
    | 'requirement';
  title: string;
  code?: string;
  description?: string;
  status?: string;
  highlight?: string;
  url: string;
}

export interface SearchResponse {
  results: SearchResult[];
  total: number;
  query: string;
  took: number; // milliseconds
}

// ── Search Options ───────────────────────────────────────────

export interface SearchOptions {
  types?: SearchResult['type'][];
  limit?: number;
}

// ── Backend response shapes ─────────────────────────────────

/** Raw item shape returned by the search controller */
interface BackendSearchItem {
  entityType: string;
  entityId: string;
  title: string;
  description?: string;
  score: number;
  url: string;
  status?: string;
  highlights?: Record<string, string[]>;
}

// ── Global Search ────────────────────────────────────────────

export function useGlobalSearch(
  query: string,
  searchOptions?: SearchOptions,
  queryOptions?: Omit<
    UseQueryOptions<SearchResponse>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery({
    queryKey: queryKeys.search.global(query),
    queryFn: async () => {
      const params: Record<string, unknown> = { q: query };

      // Backend expects `type` (array), not `types` (comma string).
      // Axios serialises arrays as `type[]=controls&type[]=risks` which
      // class-transformer's @Transform handles on the DTO side.
      if (searchOptions?.types?.length) {
        params.type = searchOptions.types;
      }
      if (searchOptions?.limit) {
        params.limit = searchOptions.limit;
      }

      const { data } = await api.get<any>('/search', params);

      // After TransformInterceptor, paginated shape:
      //   { success, data: BackendSearchItem[], meta: { total, took, ... } }
      const items: BackendSearchItem[] = data.data ?? data ?? [];
      const meta = (data as any).meta ?? {};

      // Map backend SearchResultItem → frontend SearchResult
      const results: SearchResult[] = (
        Array.isArray(items) ? items : []
      ).map((item) => {
        const transformed = transformKeys(item) as Record<string, unknown>;
        // Backend uses `entityType` (plural, e.g. "controls") → frontend
        // uses singular ("control"). Also `entityId` → `id`.
        const rawType = String(transformed.entityType ?? '');
        const singularType = rawType.endsWith('s') ? rawType.slice(0, -1) : rawType;

        // Build a combined highlight string from the highlights map
        const highlights = transformed.highlights as
          | Record<string, string[]>
          | undefined;
        let highlight: string | undefined;
        if (highlights) {
          const fragments = Object.values(highlights).flat();
          highlight = fragments.length > 0 ? fragments[0] : undefined;
        }

        return {
          id: String(transformed.entityId ?? ''),
          type: singularType as SearchResult['type'],
          title: String(transformed.title ?? ''),
          description: transformed.description
            ? String(transformed.description)
            : undefined,
          status: transformed.status
            ? String(transformed.status)
            : undefined,
          url: String(transformed.url ?? ''),
          highlight,
        };
      });

      return {
        results,
        total: Number(meta.total ?? results.length),
        query,
        took: Number(meta.took ?? 0),
      } satisfies SearchResponse;
    },
    enabled: query.length >= 2,
    staleTime: 10_000,
    ...queryOptions,
  });
}
