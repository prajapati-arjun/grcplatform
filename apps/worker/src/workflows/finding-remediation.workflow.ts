// ============================================================
// Secureline GRC — Finding Remediation Workflow
//
// Drives a finding through its full remediation lifecycle:
//   1. Assign finding to owner
//   2. Wait for remediation plan submission
//   3. Track milestones / CAPA actions
//   4. Escalate if overdue
//   5. Request retest evidence upload
//   6. Close or reopen based on retest result
// ============================================================

import {
  proxyActivities,
  sleep,
  defineSignal,
  defineQuery,
  setHandler,
  condition,
  log,
} from '@temporalio/workflow';
import type { NotificationActivities } from '../activities/notification.activities';
import type { AuditActivities } from '../activities/audit.activities';

// ============================================================
// ACTIVITY PROXIES
// ============================================================

const { sendInAppNotification, sendEmailNotification, sendEscalation } =
  proxyActivities<NotificationActivities>({
    startToCloseTimeout: '30 seconds',
    retry: {
      maximumAttempts: 5,
      initialInterval: '5 seconds',
      backoffCoefficient: 2,
      maximumInterval: '2 minutes',
    },
  });

const { getFindingStatus, assignFinding, escalateFinding, updateFindingStatus } =
  proxyActivities<AuditActivities>({
    startToCloseTimeout: '30 seconds',
    retry: {
      maximumAttempts: 3,
      initialInterval: '3 seconds',
      backoffCoefficient: 2,
    },
  });

// ============================================================
// SIGNALS & QUERIES
// ============================================================

/** Signal: owner has submitted a remediation plan */
export const remediationPlanSubmittedSignal = defineSignal<
  [{ plan: string; targetDate: string; milestones: string[] }]
>('remediationPlanSubmitted');

/** Signal: a milestone has been completed */
export const milestoneCompletedSignal = defineSignal<
  [{ milestoneIndex: number; notes?: string }]
>('milestoneCompleted');

/** Signal: retest evidence has been uploaded */
export const retestEvidenceUploadedSignal = defineSignal<
  [{ evidenceId: string; retestNotes: string }]
>('retestEvidenceUploaded');

/** Signal: retest has been reviewed (pass/fail) */
export const retestReviewedSignal = defineSignal<
  [{ passed: boolean; reviewNotes: string; reviewerId: string }]
>('retestReviewed');

/** Signal: finding is accepted as risk (instead of remediated) */
export const findingAcceptedSignal = defineSignal<
  [{ rationale: string; acceptedById: string }]
>('findingAccepted');

/** Query: current workflow state */
export const findingWorkflowStateQuery = defineQuery<FindingWorkflowState>(
  'findingWorkflowState',
);

// ============================================================
// TYPES
// ============================================================

export type FindingSeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';

export interface FindingRemediationWorkflowInput {
  findingId: string;
  tenantId: string;
  title: string;
  severity: FindingSeverityLevel;
  ownerId: string;
  ownerEmail: string;
  /** Escalation contact — typically the GRC team lead */
  escalationContactId: string;
  escalationContactEmail: string;
  /** ISO-8601 due date */
  dueDate: string;
}

type FindingPhase =
  | 'ASSIGNED'
  | 'AWAITING_PLAN'
  | 'IN_REMEDIATION'
  | 'AWAITING_RETEST'
  | 'RETEST_UNDER_REVIEW'
  | 'CLOSED'
  | 'REOPENED'
  | 'ACCEPTED';

interface FindingWorkflowState {
  phase: FindingPhase;
  completedMilestones: number[];
  totalMilestones: number;
  remediationPlan?: string;
  retestEvidenceId?: string;
  accepted?: boolean;
}

// ============================================================
// HELPERS
// ============================================================

/**
 * Days allowed to submit a remediation plan, by severity.
 */
function planSubmissionDeadlineDays(severity: FindingSeverityLevel): number {
  switch (severity) {
    case 'CRITICAL':      return 1;
    case 'HIGH':          return 3;
    case 'MEDIUM':        return 7;
    case 'LOW':           return 14;
    default:              return 30;
  }
}

// ============================================================
// WORKFLOW
// ============================================================

