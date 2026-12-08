// ============================================================
// Secureline GRC — Evidence Request Workflow
//
// Orchestrates the full lifecycle of an evidence request:
//   1. Notify assignee on creation
//   2. Sleep until due date
//   3. Check submission status — send reminder if outstanding
//   4. Sleep 3 more days
//   5. Escalate to manager if still outstanding
//   6. Complete or time-out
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
import type { EvidenceActivities } from '../activities/evidence.activities';

// ============================================================
// ACTIVITY PROXIES
// ============================================================

const { sendEmailNotification, sendInAppNotification, sendEscalation } =
  proxyActivities<NotificationActivities>({
    startToCloseTimeout: '30 seconds',
    retry: {
      maximumAttempts: 5,
      initialInterval: '5 seconds',
      backoffCoefficient: 2,
      maximumInterval: '60 seconds',
      nonRetryableErrorTypes: ['InvalidRecipientError'],
    },
  });

const { getEvidenceRequestStatus, markEvidenceRequestOverdue } =
  proxyActivities<EvidenceActivities>({
    startToCloseTimeout: '15 seconds',
    retry: {
      maximumAttempts: 3,
      initialInterval: '2 seconds',
      backoffCoefficient: 2,
    },
  });

// ============================================================
// SIGNALS & QUERIES
// ============================================================

/** Signal emitted when evidence has been submitted */
export const evidenceSubmittedSignal = defineSignal<[{ evidenceId: string }]>(
  'evidenceSubmitted',
);

/** Signal emitted when the request is cancelled */
export const cancelEvidenceRequestSignal = defineSignal('cancelEvidenceRequest');

/** Query: current workflow state */
export const evidenceRequestStateQuery = defineQuery<EvidenceRequestWorkflowState>(
  'evidenceRequestState',
);

// ============================================================
// TYPES
// ============================================================

export interface EvidenceRequestWorkflowInput {
  requestId: string;
  tenantId: string;
  title: string;
  assigneeId: string;
  assigneeEmail: string;
  requestedById: string;
  managerId?: string;
  managerEmail?: string;
  dueDate: string; // ISO-8601
}

type EvidenceRequestWorkflowState =
  | 'NOTIFIED'
  | 'AWAITING_SUBMISSION'
  | 'REMINDER_SENT'
  | 'ESCALATED'
  | 'SUBMITTED'
  | 'OVERDUE'
  | 'CANCELLED'
  | 'COMPLETED';

// ============================================================
// WORKFLOW
// ============================================================

export async function evidenceRequestWorkflow(
  input: EvidenceRequestWorkflowInput,
): Promise<{ outcome: EvidenceRequestWorkflowState; submittedEvidenceId?: string }> {
  let state: EvidenceRequestWorkflowState = 'NOTIFIED';
  let submittedEvidenceId: string | undefined;
  let cancelled = false;

  // ── Register signal handlers ─────────────────────────────

  setHandler(evidenceSubmittedSignal, ({ evidenceId }) => {
    submittedEvidenceId = evidenceId;
    state = 'SUBMITTED';
    log.info('Evidence submitted signal received', { requestId: input.requestId, evidenceId });
  });

  setHandler(cancelEvidenceRequestSignal, () => {
    cancelled = true;
    state = 'CANCELLED';
    log.info('Evidence request cancelled via signal', { requestId: input.requestId });
  });

  // ── Register query handler ────────────────────────────────

  setHandler(evidenceRequestStateQuery, () => state);

  // ── Step 1: Initial notification ─────────────────────────

  log.info('Starting evidence request workflow', { requestId: input.requestId });

  await sendInAppNotification(
    input.assigneeId,
    'EVIDENCE_REQUESTED',
    'Evidence Request',
    `You have a new evidence request: "${input.title}". Due: ${input.dueDate}`,
    'evidence_request',
    input.requestId,
  );

  await sendEmailNotification(
    input.assigneeEmail,
    `[GRC] Evidence Request: ${input.title}`,
    buildEvidenceRequestEmail(input),
  );

  state = 'AWAITING_SUBMISSION';

  // ── Step 2: Sleep until due date ─────────────────────────

  const dueMs = new Date(input.dueDate).getTime() - Date.now();

  if (dueMs > 0) {
    const submitted = await condition(
      () => state === 'SUBMITTED' || cancelled,
      dueMs,
    );

    if (submitted) {
      // Evidence was submitted before the due date
      log.info('Evidence submitted before due date', { requestId: input.requestId });
      return { outcome: state, submittedEvidenceId };
    }
  }

  if (cancelled) {
    return { outcome: 'CANCELLED' };
  }

  // ── Step 3: Due date passed — check and send reminder ────

  const statusAfterDue = await getEvidenceRequestStatus(input.requestId);

  if (statusAfterDue === 'SUBMITTED' || statusAfterDue === 'ACCEPTED') {
    state = 'SUBMITTED';
    return { outcome: 'COMPLETED', submittedEvidenceId };
  }

  // Mark overdue in the database
  await markEvidenceRequestOverdue(input.requestId);
  state = 'REMINDER_SENT';

  await sendInAppNotification(
    input.assigneeId,
    'EVIDENCE_REQUESTED',
    'Overdue Evidence Request',
    `Your evidence request "${input.title}" is now overdue. Please submit immediately.`,
    'evidence_request',
    input.requestId,
  );

  await sendEmailNotification(
    input.assigneeEmail,
    `[GRC] OVERDUE: Evidence Request — ${input.title}`,
    buildOverdueReminderEmail(input),
  );

  // ── Step 4: Sleep 3 more days ─────────────────────────────

  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

  const submittedAfterReminder = await condition(
    () => state === 'SUBMITTED' || cancelled,
    THREE_DAYS_MS,
  );

  if (submittedAfterReminder || state === 'SUBMITTED') {
    return { outcome: 'COMPLETED', submittedEvidenceId };
  }

  if (cancelled) {
    return { outcome: 'CANCELLED' };
  }

  // ── Step 5: Escalate to manager ──────────────────────────

  state = 'ESCALATED';
  log.warn('Evidence request still outstanding after reminder — escalating', {
    requestId: input.requestId,
  });

  if (input.managerId) {
    await sendEscalation(
      input.managerId,
      'evidence_request',
      input.requestId,
      `Evidence request "${input.title}" is overdue and has not been submitted after a reminder.`,
    );
  }

  // Final wait — 7 days before workflow closes
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

  await condition(
    () => state === 'SUBMITTED' || cancelled,
    SEVEN_DAYS_MS,
  );

  if (state === 'SUBMITTED') {
    return { outcome: 'COMPLETED', submittedEvidenceId };
  }

  state = 'OVERDUE';
  return { outcome: 'OVERDUE' };
}

// ============================================================
// EMAIL TEMPLATES (minimal plain-text)
// ============================================================

function buildEvidenceRequestEmail(input: EvidenceRequestWorkflowInput): string {
  return `
You have been assigned an evidence request in the GRC platform.

Title:    ${input.title}
Due Date: ${input.dueDate}
Request:  ${input.requestId}

Please log in to the GRC portal to view the full details and upload the required evidence before the due date.

This is an automated message — do not reply.
`.trim();
}

function buildOverdueReminderEmail(input: EvidenceRequestWorkflowInput): string {
  return `
This is a reminder that the following evidence request is now OVERDUE.

Title:    ${input.title}
Due Date: ${input.dueDate}
Request:  ${input.requestId}

Please submit the evidence as soon as possible. Continued non-compliance may be escalated to your manager.

This is an automated message — do not reply.
`.trim();
}
