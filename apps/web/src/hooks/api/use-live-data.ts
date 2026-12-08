// ============================================================
// Live Data Hooks — API-first with static fallback
// Replaces direct imports from @/data/live-data in page components
// ============================================================

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiWithFallback } from './use-api-with-fallback';
import { queryKeys } from './query-keys';
import { api } from '@/lib/api-client';
import {
  DASHBOARD_METRICS,
  CONTROLS,
  RISKS,
  FINDINGS,
  EVIDENCE,
  AUDITS,
  EXCEPTIONS,
  COMPLIANCE_FRAMEWORKS,
  VENDORS,
} from '@/data/live-data';

// ── Generic snake_case → camelCase converter ─────────────────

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

// ── Dashboard ────────────────────────────────────────────────

export function useLiveDashboard() {
  return useApiWithFallback({
    queryKey: queryKeys.dashboard.stats(),
    queryFn: async () => {
      const { data } = await api.get<any>('/dashboard/executive');
      return transformKeys(data.data ?? data) as any;
    },
    fallbackData: DASHBOARD_METRICS,
    staleTime: 30_000,
  });
}

// ── Controls ─────────────────────────────────────────────────

/**
 * UI-facing status used by the controls table/badges. Derived from the
 * DB enum + finding/health score signals so the data grid shows
 * actionable states (passing/failing/not_tested/disabled) instead of
 * lifecycle states (DRAFT/ACTIVE/RETIRED) that don't map to what the
 * user needs to see.
 */
function deriveUiControlStatus(c: any): 'passing' | 'failing' | 'not_tested' | 'disabled' {
  const dbStatus = (c.status ?? '').toUpperCase();
  if (dbStatus === 'RETIRED' || dbStatus === 'INACTIVE') return 'disabled';
  const findingsCount = c._count?.findings ?? c.findings ?? 0;
  const tested = c.last_tested_at ?? c.lastTestedAt ?? null;
  if (!tested) return 'not_tested';
  if (findingsCount > 0) return 'failing';
  const score = Number(c.health_score ?? c.healthScore ?? 0);
  if (score >= 70) return 'passing';
  if (score > 0) return 'failing';
  return 'not_tested';
}

function normalizeAutomation(raw: unknown): 'automated' | 'semi_automated' | 'manual' {
  const s = String(raw ?? '').toLowerCase();
  if (s === 'fully_automated' || s === 'automated') return 'automated';
  if (s === 'semi_automated') return 'semi_automated';
  return 'manual';
}

export function useLiveControls(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: queryKeys.controls.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>('/controls', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []).map((c: any) => {
        const base = transformKeys(c) as Record<string, unknown>;
        return {
          ...base,
          // Fields the UI grid reads directly — we keep both the raw
          // DB values (via transformKeys above) AND UI-shape overrides
          // below so legacy consumers and the redesigned grid both work.
          id: c.id,
          code: c.code,
          title: c.title,
          description: c.description ?? '',
          category: c.category ?? 'Uncategorized',
          framework: c.primary_framework ?? 'Multi-framework',
          status: deriveUiControlStatus(c),
          healthScore: Number(c.health_score ?? 0),
          automationLevel: normalizeAutomation(c.automation_level),
          owner: c.owner?.first_name
            ? `${c.owner.first_name} ${c.owner.last_name}`.trim()
            : 'Unassigned',
          ownerName: c.owner?.first_name
            ? `${c.owner.first_name} ${c.owner.last_name}`.trim()
            : 'Unassigned',
          lastTested: c.last_tested_at ?? null,
          lastTestedAt: c.last_tested_at ?? null,
          nextTestDate: c.next_test_due_at ?? null,
          // UI table cells reference `findings`/`evidence` as arrays
          // (the static fallback is `string[]` of linked IDs). For live
          // data we only have counts — expose BOTH `findings` (array
          // for static shape parity) and `findingsCount` (number) so
          // the drawer can still render "X findings" text.
          findings: [] as string[],
          findingsCount: c._count?.findings ?? 0,
          evidence: [] as string[],
          evidenceCount: c._count?.evidence_requests ?? 0,
          linkedFrameworks: c._count?.requirement_mappings ?? 0,
        };
      }) as any;
    },
    fallbackData: CONTROLS,
    staleTime: 30_000,
  });
}

