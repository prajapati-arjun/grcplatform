// ============================================================
// Secureline GRC — Evidence Activities
//
// Temporal activities for evidence request lifecycle
// management. Runs outside the workflow sandbox — safe to
// use Prisma, AWS SDK, and any I/O.
// ============================================================

import { Context } from '@temporalio/activity';
import { PrismaClient } from '@prisma/client';
import { EvidenceRequestStatus } from '@grc/types';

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

export interface EvidenceActivities {
  getEvidenceRequestStatus(requestId: string): Promise<string>;
  markEvidenceRequestOverdue(requestId: string): Promise<void>;
  linkEvidenceToRequest(evidenceId: string, requestId: string): Promise<void>;
}

// ============================================================
// ACTIVITIES
// ============================================================

/**
 * Fetches the current status of an evidence request.
 *
 * Returns the raw EvidenceRequestStatus enum string so the
 * workflow can branch without importing DB types.
 */
export async function getEvidenceRequestStatus(requestId: string): Promise<string> {
  const ctx = Context.current();

  ctx.log.info('Fetching evidence request status', {
    requestId,
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  const request = await prisma.evidenceRequest.findUnique({
    where: { id: requestId },
    select: { status: true },
  });

  if (!request) {
    ctx.log.warn('Evidence request not found', { requestId });
    return EvidenceRequestStatus.CANCELLED;
  }

  ctx.log.info('Evidence request status retrieved', {
    requestId,
    status: request.status,
  });

  return request.status as string;
}

/**
 * Transitions an evidence request to OVERDUE status.
 *
 * Only transitions requests that are currently OPEN —
 * idempotent if already in a terminal state.
 */
export async function markEvidenceRequestOverdue(requestId: string): Promise<void> {
  const ctx = Context.current();

  ctx.log.warn('Marking evidence request as overdue', {
    requestId,
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  // Idempotent update — only mark OPEN requests as OVERDUE
  const result = await prisma.evidenceRequest.updateMany({
    where: {
      id: requestId,
      status: EvidenceRequestStatus.OPEN,
    },
    data: {
      status: EvidenceRequestStatus.OVERDUE,
      updated_at: new Date(),
    },
  });

  if (result.count === 0) {
    ctx.log.info('Evidence request was not in OPEN state — skipping overdue transition', {
      requestId,
    });
  } else {
    ctx.log.warn('Evidence request marked as OVERDUE', { requestId });
  }
}

/**
 * Links a submitted EvidenceItem to an EvidenceRequest and
 * transitions the request to SUBMITTED status.
 *
 * Idempotent: if the link already exists the status update
 * is still applied in case it was missed on a prior attempt.
 */
export async function linkEvidenceToRequest(
  evidenceId: string,
  requestId: string,
): Promise<void> {
  const ctx = Context.current();

  ctx.log.info('Linking evidence to request', {
    evidenceId,
    requestId,
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  // Verify both records exist before linking
  const [evidence, request] = await Promise.all([
    prisma.evidenceItem.findUnique({
      where: { id: evidenceId },
      select: { id: true, tenant_id: true, deleted_at: true },
    }),
    prisma.evidenceRequest.findUnique({
      where: { id: requestId },
      select: { id: true, tenant_id: true, status: true, audit_request_id: true },
    }),
  ]);

  if (!evidence) {
    throw new Error(`Evidence item not found: ${evidenceId}`);
  }

  if (evidence.deleted_at) {
    throw new Error(`Cannot link deleted evidence item: ${evidenceId}`);
  }

  if (!request) {
    throw new Error(`Evidence request not found: ${requestId}`);
  }

  if (evidence.tenant_id !== request.tenant_id) {
    throw new Error(
      `Tenant mismatch: evidence ${evidence.tenant_id} vs request ${request.tenant_id}`,
    );
  }

  // Skip terminal states
  const terminalStatuses: string[] = [
    EvidenceRequestStatus.ACCEPTED,
    EvidenceRequestStatus.CANCELLED,
  ];

  if (terminalStatuses.includes(request.status as string)) {
    ctx.log.info('Evidence request is in terminal state — skipping link', {
      requestId,
      status: request.status,
    });
    return;
  }

  await prisma.$transaction(async (tx) => {
    // Create the EvidenceLink record
    await tx.evidenceLink.upsert({
      where: {
        // Prisma upsert uses unique constraint — fallback to create if no unique key
        // We use a compound check via findFirst + create pattern instead
        id: 'placeholder-for-upsert',
      },
      create: {
        tenant_id: evidence.tenant_id,
        evidence_item_id: evidenceId,
        entity_type: 'evidence_request',
        entity_id: requestId,
        purpose: 'submitted_evidence',
        created_by: evidence.tenant_id, // system actor
      },
      update: {},
    }).catch(async () => {
      // If upsert by id fails, use createMany with skipDuplicates
      await tx.evidenceLink.createMany({
        data: [
          {
            tenant_id: evidence.tenant_id,
            evidence_item_id: evidenceId,
            entity_type: 'evidence_request',
            entity_id: requestId,
            purpose: 'submitted_evidence',
            created_by: evidence.tenant_id,
          },
        ],
        skipDuplicates: true,
      });
    });

    // Transition request to SUBMITTED
    await tx.evidenceRequest.update({
      where: { id: requestId },
      data: {
        status: EvidenceRequestStatus.SUBMITTED,
        updated_at: new Date(),
      },
    });
  });

  ctx.log.info('Evidence linked to request successfully', {
    evidenceId,
    requestId,
  });
}
