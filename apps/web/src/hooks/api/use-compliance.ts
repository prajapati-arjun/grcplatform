// ============================================================
// Compliance API Hooks
// ============================================================
//
// Backend contract (apps/api/src/modules/compliance):
//   GET /compliance/posture                     → CompliancePostureResponse
//   GET /compliance/frameworks/:frameworkId      → FrameworkDetailResponse
//   GET /compliance/frameworks/:frameworkId/trend → ComplianceTrendResponse
//   GET /compliance/gap-analysis?frameworkId=    → GapAnalysisResponse
//   GET /compliance/trend?frameworkId=&months=   → ComplianceTrendResponse
//
// The backend returns camelCase keys (its own typed interfaces), but
// the shapes differ from the frontend types. We map accordingly.

import { useQuery, useMutation, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from './query-keys';

// ── Import Framework ─────────────────────────────────────────

export interface ImportRequirementPayload {
  code: string;
  title: string;
  description?: string;
  parentCode?: string;
  guidance?: string;
  domain?: string;
}

export interface ImportFrameworkPayload {
  name: string;
  shortName: string;
  version: string;
  description?: string;
  referenceUrl?: string;
  code?: string;
  category?: string;
  requirements: ImportRequirementPayload[];
}

export interface FrameworkRequirement {
  id: string;
  code: string;
  title: string;
  description?: string;
  domain?: string;
  parentCode?: string;
}

export function useFrameworkRequirements(frameworkId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.frameworks.requirements(frameworkId ?? ''),
    queryFn: async () => {
      const { data } = await api.get<any>(`/frameworks/${frameworkId}/requirements`, { limit: 100 });
      const raw = data.data ?? data;
      const items: any[] = Array.isArray(raw) ? raw : raw.items ?? raw.data ?? [];
      return items.map((r: any) => ({
        id: r.id ?? r.code,
        code: r.code ?? '',
        title: r.title ?? '',
        description: r.description ?? '',
        domain: r.domain ?? r.section ?? '',
        parentCode: r.parent_code ?? r.parentCode ?? null,
      })) as FrameworkRequirement[];
    },
    enabled: !!frameworkId,
    staleTime: 300_000,
  });
}

export function useImportFramework() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ImportFrameworkPayload) => {
      const { data } = await api.post<any>('/frameworks/import', payload);
      return data.data ?? data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.compliance.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.frameworks.all });
    },
  });
}

// ── Response Types (frontend contract) ──────────────────────

export interface CompliancePosture {
  overallScore: number;
  overallScoreChange: number;
  frameworks: FrameworkComplianceDetail[];
}

export interface FrameworkComplianceDetail {
  frameworkId: string;
  name: string;
  shortName: string;
  score: number;
  scoreChange: number;
  totalRequirements: number;
  compliantRequirements: number;
  partialRequirements: number;
  nonCompliantRequirements: number;
  notApplicableRequirements: number;
}

export interface GapAnalysisItem {
  requirementId: string;
  requirementCode: string;
  requirementTitle: string;
  frameworkId: string;
  frameworkShortName: string;
  status: 'compliant' | 'partial' | 'non_compliant' | 'not_applicable';
  controlsCovering: number;
  gaps: string[];
  recommendedActions: string[];
}

export interface ComplianceTrendPoint {
  date: string;
  score: number;
}

// ── Compliance Posture ───────────────────────────────────────
//
// Backend CompliancePostureResponse:
//   { frameworks: FrameworkPosture[], overallCompliancePercentage, generatedAt }
// FrameworkPosture:
//   { frameworkId, frameworkName, frameworkCode, totalRequirements,
//     compliantRequirements, partialRequirements, nonCompliantRequirements,
//     compliancePercentage, lastAssessedAt }

export function useCompliancePosture(
  options?: Omit<UseQueryOptions<CompliancePosture>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.compliance.posture(),
    queryFn: async () => {
      const { data } = await api.get<any>('/compliance/posture');
      const raw = data.data ?? data;

      // Map backend FrameworkPosture[] → frontend FrameworkComplianceDetail[]
      const backendFrameworks: any[] = raw.frameworks ?? [];
      const frameworks: FrameworkComplianceDetail[] = backendFrameworks.map(
        (fw: any) => ({
          frameworkId: fw.frameworkId ?? fw.framework_id ?? '',
          name: fw.frameworkName ?? fw.framework_name ?? '',
          shortName: fw.frameworkCode ?? fw.framework_code ?? '',
          score: Number(fw.compliancePercentage ?? fw.compliance_percentage ?? 0),
          scoreChange: 0, // Backend does not track delta yet
          totalRequirements: Number(fw.totalRequirements ?? fw.total_requirements ?? 0),
          compliantRequirements: Number(fw.compliantRequirements ?? fw.compliant_requirements ?? 0),
          partialRequirements: Number(fw.partialRequirements ?? fw.partial_requirements ?? 0),
          nonCompliantRequirements: Number(fw.nonCompliantRequirements ?? fw.non_compliant_requirements ?? 0),
          notApplicableRequirements: 0, // Backend does not track N/A separately
        }),
      );

      return {
        overallScore: Number(
          raw.overallCompliancePercentage ?? raw.overall_compliance_percentage ?? 0,
        ),
        overallScoreChange: 0, // Backend does not track delta yet
        frameworks,
      } satisfies CompliancePosture;
    },
    staleTime: 60_000,
    ...options,
  });
}

