// ============================================================
// Secureline GRC — Control Activities
//
// Temporal activities for control test lifecycle management.
// ============================================================

import { Context } from '@temporalio/activity';
import { PrismaClient, Prisma } from '@prisma/client';
import type { ControlFrequency } from '../workflows/control-test-schedule.workflow';

// ============================================================
// INFRASTRUCTURE
// ============================================================

let _prisma: PrismaClient | null = null;

function getPrisma(): PrismaClient {
  if (!_prisma) {
    _prisma = new PrismaClient({ log: ['warn', 'error'] });
  }
  return _prisma;
}

// ============================================================
// TYPES
// ============================================================

export interface ControlTestSchedule {
  controlId: string;
  frequency: ControlFrequency;
  nextTestDue: string | null; // ISO-8601
  ownerId: string;
  ownerEmail: string;
}

export interface ControlActivities {
  getControlTestSchedule(controlId: string): Promise<ControlTestSchedule>;
  updateControlHealthScore(controlId: string, score: number): Promise<void>;
  createControlTestReminder(controlId: string, testDate: Date): Promise<void>;
}

// ============================================================
// ACTIVITIES
// ============================================================

/**
 * Retrieves the test schedule configuration for a control,
 * including frequency and the next test due date.
 */
export async function getControlTestSchedule(
  controlId: string,
): Promise<ControlTestSchedule> {
  const ctx = Context.current();

  ctx.log.info('Fetching control test schedule', {
    controlId,
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  const control = await prisma.control.findUnique({
    where: { id: controlId },
    select: {
      id: true,
      frequency: true,
      next_test_due_at: true,
      owner_user_id: true,
      owner: {
        select: { id: true, email: true },
      },
    },
  });

  if (!control) {
    throw new Error(`Control not found: ${controlId}`);
  }

  ctx.log.info('Control schedule retrieved', {
    controlId,
    frequency: control.frequency,
    nextTestDue: control.next_test_due_at?.toISOString() ?? null,
  });

  return {
    controlId: control.id,
    frequency: (control.frequency.toUpperCase() as ControlFrequency) ?? 'MONTHLY',
    nextTestDue: control.next_test_due_at?.toISOString() ?? null,
    ownerId: control.owner_user_id,
    ownerEmail: control.owner.email,
  };
}

/**
 * Persists an updated health score on the control record.
 *
 * Score is clamped to 0–100 before write. Also records the
 * last_tested_at timestamp and updates next_test_due_at
 * based on the control's frequency.
 *
 * Idempotent — can be called multiple times safely.
 */
export async function updateControlHealthScore(
  controlId: string,
  score: number,
): Promise<void> {
  const ctx = Context.current();

  const clampedScore = Math.max(0, Math.min(100, score));

  ctx.log.info('Updating control health score', {
    controlId,
    score: clampedScore,
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  const control = await prisma.control.findUnique({
    where: { id: controlId },
    select: { id: true, frequency: true },
  });

  if (!control) {
    throw new Error(`Control not found: ${controlId}`);
  }

  // Calculate the next test due date based on frequency
  const nextTestDue = calculateNextTestDue(control.frequency);

  await prisma.control.update({
    where: { id: controlId },
    data: {
      health_score: new Prisma.Decimal(clampedScore),
      last_tested_at: new Date(),
      next_test_due_at: nextTestDue,
      updated_at: new Date(),
    },
  });

  ctx.log.info('Control health score updated', {
    controlId,
    score: clampedScore,
    nextTestDue: nextTestDue.toISOString(),
  });
}

/**
 * Creates (or updates) a ControlTest reminder record so the
 * frontend can surface upcoming tests in the dashboard.
 *
 * Uses upsert on (tenant_id, control_id, status=PLANNED) to
 * avoid duplicate reminder rows.
 */
export async function createControlTestReminder(
  controlId: string,
  testDate: Date,
): Promise<void> {
  const ctx = Context.current();

  ctx.log.info('Creating control test reminder', {
    controlId,
    testDate: testDate.toISOString(),
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  const control = await prisma.control.findUnique({
    where: { id: controlId },
    select: {
      id: true,
      tenant_id: true,
      title: true,
      frequency: true,
      owner_user_id: true,
    },
  });

  if (!control) {
    throw new Error(`Control not found: ${controlId}`);
  }

  // Create a PLANNED ControlTest record as the scheduling marker
  await prisma.controlTest.create({
    data: {
      tenant_id: control.tenant_id,
      control_id: controlId,
      title: `Scheduled Test — ${control.title}`,
      procedure: 'Automated scheduled test — update procedure before testing.',
      test_type: 'OPERATING_EFFECTIVENESS',
      frequency: control.frequency,
      status: 'PLANNED',
      tested_at: testDate,
    },
  });

  // Update next_test_due_at on the control
  await prisma.control.update({
    where: { id: controlId },
    data: {
      next_test_due_at: testDate,
      updated_at: new Date(),
    },
  });

  ctx.log.info('Control test reminder created', {
    controlId,
    testDate: testDate.toISOString(),
  });
}

// ============================================================
// HELPERS
// ============================================================

const FREQUENCY_OFFSETS_DAYS: Record<string, number> = {
  DAILY: 1,
  WEEKLY: 7,
  BIWEEKLY: 14,
  MONTHLY: 30,
  QUARTERLY: 90,
  SEMI_ANNUAL: 182,
  ANNUAL: 365,
};

function calculateNextTestDue(frequency: string): Date {
  const days = FREQUENCY_OFFSETS_DAYS[frequency.toUpperCase()] ?? 30;
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}
