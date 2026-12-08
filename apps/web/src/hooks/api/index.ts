// ============================================================
// API Hooks — Barrel Export
// ============================================================

// ── Query Keys ───────────────────────────────────────────────
export { queryKeys } from './query-keys';

// ── Fallback / Demo Mode ─────────────────────────────────────
export {
  useApiWithFallback,
  useDemoMode,
  getIsDemoMode,
  subscribeDemoMode,
  isDemoFallbackEligible,
} from './use-api-with-fallback';

// ── Controls ─────────────────────────────────────────────────
export {
  useControls,
  useControl,
  useCreateControl,
  useUpdateControl,
  useDeleteControl,
  useControlTests,
  useCreateControlTest,
  useArchiveControl,
  useRestoreControl,
  useControlRisks,
  useMapControlRisks,
  useUnmapControlRisk,
  useBulkUpdateControls,
} from './use-controls';
export type {
  CreateControlTestPayload,
  BulkUpdatePayload,
} from './use-controls';

// ── Risks ────────────────────────────────────────────────────
export {
  useRisks,
  useRisk,
  useRiskMetrics,
  useCreateRisk,
  useUpdateRisk,
  useDeleteRisk,
  useArchiveRisk,
  useRestoreRisk,
  useDuplicateRisk,
  useLinkControls,
  useUnlinkControls,
  useBulkUpdateRisks,
  useBulkArchiveRisks,
  useRiskHeatmap,
} from './use-risks';
export type { RiskHeatmapCell, RiskMetrics, BulkOperationResult } from './use-risks';

// ── Findings ─────────────────────────────────────────────────
export {
  useFindingsAPI,
  useFinding,
  useCreateFinding,
  useUpdateFinding,
} from './use-findings';

// ── Evidence ─────────────────────────────────────────────────
export {
  useEvidenceItems,
  useEvidenceItem,
  useUploadEvidence,
  useDownloadEvidence,
  useRequestEvidence,
  useReviewEvidence,
} from './use-evidence';
export type { ReviewDecision } from './use-evidence';

// ── Audits ───────────────────────────────────────────────────
export {
  useAudits,
  useAudit,
  useCreateAudit,
  useAuditFindings,
  useAuditRequests,
  useCreateAuditRequest,
  useAuditSamples,
  useCreateAuditSample,
  type AuditEvidenceRequest,
  type AuditSample,
  type CreateAuditRequestPayload,
  type CreateSamplePayload,
} from './use-audits';

// ── Compliance ───────────────────────────────────────────────
export {
  useCompliancePosture,
  useFrameworkCompliance,
  useGapAnalysis,
  useComplianceTrend,
  useImportFramework,
  useFrameworkRequirements,
} from './use-compliance';
export type {
  CompliancePosture,
  FrameworkComplianceDetail,
  GapAnalysisItem,
  ComplianceTrendPoint,
  ImportFrameworkPayload,
  ImportRequirementPayload,
  FrameworkRequirement,
} from './use-compliance';

// ── Frameworks (Scrut-style) ──────────────────────────────────
export {
  useMyFrameworks,
  useFrameworksLibrary,
  useFrameworkDetail,
  useRequirementsGrouped,
  useFrameworkAudits,
  useAdoptFramework,
  useCreateCustomFramework,
  useAddRequirement,
  useUpdateRequirement,
  useDeleteRequirement,
  useSetRequirementScope,
  useAddAudit,
  useManageEntities,
  useArchiveFramework,
  useRestoreFramework,
  useDuplicateFramework,
  useSetFrameworkStatus,
} from './use-frameworks';
export type {
  MyFramework,
  LibraryFramework,
  FrameworkDetail,
  RequirementGroup,
  FrameworkRequirementItem,
  FrameworkAudit,
} from './use-frameworks';

// ── Vendors ──────────────────────────────────────────────────
export {
  useVendors,
  useVendor,
  useCreateVendor,
  useVendorQuestionnaires,
  useVendorContracts,
  useVendorScorecard,
} from './use-vendors';
export type {
  VendorQueryParams,
  VendorQuestionnaire,
  VendorContract,
  VendorScorecard,
} from './use-vendors';

// ── Dashboard ────────────────────────────────────────────────
export { useDashboardStats, useRecentActivity } from './use-dashboard';

// ── Reports ──────────────────────────────────────────────────
export {
  useReports,
  useReport,
  useGenerateReport,
  useDownloadReport,
  useDeleteReport,
} from './use-reports';
export type {
  Report,
  ReportType,
  ReportFormat,
  ReportStatus,
  ReportParameters,
  ReportDownloadUrl,
  GenerateReportPayload,
  ReportQueryParams,
} from './use-reports';

