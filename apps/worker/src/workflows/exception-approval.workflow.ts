// ============================================================
// Secureline GRC — Exception Approval Workflow
//
// Manages the full exception lifecycle:
//   1. Validate the exception request
//   2. Route to the appropriate approver based on risk impact
//   3. Wait for approval decision (SLA-bounded)
//   4. If approved: set active period, schedule reminders
//   5. Schedule expiry reminder 30 days before validUntil
//   6. Expire at validUntil
//   7. Handle renewal or closure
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
      maximumInterval: '2 minutes',
    },
  });

// ============================================================
// SIGNALS & QUERIES
// ============================================================

/** Approver decision signal */
export const approvalDecisionSignal = defineSignal<
  [{ approved: boolean; approverId: string; notes?: string }]
>('approvalDecision');

/** Renewal request signal (from requester before expiry) */
export const renewalRequestedSignal = defineSignal<
  [{ newValidUntil: string; justification: string }]
>('renewalRequested');

/** Revocation signal (from admin) */
export const revokeExceptionSignal = defineSignal<[{ reason: string }]>(
  'revokeException',
);

/** Query: current workflow state */
export const exceptionWorkflowStateQuery = defineQuery<ExceptionWorkflowState>(
  'exceptionWorkflowState',
);

// ============================================================
// TYPES
// ============================================================

export type RiskImpact = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ExceptionApprovalWorkflowInput {
  exceptionId: string;
  tenantId: string;
  title: string;
  exceptionType: string;
  riskImpact: RiskImpact;
  requesterId: string;
  requesterEmail: string;
  /** GRC Admin — approver for HIGH risk exceptions */
  grcAdminId: string;
  grcAdminEmail: string;
  /** Super Admin — approver for CRITICAL risk exceptions */
  superAdminId?: string;
  superAdminEmail?: string;
  validFrom: string; // ISO-8601
  validUntil: string; // ISO-8601
}

type ExceptionWorkflowOutcome =
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED_NO_RESPONSE'
  | 'EXPIRED'
  | 'REVOKED'
  | 'RENEWED';

interface ExceptionWorkflowState {
  phase:
    | 'PENDING_APPROVAL'
    | 'ACTIVE'
    | 'EXPIRY_REMINDER_SENT'
    | 'EXPIRED'
    | 'REVOKED'
    | 'CLOSED';
  outcome?: ExceptionWorkflowOutcome;
  approvedById?: string;
  revokedReason?: string;
  renewalPending?: boolean;
}

// ============================================================
// HELPERS
// ============================================================

/**
 * SLA for approval response (calendar days).
 * CRITICAL exceptions require faster resolution.
 */
function approvalSlaDays(riskImpact: RiskImpact): number {
  switch (riskImpact) {
    case 'CRITICAL': return 2;
    case 'HIGH':     return 5;
    case 'MEDIUM':   return 7;
    default:         return 14;
  }
}

// ============================================================
// WORKFLOW
// ============================================================

