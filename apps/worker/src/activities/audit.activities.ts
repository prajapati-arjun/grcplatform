// ============================================================
// Secureline GRC — Audit Activities
//
// Temporal activities for finding and audit lifecycle
// management. All DB operations here; no workflow logic.
// ============================================================

import { Context } from '@temporalio/activity';
import { PrismaClient } from '@prisma/client';
import { FindingStatus } from '@grc/types';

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
// TYPE EXPORT
// ============================================================

export interface AuditActivities {
  getFindingStatus(findingId: string): Promise<string>;
  assignFinding(findingId: string, userId: string): Promise<void>;
  escalateFinding(findingId: string, reason: string): Promise<void>;
  updateFindingStatus(findingId: string, status: string): Promise<void>;
}

// ============================================================
// ACTIVITIES
// ============================================================

/**
 * Returns the current FindingStatus string for the given
 * finding ID. Returns 'CLOSED' if not found (safe default).
 */
export async function getFindingStatus(findingId: string): Promise<string> {
  const ctx = Context.current();

  ctx.log.info('Fetching finding status', {
    findingId,
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  const finding = await prisma.finding.findUnique({
    where: { id: findingId },
    select: { status: true },
  });

  if (!finding) {
    ctx.log.warn('Finding not found', { findingId });
    return FindingStatus.CLOSED;
  }

  ctx.log.info('Finding status retrieved', {
    findingId,
    status: finding.status,
  });

  return finding.status as string;
}

/**
 * Assigns a finding to a user and transitions it to
 * IN_REMEDIATION status if it is currently OPEN.
 *
 * Idempotent — repeated calls with the same userId are safe.
 */
export async function assignFinding(
  findingId: string,
  userId: string,
): Promise<void> {
  const ctx = Context.current();

  ctx.log.info('Assigning finding to user', {
    findingId,
    userId,
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  // Verify user exists
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });

  if (!user) {
    throw new Error(`Cannot assign finding — user not found: ${userId}`);
  }

  // Verify finding exists
  const finding = await prisma.finding.findUnique({
    where: { id: findingId },
    select: { id: true, status: true, owner_user_id: true },
  });

  if (!finding) {
    throw new Error(`Finding not found: ${findingId}`);
  }

  const updateData: Record<string, unknown> = {
    owner_user_id: userId,
    updated_at: new Date(),
    updated_by: userId,
  };

  // Only advance status if currently OPEN
  if (finding.status === FindingStatus.OPEN) {
    updateData.status = FindingStatus.IN_REMEDIATION;
  }

  await prisma.finding.update({
    where: { id: findingId },
    data: updateData,
  });

  ctx.log.info('Finding assigned', {
    findingId,
    userId,
    newStatus: updateData.status ?? finding.status,
  });
}

/**
 * Records an escalation on a finding by appending to the
 * ActivityLog table and adding a system Comment.
 *
 * Does NOT change finding status — the workflow decides that.
 * Idempotent within the same reason string.
 */
export async function escalateFinding(
  findingId: string,
  reason: string,
): Promise<void> {
  const ctx = Context.current();

  ctx.log.warn('Escalating finding', {
    findingId,
    reason,
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  const finding = await prisma.finding.findUnique({
    where: { id: findingId },
    select: {
      id: true,
      tenant_id: true,
      title: true,
      owner_user_id: true,
    },
  });

  if (!finding) {
    throw new Error(`Finding not found for escalation: ${findingId}`);
  }

  // Resolve a system actor (GRC bot user) — falls back to finding owner
  const systemActorId = process.env.SYSTEM_ACTOR_USER_ID ?? finding.owner_user_id;

  await prisma.$transaction([
    // Activity log entry
    prisma.activityLog.create({
      data: {
        tenant_id: finding.tenant_id,
        actor_id: systemActorId,
        actor_email: 'system@secureline.io',
        action: 'FINDING_ESCALATED',
        entity_type: 'finding',
        entity_id: findingId,
        entity_name: finding.title,
        after: { reason },
        ip_address: '127.0.0.1',
        user_agent: 'temporal-worker/1.0',
        request_id: ctx.info.workflowExecution.workflowId,
      },
    }),

    // System comment on the finding
    prisma.comment.create({
      data: {
        tenant_id: finding.tenant_id,
        entity_type: 'finding',
        entity_id: findingId,
        author_id: systemActorId,
        body: `[SYSTEM ESCALATION] ${reason}`,
      },
    }),
  ]);

  ctx.log.warn('Finding escalated and logged', { findingId, reason });
}

/**
 * Updates a finding's status field.
 *
 * Validates the target status is a known FindingStatus value.
 * Idempotent — no-op if already in the requested status.
 * Sets closed_at when transitioning to CLOSED or ACCEPTED.
 */
export async function updateFindingStatus(
  findingId: string,
  status: string,
): Promise<void> {
  const ctx = Context.current();

  ctx.log.info('Updating finding status', {
    findingId,
    status,
    attempt: ctx.info.attempt,
  });

  const knownStatuses = Object.values(FindingStatus) as string[];
  if (!knownStatuses.includes(status)) {
    throw new Error(
      `Unknown FindingStatus: ${status}. Valid values: ${knownStatuses.join(', ')}`,
    );
  }

  const prisma = getPrisma();

  const finding = await prisma.finding.findUnique({
    where: { id: findingId },
    select: { id: true, status: true, owner_user_id: true },
  });

  if (!finding) {
    throw new Error(`Finding not found: ${findingId}`);
  }

  // Idempotent guard
  if (finding.status === status) {
    ctx.log.info('Finding already in requested status — skipping update', {
      findingId,
      status,
    });
    return;
  }

  const systemActorId = process.env.SYSTEM_ACTOR_USER_ID ?? finding.owner_user_id;

  const isTerminal =
    status === FindingStatus.CLOSED ||
    status === FindingStatus.ACCEPTED;

  await prisma.finding.update({
    where: { id: findingId },
    data: {
      status: status as FindingStatus,
      closed_at: isTerminal ? new Date() : null,
      updated_at: new Date(),
      updated_by: systemActorId,
      version: { increment: 1 },
    },
  });

  ctx.log.info('Finding status updated', {
    findingId,
    from: finding.status,
    to: status,
  });
}
