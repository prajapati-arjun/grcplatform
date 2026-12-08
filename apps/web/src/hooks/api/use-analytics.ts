import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';
import type { ApiResponse } from '@/types/api';

export interface AnalyticsSummary {
  controls: number;
  risks: number;
  findings: number;
  evidence: number;
  audits: number;
  frameworks: number;
}

export interface AnalyticsSnapshot {
  summary: AnalyticsSummary;
  complianceTrend: unknown[];
}

export function useAnalytics(
  options?: Omit<UseQueryOptions<AnalyticsSnapshot>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.analytics.snapshot(),
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AnalyticsSnapshot>>('/analytics');
      return (data.data ?? data) as AnalyticsSnapshot;
    },
    staleTime: 60_000,
    ...options,
  });
}