// ── Risks ────────────────────────────────────────────────────

/**
 * DB RiskStatus ({OPEN, MITIGATED, ACCEPTED, TRANSFERRED, CLOSED}) →
 * UI status string the existing risks page expects ('active',
 * 'mitigated', 'accepted', 'closed', 'monitoring').
 *
 * TRANSFERRED collapses to 'closed' because once a risk is transferred
 * (insurance, third-party) the org no longer actively owns it — the
 * risk page groups it with CLOSED so it drops out of the active queue.
 * 'monitoring' is a legacy UI-only state with no DB equivalent.
 */
function mapRiskStatus(
  s: string,
): 'active' | 'mitigated' | 'accepted' | 'closed' | 'monitoring' {
  const up = (s ?? '').toUpperCase();
  if (up === 'MITIGATED') return 'mitigated';
  if (up === 'ACCEPTED') return 'accepted';
  if (up === 'TRANSFERRED' || up === 'CLOSED') return 'closed';
  return 'active';
}

/**
 * DB TreatmentStatus → UI treatment strategy badge value.
 * The DTO treatment strategy (MITIGATE/ACCEPT/TRANSFER/AVOID) is stored
 * as a free-form string on `treatment_plan`, but seeded rows contain
 * long prose rather than the enum word — so we derive the UI badge
 * from `treatment_status` instead, which is a proper enum on the DB.
 */
function deriveTreatment(
  treatmentPlan: string | null | undefined,
  treatmentStatus: string | null | undefined,
  riskStatus: string | null | undefined,
): 'mitigate' | 'accept' | 'transfer' | 'avoid' {
  // If treatment_plan is one of the DTO strategy enum values, prefer it
  const planUp = (treatmentPlan ?? '').trim().toUpperCase();
  if (['MITIGATE', 'ACCEPT', 'TRANSFER', 'AVOID'].includes(planUp)) {
    return planUp.toLowerCase() as 'mitigate' | 'accept' | 'transfer' | 'avoid';
  }
  const rsUp = (riskStatus ?? '').toUpperCase();
  if (rsUp === 'TRANSFERRED') return 'transfer';
  if (rsUp === 'ACCEPTED') return 'accept';
  const tsUp = (treatmentStatus ?? '').toUpperCase();
  if (tsUp === 'ACCEPTED') return 'accept';
  return 'mitigate';
}

export function useLiveRisks(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: queryKeys.risks.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>('/risks', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []).map((r: any) => {
        const base = transformKeys(r) as Record<string, unknown>;
        const ownerName = r.owner?.first_name
          ? `${r.owner.first_name} ${r.owner.last_name ?? ''}`.trim()
          : 'Unassigned';
        return {
          ...base,
          // Fields the UI risks table/drawer reads directly — keep the
          // static `RISKS` shape 1:1 so the existing page works unchanged.
          id: r.id,
          code: r.code,
          title: r.title,
          description: r.description ?? '',
          category: r.category ?? 'Uncategorized',
          likelihood: Number(r.residual_likelihood ?? r.inherent_likelihood ?? 1),
          impact: Number(r.residual_impact ?? r.inherent_impact ?? 1),
          residualScore: Number(r.residual_score ?? 0),
          inherentScore: Number(r.inherent_score ?? 0),
          status: mapRiskStatus(r.status),
          owner: ownerName,
          ownerName,
          treatment: deriveTreatment(
            r.treatment_plan,
            r.treatment_status,
            r.status,
          ),
          // UI renders `linkedFindings`/`linkedControls` as arrays (static
          // shape is `string[]`). Live data only has counts, so we emit
          // stub arrays of the right *length* so `.length` reads continue
          // to work for badges/summaries. The detail drawer should fetch
          // real linkage via the detail endpoint.
          linkedFindings: Array.from(
            { length: r._count?.findings ?? 0 },
            (_, i) => `finding-${i}`,
          ),
          linkedControls: Array.from(
            { length: r._count?.risk_control_links ?? 0 },
            (_, i) => `control-${i}`,
          ),
          linkedControlsCount: r._count?.risk_control_links ?? 0,
          linkedFindingsCount: r._count?.findings ?? 0,
          createdAt: r.created_at ?? null,
          reviewDate: r.updated_at ?? null,
        };
      }) as any;
    },
    fallbackData: RISKS,
    staleTime: 30_000,
  });
}