export async function findingRemediationWorkflow(
  input: FindingRemediationWorkflowInput,
): Promise<{ phase: FindingPhase }> {
  let remediationPlan: { plan: string; targetDate: string; milestones: string[] } | null = null;
  let completedMilestones: number[] = [];
  let retestEvidence: { evidenceId: string; retestNotes: string } | null = null;
  let retestReview: { passed: boolean; reviewNotes: string; reviewerId: string } | null = null;
  let accepted: { rationale: string; acceptedById: string } | null = null;

  const state: FindingWorkflowState = {
    phase: 'ASSIGNED',
    completedMilestones: [],
    totalMilestones: 0,
  };

  // ── Signal handlers ───────────────────────────────────────

  setHandler(remediationPlanSubmittedSignal, (payload) => {
    remediationPlan = payload;
    state.remediationPlan = payload.plan;
    state.totalMilestones = payload.milestones.length;
    state.phase = 'IN_REMEDIATION';
    log.info('Remediation plan received', {
      findingId: input.findingId,
      milestones: payload.milestones.length,
      targetDate: payload.targetDate,
    });
  });

  setHandler(milestoneCompletedSignal, ({ milestoneIndex }) => {
    if (!completedMilestones.includes(milestoneIndex)) {
      completedMilestones.push(milestoneIndex);
      state.completedMilestones = [...completedMilestones];
    }
    log.info('Milestone completed', {
      findingId: input.findingId,
      milestoneIndex,
      totalCompleted: completedMilestones.length,
    });
  });

  setHandler(retestEvidenceUploadedSignal, (ev) => {
    retestEvidence = ev;
    state.retestEvidenceId = ev.evidenceId;
    state.phase = 'RETEST_UNDER_REVIEW';
    log.info('Retest evidence uploaded', { findingId: input.findingId, evidenceId: ev.evidenceId });
  });

  setHandler(retestReviewedSignal, (review) => {
    retestReview = review;
    state.phase = review.passed ? 'CLOSED' : 'REOPENED';
    log.info('Retest reviewed', {
      findingId: input.findingId,
      passed: review.passed,
    });
  });

  setHandler(findingAcceptedSignal, (acc) => {
    accepted = acc;
    state.phase = 'ACCEPTED';
    state.accepted = true;
    log.info('Finding accepted as risk', {
      findingId: input.findingId,
      acceptedById: acc.acceptedById,
    });
  });

  setHandler(findingWorkflowStateQuery, () => ({ ...state }));

  // ── Step 1: Assign finding ────────────────────────────────

  log.info('Finding remediation workflow started', {
    findingId: input.findingId,
    severity: input.severity,
  });

  await assignFinding(input.findingId, input.ownerId);
  await updateFindingStatus(input.findingId, 'IN_REMEDIATION');

  await sendInAppNotification(
    input.ownerId,
    'FINDING_ASSIGNED',
    'Finding Assigned',
    `Finding "${input.title}" (${input.severity}) has been assigned to you. Due: ${input.dueDate}`,
    'finding',
    input.findingId,
  );

  await sendEmailNotification(
    input.ownerEmail,
    `[GRC] Finding Assigned: ${input.title} [${input.severity}]`,
    buildFindingAssignmentEmail(input),
  );

  state.phase = 'AWAITING_PLAN';

  // ── Step 2: Wait for remediation plan ────────────────────

  const planDeadlineDays = planSubmissionDeadlineDays(input.severity);
  const planDeadlineMs = planDeadlineDays * 24 * 60 * 60 * 1000;

  const planSubmitted = await condition(
    () => remediationPlan !== null || accepted !== null,
    planDeadlineMs,
  );

  if (accepted !== null) {
    await updateFindingStatus(input.findingId, 'ACCEPTED');
    return { phase: 'ACCEPTED' };
  }

  if (!planSubmitted || remediationPlan === null) {
    // No remediation plan submitted within deadline — escalate
    log.warn('No remediation plan submitted — escalating', {
      findingId: input.findingId,
      severity: input.severity,
    });

    await escalateFinding(
      input.findingId,
      `No remediation plan submitted within ${planDeadlineDays} day(s) for ${input.severity} finding.`,
    );

    await sendEscalation(
      input.escalationContactId,
      'finding',
      input.findingId,
      `Finding "${input.title}" (${input.severity}) has no remediation plan after ${planDeadlineDays} day(s).`,
    );

    // Wait for plan or acceptance — no further timeout
    await condition(() => remediationPlan !== null || accepted !== null);

    if (accepted !== null) {
      await updateFindingStatus(input.findingId, 'ACCEPTED');
      return { phase: 'ACCEPTED' };
    }
  }

  // ── Step 3: Track milestones ──────────────────────────────

  state.phase = 'IN_REMEDIATION';

  const targetDate = remediationPlan!.targetDate;
  const msToTargetDate = new Date(targetDate).getTime() - Date.now();
  const totalMilestones = remediationPlan!.milestones.length;

  log.info('Tracking remediation milestones', {
    findingId: input.findingId,
    totalMilestones,
    targetDate,
  });

  if (msToTargetDate > 0) {
    // Wait until target date or all milestones complete
    await condition(
      () =>
        completedMilestones.length >= totalMilestones ||
        accepted !== null,
      msToTargetDate,
    );
  }

  if (accepted !== null) {
    await updateFindingStatus(input.findingId, 'ACCEPTED');
    return { phase: 'ACCEPTED' };
  }

  // ── Step 4: Check overdue status ─────────────────────────

  const dueDateMs = new Date(input.dueDate).getTime() - Date.now();
  if (dueDateMs <= 0) {
    const currentStatus = await getFindingStatus(input.findingId);

    if (currentStatus !== 'RESOLVED' && currentStatus !== 'CLOSED') {
      await escalateFinding(
        input.findingId,
        `Finding "${input.title}" is overdue — remediation target date passed.`,
      );

      await sendInAppNotification(
        input.ownerId,
        'FINDING_ASSIGNED',
        'Overdue Finding',
        `Finding "${input.title}" is overdue. Please provide an updated remediation plan or request an extension.`,
        'finding',
        input.findingId,
      );
    }
  }

  // ── Step 5: Request retest evidence ──────────────────────

  state.phase = 'AWAITING_RETEST';

  await sendInAppNotification(
    input.ownerId,
    'FINDING_ASSIGNED',
    'Retest Evidence Required',
    `Finding "${input.title}" remediation is complete. Please upload retest evidence for verification.`,
    'finding',
    input.findingId,
  );

  await sendEmailNotification(
    input.ownerEmail,
    `[GRC] Retest Evidence Required: ${input.title}`,
    buildRetestRequestEmail(input),
  );

  // Wait for retest evidence — 14-day deadline
  const RETEST_DEADLINE_MS = 14 * 24 * 60 * 60 * 1000;

  const retestUploaded = await condition(
    () => retestEvidence !== null || accepted !== null,
    RETEST_DEADLINE_MS,
  );

  if (accepted !== null) {
    await updateFindingStatus(input.findingId, 'ACCEPTED');
    return { phase: 'ACCEPTED' };
  }

  if (!retestUploaded || retestEvidence === null) {
    await escalateFinding(
      input.findingId,
      'Retest evidence was not submitted within 14 days.',
    );
    // Continue waiting indefinitely
    await condition(() => retestEvidence !== null || accepted !== null);

    if (accepted !== null) {
      await updateFindingStatus(input.findingId, 'ACCEPTED');
      return { phase: 'ACCEPTED' };
    }
  }

  // ── Step 6: Wait for retest review ───────────────────────

  state.phase = 'RETEST_UNDER_REVIEW';

  // Wait up to 7 days for reviewer decision
  const REVIEW_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000;

  await condition(() => retestReview !== null, REVIEW_TIMEOUT_MS);

  if (retestReview === null) {
    // Reviewer has not responded — auto-escalate
    await sendEscalation(
      input.escalationContactId,
      'finding',
      input.findingId,
      `Retest evidence for finding "${input.title}" has not been reviewed after 7 days.`,
    );
    // Wait without timeout
    await condition(() => retestReview !== null);
  }

  // ── Step 7: Close or reopen ───────────────────────────────

  if (retestReview!.passed) {
    await updateFindingStatus(input.findingId, 'CLOSED');
    state.phase = 'CLOSED';

    await sendInAppNotification(
      input.ownerId,
      'FINDING_ASSIGNED',
      'Finding Closed',
      `Finding "${input.title}" has passed the retest and has been closed.`,
      'finding',
      input.findingId,
    );

    log.info('Finding closed', { findingId: input.findingId });
    return { phase: 'CLOSED' };
  } else {
    // Retest failed — reopen and restart remediation tracking
    await updateFindingStatus(input.findingId, 'REOPENED');
    state.phase = 'REOPENED';

    await sendInAppNotification(
      input.ownerId,
      'FINDING_ASSIGNED',
      'Finding Reopened',
      `Finding "${input.title}" failed the retest. Review notes: ${retestReview!.reviewNotes}. Please remediate and re-submit.`,
      'finding',
      input.findingId,
    );

    log.warn('Finding reopened after failed retest', {
      findingId: input.findingId,
      reviewNotes: retestReview!.reviewNotes,
    });

    return { phase: 'REOPENED' };
  }
}

// ============================================================
// EMAIL TEMPLATES
// ============================================================

function buildFindingAssignmentEmail(input: FindingRemediationWorkflowInput): string {
  return `
A finding has been assigned to you for remediation.

Title:    ${input.title}
Severity: ${input.severity}
Due Date: ${input.dueDate}
ID:       ${input.findingId}

Please log in to the GRC portal to review the finding details and submit a remediation plan.

This is an automated message — do not reply.
`.trim();
}

function buildRetestRequestEmail(input: FindingRemediationWorkflowInput): string {
  return `
Remediation for the following finding appears complete. Retest evidence is now required.

Title: ${input.title}
ID:    ${input.findingId}

Please upload the retest evidence in the GRC portal within 14 days to allow the finding to be formally closed.

This is an automated message — do not reply.
`.trim();
}
