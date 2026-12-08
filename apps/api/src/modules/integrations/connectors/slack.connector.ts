import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance, AxiosError } from 'axios';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface SlackConfig {
  botToken: string;
  defaultChannel: string;
}

export interface SlackFinding {
  id: string;
  title: string;
  description?: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';
  status?: string;
  controlCode?: string;
  controlTitle?: string;
  resourceArn?: string;
  detectedAt?: string;
}

export interface SlackCompliancePosture {
  frameworkName: string;
  overallScore: number;
  totalControls: number;
  compliantControls: number;
  nonCompliantControls: number;
  notAssessedControls: number;
  criticalFindings: number;
  highFindings: number;
  mediumFindings: number;
  lowFindings: number;
  reportDate: string;
  dashboardUrl?: string;
}

interface SlackChannel {
  id: string;
  name: string;
  is_private: boolean;
  num_members: number;
}

const SEVERITY_COLOR_MAP: Record<string, string> = {
  CRITICAL: '#e01e5a',
  HIGH: '#ff6600',
  MEDIUM: '#f2c744',
  LOW: '#2eb886',
  INFORMATIONAL: '#36a64f',
};

const SEVERITY_EMOJI_MAP: Record<string, string> = {
  CRITICAL: ':rotating_light:',
  HIGH: ':warning:',
  MEDIUM: ':large_orange_diamond:',
  LOW: ':large_blue_diamond:',
  INFORMATIONAL: ':information_source:',
};

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class SlackConnectorService {
  private readonly logger = new Logger(SlackConnectorService.name);

  // ────────────────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────────────────

  /**
   * Verify bot token by calling Slack auth.test.
   */
  async testConnection(
    config: SlackConfig,
  ): Promise<{ success: boolean; team?: string; botUser?: string; error?: string }> {
    try {
      const client = this.createClient(config.botToken);
      const response = await this.withRetry(() => client.post('/auth.test'));

      if (!response.data.ok) {
        return { success: false, error: response.data.error ?? 'Unknown Slack error' };
      }

      this.logger.log(`Slack connection test successful. Team=${response.data.team}, User=${response.data.user}`);

      return {
        success: true,
        team: response.data.team,
        botUser: response.data.user,
      };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.warn(`Slack connection test failed: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Post a formatted finding/alert to a Slack channel using Block Kit.
   */
  async sendAlert(
    config: SlackConfig,
    channel: string,
    finding: SlackFinding,
  ): Promise<{ success: boolean; ts?: string; error?: string }> {
    try {
      const client = this.createClient(config.botToken);
      const targetChannel = channel || config.defaultChannel;
      const color = SEVERITY_COLOR_MAP[finding.severity] ?? '#cccccc';
      const emoji = SEVERITY_EMOJI_MAP[finding.severity] ?? '';

      const blocks = [
        {
          type: 'header',
          text: {
            type: 'plain_text',
            text: `${emoji} GRC Security Finding`,
            emoji: true,
          },
        },
        {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*Title:*\n${finding.title}` },
            { type: 'mrkdwn', text: `*Severity:*\n${finding.severity}` },
          ],
        },
        {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*Finding ID:*\n\`${finding.id}\`` },
            { type: 'mrkdwn', text: `*Status:*\n${finding.status ?? 'ACTIVE'}` },
          ],
        },
      ];

      if (finding.description) {
        blocks.push({
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*Description:*\n${finding.description.substring(0, 500)}` },
          ],
        });
      }

      if (finding.controlCode || finding.resourceArn) {
        const fields: Array<{ type: string; text: string }> = [];
        if (finding.controlCode) {
          fields.push({ type: 'mrkdwn', text: `*Control:*\n${finding.controlCode} - ${finding.controlTitle ?? ''}` });
        }
        if (finding.resourceArn) {
          fields.push({ type: 'mrkdwn', text: `*Resource:*\n\`${finding.resourceArn}\`` });
        }
        blocks.push({ type: 'section', fields });
      }

      blocks.push(
        { type: 'divider' } as any,
        {
          type: 'actions' as any,
          elements: [
            {
              type: 'button',
              text: { type: 'plain_text', text: 'View Finding', emoji: true },
              url: `https://app.secureline.io/findings/${finding.id}`,
              style: 'primary',
            },
            {
              type: 'button',
              text: { type: 'plain_text', text: 'Acknowledge', emoji: true },
              action_id: `ack_finding_${finding.id}`,
            },
          ],
        } as any,
      );

      const response = await this.withRetry(() =>
        client.post('/chat.postMessage', {
          channel: targetChannel,
          text: `[${finding.severity}] ${finding.title}`,
          blocks,
          attachments: [{ color, blocks: [] }],
        }),
      );

      if (!response.data.ok) {
        this.logger.warn(`Slack sendAlert failed: ${response.data.error}`);
        return { success: false, error: response.data.error };
      }

      this.logger.log(`Slack alert sent to ${targetChannel} for finding ${finding.id}`);
      return { success: true, ts: response.data.ts };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Slack sendAlert error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Send a weekly compliance summary to a Slack channel.
   */
  async sendComplianceUpdate(
    config: SlackConfig,
    channel: string,
    posture: SlackCompliancePosture,
  ): Promise<{ success: boolean; ts?: string; error?: string }> {
    try {
      const client = this.createClient(config.botToken);
      const targetChannel = channel || config.defaultChannel;

      const scoreEmoji = posture.overallScore >= 80 ? ':white_check_mark:' : posture.overallScore >= 60 ? ':warning:' : ':x:';

      const blocks = [
        {
          type: 'header',
          text: {
            type: 'plain_text',
            text: ':bar_chart: Weekly Compliance Report',
            emoji: true,
          },
        },
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*Framework:* ${posture.frameworkName}\n*Report Date:* ${posture.reportDate}`,
          },
        },
        {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*Overall Score:*\n${scoreEmoji} ${posture.overallScore}%` },
            { type: 'mrkdwn', text: `*Total Controls:*\n${posture.totalControls}` },
          ],
        },
        {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*Compliant:*\n:white_check_mark: ${posture.compliantControls}` },
            { type: 'mrkdwn', text: `*Non-Compliant:*\n:x: ${posture.nonCompliantControls}` },
          ],
        },
        {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*Not Assessed:*\n:grey_question: ${posture.notAssessedControls}` },
          ],
        },
        { type: 'divider' },
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text:
              '*Open Findings Summary:*\n' +
              `:rotating_light: Critical: ${posture.criticalFindings}  |  ` +
              `:warning: High: ${posture.highFindings}  |  ` +
              `:large_orange_diamond: Medium: ${posture.mediumFindings}  |  ` +
              `:large_blue_diamond: Low: ${posture.lowFindings}`,
          },
        },
      ];

      if (posture.dashboardUrl) {
        blocks.push({
          type: 'actions' as any,
          elements: [
            {
              type: 'button',
              text: { type: 'plain_text', text: 'View Dashboard', emoji: true },
              url: posture.dashboardUrl,
              style: 'primary',
            },
          ],
        } as any);
      }

      const response = await this.withRetry(() =>
        client.post('/chat.postMessage', {
          channel: targetChannel,
          text: `Compliance Report: ${posture.frameworkName} — Score: ${posture.overallScore}%`,
          blocks,
        }),
      );

      if (!response.data.ok) {
        return { success: false, error: response.data.error };
      }

      this.logger.log(`Compliance update sent to ${targetChannel} for ${posture.frameworkName}`);
      return { success: true, ts: response.data.ts };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Slack sendComplianceUpdate error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * List available Slack channels the bot can post to.
   */
  async listChannels(
    config: SlackConfig,
  ): Promise<{ success: boolean; channels?: SlackChannel[]; error?: string }> {
    try {
      const client = this.createClient(config.botToken);
      const channels: SlackChannel[] = [];
      let cursor: string | undefined;

      do {
        const response = await this.withRetry(() =>
          client.post('/conversations.list', {
            types: 'public_channel,private_channel',
            exclude_archived: true,
            limit: 200,
            cursor,
          }),
        );

        if (!response.data.ok) {
          return { success: false, error: response.data.error };
        }

        for (const ch of response.data.channels ?? []) {
          channels.push({
            id: ch.id,
            name: ch.name,
            is_private: ch.is_private ?? false,
            num_members: ch.num_members ?? 0,
          });
        }

        cursor = response.data.response_metadata?.next_cursor;
      } while (cursor);

      this.logger.log(`Listed ${channels.length} Slack channels`);
      return { success: true, channels };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Slack listChannels error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Create a dedicated Slack channel for a critical finding incident.
   */
  async createIncidentChannel(
    config: SlackConfig,
    findingId: string,
    title: string,
  ): Promise<{ success: boolean; channelId?: string; channelName?: string; error?: string }> {
    try {
      const client = this.createClient(config.botToken);

      // Sanitize channel name: lowercase, alphanumeric + hyphens, max 80 chars
      const sanitized = title
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .substring(0, 60);

      const channelName = `inc-${sanitized}-${findingId.substring(0, 8)}`;

      const response = await this.withRetry(() =>
        client.post('/conversations.create', {
          name: channelName,
          is_private: false,
        }),
      );

      if (!response.data.ok) {
        // If channel already exists, return existing
        if (response.data.error === 'name_taken') {
          this.logger.warn(`Incident channel ${channelName} already exists`);
          return { success: true, channelName, error: 'Channel already exists' };
        }
        return { success: false, error: response.data.error };
      }

      const channelId = response.data.channel.id;

      // Set channel topic and purpose
      await Promise.allSettled([
        this.withRetry(() =>
          client.post('/conversations.setTopic', {
            channel: channelId,
            topic: `Incident for finding: ${title} (${findingId})`,
          }),
        ),
        this.withRetry(() =>
          client.post('/conversations.setPurpose', {
            channel: channelId,
            purpose: `Dedicated incident channel for GRC finding ${findingId}. Created automatically by SecureLine GRC.`,
          }),
        ),
      ]);

      // Post initial incident context
      await this.withRetry(() =>
        client.post('/chat.postMessage', {
          channel: channelId,
          text: `Incident channel created for finding: ${title}`,
          blocks: [
            {
              type: 'header',
              text: { type: 'plain_text', text: ':rotating_light: Incident Channel', emoji: true },
            },
            {
              type: 'section',
              text: {
                type: 'mrkdwn',
                text:
                  `This channel was automatically created for finding *${title}*.\n\n` +
                  `*Finding ID:* \`${findingId}\`\n` +
                  `*Created:* <!date^${Math.floor(Date.now() / 1000)}^{date_short_pretty} at {time}|${new Date().toISOString()}>`,
              },
            },
            {
              type: 'actions',
              elements: [
                {
                  type: 'button',
                  text: { type: 'plain_text', text: 'View Finding', emoji: true },
                  url: `https://app.secureline.io/findings/${findingId}`,
                  style: 'primary',
                },
              ],
            },
          ],
        }),
      );

      this.logger.log(`Incident channel created: ${channelName} (${channelId}) for finding ${findingId}`);
      return { success: true, channelId, channelName };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Slack createIncidentChannel error: ${message}`);
      return { success: false, error: message };
    }
  }

  // ────────────────────────────────────────────────────────
  // Private helpers
  // ────────────────────────────────────────────────────────

  private createClient(botToken: string): AxiosInstance {
    return axios.create({
      baseURL: 'https://slack.com/api',
      headers: {
        Authorization: `Bearer ${botToken}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      timeout: 15000,
    });
  }

  private async withRetry<T>(fn: () => Promise<T>, retries = MAX_RETRIES): Promise<T> {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        return await fn();
      } catch (error: unknown) {
        const isRetryable = this.isRetryableError(error);
        if (!isRetryable || attempt === retries) {
          throw error;
        }

        const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
        this.logger.warn(`Slack API retry ${attempt}/${retries} after ${delay}ms`);
        await this.sleep(delay);
      }
    }
    throw new Error('Retry exhausted');
  }

  private isRetryableError(error: unknown): boolean {
    if (error instanceof AxiosError) {
      const status = error.response?.status;
      return status === 429 || status === 500 || status === 502 || status === 503 || !status;
    }
    return false;
  }

  private extractErrorMessage(error: unknown): string {
    if (error instanceof AxiosError) {
      return error.response?.data?.error ?? error.message;
    }
    return error instanceof Error ? error.message : String(error);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