// ── Findings ─────────────────────────────────────────────────

/**
 * Map DB Finding severity/status enums to the lowercase values the page
 * badge configs expect, and supply defaults for columns that don't exist
 * in the findings table (source, affectedResource, owner, etc.).
 */
function normalizeFinding(raw: any): Record<string, unknown> {
  const base = transformKeys(raw) as Record<string, unknown>;
  const severity = String(base.severity ?? 'medium').toLowerCase();
  const status = String(base.status ?? 'open').toLowerCase().replace(/ /g, '_');

  // Owner — the DB stores `owner_user_id` (UUID). If the API joined the
  // user object we try to extract the name; otherwise fall back to
  // 'Unassigned'.
  let owner = 'Unassigned';
  if (typeof base.owner === 'string') {
    owner = base.owner;
  } else if (base.owner && typeof base.owner === 'object') {
    const o = base.owner as Record<string, unknown>;
    const first = o.firstName ?? o.first_name ?? '';
    const last = o.lastName ?? o.last_name ?? '';
    owner = [first, last].filter(Boolean).join(' ').trim() || 'Unassigned';
  } else if (typeof base.ownerUserId === 'string') {
    owner = `User ${String(base.ownerUserId).slice(0, 8)}`;
  }

  return {
    ...base,
    severity,
    status,
    // Fields the page grid reads but the DB table doesn't have:
    source: base.source ?? 'Internal Audit',
    affectedResource: base.affectedResource ?? base.controlId ?? 'N/A',
    resourceType: base.resourceType ?? 'General',
    owner,
    dueDate: base.dueDate ?? base.due_date ?? null,
    createdAt: base.createdAt ?? base.created_at ?? null,
    frameworkRefs: Array.isArray(base.frameworkRefs) ? base.frameworkRefs : [],
    remediation: base.remediation ?? base.rootCause ?? base.description ?? '',
  };
}

export function useLiveFindings(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: queryKeys.findings.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>('/findings', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []).map(normalizeFinding) as any;
    },
    fallbackData: FINDINGS,
    staleTime: 30_000,
  });
}

// ── Evidence ─────────────────────────────────────────────────

/**
 * Map the DB `SourceType` enum onto the UI's simpler type bucket. The UI
 * has its own taxonomy (document/screenshot/log/report/...) that was built
 * before the API existed — here we pick the closest match.
 */
function mapEvidenceType(raw: any): string {
  const source = String(raw.sourceType ?? raw.source_type ?? '').toUpperCase();
  if (source === 'AUTOMATED_SCAN' || source === 'API_INTEGRATION') {
    return 'automated_scan';
  }
  const mime = String(raw.mimeType ?? raw.mime_type ?? '').toLowerCase();
  if (mime.startsWith('image/')) return 'screenshot';
  if (mime === 'application/pdf') return 'document';
  if (mime.includes('spreadsheet') || mime.includes('excel')) return 'report';
  if (mime.includes('word') || mime.includes('text')) return 'document';
  return 'document';
}

/**
 * Collapse the DB `ReviewStatus` onto the 4-state UI badge. PENDING is
 * shown as `pending_review` so reviewers can spot it; EXPIRED is treated
 * as `rejected` since it can no longer satisfy the control.
 */
