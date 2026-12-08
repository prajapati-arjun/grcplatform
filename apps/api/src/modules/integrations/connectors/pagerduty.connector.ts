import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance, AxiosError } from 'axios';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface PagerDutyConfig {
  apiToken: string;
  routingKey: string;
  serviceId: string;
}

export interface PagerDutyFinding {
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

interface PagerDutyService {
  id: string;
  name: string;
  description?: string;
  status: string;
  escalation_policy: {
    id: string;
    summary: string;
  };
}

interface PagerDutyEscalationPolicy {
  id: string;
  name: string;
  description?: string;
  num_loops: number;
}

type PdSeverity = 'critical' | 'error' | 'warning' | 'info';

const SEVERITY_MAP: Record<string, PdSeverity> = {
  CRITICAL: 'critical',
  HIGH: 'error',
  MEDIUM: 'warning',
  LOW: 'info',
  INFORMATIONAL: 'info',
};

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;
const PD_EVENTS_API_URL = 'https://events.pagerduty.com/v2';
const PD_REST_API_URL = 'https://api.pagerduty.com';

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class PagerDutyConnectorService {
  private readonly logger = new Logger(PagerDutyConnectorService.name);

  // ────────────────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────────────────

  /**
   * Verify PagerDuty API token by listing abilities.
   */
  async testConnection(
    config: PagerDutyConfig,
  ): Promise<{ success: boolean; accountName?: string; error?: string }> {
    try {
      const client = this.createRestClient(config.apiToken);

      // Verify token by fetching current user / abilities
      const response = await this.withRetry(() => client.get('/users/me'));

      this.logger.log(`PagerDuty connection test successful. User=${response.data.user.name}`);

      return {
        success: true,
        accountName: response.data.user.name,
      };
    } catch (error: unknown) {
      // If /users/me fails, try /abilities as a fallback
      try {
        const client = this.createRestClient(config.apiToken);
        const response = await this.withRetry(() => client.get('/abilities'));

        this.logger.log('PagerDuty connection test successful (via abilities endpoint)');
        return { success: true, accountName: 'Verified' };
      } catch (fallbackError: unknown) {
        const message = this.extractErrorMessage(error);
        this.logger.warn(`PagerDuty connection test failed: ${message}`);
        return { success: false, error: message };
      }
    }
  }

  /**
   * Trigger a PagerDuty incident for a critical/high finding.
   * Uses dedup_key = finding ID to prevent duplicate incidents.
   */
  async triggerAlert(
    config: PagerDutyConfig,
    finding: PagerDutyFinding,
  ): Promise<{ success: boolean; dedupKey?: string; status?: string; error?: string }> {
    try {
      const severity = SEVERITY_MAP[finding.severity] ?? 'info';
      const dedupKey = `grc-finding-${finding.id}`;

      const payload = {
        routing_key: config.routingKey,
        event_action: 'trigger',
        dedup_key: dedupKey,
        payload: {
          summary: `[${finding.severity}] ${finding.title}`.substring(0, 1024),
          source: 'SecureLine GRC Platform',
          severity,
          timestamp: finding.detectedAt ?? new Date().toISOString(),
          component: finding.controlCode ?? 'GRC',
          group: 'security-findings',
          class: finding.severity,
          custom_details: {
            finding_id: finding.id,
            title: finding.title,
            description: finding.description?.substring(0, 2000),
            severity: finding.severity,
            status: finding.status ?? 'ACTIVE',
            control_code: finding.controlCode,
            control_title: finding.controlTitle,
            resource_arn: finding.resourceArn,
            detected_at: finding.detectedAt,
            grc_url: `https://app.secureline.io/findings/${finding.id}`,
          },
        },
        links: [
          {
            href: `https://app.secureline.io/findings/${finding.id}`,
            text: 'View Finding in GRC Platform',
          },
        ],
        images: [],
      };

      const response = await this.withRetry(() =>
        axios.post(`${PD_EVENTS_API_URL}/enqueue`, payload, {
          headers: { 'Content-Type': 'application/json' },
          timeout: 15000,
        }),
      );

      this.logger.log(
        `PagerDuty alert triggered for finding ${finding.id}. ` +
          `DedupKey=${dedupKey}, Status=${response.data.status}`,
      );

      return {
        success: true,
        dedupKey,
        status: response.data.status,
      };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`PagerDuty triggerAlert error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Resolve a PagerDuty alert when a finding is closed/resolved.
   */
  async resolveAlert(
    config: PagerDutyConfig,
    findingId: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const dedupKey = `grc-finding-${findingId}`;

      const payload = {
        routing_key: config.routingKey,
        event_action: 'resolve',
        dedup_key: dedupKey,
      };

      await this.withRetry(() =>
        axios.post(`${PD_EVENTS_API_URL}/enqueue`, payload, {
          headers: { 'Content-Type': 'application/json' },
          timeout: 15000,
        }),
      );

      this.logger.log(`PagerDuty alert resolved for finding ${findingId}. DedupKey=${dedupKey}`);

      return { success: true };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`PagerDuty resolveAlert error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Acknowledge a PagerDuty alert when a finding is in remediation.
   */
  async acknowledgeAlert(
    config: PagerDutyConfig,
    findingId: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const dedupKey = `grc-finding-${findingId}`;

      const payload = {
        routing_key: config.routingKey,
        event_action: 'acknowledge',
        dedup_key: dedupKey,
      };

      await this.withRetry(() =>
        axios.post(`${PD_EVENTS_API_URL}/enqueue`, payload, {
          headers: { 'Content-Type': 'application/json' },
          timeout: 15000,
        }),
      );

      this.logger.log(`PagerDuty alert acknowledged for finding ${findingId}. DedupKey=${dedupKey}`);

      return { success: true };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`PagerDuty acknowledgeAlert error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * List PagerDuty services for configuration.
   */
  async getServices(
    config: PagerDutyConfig,
  ): Promise<{ success: boolean; services?: PagerDutyService[]; error?: string }> {
    try {
      const client = this.createRestClient(config.apiToken);
      const services: PagerDutyService[] = [];
      let offset = 0;
      let more = true;

      while (more) {
        const response = await this.withRetry(() =>
          client.get('/services', {
            params: {
              limit: 100,
              offset,
              'include[]': 'escalation_policies',
            },
          }),
        );

        for (const svc of response.data.services ?? []) {
          services.push({
            id: svc.id,
            name: svc.name,
            description: svc.description,
            status: svc.status,
            escalation_policy: {
              id: svc.escalation_policy?.id,
              summary: svc.escalation_policy?.summary,
            },
          });
        }

        more = response.data.more ?? false;
        offset += 100;
      }

      this.logger.log(`Listed ${services.length} PagerDuty services`);
      return { success: true, services };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`PagerDuty getServices error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * List PagerDuty escalation policies for configuration.
   */
  async getEscalationPolicies(
    config: PagerDutyConfig,
  ): Promise<{ success: boolean; policies?: PagerDutyEscalationPolicy[]; error?: string }> {
    try {
      const client = this.createRestClient(config.apiToken);
      const policies: PagerDutyEscalationPolicy[] = [];
      let offset = 0;
      let more = true;

      while (more) {
        const response = await this.withRetry(() =>
          client.get('/escalation_policies', {
            params: { limit: 100, offset },
          }),
        );

        for (const policy of response.data.escalation_policies ?? []) {
          policies.push({
            id: policy.id,
            name: policy.name,
            description: policy.description,
            num_loops: policy.num_loops,
          });
        }

        more = response.data.more ?? false;
        offset += 100;
      }

      this.logger.log(`Listed ${policies.length} PagerDuty escalation policies`);
      return { success: true, policies };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`PagerDuty getEscalationPolicies error: ${message}`);
      return { success: false, error: message };
    }
  }

  // ────────────────────────────────────────────────────────
  // Private helpers
  // ────────────────────────────────────────────────────────

  private createRestClient(apiToken: string): AxiosInstance {
    return axios.create({
      baseURL: PD_REST_API_URL,
      headers: {
        Authorization: `Token token=${apiToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/vnd.pagerduty+json;version=2',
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
        this.logger.warn(`PagerDuty API retry ${attempt}/${retries} after ${delay}ms`);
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
      const data = error.response?.data;
      if (data?.error?.message) return data.error.message;
      if (data?.error?.errors?.length) return data.error.errors.join('; ');
      return error.message;
    }
    return error instanceof Error ? error.message : String(error);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
