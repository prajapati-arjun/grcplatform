// ============================================================
// Query Key Factory — Centralized cache key management
// ============================================================

export const queryKeys = {
  // ── Controls ────────────────────────────────────────────────
  controls: {
    all: ['controls'] as const,
    lists: () => [...queryKeys.controls.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.controls.lists(), params] as const,
    details: () => [...queryKeys.controls.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.controls.details(), id] as const,
    tests: (controlId: string) =>
      [...queryKeys.controls.detail(controlId), 'tests'] as const,
  },

  // ── Risks ──────────────────────────────────────────────────
  risks: {
    all: ['risks'] as const,
    lists: () => [...queryKeys.risks.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.risks.lists(), params] as const,
    details: () => [...queryKeys.risks.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.risks.details(), id] as const,
    heatmap: () => [...queryKeys.risks.all, 'heatmap'] as const,
    metrics: () => [...queryKeys.risks.all, 'metrics'] as const,
  },

  // ── Findings ───────────────────────────────────────────────
  findings: {
    all: ['findings'] as const,
    lists: () => [...queryKeys.findings.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.findings.lists(), params] as const,
    details: () => [...queryKeys.findings.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.findings.details(), id] as const,
  },

  // ── Evidence ───────────────────────────────────────────────
  evidence: {
    all: ['evidence'] as const,
    lists: () => [...queryKeys.evidence.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.evidence.lists(), params] as const,
    details: () => [...queryKeys.evidence.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.evidence.details(), id] as const,
  },

  // ── Audits ─────────────────────────────────────────────────
  audits: {
    all: ['audits'] as const,
    lists: () => [...queryKeys.audits.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.audits.lists(), params] as const,
    details: () => [...queryKeys.audits.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.audits.details(), id] as const,
    findings: (auditId: string) =>
      [...queryKeys.audits.detail(auditId), 'findings'] as const,
    samples: (auditId: string) =>
      [...queryKeys.audits.detail(auditId), 'samples'] as const,
  },

  // ── Compliance ─────────────────────────────────────────────
  compliance: {
    all: ['compliance'] as const,
    posture: () => [...queryKeys.compliance.all, 'posture'] as const,
    framework: (frameworkId: string) =>
      [...queryKeys.compliance.all, 'framework', frameworkId] as const,
    gap: (frameworkId?: string) =>
      [...queryKeys.compliance.all, 'gap', frameworkId ?? 'all'] as const,
    trend: (frameworkId: string, months?: number) =>
      [...queryKeys.compliance.all, 'trend', frameworkId, months ?? 12] as const,
  },

  // ── Vendors ────────────────────────────────────────────────
  vendors: {
    all: ['vendors'] as const,
    lists: () => [...queryKeys.vendors.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.vendors.lists(), params] as const,
    details: () => [...queryKeys.vendors.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.vendors.details(), id] as const,
    questionnaires: (vendorId: string) =>
      [...queryKeys.vendors.detail(vendorId), 'questionnaires'] as const,
    contracts: (vendorId: string) =>
      [...queryKeys.vendors.detail(vendorId), 'contracts'] as const,
    scorecard: (vendorId: string) =>
      [...queryKeys.vendors.detail(vendorId), 'scorecard'] as const,
    contacts: (vendorId: string) =>
      [...queryKeys.vendors.detail(vendorId), 'contacts'] as const,
    certificates: (vendorId: string) =>
      [...queryKeys.vendors.detail(vendorId), 'certificates'] as const,
    risk: (vendorId: string) =>
      [...queryKeys.vendors.detail(vendorId), 'risk'] as const,
    riskHistory: (vendorId: string) =>
      [...queryKeys.vendors.detail(vendorId), 'risk-history'] as const,
    compliance: (vendorId: string) =>
      [...queryKeys.vendors.detail(vendorId), 'compliance'] as const,
    timeline: (vendorId: string) =>
      [...queryKeys.vendors.detail(vendorId), 'timeline'] as const,
    dashboard: () => [...queryKeys.vendors.all, 'dashboard'] as const,
  },

  // ── Dashboard ──────────────────────────────────────────────
  dashboard: {
    all: ['dashboard'] as const,
    stats: () => [...queryKeys.dashboard.all, 'stats'] as const,
    activity: () => [...queryKeys.dashboard.all, 'activity'] as const,
  },

  // ── Reports ────────────────────────────────────────────────
  reports: {
    all: ['reports'] as const,
    lists: () => [...queryKeys.reports.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.reports.lists(), params] as const,
    details: () => [...queryKeys.reports.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.reports.details(), id] as const,
  },

  // ── Analytics ──────────────────────────────────────────────
  analytics: {
    all: ['analytics'] as const,
    snapshot: () => [...queryKeys.analytics.all, 'snapshot'] as const,
  },

  // ── Search ─────────────────────────────────────────────────
  search: {
    all: ['search'] as const,
    global: (query: string) => [...queryKeys.search.all, query] as const,
  },

  // ── Notifications ──────────────────────────────────────────
  notifications: {
    all: ['notifications'] as const,
    lists: () => [...queryKeys.notifications.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.notifications.lists(), params] as const,
    unreadCount: () =>
      [...queryKeys.notifications.all, 'unread-count'] as const,
    eventCatalogue: () =>
      [...queryKeys.notifications.all, 'event-catalogue'] as const,
    preferences: () =>
      [...queryKeys.notifications.all, 'preferences'] as const,
  },

  // ── Workflows ──────────────────────────────────────────────
  workflows: {
    all: ['workflows'] as const,
    lists: () => [...queryKeys.workflows.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.workflows.lists(), params] as const,
    details: () => [...queryKeys.workflows.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.workflows.details(), id] as const,
    triggers: () => [...queryKeys.workflows.all, 'triggers'] as const,
  },

  // ── Templates ──────────────────────────────────────────────
  templates: {
    all: ['templates'] as const,
    lists: () => [...queryKeys.templates.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.templates.lists(), params] as const,
    details: () => [...queryKeys.templates.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.templates.details(), id] as const,
    categories: () => [...queryKeys.templates.all, 'categories'] as const,
  },

  // ── Policies ───────────────────────────────────────────────
  policies: {
    all: ['policies'] as const,
    lists: () => [...queryKeys.policies.all, 'list'] as const,
    list: (params: object) =>
      [...queryKeys.policies.lists(), params] as const,
    details: () => [...queryKeys.policies.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.policies.details(), id] as const,
  },

  // ── Roles & Permissions ────────────────────────────────────
  roles: {
    all: ['roles'] as const,
    lists: () => [...queryKeys.roles.all, 'list'] as const,
    list: (params?: object) => [...queryKeys.roles.lists(), params ?? {}] as const,
    details: () => [...queryKeys.roles.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.roles.details(), id] as const,
    permissions: () => [...queryKeys.roles.all, 'permissions'] as const,
    dashboard: () => [...queryKeys.roles.all, 'dashboard'] as const,
    matrix: () => [...queryKeys.roles.all, 'matrix'] as const,
    hierarchy: () => [...queryKeys.roles.all, 'hierarchy'] as const,
    compare: (a: string, b: string) => [...queryKeys.roles.all, 'compare', a, b] as const,
    users: (roleId: string) => [...queryKeys.roles.detail(roleId), 'users'] as const,
    history: (roleId: string) => [...queryKeys.roles.detail(roleId), 'history'] as const,
    sod: () => [...queryKeys.roles.all, 'sod'] as const,
    sodViolations: () => [...queryKeys.roles.all, 'sod-violations'] as const,
  },

  // ── Assets ─────────────────────────────────────────────────
  assets: {
    all: ['assets'] as const,
    lists: () => [...queryKeys.assets.all, 'list'] as const,
    list: (params: object) => [...queryKeys.assets.lists(), params] as const,
    details: () => [...queryKeys.assets.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.assets.details(), id] as const,
    metrics: () => [...queryKeys.assets.all, 'metrics'] as const,
    sources: () => [...queryKeys.assets.all, 'sources'] as const,
    controls: (assetId: string) => [...queryKeys.assets.detail(assetId), 'controls'] as const,
    risks: (assetId: string) => [...queryKeys.assets.detail(assetId), 'risks'] as const,
    policies: (assetId: string) => [...queryKeys.assets.detail(assetId), 'policies'] as const,
    relationships: (assetId: string) => [...queryKeys.assets.detail(assetId), 'relationships'] as const,
    auditLog: (assetId: string, params?: object) => [...queryKeys.assets.detail(assetId), 'audit-log', params ?? {}] as const,
  },

  // ── Exceptions ─────────────────────────────────────────────
  exceptions: {
    all: ['exceptions'] as const,
    lists: () => [...queryKeys.exceptions.all, 'list'] as const,
    list: (params: object) => [...queryKeys.exceptions.lists(), params] as const,
    details: () => [...queryKeys.exceptions.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.exceptions.details(), id] as const,
    metrics: () => [...queryKeys.exceptions.all, 'metrics'] as const,
  },

  // ── Control Testing ────────────────────────────────────────
  controlTesting: {
    all: ['control-testing'] as const,
    metrics: () => [...queryKeys.controlTesting.all, 'metrics'] as const,
    plans: () => [...queryKeys.controlTesting.all, 'plans'] as const,
    planList: (params: object) => [...queryKeys.controlTesting.plans(), params] as const,
    planDetail: (id: string) => [...queryKeys.controlTesting.all, 'plans', 'detail', id] as const,
    planExecutions: (planId: string, params?: object) =>
      [...queryKeys.controlTesting.planDetail(planId), 'executions', params ?? {}] as const,
    executions: () => [...queryKeys.controlTesting.all, 'executions'] as const,
    executionList: (params: object) => [...queryKeys.controlTesting.executions(), params] as const,
    executionDetail: (id: string) => [...queryKeys.controlTesting.all, 'executions', 'detail', id] as const,
    executionEvidence: (execId: string) => [...queryKeys.controlTesting.executionDetail(execId), 'evidence'] as const,
    executionFindings: (execId: string) => [...queryKeys.controlTesting.executionDetail(execId), 'findings'] as const,
    executionReviewLog: (execId: string) => [...queryKeys.controlTesting.executionDetail(execId), 'review-log'] as const,
  },

  // ── Frameworks ─────────────────────────────────────────────
  frameworks: {
    all: ['frameworks'] as const,
    lists: () => [...queryKeys.frameworks.all, 'list'] as const,
    my: (status?: string) =>
      status
        ? ([...queryKeys.frameworks.all, 'my', status] as const)
        : ([...queryKeys.frameworks.all, 'my'] as const),
    library: (page?: number) => [...queryKeys.frameworks.all, 'library', page ?? 1] as const,
    detail: (id: string) => [...queryKeys.frameworks.all, 'detail', id] as const,
    requirementsGrouped: (id: string, search?: string, scope?: string) =>
      [...queryKeys.frameworks.all, 'requirements-grouped', id, search ?? '', scope ?? ''] as const,
    requirements: (id: string) => [...queryKeys.frameworks.all, 'requirements', id] as const,
    audits: (id: string) => [...queryKeys.frameworks.all, 'audits', id] as const,
  },

  // ── IAM ────────────────────────────────────────────────────
  iam: {
    all: ['iam'] as const,
    dashboard: () => [...queryKeys.iam.all, 'dashboard'] as const,
    users: (params?: object) => [...queryKeys.iam.all, 'users', params ?? {}] as const,
    userProfile: (id: string) => [...queryKeys.iam.all, 'users', id, 'profile'] as const,
    sessions: (id: string) => [...queryKeys.iam.all, 'users', id, 'sessions'] as const,
    loginHistory: (id: string) => [...queryKeys.iam.all, 'users', id, 'login-history'] as const,
    departments: () => [...queryKeys.iam.all, 'departments'] as const,
    passwordPolicy: () => [...queryKeys.iam.all, 'password-policy'] as const,
    approvals: (params?: object) => [...queryKeys.iam.all, 'approvals', params ?? {}] as const,
    accessReviews: (params?: object) => [...queryKeys.iam.all, 'access-reviews', params ?? {}] as const,
    accessReviewItems: (id: string) => [...queryKeys.iam.all, 'access-reviews', id, 'items'] as const,
    delegations: (params?: object) => [...queryKeys.iam.all, 'delegations', params ?? {}] as const,
  },
} as const;