function mapEvidenceStatus(raw: any): string {
  const s = String(raw.reviewStatus ?? raw.review_status ?? '').toUpperCase();
  switch (s) {
    case 'APPROVED':
      return 'approved';
    case 'REJECTED':
      return 'rejected';
    case 'EXPIRED':
      return 'rejected';
    case 'PENDING':
      return 'pending_review';
    default:
      return 'collected';
  }
}

/**
 * Pretty-print a byte count for the `size` column. Keeps 1 decimal for KB/MB
 * so the UI matches the static-data shape exactly.
 */
function formatFileSize(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export function useLiveEvidence(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: queryKeys.evidence.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>('/evidence', { limit: 100, ...params });
      const items = data.data ?? data;
      if (!Array.isArray(items)) return [];

      return items.map((e: any) => {
        // Translate links → controlIds so the drawer's "linked controls" list
        // stays one line of code in the page component.
        const links: any[] = e.links ?? [];
        const controlIds = links
          .filter((l) => (l.entity_type ?? l.entityType) === 'CONTROL')
          .map((l) => l.entity_id ?? l.entityId);

        const uploaderFirst = e.uploaded_by?.first_name ?? e.uploadedBy?.firstName ?? '';
        const uploaderLast = e.uploaded_by?.last_name ?? e.uploadedBy?.lastName ?? '';
        const uploadedByName =
          [uploaderFirst, uploaderLast].filter(Boolean).join(' ').trim() ||
          'Secureline GRC';

        return {
          id: e.id,
          code: e.id, // no short-code column on EvidenceItem yet
          title: e.name,
          description: e.description ?? '',
          type: mapEvidenceType(e),
          status: mapEvidenceStatus(e),
          classification: String(e.classification ?? 'INTERNAL').toLowerCase(),
          controlIds,
          uploadedBy: uploadedByName,
          uploadedAt: e.created_at ?? e.createdAt ?? new Date().toISOString(),
          validUntil: e.valid_until ?? e.validUntil ?? null,
          source: String(e.source_type ?? e.sourceType ?? 'MANUAL_UPLOAD')
            .toLowerCase()
            .replace(/_/g, ':'),
          size: formatFileSize(Number(e.file_size ?? e.fileSize ?? 0)),
          // Pass-throughs for drawer / detail views that want the raw data
          _raw: e,
        };
      }) as any;
    },
    fallbackData: EVIDENCE,
    staleTime: 30_000,
  });
}

// ── Audits ───────────────────────────────────────────────────

/**
 * Normalise a raw API audit row. The DB schema uses `audit_type` (→ `auditType`
 * after transformKeys) and `lead_auditor_id` (UUID), but the page grid reads
 * `type`, `leadAuditor` (name string), `progress`, and `findingCount`.
 */
function normalizeAuditRow(raw: any): Record<string, unknown> {
  const base = transformKeys(raw) as Record<string, unknown>;
  const type = String(base.auditType ?? base.type ?? '').toLowerCase();
  const status = String(base.status ?? '').toLowerCase();

  // Lead auditor — the API may join an object or only expose the UUID.
  let leadAuditor: string | null = null;
  if (raw.lead_auditor && typeof raw.lead_auditor === 'object') {
    const la = raw.lead_auditor;
    leadAuditor = [la.first_name, la.last_name].filter(Boolean).join(' ').trim() || null;
  } else if (base.leadAuditor && typeof base.leadAuditor === 'object') {
    const la = base.leadAuditor as Record<string, unknown>;
    leadAuditor = String(la.fullName ?? la.firstName ?? '') || null;
  } else if (typeof base.leadAuditor === 'string') {
    leadAuditor = base.leadAuditor;
  }

  return {
    ...base,
    type,
    status,
    leadAuditor,
    progress: Number(base.progress ?? 0),
    findingCount: Number(base.findingCount ?? base.finding_count ?? 0),
    startDate: base.startDate ?? base.start_date ?? null,
    endDate: base.endDate ?? base.end_date ?? null,
  };
}

