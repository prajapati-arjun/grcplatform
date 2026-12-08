/**
 * Catalogue of in-product events that an admin can wire a workflow to.
 *
 * The list is intentionally small + curated. Workflow records carry a
 * free-form `trigger` string column so we don't have to migrate the DB
 * every time we add an event, but the controller validates submitted
 * triggers against this catalogue so a typo doesn't produce a workflow
 * that will never fire.
 *
 * Stay in sync with the producers — every event listed here MUST have
 * at least one emitter in the application code (controls, findings,
 * evidence, audits, integrations) or the trigger is dead weight.
 */

export interface WorkflowTrigger {
  /** Stable machine key stored in `workflows.trigger`. */
  readonly key: string;
  /** Human label for the workflow builder UI. */
  readonly label: string;
  /** One-line description shown under the label. */
  readonly description: string;
  /** Logical category — used to group triggers in the UI picker. */
  readonly category:
    | 'manual'
    | 'controls'
    | 'findings'
    | 'evidence'
    | 'audits'
    | 'risks'
    | 'integrations';
  /** Sample event payload the workflow steps can reference. */
  readonly samplePayload: Record<string, unknown>;
}

export const WORKFLOW_TRIGGERS: readonly WorkflowTrigger[] = [
  // ── Manual ────────────────────────────────────────────────
  {
    key: 'manual',
    label: 'Manual run',
    description: 'Started on demand from the workflow detail page.',
    category: 'manual',
    samplePayload: { startedBy: '<userId>' },
  },

  // ── Controls ──────────────────────────────────────────────
  {
    key: 'control.test_failed',
    label: 'Control test failed',
    description: 'Fires when a control test transitions to FAIL.',
    category: 'controls',
    samplePayload: {
      controlId: '<uuid>',
      testId: '<uuid>',
      severity: 'HIGH',
    },
  },
  {
    key: 'control.due_for_test',
    label: 'Control due for test',
    description:
      'Fires when a scheduled control test enters the upcoming-window.',
    category: 'controls',
    samplePayload: { controlId: '<uuid>', dueDate: '<iso>' },
  },

  // ── Findings ──────────────────────────────────────────────
  {
    key: 'finding.created',
    label: 'New finding',
    description: 'Fires when any finding is created (manual or via connector).',
    category: 'findings',
    samplePayload: {
      findingId: '<uuid>',
      severity: 'HIGH',
      source: 'manual',
    },
  },
  {
    key: 'finding.severity_high_or_critical',
    label: 'High/critical finding',
    description:
      'Filtered version of `finding.created` — only HIGH or CRITICAL.',
    category: 'findings',
    samplePayload: { findingId: '<uuid>', severity: 'CRITICAL' },
  },
  {
    key: 'finding.overdue',
    label: 'Finding overdue',
    description: 'Fires when a finding remediation passes its due date.',
    category: 'findings',
    samplePayload: { findingId: '<uuid>', daysOverdue: 7 },
  },
  {
    key: 'finding.retest_requested',
    label: 'Finding retest requested',
    description:
      'Fires when an auditor opens a retest record for a finding (post-remediation verification).',
    category: 'findings',
    samplePayload: {
      findingId: '<uuid>',
      auditId: '<uuid>',
      retestId: '<uuid>',
    },
  },

  // ── Evidence ──────────────────────────────────────────────
  {
    key: 'evidence.uploaded',
    label: 'Evidence uploaded',
    description: 'Fires when a new evidence item lands in the library.',
    category: 'evidence',
    samplePayload: { evidenceId: '<uuid>', uploadedBy: '<userId>' },
  },
  {
    key: 'evidence.expiring_soon',
    label: 'Evidence expiring',
    description:
      'Fires when evidence is within its freshness window (default: 30 days).',
    category: 'evidence',
    samplePayload: { evidenceId: '<uuid>', daysUntilExpiry: 14 },
  },

  // ── Audits ────────────────────────────────────────────────
  {
    key: 'audit.opened',
    label: 'Audit opened',
    description: 'Fires when a new audit transitions to PLANNING.',
    category: 'audits',
    samplePayload: { auditId: '<uuid>' },
  },
  {
    key: 'audit_request.assigned',
    label: 'Audit request assigned',
    description: 'Fires when an audit request is routed to an owner.',
    category: 'audits',
    samplePayload: {
      requestId: '<uuid>',
      auditId: '<uuid>',
      assigneeId: '<userId>',
    },
  },

  // ── Risks ─────────────────────────────────────────────────
  {
    key: 'risk.threshold_breached',
    label: 'Risk threshold breached',
    description: 'Fires when residual risk exceeds the tenant tolerance level.',
    category: 'risks',
    samplePayload: { riskId: '<uuid>', residualScore: 17 },
  },

  // ── Integrations ─────────────────────────────────────────
  {
    key: 'integration.sync_failed',
    label: 'Integration sync failed',
    description: 'Fires when a connector sync run completes with FAIL.',
    category: 'integrations',
    samplePayload: {
      integrationId: '<uuid>',
      provider: 'AWS',
      error: '<string>',
    },
  },
] as const;

const TRIGGER_KEYS = new Set(WORKFLOW_TRIGGERS.map((t) => t.key));

export function isValidTrigger(key: string): boolean {
  return TRIGGER_KEYS.has(key);
}