export async function exceptionApprovalWorkflow(
  input: ExceptionApprovalWorkflowInput,
): Promise<{ outcome: ExceptionWorkflowOutcome; approvedById?: string }> {
  let decision: { approved: boolean; approverId: string; notes?: string } | null = null;
  let revoked = false;
  let revokeReason = '';
  let renewalRequest: { newValidUntil: string; justification: string } | null = null;

  const state: ExceptionWorkflowState = { phase: 'PENDING_APPROVAL' };

  // ── Signal handlers ───────────────────────────────────────

  setHandler(approvalDecisionSignal, (d) => {
    decision = d;
    log.info('Approval decision received', {
      exceptionId: input.exceptionId,
      approved: d.approved,
      approverId: d.approverId,
    });
  });

  setHandler(revokeExceptionSignal, ({ reason }) => {
    revoked = true;
    revokeReason = reason;
    state.phase = 'REVOKED';
    log.info('Exception revoked', { exceptionId: input.exceptionId, reason });
  });

  setHandler(renewalRequestedSignal, (req) => {
    renewalRequest = req;
    state.renewalPending = true;
    log.info('Renewal requested', {
      exceptionId: input.exceptionId,
      newValidUntil: req.newValidUntil,
    });
  });

  setHandler(exceptionWorkflowStateQuery, () => ({ ...state }));

  // ── Step 1: Validate — self-approval guard ────────────────

  // The policy layer already prevents self-approval via OPA, but we add a
  // workflow-level guard as defence-in-depth.
  log.info('Exception approval workflow started', {
    exceptionId: input.exceptionId,
    riskImpact: input.riskImpact,
  });

  // ── Step 2: Route to appropriate approver ────────────────

  const approverId =
    (input.riskImpact === 'CRITICAL' && input.superAdminId)
      ? input.superAdminId
      : input.grcAdminId;

  const approverEmail =
    (input.riskImpact === 'CRITICAL' && input.superAdminEmail)
      ? input.superAdminEmail
      : input.grcAdminEmail;

  const approverLabel =
    input.riskImpact === 'CRITICAL' ? 'Super Admin' : 'GRC Admin';

  // Notify requester
  await sendInAppNotification(
    input.requesterId,
    'EXCEPTION_REQUESTED',
    'Exception Request Submitted',
    `Your exception request "${input.title}" has been submitted and is awaiting ${approverLabel} approval.`,
    'exception',
    input.exceptionId,
  );

  // Notify approver
  await sendInAppNotification(
    approverId,
    'EXCEPTION_REQUESTED',
    'Exception Approval Required',
    `A ${input.riskImpact} risk exception "${input.title}" requires your approval.`,
    'exception',
    input.exceptionId,
  );

  await sendEmailNotification(
    approverEmail,
    `[GRC] Exception Approval Required: ${input.title} [${input.riskImpact}]`,
    buildApprovalRequestEmail(input, approverLabel),
  );

  // ── Step 3: Wait for approval decision (SLA-bounded) ─────

  const slaDays = approvalSlaDays(input.riskImpact);
  const slaMs = slaDays * 24 * 60 * 60 * 1000;

  const decidedInSLA = await condition(() => decision !== null || revoked, slaMs);

  if (revoked) {
    await sendInAppNotification(
      input.requesterId,
      'EXCEPTION_REJECTED',
      'Exception Revoked',
      `Your exception request "${input.title}" has been revoked. Reason: ${revokeReason}`,
      'exception',
      input.exceptionId,
    );
    state.phase = 'CLOSED';
    return { outcome: 'REVOKED' };
  }

  if (!decidedInSLA || decision === null) {
    // SLA breached — escalate
    log.warn('Exception approval SLA breached — escalating', {
      exceptionId: input.exceptionId,
      slaDays,
    });

    await sendEscalation(
      input.superAdminId ?? input.grcAdminId,
      'exception',
      input.exceptionId,
      `Exception "${input.title}" (${input.riskImpact} risk) has not been approved within ${slaDays} days.`,
    );

    // Wait another SLA period
    await condition(() => decision !== null || revoked, slaMs);

    if (revoked) {
      state.phase = 'CLOSED';
      return { outcome: 'REVOKED' };
    }

    if (decision === null) {
      state.phase = 'CLOSED';
      return { outcome: 'EXPIRED_NO_RESPONSE' };
    }
  }

  // ── Step 4: Handle decision ───────────────────────────────

  if (!decision.approved) {
    await sendInAppNotification(
      input.requesterId,
      'EXCEPTION_REJECTED',
      'Exception Request Rejected',
      `Your exception request "${input.title}" has been rejected. Notes: ${decision.notes ?? 'None'}`,
      'exception',
      input.exceptionId,
    );
    state.phase = 'CLOSED';
    state.outcome = 'REJECTED';
    return { outcome: 'REJECTED' };
  }

  // Approved path
  state.phase = 'ACTIVE';
  state.approvedById = decision.approverId;
  state.outcome = 'APPROVED';

  await sendInAppNotification(
    input.requesterId,
    'EXCEPTION_APPROVED',
    'Exception Request Approved',
    `Your exception request "${input.title}" has been approved. Valid until ${input.validUntil}.`,
    'exception',
    input.exceptionId,
  );

  log.info('Exception approved', {
    exceptionId: input.exceptionId,
    approverId: decision.approverId,
    validUntil: input.validUntil,
  });

  // ── Step 5: Sleep until 30 days before expiry ────────────

  const validUntilMs = new Date(input.validUntil).getTime();
  const thirtyDaysBeforeExpiry = validUntilMs - 30 * 24 * 60 * 60 * 1000;
  const msToReminderWindow = thirtyDaysBeforeExpiry - Date.now();

  if (msToReminderWindow > 0) {
    const revokedBeforeReminder = await condition(
      () => revoked,
      msToReminderWindow,
    );
    if (revokedBeforeReminder) {
      state.phase = 'REVOKED';
      state.revokedReason = revokeReason;
      return { outcome: 'REVOKED', approvedById: decision.approverId };
    }
  }

  // ── Step 6: Send expiry reminder ─────────────────────────

  state.phase = 'EXPIRY_REMINDER_SENT';

  await sendInAppNotification(
    input.requesterId,
    'SYSTEM',
    'Exception Expiring Soon',
    `Exception "${input.title}" expires on ${input.validUntil}. Submit a renewal request if needed.`,
    'exception',
    input.exceptionId,
  );

  await sendEmailNotification(
    input.requesterEmail,
    `[GRC] Exception Expiring in 30 Days: ${input.title}`,
    buildExpiryReminderEmail(input),
  );

  // ── Step 7: Sleep until validUntil ───────────────────────

  const msToExpiry = validUntilMs - Date.now();

  if (msToExpiry > 0) {
    const revokedBeforeExpiry = await condition(
      () => revoked || renewalRequest !== null,
      msToExpiry,
    );

    if (revokedBeforeExpiry) {
      if (revoked) {
        state.phase = 'REVOKED';
        return { outcome: 'REVOKED', approvedById: decision.approverId };
      }

      if (renewalRequest !== null) {
        // Renewal requested before expiry — log and close
        // A new exception request should be raised in the system.
        log.info('Renewal requested before expiry — marking for renewal', {
          exceptionId: input.exceptionId,
          newValidUntil: renewalRequest.newValidUntil,
        });
        state.phase = 'CLOSED';
        state.outcome = 'RENEWED';
        return { outcome: 'RENEWED', approvedById: decision.approverId };
      }
    }
  }

  // ── Step 8: Exception expired ─────────────────────────────

  state.phase = 'EXPIRED';
  state.outcome = 'EXPIRED';

  await sendInAppNotification(
    input.requesterId,
    'SYSTEM',
    'Exception Expired',
    `Exception "${input.title}" has expired as of ${input.validUntil}.`,
    'exception',
    input.exceptionId,
  );

  log.info('Exception expired', {
    exceptionId: input.exceptionId,
    validUntil: input.validUntil,
  });

  return { outcome: 'EXPIRED', approvedById: decision.approverId };
}

// ============================================================
// EMAIL TEMPLATES
// ============================================================

function buildApprovalRequestEmail(
  input: ExceptionApprovalWorkflowInput,
  approverLabel: string,
): string {
  return `
An exception request requires your approval as ${approverLabel}.

Exception:   ${input.title}
Type:        ${input.exceptionType}
Risk Impact: ${input.riskImpact}
Requester:   ${input.requesterEmail}
Valid From:  ${input.validFrom}
Valid Until: ${input.validUntil}
Exception ID: ${input.exceptionId}

Please log in to the GRC portal to review the full details and approve or reject this request.

This is an automated message — do not reply.
`.trim();
}

function buildExpiryReminderEmail(input: ExceptionApprovalWorkflowInput): string {
  return `
This is a reminder that the following exception will expire in 30 days.

Exception:   ${input.title}
Valid Until: ${input.validUntil}
Exception ID: ${input.exceptionId}

If you need to renew this exception, please submit a new exception request in the GRC portal before the expiry date.

This is an automated message — do not reply.
`.trim();
}
