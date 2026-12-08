import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance, AxiosError } from 'axios';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface ServiceNowConfig {
  instanceUrl: string;
  username: string;
  password: string;
  assignmentGroup: string;
}

export interface ServiceNowFinding {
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

export interface ServiceNowControlChange {
  controlId: string;
  controlCode: string;
  controlTitle: string;
  changeType: string;
  description: string;
  justification: string;
  requestedBy?: string;
  implementationPlan?: string;
  rollbackPlan?: string;
  riskAssessment?: string;
}

export interface ServiceNowRisk {
  id: string;
  title: string;
  description: string;
  category: string;
  likelihood: number;
  impact: number;
  riskScore: number;
  owner?: string;
  mitigationPlan?: string;
}

interface AssignmentGroup {
  sys_id: string;
  name: string;
  description?: string;
}

const SEVERITY_PRIORITY_MAP: Record<string, number> = {
  CRITICAL: 1,
  HIGH: 2,
  MEDIUM: 3,
  LOW: 4,
  INFORMATIONAL: 5,
};

const SEVERITY_IMPACT_MAP: Record<string, number> = {
  CRITICAL: 1,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
  INFORMATIONAL: 3,
};

const SEVERITY_URGENCY_MAP: Record<string, number> = {
  CRITICAL: 1,
  HIGH: 2,
  MEDIUM: 2,
  LOW: 3,
  INFORMATIONAL: 3,
};

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class ServiceNowConnectorService {
  private readonly logger = new Logger(ServiceNowConnectorService.name);

  // ────────────────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────────────────

  /**
   * Verify ServiceNow credentials by querying sys_user with limit 1.
   */
  async testConnection(
    config: ServiceNowConfig,
  ): Promise<{ success: boolean; instanceName?: string; error?: string }> {
    try {
      const client = this.createClient(config);
      const response = await this.withRetry(() =>
        client.get('/api/now/table/sys_user', {
          params: { sysparm_limit: 1, sysparm_fields: 'sys_id,name' },
        }),
      );

      const instanceName = config.instanceUrl
        .replace(/^https?:\/\//, '')
        .replace(/\.service-now\.com.*/, '');

      this.logger.log(`ServiceNow connection test successful. Instance=${instanceName}`);

      return { success: true, instanceName };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.warn(`ServiceNow connection test failed: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Create a ServiceNow incident from a GRC finding.
   */
  async createIncident(
    config: ServiceNowConfig,
    finding: ServiceNowFinding,
  ): Promise<{ success: boolean; sysId?: string; number?: string; error?: string }> {
    try {
      const client = this.createClient(config);

      const priority = SEVERITY_PRIORITY_MAP[finding.severity] ?? 3;
      const impact = SEVERITY_IMPACT_MAP[finding.severity] ?? 2;
      const urgency = SEVERITY_URGENCY_MAP[finding.severity] ?? 2;

      const description = this.buildIncidentDescription(finding);

      const payload = {
        short_description: `[GRC] ${finding.title}`.substring(0, 160),
        description,
        priority,
        impact,
        urgency,
        category: 'Security',
        subcategory: 'Vulnerability',
        assignment_group: config.assignmentGroup,
        caller_id: config.username,
        correlation_id: `grc-finding-${finding.id}`,
        correlation_display: `GRC Finding: ${finding.id}`,
        u_grc_finding_id: finding.id,
        u_grc_severity: finding.severity,
      };

      const response = await this.withRetry(() =>
        client.post('/api/now/table/incident', payload),
      );

      const sysId = response.data.result.sys_id;
      const number = response.data.result.number;

      this.logger.log(`ServiceNow incident created: ${number} (${sysId}) for finding ${finding.id}`);

      return { success: true, sysId, number };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`ServiceNow createIncident error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Create a ServiceNow Change Request for control changes.
   */
  async createChangeRequest(
    config: ServiceNowConfig,
    control: { id: string; code: string; title: string },
    changeDetails: ServiceNowControlChange,
  ): Promise<{ success: boolean; sysId?: string; number?: string; error?: string }> {
    try {
      const client = this.createClient(config);

      const payload = {
        short_description: `[GRC] Control Change: ${control.code} - ${changeDetails.changeType}`.substring(0, 160),
        description:
          `Control: ${control.code} - ${control.title}\n\n` +
          `Change Type: ${changeDetails.changeType}\n\n` +
          `Description:\n${changeDetails.description}\n\n` +
          `Justification:\n${changeDetails.justification}\n\n` +
          (changeDetails.implementationPlan
            ? `Implementation Plan:\n${changeDetails.implementationPlan}\n\n`
            : '') +
          (changeDetails.rollbackPlan
            ? `Rollback Plan:\n${changeDetails.rollbackPlan}\n\n`
            : '') +
          (changeDetails.riskAssessment
            ? `Risk Assessment:\n${changeDetails.riskAssessment}\n\n`
            : '') +
          `\n---\nCreated by SecureLine GRC Platform`,
        type: 'Standard',
        category: 'Security',
        priority: 3,
        assignment_group: config.assignmentGroup,
        requested_by: changeDetails.requestedBy ?? config.username,
        correlation_id: `grc-control-${control.id}`,
        correlation_display: `GRC Control: ${control.code}`,
      };

      const response = await this.withRetry(() =>
        client.post('/api/now/table/change_request', payload),
      );

      const sysId = response.data.result.sys_id;
      const number = response.data.result.number;

      this.logger.log(`ServiceNow change request created: ${number} (${sysId}) for control ${control.code}`);

      return { success: true, sysId, number };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`ServiceNow createChangeRequest error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Pull ServiceNow incident status back to update finding status.
   */
  async syncIncidentStatus(
    config: ServiceNowConfig,
    sysId: string,
  ): Promise<{ success: boolean; state?: string; grcStatus?: string; error?: string }> {
    try {
      const client = this.createClient(config);
      const response = await this.withRetry(() =>
        client.get(`/api/now/table/incident/${sysId}`, {
          params: { sysparm_fields: 'state,incident_state,resolved_at,closed_at' },
        }),
      );

      const state = response.data.result.state ?? response.data.result.incident_state;
      const grcStatus = this.mapServiceNowStateToGrc(state);

      this.logger.log(`ServiceNow incident ${sysId} state: ${state} -> GRC: ${grcStatus}`);

      return { success: true, state, grcStatus };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`ServiceNow syncIncidentStatus error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * List available assignment groups for configuration.
   */
  async getAssignmentGroups(
    config: ServiceNowConfig,
  ): Promise<{ success: boolean; groups?: AssignmentGroup[]; error?: string }> {
    try {
      const client = this.createClient(config);
      const response = await this.withRetry(() =>
        client.get('/api/now/table/sys_user_group', {
          params: {
            sysparm_fields: 'sys_id,name,description',
            sysparm_limit: 500,
            sysparm_query: 'active=true^ORDERBYname',
          },
        }),
      );

      const groups: AssignmentGroup[] = (response.data.result ?? []).map((g: any) => ({
        sys_id: g.sys_id,
        name: g.name,
        description: g.description,
      }));

      this.logger.log(`Listed ${groups.length} ServiceNow assignment groups`);
      return { success: true, groups };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`ServiceNow getAssignmentGroups error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Create a risk entry in the ServiceNow GRC risk register.
   */
  async createRisk(
    config: ServiceNowConfig,
    risk: ServiceNowRisk,
  ): Promise<{ success: boolean; sysId?: string; number?: string; error?: string }> {
    try {
      const client = this.createClient(config);

      const payload = {
        name: risk.title,
        description: risk.description,
        category: risk.category,
        likelihood: risk.likelihood,
        impact: risk.impact,
        risk_score: risk.riskScore,
        owner: risk.owner,
        mitigation_plan: risk.mitigationPlan,
        state: 'draft',
        source: 'SecureLine GRC',
        correlation_id: `grc-risk-${risk.id}`,
      };

      // Try GRC risk table first, fall back to generic table
      let response: any;
      try {
        response = await this.withRetry(() =>
          client.post('/api/now/table/sn_risk_risk', payload),
        );
      } catch {
        // Fallback to the basic risk table if GRC plugin is not installed
        this.logger.warn('sn_risk_risk table not available, falling back to sn_risk_definition');
        response = await this.withRetry(() =>
          client.post('/api/now/table/sn_risk_definition', payload),
        );
      }

      const sysId = response.data.result.sys_id;
      const number = response.data.result.number;

      this.logger.log(`ServiceNow risk created: ${number ?? sysId} for risk ${risk.id}`);

      return { success: true, sysId, number };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`ServiceNow createRisk error: ${message}`);
      return { success: false, error: message };
    }
  }

  // ────────────────────────────────────────────────────────
  // Private helpers
  // ────────────────────────────────────────────────────────

  private createClient(config: ServiceNowConfig): AxiosInstance {
    const baseURL = config.instanceUrl.replace(/\/+$/, '');
    const auth = Buffer.from(`${config.username}:${config.password}`).toString('base64');

    return axios.create({
      baseURL,
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      timeout: 30000,
    });
  }

  private buildIncidentDescription(finding: ServiceNowFinding): string {
    const lines: string[] = [
      '=== GRC Security Finding ===',
      '',
      `Finding ID: ${finding.id}`,
      `Title: ${finding.title}`,
      `Severity: ${finding.severity}`,
      `Status: ${finding.status ?? 'ACTIVE'}`,
    ];

    if (finding.controlCode) {
      lines.push(`Control: ${finding.controlCode} - ${finding.controlTitle ?? ''}`);
    }
    if (finding.resourceArn) {
      lines.push(`Resource: ${finding.resourceArn}`);
    }
    if (finding.detectedAt) {
      lines.push(`Detected At: ${finding.detectedAt}`);
    }

    if (finding.description) {
      lines.push('', 'Description:', finding.description);
    }

    lines.push('', '---', 'Created by SecureLine GRC Platform');

    return lines.join('\n');
  }

  private mapServiceNowStateToGrc(state: string): string {
    // ServiceNow incident states: 1=New, 2=In Progress, 3=On Hold, 6=Resolved, 7=Closed
    switch (state) {
      case '1':
        return 'ACTIVE';
      case '2':
        return 'IN_PROGRESS';
      case '3':
        return 'IN_PROGRESS';
      case '6':
        return 'RESOLVED';
      case '7':
        return 'RESOLVED';
      default:
        return 'ACTIVE';
    }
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
        this.logger.warn(`ServiceNow API retry ${attempt}/${retries} after ${delay}ms`);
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
      if (data?.error?.detail) return data.error.detail;
      return error.message;
    }
    return error instanceof Error ? error.message : String(error);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