// ── Framework-Specific Compliance ────────────────────────────
//
// Backend FrameworkDetailResponse:
//   { frameworkId, frameworkName, frameworkCode, domains: [...],
//     gapAnalysis: { unmappedRequirements, failingControls, recommendations },
//     summary: { totalRequirements, compliant, partial, nonCompliant, compliancePercentage } }

export function useFrameworkCompliance(
  frameworkId: string | undefined,
  options?: Omit<
    UseQueryOptions<FrameworkComplianceDetail>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery({
    queryKey: queryKeys.compliance.framework(frameworkId!),
    queryFn: async () => {
      const { data } = await api.get<any>(
        `/compliance/frameworks/${frameworkId}`,
      );
      const raw = data.data ?? data;
      const summary = raw.summary ?? {};

      return {
        frameworkId: raw.frameworkId ?? raw.framework_id ?? frameworkId ?? '',
        name: raw.frameworkName ?? raw.framework_name ?? '',
        shortName: raw.frameworkCode ?? raw.framework_code ?? '',
        score: Number(summary.compliancePercentage ?? summary.compliance_percentage ?? 0),
        scoreChange: 0,
        totalRequirements: Number(summary.totalRequirements ?? summary.total_requirements ?? 0),
        compliantRequirements: Number(summary.compliant ?? 0),
        partialRequirements: Number(summary.partial ?? 0),
        nonCompliantRequirements: Number(summary.nonCompliant ?? summary.non_compliant ?? 0),
        notApplicableRequirements: 0,
      } satisfies FrameworkComplianceDetail;
    },
    enabled: !!frameworkId,
    staleTime: 60_000,
    ...options,
  });
}

// ── Gap Analysis ─────────────────────────────────────────────
//
// Backend GapAnalysisResponse:
//   { gaps: GapAnalysisItem[], summary: { totalGaps, ... }, generatedAt }
// Backend GapAnalysisItem:
//   { requirementId, requirementCode, requirementTitle, domain,
//     frameworkId, frameworkCode, gapType, priorityScore, details, mappedControls? }

export function useGapAnalysis(
  frameworkId?: string,
  options?: Omit<UseQueryOptions<GapAnalysisItem[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.compliance.gap(frameworkId),
    queryFn: async () => {
      const params = frameworkId
        ? { frameworkId }
        : undefined;
      const { data } = await api.get<any>(
        '/compliance/gap-analysis',
        params as Record<string, unknown>,
      );
      const raw = data.data ?? data;
      const gaps: any[] = raw.gaps ?? (Array.isArray(raw) ? raw : []);

      return gaps.map((g: any) => {
        // Map backend gapType → frontend status
        const gapType = String(g.gapType ?? g.gap_type ?? '').toUpperCase();
        let status: GapAnalysisItem['status'] = 'non_compliant';
        if (gapType === 'NO_CONTROL' || gapType === 'NO_EVIDENCE') {
          status = 'non_compliant';
        } else if (gapType === 'FAILING_CONTROL' || gapType === 'STALE_EVIDENCE') {
          status = 'partial';
        }

        const mappedControls: any[] = g.mappedControls ?? g.mapped_controls ?? [];

        return {
          requirementId: g.requirementId ?? g.requirement_id ?? '',
          requirementCode: g.requirementCode ?? g.requirement_code ?? '',
          requirementTitle: g.requirementTitle ?? g.requirement_title ?? '',
          frameworkId: g.frameworkId ?? g.framework_id ?? '',
          frameworkShortName: g.frameworkCode ?? g.framework_code ?? '',
          status,
          controlsCovering: mappedControls.length,
          gaps: [g.details ?? g.detail ?? gapType].filter(Boolean),
          recommendedActions: [] as string[], // Backend does not provide per-item recommendations
        } satisfies GapAnalysisItem;
      });
    },
    staleTime: 60_000,
    ...options,
  });
}

// ── Compliance Trend ─────────────────────────────────────────
//
// Backend ComplianceTrendResponse:
//   { frameworkId, frameworkCode, frameworkName,
//     trend: Array<{ month, compliancePercentage, assessmentId }>,
//     generatedAt }
//
// Two routes serve trends:
//   GET /compliance/frameworks/:frameworkId/trend?months=12
//   GET /compliance/trend?frameworkId=...&months=12

export function useComplianceTrend(
  frameworkId: string,
  months?: number,
  options?: Omit<
    UseQueryOptions<ComplianceTrendPoint[]>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery({
    queryKey: queryKeys.compliance.trend(frameworkId, months),
    queryFn: async () => {
      const { data } = await api.get<any>(
        `/compliance/frameworks/${frameworkId}/trend`,
        { months: months ?? 12 },
      );
      const raw = data.data ?? data;
      const trend: any[] = raw.trend ?? (Array.isArray(raw) ? raw : []);

      return trend.map((t: any) => ({
        date: String(t.month ?? t.date ?? ''),
        score: Number(t.compliancePercentage ?? t.compliance_percentage ?? t.score ?? 0),
      })) satisfies ComplianceTrendPoint[];
    },
    staleTime: 60_000,
    ...options,
  });
}
