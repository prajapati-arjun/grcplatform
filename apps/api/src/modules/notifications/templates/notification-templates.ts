/**
 * Notification templates for Email (HTML) and Slack (Block Kit) channels.
 * Each NotificationType maps to a template generator that accepts notification data.
 */

export enum NotificationType {
  CONTROL_TEST_DUE = 'CONTROL_TEST_DUE',
  RISK_REVIEW_DUE = 'RISK_REVIEW_DUE',
  AUDIT_ASSIGNED = 'AUDIT_ASSIGNED',
  FINDING_ASSIGNED = 'FINDING_ASSIGNED',
  EVIDENCE_REQUESTED = 'EVIDENCE_REQUESTED',
  EXCEPTION_APPROVED = 'EXCEPTION_APPROVED',
  EXCEPTION_REJECTED = 'EXCEPTION_REJECTED',
  CAPA_OVERDUE = 'CAPA_OVERDUE',
  SYSTEM = 'SYSTEM',
  // Transactional (pre-auth) — used by the self-serve signup flow.
  EMAIL_VERIFY = 'EMAIL_VERIFY',
  PASSWORD_RESET = 'PASSWORD_RESET',
}

export interface NotificationData {
  title: string;
  message: string;
  type?: string;
  entityType?: string;
  entityId?: string;
  actionUrl?: string;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
}

// ─── Severity color mapping ────────────────────────────────────────────────

export const SEVERITY_COLORS: Record<string, string> = {
  critical: '#E53E3E',
  high: '#ED8936',
  medium: '#ECC94B',
  low: '#48BB78',
  info: '#4299E1',
};

export function getSeverityColor(type?: string): string {
  if (!type) return SEVERITY_COLORS.info;
  const lower = type.toLowerCase();
  if (lower.includes('overdue') || lower.includes('critical')) return SEVERITY_COLORS.critical;
  if (lower.includes('rejected') || lower.includes('finding')) return SEVERITY_COLORS.high;
  if (lower.includes('due') || lower.includes('requested')) return SEVERITY_COLORS.medium;
  if (lower.includes('approved') || lower.includes('assigned')) return SEVERITY_COLORS.low;
  return SEVERITY_COLORS.info;
}

// ─── Email HTML Templates ──────────────────────────────────────────────────

function baseEmailHtml(title: string, body: string, actionUrl?: string): string {
  const actionButton = actionUrl
    ? `<div style="margin-top:24px;text-align:center;">
        <a href="${actionUrl}" style="display:inline-block;padding:12px 24px;background-color:#4F46E5;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">
          View Details
        </a>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background-color:#F7FAFC;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F7FAFC;padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="background-color:#FFFFFF;border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,0.1);overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color:#1A202C;padding:24px 32px;">
              <h1 style="margin:0;color:#FFFFFF;font-size:18px;font-weight:600;">Secureline GRC</h1>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:32px;">
              <h2 style="margin:0 0 16px;color:#1A202C;font-size:20px;font-weight:600;">${title}</h2>
              <div style="color:#4A5568;font-size:15px;line-height:1.6;">
                ${body}
              </div>
              ${actionButton}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:16px 32px;border-top:1px solid #E2E8F0;background-color:#F7FAFC;">
              <p style="margin:0;color:#A0AEC0;font-size:12px;text-align:center;">
                This notification was sent by Secureline GRC. Do not reply to this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export const EMAIL_TEMPLATES: Record<string, (data: NotificationData) => { subject: string; html: string }> = {
  [NotificationType.CONTROL_TEST_DUE]: (data) => ({
    subject: `[Action Required] Control Test Due: ${data.title}`,
    html: baseEmailHtml(
      'Control Test Due',
      `<p>A control test is due and requires your attention.</p>
       <p><strong>${data.title}</strong></p>
       <p>${data.message}</p>`,
      data.actionUrl,
    ),
  }),

  [NotificationType.RISK_REVIEW_DUE]: (data) => ({
    subject: `[Action Required] Risk Review Due: ${data.title}`,
    html: baseEmailHtml(
      'Risk Review Due',
      `<p>A risk review is scheduled and requires your assessment.</p>
       <p><strong>${data.title}</strong></p>
       <p>${data.message}</p>`,
      data.actionUrl,
    ),
  }),

  [NotificationType.AUDIT_ASSIGNED]: (data) => ({
    subject: `[New Assignment] Audit Assigned: ${data.title}`,
    html: baseEmailHtml(
      'Audit Assigned to You',
      `<p>You have been assigned to an audit.</p>
       <p><strong>${data.title}</strong></p>
       <p>${data.message}</p>`,
      data.actionUrl,
    ),
  }),

  [NotificationType.FINDING_ASSIGNED]: (data) => ({
    subject: `[New Assignment] Finding Assigned: ${data.title}`,
    html: baseEmailHtml(
      'Finding Assigned to You',
      `<p>A finding has been assigned to you for remediation.</p>
       <p><strong>${data.title}</strong></p>
       <p>${data.message}</p>`,
      data.actionUrl,
    ),
  }),

  [NotificationType.EVIDENCE_REQUESTED]: (data) => ({
    subject: `[Evidence Needed] ${data.title}`,
    html: baseEmailHtml(
      'Evidence Requested',
      `<p>Evidence has been requested for a control or audit item.</p>
       <p><strong>${data.title}</strong></p>
       <p>${data.message}</p>`,
      data.actionUrl,
    ),
  }),

  [NotificationType.EXCEPTION_APPROVED]: (data) => ({
    subject: `[Approved] Exception: ${data.title}`,
    html: baseEmailHtml(
      'Exception Approved',
      `<p>Your exception request has been approved.</p>
       <p><strong>${data.title}</strong></p>
       <p>${data.message}</p>`,
      data.actionUrl,
    ),
  }),

  [NotificationType.EXCEPTION_REJECTED]: (data) => ({
    subject: `[Rejected] Exception: ${data.title}`,
    html: baseEmailHtml(
      'Exception Rejected',
      `<p>Your exception request has been rejected.</p>
       <p><strong>${data.title}</strong></p>
       <p>${data.message}</p>`,
      data.actionUrl,
    ),
  }),

  [NotificationType.CAPA_OVERDUE]: (data) => ({
    subject: `[Overdue] CAPA Action: ${data.title}`,
    html: baseEmailHtml(
      'CAPA Action Overdue',
      `<p style="color:#E53E3E;font-weight:600;">A corrective/preventive action is overdue and requires immediate attention.</p>
       <p><strong>${data.title}</strong></p>
       <p>${data.message}</p>`,
      data.actionUrl,
    ),
  }),

  [NotificationType.SYSTEM]: (data) => ({
    subject: `[System] ${data.title}`,
    html: baseEmailHtml(
      'System Notification',
      `<p>${data.message}</p>`,
      data.actionUrl,
    ),
  }),

  // Sent at the end of POST /v1/auth/signup. The actionUrl is the
  // single-use verification link with the raw token in the query string.
  [NotificationType.EMAIL_VERIFY]: (data) => ({
    subject: 'Confirm your Secureline GRC account',
    html: baseEmailHtml(
      'One last step — confirm your email',
      `<p>Welcome to Secureline GRC.</p>
       <p>${data.message}</p>
       <p>Click the button below to activate your account. The link is valid for 24 hours and can be used only once.</p>
       <p style="color:#64748b;font-size:13px;">If you didn't sign up for Secureline GRC, you can safely ignore this email — no account will be created without confirmation.</p>`,
      data.actionUrl,
    ),
  }),

  // Sent when the user clicks "forgot password". The actionUrl is the
  // password-reset link with the raw token in the query string.
  [NotificationType.PASSWORD_RESET]: (data) => ({
    subject: 'Reset your Secureline GRC password',
    html: baseEmailHtml(
      'Password reset request',
      `<p>${data.message}</p>
       <p>Click the button below to set a new password. The link is valid for 1 hour and can be used only once.</p>
       <p style="color:#64748b;font-size:13px;">If you didn't request a password reset, you can ignore this email — your password will not change.</p>`,
      data.actionUrl,
    ),
  }),
};