export function useLiveAudits(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: queryKeys.audits.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>('/audits', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []).map(normalizeAuditRow) as any;
    },
    fallbackData: AUDITS,
    staleTime: 30_000,
  });
}

// ── Exceptions ───────────────────────────────────────────────

/**
 * Normalise raw exception rows. The DB uses `exception_type` (→ `exceptionType`),
 * `requested_by_id`/`approved_by_id` (UUIDs), `valid_from`/`valid_until`, but
 * the page reads `type`, `owner`, `approvedBy`, `expiryDate`, and lowercase status.
 */
function normalizeException(raw: any): Record<string, unknown> {
  const base = transformKeys(raw) as Record<string, unknown>;
  const status = String(base.status ?? '').toLowerCase();
  const type = String(base.exceptionType ?? base.type ?? '').toLowerCase();

  return {
    ...base,
    status,
    type,
    expiryDate: base.validUntil ?? base.expiryDate ?? null,
  };
}

export function useLiveExceptions(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: ['exceptions', 'list', params ?? {}],
    queryFn: async () => {
      const { data } = await api.get<any>('/exceptions', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []).map(normalizeException) as any;
    },
    fallbackData: EXCEPTIONS,
    staleTime: 30_000,
  });
}

// ── Compliance Frameworks ────────────────────────────────────

export function useLiveFrameworks(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: ['frameworks', 'list', params ?? {}],
    queryFn: async () => {
      const { data } = await api.get<any>('/frameworks/my', { limit: 100 });
      const raw = data.data ?? data;
      const items: any[] = Array.isArray(raw) ? raw : raw.data ?? raw.items ?? [];
      return items.map((fw: any) => ({
        id: fw.id,
        name: fw.name,
        shortName: fw.shortName ?? fw.short_name ?? fw.name,
        category: fw.category,
        description: fw.description,
        isCustom: fw.isCustom ?? fw.is_custom ?? false,
        totalControls: fw.totalRequirements ?? fw.total_requirements ?? 0,
        passingControls: Math.round(((fw.compliancePct ?? fw.compliance_pct ?? 0) / 100) * (fw.totalRequirements ?? 0)),
        score: fw.compliancePct ?? fw.compliance_pct ?? 0,
      })) as any;
    },
    fallbackData: COMPLIANCE_FRAMEWORKS,
    staleTime: 60_000,
  });
}

// ── Vendors ──────────────────────────────────────────────────

export function useLiveVendors(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: queryKeys.vendors.list(params ?? {}),
    queryFn: async () => {
      const { data } = await api.get<any>('/vendors', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []).map((v: any) => transformKeys(v)) as any;
    },
    fallbackData: VENDORS,
    staleTime: 60_000,
  });
}

// ── Administration ───────────────────────────────────────────
//
// The admin hooks all share one design constraint: the backend's
// read paths are live but the write paths are still parked at 501
// pending the Keycloak/SCIM unpark. Fallback arrays are empty so
// a logged-in user hitting an offline API sees a clean "no data"
// state instead of seeded mock rows bleeding into prod UI.

/**
 * Users list for Administration → Users. Joins UserTenant → Role
 * so the grid can render {fullName, email, role, isActive, ...}
 * without a second round-trip. Backend contract:
 *
 *   GET /v1/users?limit=100&search=&role=
 *   → { data: User[], meta: PaginationMeta }
 *
 * Each row is already in camelCase from users.service.serializeUser,
 * so no transformKeys() pass is needed — we just forward the array.
 */
export function useLiveUsers(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: ['admin', 'users', 'list', params ?? {}],
    queryFn: async () => {
      const { data } = await api.get<any>('/users', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []) as any[];
    },
    fallbackData: [] as any[],
    staleTime: 30_000,
  });
}

