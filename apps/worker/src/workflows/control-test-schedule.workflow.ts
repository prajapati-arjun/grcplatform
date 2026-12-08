// ============================================================
// Secureline GRC — Control Test Scheduling Workflow
//
// Perpetual scheduling loop for control testing:
//   1. Fetch the control's test frequency configuration
//   2. Calculate the next test date
//   3. Sleep until that date
//   4. Send notification to the control owner
//   5. Wait for test completion (with SLA timeout)
//   6. Update the control's health score
//   7. Schedule the next cycle
// ============================================================

import {
  proxyActivities,
  sleep,
  defineSignal,
  defineQuery,
  setHandler,
  condition,
  continueAsNew,
  log,
  workflowInfo,
} from '@temporalio/workflow';
import type { NotificationActivities } from '../activities/notification.activities';
import type { ControlActivities } from '../activities/control.activities';

// ============================================================
// ACTIVITY PROXIES
// ============================================================

const { sendInAppNotification, sendEmailNotification } =
  proxyActivities<NotificationActivities>({
    startToCloseTimeout: '30 seconds',
    retry: {
      maximumAttempts: 5,
      initialInterval: '5 seconds',
      backoffCoefficient: 2,
      maximumInterval: '2 minutes',
    },
  });

const { getControlTestSchedule, updateControlHealthScore, createControlTestReminder } =
  proxyActivities<ControlActivities>({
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

/** Fired when a control test is marked complete */
export const controlTestCompletedSignal = defineSignal<
  [{ testId: string; passed: boolean; healthScore: number; notes?: string }]
>('controlTestCompleted');

/** Fired to stop the scheduling loop */
export const stopControlScheduleSignal = defineSignal('stopControlSchedule');

/** Query: current scheduling state */
export const controlScheduleStateQuery = defineQuery<ControlScheduleState>(
  'controlScheduleState',
);

// ============================================================
// TYPES
// ============================================================

/** Control test frequency identifiers */
export type ControlFrequency =
  | 'DAILY'
  | 'WEEKLY'
  | 'BIWEEKLY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'SEMI_ANNUAL'
  | 'ANNUAL';

export interface ControlTestScheduleWorkflowInput {
  controlId: string;
  controlTitle: string;
  tenantId: string;
  ownerUserId: string;
  ownerEmail: string;
  /** Number of completed cycles before using continueAsNew to avoid history growth */
  cycleCount?: number;
}

interface ControlScheduleState {
  phase: 'SLEEPING' | 'AWAITING_COMPLETION' | 'STOPPED';
  currentCycle: number;
  nextTestDate?: string;
  lastTestPassed?: boolean;
  lastHealthScore?: number;
}

// ============================================================
// HELPERS
// ============================================================

const FREQUENCY_MS: Record<ControlFrequency, number> = {
  DAILY: 24 * 60 * 60 * 1000,
  WEEKLY: 7 * 24 * 60 * 60 * 1000,
  BIWEEKLY: 14 * 24 * 60 * 60 * 1000,
  MONTHLY: 30 * 24 * 60 * 60 * 1000,
  QUARTERLY: 90 * 24 * 60 * 60 * 1000,
  SEMI_ANNUAL: 182 * 24 * 60 * 60 * 1000,
  ANNUAL: 365 * 24 * 60 * 60 * 1000,
};

/**
 * Number of cycles before calling continueAsNew to prune
 * Temporal event history (prevents history size limit errors).
 */
const CONTINUE_AS_NEW_THRESHOLD = 50;

// ============================================================
// WORKFLOW
// ============================================================

export async function controlTestScheduleWorkflow(
  input: ControlTestScheduleWorkflowInput,
): Promise<void> {
  let stopped = false;
  let testCompleted = false;
  let testResult: {
    testId: string;
    passed: boolean;
    healthScore: number;
    notes?: string;
  } | null = null;
  const cycleCount = input.cycleCount ?? 0;

  const state: ControlScheduleState = {
    phase: 'SLEEPING',
    currentCycle: cycleCount,
  };

  // ── Signal handlers ───────────────────────────────────────

  setHandler(controlTestCompletedSignal, (result) => {
    testCompleted = true;
    testResult = result;
    log.info('Control test completed signal received', {
      controlId: input.controlId,
      testId: result.testId,
      passed: result.passed,
    });
  });

  setHandler(stopControlScheduleSignal, () => {
    stopped = true;
    state.phase = 'STOPPED';
    log.info('Control schedule stopped via signal', { controlId: input.controlId });
  });

  setHandler(controlScheduleStateQuery, () => ({ ...state }));

  // ── Step 1: Fetch schedule configuration ─────────────────

  log.info('Fetching control test schedule', {
    controlId: input.controlId,
    cycle: cycleCount,
  });

  const schedule = await getControlTestSchedule(input.controlId);
  const frequencyMs = FREQUENCY_MS[schedule.frequency as ControlFrequency]
    ?? FREQUENCY_MS.MONTHLY;

  const nextTestDate = new Date(Date.now() + frequencyMs);
  state.nextTestDate = nextTestDate.toISOString();

  log.info('Next test scheduled', {
    controlId: input.controlId,
    nextTestDate: state.nextTestDate,
    frequency: schedule.frequency,
  });

  // Create a reminder record in the database
  await createControlTestReminder(input.controlId, nextTestDate);

  // ── Step 2: Sleep until test date ─────────────────────────

  state.phase = 'SLEEPING';

  // Sleep in chunks to allow signal processing
  const sleepUntilTestDate = await condition(
    () => stopped,
    frequencyMs,
  );

  if (stopped || sleepUntilTestDate) {
    log.info('Schedule stopped during sleep phase', { controlId: input.controlId });
    return;
  }

  // ── Step 3: Notify control owner ─────────────────────────

  log.info('Sending test due notification', { controlId: input.controlId });

  await sendInAppNotification(
    input.ownerUserId,
    'CONTROL_TEST_DUE',
    'Control Test Due',
    `Control "${input.controlTitle}" requires testing. Please complete the test and record results.`,
    'control',
    input.controlId,
  );

  await sendEmailNotification(
    input.ownerEmail,
    `[GRC] Control Test Due: ${input.controlTitle}`,
    buildTestDueEmail(input, nextTestDate),
  );

  // ── Step 4: Wait for test completion (SLA-bounded) ───────

  state.phase = 'AWAITING_COMPLETION';
  testCompleted = false;

  // SLA: 7 days from notification before escalation
  const SLA_MS = 7 * 24 * 60 * 60 * 1000;

  const completedInSLA = await condition(
    () => testCompleted || stopped,
    SLA_MS,
  );

  if (stopped) {
    return;
  }

  if (!completedInSLA || !testResult) {
    // SLA breached — send overdue notification
    log.warn('Control test SLA breached', { controlId: input.controlId });

    await sendInAppNotification(
      input.ownerUserId,
      'CONTROL_TEST_DUE',
      'Control Test Overdue',
      `Control test for "${input.controlTitle}" is overdue. Please complete the test immediately.`,
      'control',
      input.controlId,
    );

    // Wait one more week before closing the cycle
    await condition(() => testCompleted || stopped, SLA_MS);

    if (stopped) return;
  }

  // ── Step 5: Update health score ───────────────────────────

  if (testResult) {
    state.lastTestPassed = testResult.passed;
    state.lastHealthScore = testResult.healthScore;

    await updateControlHealthScore(input.controlId, testResult.healthScore);

    log.info('Control health score updated', {
      controlId: input.controlId,
      score: testResult.healthScore,
      passed: testResult.passed,
    });
  }

  // ── Step 6: Continue scheduling loop ─────────────────────

  if (stopped) return;

  const nextCycle = cycleCount + 1;

  if (nextCycle >= CONTINUE_AS_NEW_THRESHOLD) {
    // Prune event history by continuing as a new workflow execution
    log.info('Continuing as new to prune event history', {
      controlId: input.controlId,
      cycle: nextCycle,
    });
    await continueAsNew<typeof controlTestScheduleWorkflow>({
      ...input,
      cycleCount: nextCycle,
    });
  } else {
    // Recurse synchronously within the same execution
    await controlTestScheduleWorkflow({
      ...input,
      cycleCount: nextCycle,
    });
  }
}

// ============================================================
// EMAIL TEMPLATE
// ============================================================

function buildTestDueEmail(
  input: ControlTestScheduleWorkflowInput,
  testDate: Date,
): string {
  return `
A control test is now due for the following control.

Control:   ${input.controlTitle}
ID:        ${input.controlId}
Test Date: ${testDate.toISOString().split('T')[0]}

Please log in to the GRC portal to perform the test and record your results within 7 days to avoid escalation.

This is an automated message — do not reply.
`.trim();
}