// ── Analytics ────────────────────────────────────────────────
export { useAnalytics } from './use-analytics';
export type { AnalyticsSummary, AnalyticsSnapshot } from './use-analytics';

// ── Search ───────────────────────────────────────────────────
export { useGlobalSearch } from './use-search';
export type {
  SearchResult,
  SearchResponse,
  SearchOptions,
} from './use-search';

// ── Notifications ────────────────────────────────────────────
export {
  useNotifications,
  useUnreadCount,
  useMarkAsRead,
} from './use-notifications-api';
export type {
  Notification,
  NotificationQueryParams,
} from './use-notifications-api';

// ── Live Data (API-first with static fallback) ───────────────
// These hooks drive the page components that previously imported
// directly from `@/data/live-data`. They return real Prisma-backed
// data when the API is reachable, and fall back to the same static
// shapes on network failure so demo / offline builds still render.
// `isDemoMode` is true whenever the fallback is in use, so pages
// can surface a banner without repeating the detection logic.
export {
  useLiveDashboard,
  useLiveControls,
  useLiveRisks,
  useLiveFindings,
  useLiveEvidence,
  useLiveAudits,
  useLiveExceptions,
  useLiveFrameworks,
  useLiveVendors,
  useLivePolicies,
  useLiveUsers,
} from './use-live-data';

// ── Workflows ────────────────────────────────────────────────
export {
  useWorkflows,
  useWorkflow,
  useWorkflowTriggers,
  useCreateWorkflow,
  useUpdateWorkflow,
  useDeleteWorkflow,
  useRunWorkflow,
} from './use-workflows';
export type {
  Workflow,
  WorkflowStep,
  WorkflowTrigger,
  WorkflowQueryParams,
  CreateWorkflowPayload,
  UpdateWorkflowPayload,
  RunWorkflowResult,
} from './use-workflows';

// ── Templates ────────────────────────────────────────────────
export {
  useTemplates,
  useTemplate,
  useTemplateCategories,
  useCreateTemplate,
  useUpdateTemplate,
  useDeleteTemplate,
} from './use-templates';
export type {
  Template,
  TemplateCategory,
  TemplateQueryParams,
  CreateTemplatePayload,
  UpdateTemplatePayload,
} from './use-templates';

// ── Assets ───────────────────────────────────────────────────
export {
  useAssets,
  useAsset,
  useAssetMetrics,
  useAssetSources,
  useCreateAsset,
  useUpdateAsset,
  useDeleteAsset,
  useArchiveAsset,
  useRestoreAsset,
  useBulkUpdateAssets,
  useBulkArchiveAssets,
  useBulkImportAssets,
  useBulkDeleteAssets,
  useCloneAsset,
  useAssetControls,
  useAddAssetControl,
  useRemoveAssetControl,
  useAssetRisks,
  useAddAssetRisk,
  useRemoveAssetRisk,
  useAssetPolicies,
  useAddAssetPolicy,
  useRemoveAssetPolicy,
  useAssetRelationships,
  useAddAssetRelationship,
  useRemoveAssetRelationship,
  useAssetAuditLog,
} from './use-assets';

// ── Roles & Permissions ──────────────────────────────────────
export {
  usePermissionsCatalogue,
  useRolesDashboard,
  useRolesList,
  useRole,
  usePermissionMatrix,
  useRoleHierarchy,
  useRoleComparison,
  useRoleUsers,
  useRoleHistory,
  useSodRules,
  useSodViolations,
  useCreateRole,
  useUpdateRole,
  useDeleteRole,
  useCloneRole,
  usePublishRole,
  useArchiveRole,
  useRestoreRole,
  useAssignRoleToUser,
  useBulkAssignRole,
  useCreateSodRule,
  useUpdateSodRule,
  useDeleteSodRule,
  useResolveSodViolation,
  useRunSodScan,
} from './use-roles';
export type {
  PermissionDef,
  RoleSummary,
  RoleDashboardStats,
  SodRule,
  SodViolation,
  RoleHierarchyNode,
  RoleCompareResult,
  PermissionMatrix,
  RoleChangeLogEntry,
  RoleUser,
  RoleListQuery,
  CreateRolePayload,
  UpdateRolePayload,
  CreateSodRulePayload,
  RoleStatus,
  RoleType,
  SodSeverity,
} from './use-roles';