/**
 * Tenants list for Administration → Tenants. Uses the tenants
 * controller (already live) rather than the admin users service,
 * so it returns every tenant the caller can see. The UI decorates
 * each row with userCount/controlCount counts that the API emits
 * via the `_count` Prisma include.
 */
export function useLiveAdminTenants(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: ['admin', 'tenants', 'list', params ?? {}],
    queryFn: async () => {
      const { data } = await api.get<any>('/tenants', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []).map((t: any) => {
        const base = transformKeys(t) as Record<string, unknown>;
        return {
          ...base,
          id: t.id,
          name: t.name,
          slug: t.slug,
          plan: t.plan ?? 'starter',
          isActive: t.is_active ?? t.isActive ?? true,
          userCount: t._count?.user_tenants ?? t.userCount ?? 0,
          controlCount: t._count?.controls ?? t.controlCount ?? 0,
          // The settings blob may live on tenant.settings as JSON — we
          // normalize it so the UI can read booleans directly.
          settings: {
            mfaRequired: t.settings?.mfaRequired ?? t.settings?.mfa_required ?? false,
            ssoEnabled: t.settings?.ssoEnabled ?? t.settings?.sso_enabled ?? false,
            ssoProvider: t.settings?.ssoProvider ?? t.settings?.sso_provider ?? null,
            ...(t.settings ?? {}),
          },
          createdAt: t.created_at ?? t.createdAt ?? null,
        };
      });
    },
    fallbackData: [] as any[],
    staleTime: 60_000,
  });
}

/**
 * Roles list for Administration → Roles & Permissions. Returns
 * system roles (SUPER_ADMIN / GRC_ADMIN / ...) plus any tenant-
 * custom roles, with per-tenant user count so the UI can show
 * seat badges. Already camelCase from roles.service.ts.
 */
export function useLiveRoles(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: ['admin', 'roles', 'list', params ?? {}],
    queryFn: async () => {
      const { data } = await api.get<any>('/roles', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []) as any[];
    },
    fallbackData: [] as any[],
    staleTime: 60_000,
  });
}

// ── Policies ────────────────────────────────────────────────

export function useLivePolicies(params?: Record<string, unknown>) {
  return useApiWithFallback({
    queryKey: ['policies', 'list', params ?? {}],
    queryFn: async () => {
      const { data } = await api.get<any>('/policies', { limit: 100, ...params });
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []).map((p: any) => transformKeys(p)) as any[];
    },
    fallbackData: [] as any[],
    staleTime: 30_000,
  });
}

/**
 * Current caller's tenant — used by the Settings page so it can
 * populate the form without knowing the tenant UUID upfront.
 * Falls back to `null` on error so the page can show "offline
 * preview" instead of crashing.
 */
export function useCurrentTenant() {
  return useApiWithFallback({
    queryKey: ['tenant', 'current'],
    queryFn: async () => {
      const { data } = await api.get<any>('/tenants/current');
      return (data.data ?? data) as Record<string, any>;
    },
    fallbackData: null as Record<string, any> | null,
    staleTime: 30_000,
  });
}

// ── Mutations ────────────────────────────────────────────────
//
// Keep all write paths co-located with the read hooks so pages
// can `import { useInviteUser, useCreateTenant }` next to their
// read hook without hunting for a second file. Each mutation
// invalidates the corresponding list key so the grid re-renders
// automatically after success — no manual refetch in the page.

export function useUpdateTenant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Record<string, unknown> }) => {
      const { data } = await api.patch<any>(`/tenants/${id}`, patch);
      return (data?.data ?? data) as Record<string, any>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tenant', 'current'] });
      qc.invalidateQueries({ queryKey: ['admin', 'tenants', 'list'] });
    },
  });
}

export function useCreateTenant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { data } = await api.post<any>('/tenants', payload);
      return (data?.data ?? data) as Record<string, any>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'tenants', 'list'] });
    },
  });
}