// ─── Slack Block Kit Templates ─────────────────────────────────────────────

export function buildSlackBlocks(data: NotificationData): Record<string, unknown> {
  const color = getSeverityColor(data.type);
  const timestamp = data.createdAt
    ? new Date(data.createdAt).toISOString()
    : new Date().toISOString();

  const blocks: Record<string, unknown>[] = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: data.title,
        emoji: true,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: data.message,
      },
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `*Type:* ${data.type ?? 'INFO'} | *Time:* ${timestamp}`,
        },
      ],
    },
  ];

  if (data.entityType && data.entityId) {
    blocks.push({
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `*Entity:* ${data.entityType} \`${data.entityId}\``,
        },
      ],
    });
  }

  if (data.actionUrl) {
    blocks.push({
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: {
            type: 'plain_text',
            text: 'View Details',
            emoji: true,
          },
          url: data.actionUrl,
          style: 'primary',
        },
      ],
    });
  }

  blocks.push({ type: 'divider' });

  return {
    attachments: [
      {
        color,
        blocks,
      },
    ],
  };
}

// ─── Teams Adaptive Card Templates ─────────────────────────────────────────

export function buildTeamsAdaptiveCard(data: NotificationData): Record<string, unknown> {
  const color = getSeverityColor(data.type);
  const body: Record<string, unknown>[] = [
    {
      type: 'TextBlock',
      size: 'Large',
      weight: 'Bolder',
      text: data.title,
      wrap: true,
    },
    {
      type: 'TextBlock',
      text: data.message,
      wrap: true,
    },
    {
      type: 'FactSet',
      facts: [
        { title: 'Type', value: data.type ?? 'INFO' },
        ...(data.entityType ? [{ title: 'Entity', value: `${data.entityType} (${data.entityId ?? 'N/A'})` }] : []),
        { title: 'Time', value: (data.createdAt ? new Date(data.createdAt).toISOString() : new Date().toISOString()) },
      ],
    },
  ];

  const actions: Record<string, unknown>[] = [];
  if (data.actionUrl) {
    actions.push({
      type: 'Action.OpenUrl',
      title: 'View Details',
      url: data.actionUrl,
    });
  }

  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          msteams: {
            width: 'Full',
            themeColor: color,
          },
          body,
          actions,
        },
      },
    ],
  };
}

// ─── Generic webhook payload ───────────────────────────────────────────────

export function buildWebhookPayload(data: NotificationData): Record<string, unknown> {
  return {
    event: 'notification',
    timestamp: new Date().toISOString(),
    data: {
      title: data.title,
      message: data.message,
      type: data.type ?? 'INFO',
      entityType: data.entityType ?? null,
      entityId: data.entityId ?? null,
      actionUrl: data.actionUrl ?? null,
      metadata: data.metadata ?? {},
    },
  };
}
