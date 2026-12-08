import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance, AxiosError } from 'axios';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface JiraConfig {
  baseUrl: string;
  email: string;
  apiToken: string;
  projectKey: string;
  issueType: string;
}

export interface JiraFinding {
  id: string;
  title: string;
  description?: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';
  status?: string;
  controlCode?: string;
  controlTitle?: string;
  resourceArn?: string;
  detectedAt?: string;
  remediationSteps?: string;
}

export interface JiraCapaAction {
  id: string;
  title: string;
  description: string;
  type: 'CORRECTIVE' | 'PREVENTIVE';
  priority: string;
  dueDate?: string;
  assignee?: string;
  relatedFindingId?: string;
  relatedAuditId?: string;
}

interface JiraProject {
  id: string;
  key: string;
  name: string;
}

interface JiraIssueType {
  id: string;
  name: string;
  description?: string;
  subtask: boolean;
}

interface JiraIssueStatus {
  name: string;
  statusCategory: {
    key: string;
    name: string;
  };
}

const SEVERITY_PRIORITY_MAP: Record<string, string> = {
  CRITICAL: 'Highest',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  INFORMATIONAL: 'Lowest',
};

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class JiraConnectorService {
  private readonly logger = new Logger(JiraConnectorService.name);

  // ────────────────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────────────────

  /**
   * Verify Jira credentials by calling /rest/api/3/myself.
   */
  async testConnection(
    config: JiraConfig,
  ): Promise<{ success: boolean; displayName?: string; email?: string; error?: string }> {
    try {
      const client = this.createClient(config);
      const response = await this.withRetry(() => client.get('/rest/api/3/myself'));

      this.logger.log(`Jira connection test successful. User=${response.data.displayName}`);

      return {
        success: true,
        displayName: response.data.displayName,
        email: response.data.emailAddress,
      };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.warn(`Jira connection test failed: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Create a Jira issue from a GRC finding.
   */
  async createIssue(
    config: JiraConfig,
    finding: JiraFinding,
  ): Promise<{ success: boolean; issueKey?: string; issueId?: string; issueUrl?: string; error?: string }> {
    try {
      const client = this.createClient(config);

      const description = this.buildFindingDescription(finding);
      const priority = SEVERITY_PRIORITY_MAP[finding.severity] ?? 'Medium';

      // Resolve priority ID
      const priorityId = await this.resolvePriorityId(client, priority);

      const payload: Record<string, unknown> = {
        fields: {
          project: { key: config.projectKey },
          summary: `[GRC] ${finding.title}`,
          description: {
            version: 1,
            type: 'doc',
            content: description,
          },
          issuetype: { name: config.issueType || 'Task' },
          labels: ['grc', 'security', finding.severity.toLowerCase()],
          ...(priorityId && { priority: { id: priorityId } }),
        },
      };

      const response = await this.withRetry(() => client.post('/rest/api/3/issue', payload));

      const issueKey = response.data.key;
      const issueId = response.data.id;
      const issueUrl = `${config.baseUrl}/browse/${issueKey}`;

      this.logger.log(`Jira issue created: ${issueKey} for finding ${finding.id}`);

      return { success: true, issueKey, issueId, issueUrl };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Jira createIssue error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Pull Jira issue status back to update finding status.
   */
  async syncIssueStatus(
    config: JiraConfig,
    jiraKey: string,
  ): Promise<{ success: boolean; status?: JiraIssueStatus; grcStatus?: string; error?: string }> {
    try {
      const client = this.createClient(config);
      const response = await this.withRetry(() =>
        client.get(`/rest/api/3/issue/${jiraKey}`, {
          params: { fields: 'status' },
        }),
      );

      const status: JiraIssueStatus = {
        name: response.data.fields.status.name,
        statusCategory: {
          key: response.data.fields.status.statusCategory.key,
          name: response.data.fields.status.statusCategory.name,
        },
      };

      const grcStatus = this.mapJiraStatusToGrc(status.statusCategory.key);

      this.logger.log(`Jira issue ${jiraKey} status: ${status.name} -> GRC: ${grcStatus}`);

      return { success: true, status, grcStatus };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Jira syncIssueStatus error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * List available Jira projects for configuration.
   */
  async getProjects(
    config: JiraConfig,
  ): Promise<{ success: boolean; projects?: JiraProject[]; error?: string }> {
    try {
      const client = this.createClient(config);
      const response = await this.withRetry(() =>
        client.get('/rest/api/3/project/search', {
          params: { maxResults: 100, orderBy: 'name' },
        }),
      );

      const projects: JiraProject[] = (response.data.values ?? []).map((p: any) => ({
        id: p.id,
        key: p.key,
        name: p.name,
      }));

      this.logger.log(`Listed ${projects.length} Jira projects`);
      return { success: true, projects };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Jira getProjects error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * List issue types for a given project.
   */
  async getIssueTypes(
    config: JiraConfig,
    projectKey: string,
  ): Promise<{ success: boolean; issueTypes?: JiraIssueType[]; error?: string }> {
    try {
      const client = this.createClient(config);
      const response = await this.withRetry(() =>
        client.get(`/rest/api/3/project/${projectKey}`),
      );

      const issueTypes: JiraIssueType[] = (response.data.issueTypes ?? []).map((it: any) => ({
        id: it.id,
        name: it.name,
        description: it.description,
        subtask: it.subtask ?? false,
      }));

      this.logger.log(`Listed ${issueTypes.length} issue types for project ${projectKey}`);
      return { success: true, issueTypes };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Jira getIssueTypes error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Link a GRC finding to a Jira issue by adding a remote link.
   */
  async linkFindingToIssue(
    config: JiraConfig,
    findingId: string,
    jiraKey: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const client = this.createClient(config);

      await this.withRetry(() =>
        client.post(`/rest/api/3/issue/${jiraKey}/remotelink`, {
          globalId: `secureline-grc-finding-${findingId}`,
          application: {
            type: 'com.secureline.grc',
            name: 'SecureLine GRC',
          },
          relationship: 'is tracked by',
          object: {
            url: `https://app.secureline.io/findings/${findingId}`,
            title: `GRC Finding: ${findingId}`,
            summary: 'View this finding in the SecureLine GRC platform',
            icon: {
              url16x16: 'https://app.secureline.io/favicon-16x16.png',
              title: 'SecureLine GRC',
            },
          },
        }),
      );

      this.logger.log(`Finding ${findingId} linked to Jira issue ${jiraKey}`);
      return { success: true };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Jira linkFindingToIssue error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Create a Jira issue from a CAPA (Corrective and Preventive Action).
   */
  async createCAPAIssue(
    config: JiraConfig,
    capa: JiraCapaAction,
  ): Promise<{ success: boolean; issueKey?: string; issueId?: string; issueUrl?: string; error?: string }> {
    try {
      const client = this.createClient(config);

      // ADF (Atlassian Document Format) text-run shape. `marks` is
      // optional — some runs are styled (strong/em) and some aren't,
      // so the union must make `marks` an optional property rather
      // than picking one of the two shapes. Without this explicit
      // type the TS inference forks the array into a union and
      // blocks `push()` with a "not assignable to never[]"-style
      // complaint.
      type JiraTextRun = { type: 'text'; text: string; marks?: Array<{ type: string }> };
      type JiraParagraph = { type: 'paragraph'; content: JiraTextRun[] };
      const descriptionContent: JiraParagraph[] = [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: `CAPA Type: ${capa.type}`, marks: [{ type: 'strong' }] },
          ],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: capa.description }],
        },
      ];

      if (capa.relatedFindingId) {
        descriptionContent.push({
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Related Finding: ', marks: [{ type: 'strong' }] },
            { type: 'text', text: capa.relatedFindingId },
          ],
        });
      }

      if (capa.relatedAuditId) {
        descriptionContent.push({
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Related Audit: ', marks: [{ type: 'strong' }] },
            { type: 'text', text: capa.relatedAuditId },
          ],
        });
      }

      const priority = SEVERITY_PRIORITY_MAP[capa.priority] ?? 'Medium';
      const priorityId = await this.resolvePriorityId(client, priority);

      const payload: Record<string, unknown> = {
        fields: {
          project: { key: config.projectKey },
          summary: `[CAPA] ${capa.title}`,
          description: {
            version: 1,
            type: 'doc',
            content: descriptionContent,
          },
          issuetype: { name: config.issueType || 'Task' },
          labels: ['grc', 'capa', capa.type.toLowerCase()],
          ...(priorityId && { priority: { id: priorityId } }),
          ...(capa.dueDate && { duedate: capa.dueDate }),
        },
      };

      const response = await this.withRetry(() => client.post('/rest/api/3/issue', payload));

      const issueKey = response.data.key;
      const issueId = response.data.id;
      const issueUrl = `${config.baseUrl}/browse/${issueKey}`;

      this.logger.log(`Jira CAPA issue created: ${issueKey} for CAPA ${capa.id}`);

      return { success: true, issueKey, issueId, issueUrl };
    } catch (error: unknown) {
      const message = this.extractErrorMessage(error);
      this.logger.error(`Jira createCAPAIssue error: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Bulk create Jira issues for all findings from an audit.
   */
  async bulkCreateFromAudit(
    config: JiraConfig,
    auditId: string,
    findings: JiraFinding[],
  ): Promise<{
    success: boolean;
    created: number;
    failed: number;
    results: Array<{ findingId: string; issueKey?: string; error?: string }>;
  }> {
    const results: Array<{ findingId: string; issueKey?: string; error?: string }> = [];
    let created = 0;
    let failed = 0;

    for (const finding of findings) {
      const result = await this.createIssue(config, {
        ...finding,
        title: `[Audit ${auditId}] ${finding.title}`,
      });

      if (result.success && result.issueKey) {
        created++;
        results.push({ findingId: finding.id, issueKey: result.issueKey });

        // Link finding to issue
        await this.linkFindingToIssue(config, finding.id, result.issueKey);
      } else {
        failed++;
        results.push({ findingId: finding.id, error: result.error });
      }
    }

    this.logger.log(
      `Bulk create from audit ${auditId}: created=${created} failed=${failed} total=${findings.length}`,
    );

    return { success: failed === 0, created, failed, results };
  }

  // ────────────────────────────────────────────────────────
  // Private helpers
  // ────────────────────────────────────────────────────────

  private createClient(config: JiraConfig): AxiosInstance {
    const auth = Buffer.from(`${config.email}:${config.apiToken}`).toString('base64');

    return axios.create({
      baseURL: config.baseUrl.replace(/\/+$/, ''),
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      timeout: 30000,
    });
  }

  private buildFindingDescription(finding: JiraFinding): any[] {
    const content: any[] = [
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Finding Details' }],
      },
      {
        type: 'table',
        attrs: { isNumberColumnEnabled: false, layout: 'default' },
        content: [
          this.tableRow('Severity', finding.severity),
          this.tableRow('Finding ID', finding.id),
          this.tableRow('Status', finding.status ?? 'ACTIVE'),
          ...(finding.controlCode
            ? [this.tableRow('Control', `${finding.controlCode} - ${finding.controlTitle ?? ''}`)]
            : []),
          ...(finding.resourceArn
            ? [this.tableRow('Resource', finding.resourceArn)]
            : []),
          ...(finding.detectedAt
            ? [this.tableRow('Detected At', finding.detectedAt)]
            : []),
        ],
      },
    ];

    if (finding.description) {
      content.push(
        {
          type: 'heading',
          attrs: { level: 3 },
          content: [{ type: 'text', text: 'Description' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: finding.description }],
        },
      );
    }

    if (finding.remediationSteps) {
      content.push(
        {
          type: 'heading',
          attrs: { level: 3 },
          content: [{ type: 'text', text: 'Remediation Steps' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: finding.remediationSteps }],
        },
      );
    }

    content.push({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'View in GRC Platform: ', marks: [{ type: 'strong' }] },
        {
          type: 'text',
          text: `https://app.secureline.io/findings/${finding.id}`,
          marks: [
            {
              type: 'link',
              attrs: { href: `https://app.secureline.io/findings/${finding.id}` },
            },
          ],
        },
      ],
    });

    return content;
  }

  private tableRow(label: string, value: string): any {
    return {
      type: 'tableRow',
      content: [
        {
          type: 'tableHeader',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: label, marks: [{ type: 'strong' }] }] },
          ],
        },
        {
          type: 'tableCell',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
        },
      ],
    };
  }

  private async resolvePriorityId(client: AxiosInstance, priorityName: string): Promise<string | undefined> {
    try {
      const response = await this.withRetry(() => client.get('/rest/api/3/priority'));
      const match = response.data.find(
        (p: any) => p.name.toLowerCase() === priorityName.toLowerCase(),
      );
      return match?.id;
    } catch {
      this.logger.warn(`Could not resolve Jira priority "${priorityName}", using default`);
      return undefined;
    }
  }

  private mapJiraStatusToGrc(statusCategoryKey: string): string {
    switch (statusCategoryKey) {
      case 'new':
        return 'ACTIVE';
      case 'indeterminate':
        return 'IN_PROGRESS';
      case 'done':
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
        this.logger.warn(`Jira API retry ${attempt}/${retries} after ${delay}ms`);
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
      if (data?.errorMessages?.length) return data.errorMessages.join('; ');
      if (data?.errors) return JSON.stringify(data.errors);
      return error.message;
    }
    return error instanceof Error ? error.message : String(error);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