export function useInviteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      email: string;
      role?: string;
      tenantId?: string;
    }) => {
      const { data } = await api.post<any>('/users/invite', payload);
      return (data?.data ?? data) as Record<string, any>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'users', 'list'] });
    },
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Record<string, unknown> }) => {
      const { data } = await api.patch<any>(`/users/${id}`, patch);
      return (data?.data ?? data) as Record<string, any>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'users', 'list'] });
    },
  });
}

export function useDeactivateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/users/${id}`);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'users', 'list'] });
    },
  });
}

// ── API Keys ─────────────────────────────────────────────────

export interface ApiKeyMeta {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

const FALLBACK_API_KEYS: ApiKeyMeta[] = [
  { id: 'key-demo-1', name: 'CI/CD Pipeline Key', prefix: 'grc_a1b2c3d4', scopes: ['controls:read', 'evidence:write'], createdAt: '2025-10-01T00:00:00Z', lastUsedAt: '2026-03-13T00:00:00Z' },
  { id: 'key-demo-2', name: 'Monitoring Integration', prefix: 'grc_e5f6g7h8', scopes: ['findings:read', 'risks:read'], createdAt: '2025-08-15T00:00:00Z', lastUsedAt: '2026-03-14T00:00:00Z' },
];

export function useApiKeys() {
  return useApiWithFallback({
    queryKey: ['api-keys', 'list'],
    queryFn: async () => {
      const { data } = await api.get<any>('/api-keys');
      const items = data.data ?? data;
      return (Array.isArray(items) ? items : []) as ApiKeyMeta[];
    },
    fallbackData: FALLBACK_API_KEYS,
    staleTime: 30_000,
  });
}

export function useCreateApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { name: string; scopes: string[] }) => {
      const { data } = await api.post<any>('/api-keys', payload);
      return (data?.data ?? data) as { id: string; name: string; prefix: string; scopes: string[]; createdAt: string; key: string };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['api-keys', 'list'] });
    },
  });
}

export function useRevokeApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/api-keys/${id}`);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['api-keys', 'list'] });
    },
  });
}

// ── Sidebar badge counts (API-sourced) ───────────────────────

export interface SidebarBadges {
  openFindings: number;
  pendingEvidence: number;
  expiringExceptions: number;
  activeAudits: number;
}

const FALLBACK_BADGES: SidebarBadges = { openFindings: 0, pendingEvidence: 0, expiringExceptions: 0, activeAudits: 0 };

export function useSidebarBadges() {
  return useApiWithFallback({
    queryKey: ['sidebar', 'badges'],
    queryFn: async () => {
      const [findingsRes, evidenceRes, exceptionsRes, auditsRes] = await Promise.all([
        api.get<any>('/findings', { limit: 100, status: 'open,in_progress' }),
        api.get<any>('/evidence', { limit: 100, status: 'collected,pending' }),
        api.get<any>('/exceptions', { limit: 100, status: 'approved' }),
        api.get<any>('/audits', { limit: 100, status: 'fieldwork,planning' }),
      ]);
      const findings = findingsRes.data?.data ?? findingsRes.data ?? [];
      const evidence = evidenceRes.data?.data ?? evidenceRes.data ?? [];
      const exceptions = exceptionsRes.data?.data ?? exceptionsRes.data ?? [];
      const audits = auditsRes.data?.data ?? auditsRes.data ?? [];

      const now = Date.now();
      const thirtyDays = 30 * 24 * 60 * 60 * 1000;
      const expiringExceptions = (Array.isArray(exceptions) ? exceptions : []).filter((e: any) => {
        const exp = new Date(e.valid_until ?? e.validUntil ?? 0).getTime();
        return exp > now && exp - now <= thirtyDays;
      }).length;

      return {
        openFindings: Array.isArray(findings) ? findings.length : 0,
        pendingEvidence: Array.isArray(evidence) ? evidence.length : 0,
        expiringExceptions,
        activeAudits: Array.isArray(audits) ? audits.length : 0,
      } as SidebarBadges;
    },
    fallbackData: FALLBACK_BADGES,
    staleTime: 60_000,
  });
}
