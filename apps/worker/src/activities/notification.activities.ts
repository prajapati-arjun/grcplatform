// ============================================================
// Secureline GRC — Notification Activities
//
// All side-effectful notification operations executed by
// Temporal activities (email + in-app + escalation).
// ============================================================

import { Context } from '@temporalio/activity';
import nodemailer from 'nodemailer';
import { PrismaClient } from '@prisma/client';
import { NotificationType } from '@grc/types';

// ============================================================
// INFRASTRUCTURE SETUP (lazy-initialised singletons)
// ============================================================

let _prisma: PrismaClient | null = null;
let _transporter: nodemailer.Transporter | null = null;

function getPrisma(): PrismaClient {
  if (!_prisma) {
    _prisma = new PrismaClient({
      log: ['warn', 'error'],
    });
  }
  return _prisma;
}

function getTransporter(): nodemailer.Transporter {
  if (!_transporter) {
    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = Number(process.env.SMTP_PORT ?? '587');
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const smtpSecure = process.env.SMTP_SECURE === 'true';

    if (!smtpHost) {
      throw new Error('SMTP_HOST environment variable is required');
    }

    _transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth:
        smtpUser && smtpPass
          ? { user: smtpUser, pass: smtpPass }
          : undefined,
    });
  }
  return _transporter;
}

const FROM_ADDRESS =
  process.env.SMTP_FROM ?? 'GRC Platform <noreply@secureline.io>';

// ============================================================
// TYPE EXPORT (used by proxyActivities in workflows)
// ============================================================

export interface NotificationActivities {
  sendEmailNotification(to: string, subject: string, body: string): Promise<void>;
  sendInAppNotification(
    userId: string,
    type: string,
    title: string,
    body: string,
    entityType: string,
    entityId: string,
  ): Promise<void>;
  sendEscalation(
    managerId: string,
    entityType: string,
    entityId: string,
    reason: string,
  ): Promise<void>;
}

// ============================================================
// ACTIVITIES
// ============================================================

/**
 * Sends a plain-text email via the configured SMTP transport.
 *
 * Temporal will retry this activity automatically on transient
 * SMTP failures. Permanent failures (e.g. invalid address)
 * should throw `InvalidRecipientError` to skip retries.
 */
export async function sendEmailNotification(
  to: string,
  subject: string,
  body: string,
): Promise<void> {
  const ctx = Context.current();

  ctx.log.info('Sending email notification', {
    to,
    subject,
    attempt: ctx.info.attempt,
  });

  // Validate recipient to avoid retrying on permanent failures
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    const err = new Error(`Invalid recipient email address: ${to}`);
    err.name = 'InvalidRecipientError';
    throw err;
  }

  const transporter = getTransporter();

  await transporter.sendMail({
    from: FROM_ADDRESS,
    to,
    subject,
    text: body,
    // HTML variant: wrap plain-text in minimal pre-formatted layout
    html: `<html><body><pre style="font-family:sans-serif;font-size:14px;line-height:1.6;">${escapeHtml(body)}</pre></body></html>`,
  });

  ctx.log.info('Email sent successfully', { to, subject });
}

/**
 * Persists an in-app notification record in the database.
 * The frontend reads these via polling or websocket push.
 */
export async function sendInAppNotification(
  userId: string,
  type: string,
  title: string,
  body: string,
  entityType: string,
  entityId: string,
): Promise<void> {
  const ctx = Context.current();

  ctx.log.info('Creating in-app notification', {
    userId,
    type,
    entityType,
    entityId,
    attempt: ctx.info.attempt,
  });

  // Resolve the user's tenant_id — required for RLS compatibility
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      user_tenants: {
        where: { is_default: true },
        take: 1,
      },
    },
  });

  if (!user) {
    ctx.log.warn('User not found for in-app notification — skipping', { userId });
    return;
  }

  const tenantId = user.user_tenants[0]?.tenant_id;
  if (!tenantId) {
    ctx.log.warn('No default tenant found for user — skipping notification', { userId });
    return;
  }

  const notifType = Object.values(NotificationType).includes(type as NotificationType)
    ? (type as NotificationType)
    : NotificationType.SYSTEM;

  await prisma.notification.create({
    data: {
      tenant_id: tenantId,
      user_id: userId,
      type: notifType,
      title,
      body,
      entity_type: entityType,
      entity_id: entityId,
    },
  });

  ctx.log.info('In-app notification created', { userId, type, entityId });
}

/**
 * Sends an escalation notification to a manager or admin.
 * Creates both an in-app notification and an email.
 */
export async function sendEscalation(
  managerId: string,
  entityType: string,
  entityId: string,
  reason: string,
): Promise<void> {
  const ctx = Context.current();

  ctx.log.warn('Sending escalation', {
    managerId,
    entityType,
    entityId,
    reason,
    attempt: ctx.info.attempt,
  });

  const prisma = getPrisma();

  const manager = await prisma.user.findUnique({
    where: { id: managerId },
    include: {
      user_tenants: {
        where: { is_default: true },
        take: 1,
      },
    },
  });

  if (!manager) {
    ctx.log.error('Manager not found for escalation — cannot escalate', { managerId });
    return;
  }

  const tenantId = manager.user_tenants[0]?.tenant_id;

  // In-app escalation notification
  if (tenantId) {
    await prisma.notification.create({
      data: {
        tenant_id: tenantId,
        user_id: managerId,
        type: NotificationType.SYSTEM,
        title: '[ESCALATION] Action Required',
        body: reason,
        entity_type: entityType,
        entity_id: entityId,
      },
    });
  }

  // Email escalation
  const emailBody = buildEscalationEmailBody(
    manager.first_name,
    entityType,
    entityId,
    reason,
  );

  await sendEmailNotification(
    manager.email,
    `[GRC ESCALATION] ${entityType.toUpperCase()} — Action Required`,
    emailBody,
  );

  ctx.log.warn('Escalation sent', {
    managerId,
    managerEmail: manager.email,
    entityType,
    entityId,
  });
}

// ============================================================
// HELPERS
// ============================================================

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEscalationEmailBody(
  managerName: string,
  entityType: string,
  entityId: string,
  reason: string,
): string {
  return `
Dear ${managerName},

The following item has been escalated and requires your immediate attention.

Entity Type: ${entityType}
Entity ID:   ${entityId}
Reason:      ${reason}

Please log in to the GRC portal to review and take appropriate action.

This is an automated escalation — do not reply.
`.trim();
}
