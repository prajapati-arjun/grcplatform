import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { CredentialVaultService } from '../../common/services/credential-vault.service';
import { AwsConnectorService } from './connectors/aws.connector';
import { SlackConnectorService } from './connectors/slack.connector';
import { JiraConnectorService } from './connectors/jira.connector';
import { ServiceNowConnectorService } from './connectors/servicenow.connector';
import { PagerDutyConnectorService } from './connectors/pagerduty.connector';
import { AzureConnectorService } from './connectors/azure.connector';
import { GcpConnectorService } from './connectors/gcp.connector';
import { OciConnectorService } from './connectors/oci.connector';
import { OracleDbConnectorService } from './connectors/oracle-db.connector';
import { CreateIntegrationDto, IntegrationProvider, IntegrationCapability, IntegrationStatus } from './dto/create-integration.dto';
import { UpdateIntegrationDto } from './dto/update-integration.dto';
import { StoreCredentialsDto } from './dto/store-credentials.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';

// ─────────────────────────────────────────────────────────────────────────────
// Provider registry metadata
// ─────────────────────────────────────────────────────────────────────────────

// Exported so `IntegrationsController.getProviders()` can declare its
// return type without TS2 4053 ("has or is using name 'ProviderInfo'
// from external module ... but cannot be named") — Nest's @nestjs/swagger
// metadata walker needs the name to resolve into the Swagger document.
export interface ProviderCapabilityInfo {
  id: string;
  label: string;
  description: string;
}

export interface ProviderInfo {
  provider: IntegrationProvider;
  label: string;
  description: string;
  logoUrl: string;
  documentationUrl: string;
  supportedCredentialTypes: string[];
  capabilities: ProviderCapabilityInfo[];
  configSchema: Record<string, unknown>; // JSON Schema describing config fields
}

const PROVIDER_REGISTRY: ProviderInfo[] = [
  {
    provider: IntegrationProvider.AZURE,
    label: 'Microsoft Azure',
    description:
      'Connect your Azure subscription to automatically collect Activity Log and Secure Score snapshots as GRC evidence.',
    logoUrl: 'https://cdn.secureline.io/logos/azure.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/azure',
    supportedCredentialTypes: ['service_principal'],
    capabilities: [
      { id: IntegrationCapability.EVIDENCE_COLLECTION, label: 'Evidence Collection', description: 'Activity Logs, Secure Score snapshots' },
    ],
    configSchema: {
      type: 'object',
      required: ['subscriptionId'],
      properties: {
        subscriptionId: { type: 'string', description: 'Azure Subscription ID' },
        tenantId: { type: 'string', description: 'Azure AD Tenant ID' },
        enabledServices: {
          type: 'array',
          items: { type: 'string', enum: ['defender', 'policy', 'compute', 'storage', 'sql', 'cosmosdb', 'network', 'identity'] },
          description: 'Azure services to include in syncs',
        },
      },
    },
  },
  {
    provider: IntegrationProvider.GCP,
    label: 'Google Cloud Platform',
    description:
      'Connect your GCP project to automatically collect Cloud Audit Log and Org Policy snapshots as GRC evidence.',
    logoUrl: 'https://cdn.secureline.io/logos/gcp.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/gcp',
    supportedCredentialTypes: ['service_account'],
    capabilities: [
      { id: IntegrationCapability.EVIDENCE_COLLECTION, label: 'Evidence Collection', description: 'Cloud Audit Logs, Org Policy snapshots' },
    ],
    configSchema: {
      type: 'object',
      required: ['projectId'],
      properties: {
        projectId: { type: 'string', description: 'GCP Project ID' },
        enabledServices: {
          type: 'array',
          items: { type: 'string', enum: ['scc', 'compute', 'gke', 'functions', 'run', 'storage', 'sql', 'spanner', 'bigquery', 'network', 'iam'] },
          description: 'GCP services to include in syncs',
        },
      },
    },
  },
  {
    provider: IntegrationProvider.AWS,
    label: 'Amazon Web Services',
    description:
      'Connect your AWS account to automatically collect AWS Config rule snapshots as GRC evidence.',
    logoUrl: 'https://cdn.secureline.io/logos/aws.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/aws',
    supportedCredentialTypes: ['assume_role', 'access_key'],
    capabilities: [
      { id: IntegrationCapability.EVIDENCE_COLLECTION, label: 'Evidence Collection', description: 'Config snapshots and CloudTrail status' },
    ],
    configSchema: {
      type: 'object',
      required: ['region'],
      properties: {
        region: { type: 'string', description: 'AWS region (e.g. us-east-1)', example: 'us-east-1' },
        accountId: { type: 'string', description: 'AWS Account ID (12 digits)' },
        enabledServices: {
          type: 'array',
          items: { type: 'string', enum: ['securityhub', 'guardduty', 'config', 'iam', 'ec2', 's3', 'rds', 'lambda'] },
          description: 'AWS services to include in syncs',
        },
      },
    },
  },
  {
    provider: IntegrationProvider.OCI,
    label: 'Oracle Cloud Infrastructure',
    description:
      'Connect your OCI tenancy to automatically collect Security Zones snapshots as GRC evidence.',
    logoUrl: 'https://cdn.secureline.io/logos/oci.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/oci',
    supportedCredentialTypes: ['api_key'],
    capabilities: [
      { id: IntegrationCapability.EVIDENCE_COLLECTION, label: 'Evidence Collection', description: 'Security Zones snapshot' },
    ],
    configSchema: {
      type: 'object',
      required: ['region', 'tenancyOcid'],
      properties: {
        region: { type: 'string', description: 'OCI region identifier (e.g. us-ashburn-1)' },
        tenancyOcid: { type: 'string', description: 'Tenancy OCID (ocid1.tenancy.oc1..)' },
      },
    },
  },
  {
    provider: IntegrationProvider.ORACLE_DB,
    label: 'Oracle Database',
    description:
      'Connect an Oracle Database instance to collect DBA_AUDIT_TRAIL / UNIFIED_AUDIT_TRAIL evidence.',
    logoUrl: 'https://cdn.secureline.io/logos/oracle-db.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/oracle-db',
    supportedCredentialTypes: ['basic', 'wallet'],
    capabilities: [
      { id: IntegrationCapability.AUDIT_LOGS, label: 'Audit Logs', description: 'UNIFIED_AUDIT_TRAIL / DBA_AUDIT_TRAIL' },
      { id: IntegrationCapability.EVIDENCE_COLLECTION, label: 'Evidence Collection', description: 'Audit log batches as evidence items' },
    ],
    configSchema: {
      type: 'object',
      properties: {
        host: { type: 'string', description: 'Oracle DB hostname or IP' },
        port: { type: 'number', default: 1521, description: 'Listener port' },
        serviceName: { type: 'string', description: 'Oracle service name or SID' },
      },
    },
  },
  {
    provider: IntegrationProvider.SLACK,
    label: 'Slack',
    description:
      'Send security alerts, compliance updates, and create incident channels directly in Slack.',
    logoUrl: 'https://cdn.secureline.io/logos/slack.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/slack',
    supportedCredentialTypes: ['bot_token'],
    capabilities: [
      { id: IntegrationCapability.ALERTING, label: 'Alerting', description: 'Post finding alerts to Slack channels' },
      { id: IntegrationCapability.INCIDENT_MANAGEMENT, label: 'Incident Management', description: 'Create dedicated incident channels for critical findings' },
    ],
    configSchema: {
      type: 'object',
      required: ['botToken', 'defaultChannel'],
      properties: {
        botToken: { type: 'string', description: 'Slack Bot User OAuth Token (xoxb-...)' },
        defaultChannel: { type: 'string', description: 'Default channel for alerts (e.g. #grc-alerts)' },
      },
    },
  },
  {
    provider: IntegrationProvider.JIRA,
    label: 'Jira (Atlassian Cloud)',
    description:
      'Create and track Jira issues from GRC findings, CAPA actions, and audit results with bidirectional status sync.',
    logoUrl: 'https://cdn.secureline.io/logos/jira.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/jira',
    supportedCredentialTypes: ['api_token'],
    capabilities: [
      { id: IntegrationCapability.TICKETING, label: 'Ticketing', description: 'Create Jira issues from findings and CAPA actions' },
      { id: IntegrationCapability.FINDINGS_SYNC, label: 'Status Sync', description: 'Bidirectional status synchronization with Jira' },
    ],
    configSchema: {
      type: 'object',
      required: ['baseUrl', 'email', 'apiToken', 'projectKey'],
      properties: {
        baseUrl: { type: 'string', description: 'Jira Cloud URL (e.g. https://yourcompany.atlassian.net)' },
        email: { type: 'string', description: 'Atlassian account email' },
        apiToken: { type: 'string', description: 'Atlassian API token' },
        projectKey: { type: 'string', description: 'Default Jira project key (e.g. SEC)' },
        issueType: { type: 'string', description: 'Default issue type (e.g. Task, Bug)', default: 'Task' },
      },
    },
  },
  {
    provider: IntegrationProvider.SERVICENOW,
    label: 'ServiceNow',
    description:
      'Create incidents, change requests, and risk entries in ServiceNow.',
    logoUrl: 'https://cdn.secureline.io/logos/servicenow.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/servicenow',
    supportedCredentialTypes: ['basic'],
    capabilities: [
      { id: IntegrationCapability.INCIDENT_MANAGEMENT, label: 'Incident Management', description: 'Create ServiceNow incidents from findings' },
      { id: IntegrationCapability.CHANGE_MANAGEMENT, label: 'Change Management', description: 'Create change requests for control changes' },
    ],
    configSchema: {
      type: 'object',
      required: ['instanceUrl', 'username', 'password'],
      properties: {
        instanceUrl: { type: 'string', description: 'ServiceNow instance URL (e.g. https://yourcompany.service-now.com)' },
        username: { type: 'string', description: 'ServiceNow username' },
        password: { type: 'string', description: 'ServiceNow password' },
        assignmentGroup: { type: 'string', description: 'Default assignment group for incidents' },
      },
    },
  },
  {
    provider: IntegrationProvider.PAGERDUTY,
    label: 'PagerDuty',
    description:
      'Trigger, acknowledge, and resolve PagerDuty incidents based on GRC finding severity with automatic deduplication.',
    logoUrl: 'https://cdn.secureline.io/logos/pagerduty.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/pagerduty',
    supportedCredentialTypes: ['api_token'],
    capabilities: [
      { id: IntegrationCapability.ALERTING, label: 'Alerting', description: 'Trigger PagerDuty incidents for critical/high findings' },
      { id: IntegrationCapability.INCIDENT_MANAGEMENT, label: 'Incident Management', description: 'Acknowledge and resolve alerts based on finding status' },
    ],
    configSchema: {
      type: 'object',
      required: ['apiToken', 'routingKey'],
      properties: {
        apiToken: { type: 'string', description: 'PagerDuty REST API token' },
        routingKey: { type: 'string', description: 'PagerDuty Events API v2 routing/integration key' },
        serviceId: { type: 'string', description: 'Default PagerDuty service ID' },
      },
    },
  },
  {
    provider: IntegrationProvider.SONARQUBE,
    label: 'SonarQube',
    description:
      'Ingest SonarQube Quality Gate results and code findings (bugs, vulnerabilities, security hotspots) via webhook into the GRC findings register.',
    logoUrl: 'https://cdn.secureline.io/logos/sonarqube.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/sonarqube',
    supportedCredentialTypes: ['api_token'],
    capabilities: [
      { id: IntegrationCapability.FINDINGS_SYNC, label: 'Code Findings', description: 'Bugs, vulnerabilities, code smells, security hotspots from Sonar webhook' },
    ],
    configSchema: {
      type: 'object',
      required: ['serverUrl', 'webhookSecret'],
      properties: {
        serverUrl: { type: 'string', description: 'SonarQube server URL (e.g. http://host.docker.internal:9000)' },
        webhookSecret: { type: 'string', description: 'Shared secret used to verify Sonar webhook HMAC signatures' },
        projectKey: { type: 'string', description: 'Default Sonar project key (e.g. grc-platform)' },
      },
    },
  },
  {
    provider: IntegrationProvider.JENKINS,
    label: 'Jenkins',
    description:
      'Ingest CI pipeline findings (Trivy CVE scans, Gitleaks secrets, Sonar gate status) from Jenkins post-build webhooks. Provides ASPM coverage for code → build → image.',
    logoUrl: 'https://cdn.secureline.io/logos/jenkins.svg',
    documentationUrl: 'https://docs.secureline.io/integrations/jenkins',
    supportedCredentialTypes: ['api_token'],
    capabilities: [
      { id: IntegrationCapability.FINDINGS_SYNC, label: 'CI Findings', description: 'Trivy + Gitleaks results from each Jenkins build' },
    ],
    configSchema: {
      type: 'object',
      required: ['serverUrl', 'webhookSecret'],
      properties: {
        serverUrl: { type: 'string', description: 'Jenkins URL (e.g. http://host.docker.internal:8888)' },
        webhookSecret: { type: 'string', description: 'Shared secret in X-GRC-Webhook-Secret header from Jenkins post-build' },
      },
    },
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger(IntegrationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vault: CredentialVaultService,
    private readonly awsConnector: AwsConnectorService,
    private readonly azureConnector: AzureConnectorService,
    private readonly gcpConnector: GcpConnectorService,
    private readonly ociConnector: OciConnectorService,
    private readonly oracleDbConnector: OracleDbConnectorService,
    private readonly slackConnector: SlackConnectorService,
    private readonly jiraConnector: JiraConnectorService,
    private readonly serviceNowConnector: ServiceNowConnectorService,
    private readonly pagerDutyConnector: PagerDutyConnectorService,
  ) {}

  // ────────────────────────────────────────────────────────
  // CRUD
  // ────────────────────────────────────────────────────────

  async create(tenantId: string, dto: CreateIntegrationDto, createdById: string): Promise<any> {
    const existing = await (this.prisma as any).integration.findFirst({
      where: { tenantId, name: dto.name, deletedAt: null },
    });

    if (existing) {
      throw new ConflictException(`An integration named "${dto.name}" already exists in this tenant`);
    }

    const tenant = await (this.prisma as any).tenant.findUnique({
      where: { id: tenantId },
      select: { slug: true },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant ${tenantId} not found`);
    }

    const externalId = this.buildExternalId(tenant.slug);
    const iamRoleTrustTemplate = this.buildIamRoleTrustTemplate(dto.provider, dto.config ?? {}, externalId);

    const integration = await (this.prisma as any).integration.create({
      data: {
        tenantId,
        provider: dto.provider,
        name: dto.name,
        externalId,
        description: dto.description,
        config: dto.config ?? {},
        enabledCapabilities: dto.enabledCapabilities ?? [],
        status: IntegrationStatus.PENDING_SETUP,
        createdBy: createdById,
      },
    });

    this.logger.log(`Integration created: ${integration.id} (${dto.provider} / ${dto.name})`);
    return {
      ...integration,
      iamRoleTrustTemplate,
    };
  }

  private buildExternalId(tenantSlug: string): string {
    const safeSlug = tenantSlug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-{2,}/g, '-');
    return `secureline-${safeSlug}-${randomUUID()}`;
  }

  private buildIamRoleTrustTemplate(
    provider: IntegrationProvider,
    config: Record<string, unknown>,
    externalId: string,
  ): string | null {
    if (provider !== IntegrationProvider.AWS) {
      return null;
    }

    const accountId = typeof config.accountId === 'string' && config.accountId.trim().length > 0
      ? config.accountId
      : '<aws-account-id>';

    return JSON.stringify(
      {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: {
              AWS: `arn:aws:iam::${accountId}:root`,
            },
            Action: 'sts:AssumeRole',
            Condition: {
              StringEquals: {
                'sts:ExternalId': externalId,
              },
            },
          },
        ],
      },
      null,
      2,
    );
  }

  async findAll(
    tenantId: string,
    query: PaginationQueryDto,
    filters: { provider?: IntegrationProvider; status?: IntegrationStatus },
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20, search } = query;

    const where: Record<string, unknown> = { tenantId, deletedAt: null };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (filters.provider) where.provider = filters.provider;
    if (filters.status) where.status = filters.status;

    // Integration uses camelCase Prisma field names (the shared
    // PaginationQueryDto defaults to `created_at` which is snake_case
    // — doesn't exist on this model). Override with the camelCase
    // equivalent unless the client passed an explicit sortBy.
    const sortField = query.sortBy ?? 'createdAt';
    const sortDir = query.sortOrder ?? 'desc';
    const orderBy = { [sortField]: sortDir };

    const [data, total] = await Promise.all([
      (this.prisma as any).integration.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          _count: { select: { findings: true, syncJobs: true } },
        },
      }),
      (this.prisma as any).integration.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async findOne(tenantId: string, id: string): Promise<any> {
    const integration = await (this.prisma as any).integration.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        syncJobs: { orderBy: { startedAt: 'desc' }, take: 5 },
        _count: { select: { findings: true } },
      },
    });

    if (!integration) {
      throw new NotFoundException(`Integration ${id} not found`);
    }

    return integration;
  }

  /**
   * Non-secret summary of stored credentials for the integration detail UI.
   */
  async listCredentialSummaries(
    tenantId: string,
    integrationId: string,
  ): Promise<
    Array<{
      id: string;
      integrationId: string;
      type: string;
      label: string;
      keyVersion: number;
      lastUsedAt?: string;
      createdAt: string;
      updatedAt: string;
    }>
  > {
    const row = await (this.prisma as any).integration.findFirst({
      where: { id: integrationId, tenantId, deletedAt: null },
      select: {
        id: true,
        credentialId: true,
        credential: {
          select: {
            id: true,
            label: true,
            credentialType: true,
            keyVersion: true,
            lastUsedAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!row) {
      throw new NotFoundException(`Integration ${integrationId} not found`);
    }

    if (!row.credential) {
      return [];
    }

    const uiTypeByDb: Record<string, string> = {
      access_key: 'aws_access_key',
      assume_role: 'aws_assume_role',
      service_principal: 'azure_service_principal',
      service_account: 'gcp_service_account',
      api_key: 'oracle_cloud_api_key',
      wallet: 'oracle_db_password',
      basic: 'oracle_db_password',
    };

    const c = row.credential;
    return [
      {
        id: c.id,
        integrationId: row.id,
        type: uiTypeByDb[c.credentialType] ?? c.credentialType,
        label: c.label,
        keyVersion: c.keyVersion,
        lastUsedAt: c.lastUsedAt ? new Date(c.lastUsedAt).toISOString() : undefined,
        createdAt: new Date(c.createdAt).toISOString(),
        updatedAt: new Date(c.updatedAt).toISOString(),
      },
    ];
  }

  async update(tenantId: string, id: string, dto: UpdateIntegrationDto): Promise<any> {
    await this.findOne(tenantId, id); // verifies ownership

    return (this.prisma as any).integration.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.config && { config: dto.config }),
        ...(dto.enabledCapabilities && { enabledCapabilities: dto.enabledCapabilities }),
        updatedAt: new Date(),
      },
    });
  }

  async remove(tenantId: string, id: string): Promise<void> {
    await this.findOne(tenantId, id); // verifies ownership

    await (this.prisma as any).integration.update({
      where: { id },
      data: { deletedAt: new Date(), status: IntegrationStatus.DISCONNECTED },
    });

    this.logger.log(`Integration soft-deleted: ${id}`);
  }

  // ────────────────────────────────────────────────────────
  // Credentials
  // ────────────────────────────────────────────────────────

  async storeCredentials(
    tenantId: string,
    integrationId: string,
    dto: StoreCredentialsDto,
  ): Promise<{ success: boolean; message: string }> {
    const integration = await this.findOne(tenantId, integrationId);

    // Build typed credential and validate through vault
    const typedCredential = {
      type: dto.credentialType,
      ...dto.credentials,
    } as Parameters<CredentialVaultService['encrypt']>[0];

    const validationErrors = this.vault.validate(typedCredential);
    if (validationErrors.length > 0) {
      throw new BadRequestException({
        message: 'Credential validation failed',
        errors: validationErrors,
      });
    }

    const encrypted = this.vault.encrypt(typedCredential);

    const credentialPayload = {
      tenantId,
      provider: integration.provider,
      label: dto.label,
      credentialType: dto.credentialType,
      encryptedData: encrypted.encryptedData,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyVersion: encrypted.keyVersion,
    };

    let credentialId: string;
    if (integration.credentialId) {
      const updatedCredential = await (this.prisma as any).integrationCredential.update({
        where: { id: integration.credentialId },
        data: {
          ...credentialPayload,
          updatedAt: new Date(),
        },
      });
      credentialId = updatedCredential.id;
    } else {
      const createdCredential = await (this.prisma as any).integrationCredential.create({
        data: credentialPayload,
      });
      credentialId = createdCredential.id;
    }

    await (this.prisma as any).integration.update({
      where: { id: integrationId },
      data: {
        credentialId,
        status: IntegrationStatus.PENDING_SETUP, // becomes CONNECTED after test-connection
        updatedAt: new Date(),
      },
    });

    this.logger.log(`Credentials stored for integration ${integrationId} (label: ${dto.label})`);
    return { success: true, message: 'Credentials encrypted and stored successfully' };
  }

  // ────────────────────────────────────────────────────────
  // Connection Testing
  // ────────────────────────────────────────────────────────

  async testConnection(
    tenantId: string,
    integrationId: string,
  ): Promise<{ success: boolean; detail?: Record<string, unknown>; error?: string }> {
    const integration = await this.findOne(tenantId, integrationId);

    if (!integration.credentialId) {
      throw new BadRequestException('No credentials stored for this integration. Use POST /credentials first.');
    }

    // Re-fetch raw (unmasked) credentials
    const raw = await (this.prisma as any).integration.findUnique({
      where: { id: integrationId },
      select: {
        config: true,
        provider: true,
        credential: {
          select: {
            encryptedData: true,
            iv: true,
            authTag: true,
            keyVersion: true,
          },
        },
      },
    });

    if (!raw?.credential) {
      throw new BadRequestException('No credentials stored for this integration. Use POST /credentials first.');
    }

    const credential = this.vault.decrypt(raw.credential as any) as any;
    const config = raw.config as Record<string, unknown>;

    let result: { success: boolean; [key: string]: unknown };

    try {
      switch (integration.provider as IntegrationProvider) {
        case IntegrationProvider.AWS:
          result = await this.awsConnector.testConnection(credential, config);
          break;
        case IntegrationProvider.AZURE:
          result = await this.azureConnector.testConnection(credential, config);
          break;
        case IntegrationProvider.GCP:
          result = await this.gcpConnector.testConnection(credential, config);
          break;
        case IntegrationProvider.OCI:
          result = await this.ociConnector.testConnection(credential, config);
          break;
        case IntegrationProvider.ORACLE_DB:
          result = await this.oracleDbConnector.testConnection(credential, config);
          break;
        case IntegrationProvider.SLACK:
          result = await this.slackConnector.testConnection(config as any);
          break;
        case IntegrationProvider.JIRA:
          result = await this.jiraConnector.testConnection(config as any);
          break;
        case IntegrationProvider.SERVICENOW:
          result = await this.serviceNowConnector.testConnection(config as any);
          break;
        case IntegrationProvider.PAGERDUTY:
          result = await this.pagerDutyConnector.testConnection(config as any);
          break;
        default:
          throw new BadRequestException(`Provider ${integration.provider} does not support connection testing yet`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      result = { success: false, error: msg };
    }

    // Update integration status based on test result
    await (this.prisma as any).integration.update({
      where: { id: integrationId },
      data: {
        status: result.success ? IntegrationStatus.CONNECTED : IntegrationStatus.ERROR,
        lastSyncError: result.success ? null : (result.error as string ?? 'Unknown error'),
        updatedAt: new Date(),
      },
    });

    return { success: result.success, detail: result, error: result.error as string | undefined };
  }

  // ────────────────────────────────────────────────────────
  // Sync
  // ────────────────────────────────────────────────────────

  async triggerSync(
    tenantId: string,
    integrationId: string,
    triggeredById: string,
  ): Promise<{ jobId: string; message: string }> {
    const integration = await this.findOne(tenantId, integrationId);

    if (integration.status === IntegrationStatus.PENDING_SETUP) {
      throw new BadRequestException('Cannot sync: no credentials have been stored for this integration');
    }

    // Check for an already-running sync
    const runningJob = await (this.prisma as any).integrationSyncJob.findFirst({
      where: { integrationId, tenantId, status: 'RUNNING' },
    });

    if (runningJob) {
      throw new ConflictException(`A sync job (${runningJob.id}) is already running for this integration`);
    }

    const job = await (this.prisma as any).integrationSyncJob.create({
      data: {
        tenantId,
        integrationId,
        syncType: 'FULL',
        status: 'RUNNING',
        triggeredBy: triggeredById,
        startedAt: new Date(),
        capabilities: integration.enabledCapabilities ?? [],
      },
    });

    this.logger.log(`Sync job created: ${job.id} for integration ${integrationId}`);

    // Execute sync asynchronously — do not await; fire and forget with error capture
    this.executeSync(tenantId, integrationId, job.id, integration).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Sync job ${job.id} threw unhandled error: ${msg}`);
    });

    return { jobId: job.id, message: 'Sync job started' };
  }

  /**
   * Internal method: runs all enabled sync operations for the integration
   * and updates the SyncJob record with the final result.
   */
  private async executeSync(
    tenantId: string,
    integrationId: string,
    jobId: string,
    integration: Record<string, unknown>,
  ): Promise<void> {
    const raw = await (this.prisma as any).integration.findUnique({
      where: { id: integrationId },
      select: {
        config: true,
        provider: true,
        enabledCapabilities: true,
        credential: {
          select: {
            encryptedData: true,
            iv: true,
            authTag: true,
            keyVersion: true,
          },
        },
      },
    });

    if (!raw?.credential) {
      throw new BadRequestException('Cannot sync: no credentials have been stored for this integration');
    }

    const credential = this.vault.decrypt(raw.credential as any) as any;
    const config = raw.config as Record<string, unknown>;
    const capabilities: string[] = (raw.enabledCapabilities as string[]) ?? Object.values(IntegrationCapability);

    const summary: Record<string, unknown> = {};
    const errors: string[] = [];

    try {
      switch (raw.provider as IntegrationProvider) {
        case IntegrationProvider.AWS:
          await this.executeAwsSync(credential, config, integrationId, tenantId, capabilities, summary, errors);
          break;
        case IntegrationProvider.AZURE:
          await this.executeAzureSync(credential, config, integrationId, tenantId, capabilities, summary, errors);
          break;
        case IntegrationProvider.GCP:
          await this.executeGcpSync(credential, config, integrationId, tenantId, capabilities, summary, errors);
          break;
        case IntegrationProvider.OCI:
          await this.executeOciSync(credential, config, integrationId, tenantId, capabilities, summary, errors);
          break;
        case IntegrationProvider.ORACLE_DB:
          await this.executeOracleDbSync(credential, config, integrationId, tenantId, capabilities, summary, errors);
          break;
        case IntegrationProvider.JIRA:
          await this.executeJiraSync(credential, config, integrationId, tenantId, capabilities, summary, errors);
          break;
        case IntegrationProvider.SERVICENOW:
          await this.executeServiceNowSync(credential, config, integrationId, tenantId, capabilities, summary, errors);
          break;
        case IntegrationProvider.PAGERDUTY:
          await this.executePagerDutySync(credential, config, integrationId, tenantId, capabilities, summary, errors);
          break;
        case IntegrationProvider.SLACK:
          await this.executeSlackSync(credential, config, integrationId, tenantId, capabilities, summary, errors);
          break;
        default:
          errors.push(`Provider ${raw.provider} sync not implemented`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`Unhandled sync error: ${msg}`);
    }

    const status =
      errors.length === 0
        ? 'COMPLETED'
        : summary && Object.keys(summary).length > 0
          ? 'COMPLETED'
          : 'FAILED';

    await (this.prisma as any).integrationSyncJob.update({
      where: { id: jobId },
      data: {
        status,
        completedAt: new Date(),
        errorLog: { summary, errors, errorCount: errors.length } as unknown as Record<string, unknown>,
        itemsFailed: errors.length,
      },
    });

    await (this.prisma as any).integration.update({
      where: { id: integrationId },
      data: {
        lastSyncAt: new Date(),
        lastSyncStatus: status as any,
        status: status === 'FAILED' ? 'ERROR' : 'CONNECTED',
        updatedAt: new Date(),
      },
    });

    this.logger.log(`Sync job ${jobId} finished with status=${status}, errors=${errors.length}`);
  }

  private async executeAwsSync(
    credential: any,
    config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
    capabilities: string[],
    summary: Record<string, unknown>,
    errors: string[],
  ): Promise<void> {
    const jobs: Promise<void>[] = [];

    if (capabilities.includes(IntegrationCapability.EVIDENCE_COLLECTION)) {
      jobs.push(
        this.awsConnector
          .collectEvidence(credential, config, integrationId, tenantId)
          .then((r) => { summary.evidence = r; errors.push(...r.errors); }),
      );
    }

    await Promise.allSettled(jobs);
  }

  private async executeAzureSync(
    credential: any,
    config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
    capabilities: string[],
    summary: Record<string, unknown>,
    errors: string[],
  ): Promise<void> {
    const jobs: Promise<void>[] = [];

    if (capabilities.includes(IntegrationCapability.EVIDENCE_COLLECTION)) {
      jobs.push(
        this.azureConnector
          .collectEvidence(credential, config, integrationId, tenantId)
          .then((r) => { summary.evidence = r; errors.push(...r.errors); }),
      );
    }

    await Promise.allSettled(jobs);
  }

  private async executeGcpSync(
    credential: any,
    config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
    capabilities: string[],
    summary: Record<string, unknown>,
    errors: string[],
  ): Promise<void> {
    const jobs: Promise<void>[] = [];

    if (capabilities.includes(IntegrationCapability.EVIDENCE_COLLECTION)) {
      jobs.push(
        this.gcpConnector
          .collectEvidence(credential, config, integrationId, tenantId)
          .then((r) => { summary.evidence = r; errors.push(...r.errors); }),
      );
    }

    await Promise.allSettled(jobs);
  }

  private async executeOciSync(
    credential: any,
    config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
    capabilities: string[],
    summary: Record<string, unknown>,
    errors: string[],
  ): Promise<void> {
    const jobs: Promise<void>[] = [];

    if (capabilities.includes(IntegrationCapability.EVIDENCE_COLLECTION)) {
      jobs.push(
        this.ociConnector
          .syncComplianceStatus(credential, config, integrationId, tenantId)
          .then((r) => { summary.evidence = r; errors.push(...r.errors); }),
      );
    }

    await Promise.allSettled(jobs);
  }

  private async executeOracleDbSync(
    credential: any,
    config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
    capabilities: string[],
    summary: Record<string, unknown>,
    errors: string[],
  ): Promise<void> {
    const jobs: Promise<void>[] = [];

    if (capabilities.includes(IntegrationCapability.AUDIT_LOGS) || capabilities.includes(IntegrationCapability.EVIDENCE_COLLECTION)) {
      jobs.push(
        this.oracleDbConnector
          .collectAuditLogs(credential, config, integrationId, tenantId)
          .then((r) => { summary.auditLogs = r; errors.push(...r.errors); }),
      );
    }

    await Promise.allSettled(jobs);
  }

  // ────────────────────────────────────────────────────────
  // Jira Sync
  // ────────────────────────────────────────────────────────

  private async executeJiraSync(
    credential: any,
    config: Record<string, unknown>,
    _integrationId: string,
    tenantId: string,
    capabilities: string[],
    summary: Record<string, unknown>,
    errors: string[],
  ): Promise<void> {
    const jobs: Promise<void>[] = [];

    const jiraConfig = {
      baseUrl: String(config.baseUrl ?? config.host ?? ''),
      email: String(credential.email ?? ''),
      apiToken: String(credential.apiToken ?? ''),
      projectKey: String(config.projectKey ?? 'SEC'),
      issueType: String(config.issueType ?? 'Bug'),
    };

    // FINDINGS_SYNC / TICKETING: push open GRC findings into Jira as issues
    if (
      capabilities.includes(IntegrationCapability.FINDINGS_SYNC) ||
      capabilities.includes(IntegrationCapability.TICKETING)
    ) {
      jobs.push(
        (async () => {
          const openFindings = await (this.prisma as any).finding.findMany({
            where: {
              tenantId,
              status: { in: ['OPEN', 'IN_REMEDIATION', 'REOPENED'] },
              externalTicketId: null,
            },
            take: 100,
            orderBy: { createdAt: 'desc' },
          });

          let pushed = 0;
          const pushErrors: string[] = [];

          for (const finding of openFindings) {
            try {
              const result = await this.jiraConnector.createIssue(jiraConfig, {
                id: finding.id,
                title: finding.title,
                description: finding.description ?? '',
                severity: finding.severity as 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL',
                status: finding.status,
                detectedAt: finding.createdAt?.toISOString(),
              });

              if (result.issueKey) {
                await (this.prisma as any).finding.update({
                  where: { id: finding.id },
                  data: { externalTicketId: result.issueKey },
                });
                pushed++;
              }
            } catch (e: unknown) {
              pushErrors.push(
                `Finding ${finding.id}: ${e instanceof Error ? e.message : String(e)}`,
              );
            }
          }

          summary.findingsSync = { pushed, skipped: openFindings.length - pushed, errors: pushErrors };
          errors.push(...pushErrors);
        })(),
      );
    }

    // AUDIT_LOGS: sync open CAPA items as Jira tasks
    if (capabilities.includes(IntegrationCapability.AUDIT_LOGS)) {
      jobs.push(
        (async () => {
          const capaItems = await (this.prisma as any).cAPAAction.findMany({
            where: { tenantId, status: { in: ['OPEN', 'IN_PROGRESS'] }, externalRef: null },
            take: 50,
          });
          let pushed = 0;
          for (const capa of capaItems) {
            try {
              const result = await this.jiraConnector.createCAPAIssue(jiraConfig, {
                id: capa.id,
                title: capa.title,
                description: capa.description ?? '',
                type: 'CORRECTIVE' as const,
                priority: capa.priority ?? 'MEDIUM',
                dueDate: capa.dueDate
                  ? new Date(capa.dueDate).toISOString().slice(0, 10)
                  : undefined,
                relatedFindingId: capa.findingId ?? undefined,
              });
              if (result.issueKey) {
                await (this.prisma as any).cAPAAction.update({
                  where: { id: capa.id },
                  data: { externalRef: result.issueKey },
                });
                pushed++;
              }
            } catch { /* individual failure is non-fatal */ }
          }
          summary.capaSync = { pushed };
        })(),
      );
    }

    await Promise.allSettled(jobs);
  }

  // ────────────────────────────────────────────────────────
  // ServiceNow Sync
  // ────────────────────────────────────────────────────────

  private async executeServiceNowSync(
    credential: any,
    config: Record<string, unknown>,
    _integrationId: string,
    tenantId: string,
    capabilities: string[],
    summary: Record<string, unknown>,
    errors: string[],
  ): Promise<void> {
    const jobs: Promise<void>[] = [];

    const snConfig = {
      instanceUrl: String(config.instanceUrl ?? ''),
      username: String(credential.username ?? ''),
      password: String(credential.password ?? ''),
      assignmentGroup: String(config.assignmentGroup ?? config.defaultAssignmentGroup ?? ''),
    };

    // INCIDENT_MANAGEMENT / FINDINGS_SYNC: push CRITICAL/HIGH findings as incidents
    if (
      capabilities.includes(IntegrationCapability.INCIDENT_MANAGEMENT) ||
      capabilities.includes(IntegrationCapability.FINDINGS_SYNC)
    ) {
      jobs.push(
        (async () => {
          const criticalFindings = await (this.prisma as any).finding.findMany({
            where: {
              tenantId,
              severity: { in: ['CRITICAL', 'HIGH'] },
              status: { in: ['OPEN', 'REOPENED'] },
              externalTicketId: null,
            },
            take: 50,
            orderBy: { createdAt: 'desc' },
          });

          let created = 0;
          const pushErrors: string[] = [];

          for (const finding of criticalFindings) {
            try {
              const result = await this.serviceNowConnector.createIncident(snConfig, {
                id: finding.id,
                title: finding.title,
                description: finding.description ?? '',
                severity: finding.severity as 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL',
                status: finding.status,
                detectedAt: finding.createdAt?.toISOString(),
              });
              if (result.sysId) {
                await (this.prisma as any).finding.update({
                  where: { id: finding.id },
                  data: { externalTicketId: result.sysId },
                });
                created++;
              }
            } catch (e: unknown) {
              pushErrors.push(e instanceof Error ? e.message : String(e));
            }
          }

          summary.incidentSync = { created, errors: pushErrors };
          errors.push(...pushErrors);
        })(),
      );
    }

    // FINDINGS_SYNC: push open risks as ServiceNow risk records
    if (capabilities.includes(IntegrationCapability.FINDINGS_SYNC)) {
      jobs.push(
        (async () => {
          const openRisks = await (this.prisma as any).risk.findMany({
            where: { tenantId, status: 'OPEN', externalRef: null },
            take: 50,
            orderBy: { riskScore: 'desc' },
          });
          let pushed = 0;
          for (const risk of openRisks) {
            try {
              const result = await this.serviceNowConnector.createRisk(snConfig, {
                id: risk.id,
                title: risk.title,
                description: risk.description ?? '',
                category: risk.category ?? 'Operational',
                likelihood: risk.likelihood ?? 3,
                impact: risk.impact ?? 3,
                riskScore: risk.riskScore ?? 9,
                owner: risk.ownerUserId ?? undefined,
                mitigationPlan: risk.mitigationPlan ?? undefined,
              });
              if (result.sysId) {
                await (this.prisma as any).risk.update({
                  where: { id: risk.id },
                  data: { externalRef: result.sysId },
                });
                pushed++;
              }
            } catch { /* non-fatal */ }
          }
          summary.riskSync = { pushed };
        })(),
      );
    }

    await Promise.allSettled(jobs);
  }

  // ────────────────────────────────────────────────────────
  // PagerDuty Sync
  // ────────────────────────────────────────────────────────

  private async executePagerDutySync(
    credential: any,
    config: Record<string, unknown>,
    _integrationId: string,
    tenantId: string,
    capabilities: string[],
    summary: Record<string, unknown>,
    errors: string[],
  ): Promise<void> {
    const jobs: Promise<void>[] = [];

    const pdConfig = {
      apiToken: String(credential.apiToken ?? credential.apiKey ?? ''),
      routingKey: String(credential.routingKey ?? ''),
      serviceId: String(config.serviceId ?? ''),
    };

    // ALERTING / INCIDENT_MANAGEMENT: trigger PagerDuty alerts for critical findings
    if (
      capabilities.includes(IntegrationCapability.ALERTING) ||
      capabilities.includes(IntegrationCapability.INCIDENT_MANAGEMENT)
    ) {
      jobs.push(
        (async () => {
          const criticalFindings = await (this.prisma as any).finding.findMany({
            where: {
              tenantId,
              severity: 'CRITICAL',
              status: { in: ['OPEN', 'REOPENED'] },
              externalTicketId: null,
            },
            take: 20,
            orderBy: { createdAt: 'desc' },
          });

          let triggered = 0;
          const alertErrors: string[] = [];

          for (const finding of criticalFindings) {
            try {
              const result = await this.pagerDutyConnector.triggerAlert(pdConfig, {
                id: finding.id,
                title: finding.title,
                description: finding.description ?? '',
                severity: finding.severity as 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL',
                status: finding.status,
                detectedAt: finding.createdAt?.toISOString(),
              });
              if (result.success) {
                await (this.prisma as any).finding.update({
                  where: { id: finding.id },
                  data: { externalTicketId: result.dedupKey ?? `pd-${finding.id}` },
                });
                triggered++;
              }
            } catch (e: unknown) {
              alertErrors.push(e instanceof Error ? e.message : String(e));
            }
          }

          summary.alertSync = { triggered, errors: alertErrors };
          errors.push(...alertErrors);
        })(),
      );
    }

    await Promise.allSettled(jobs);
  }

  // ────────────────────────────────────────────────────────
  // Slack Sync
  // ────────────────────────────────────────────────────────

  private async executeSlackSync(
    credential: any,
    config: Record<string, unknown>,
    _integrationId: string,
    tenantId: string,
    capabilities: string[],
    summary: Record<string, unknown>,
    errors: string[],
  ): Promise<void> {
    const jobs: Promise<void>[] = [];

    const slackConfig = {
      botToken: String(credential.botToken ?? ''),
      defaultChannel: String(config.defaultChannel ?? '#security-alerts'),
    };

    const channel = slackConfig.defaultChannel;

    // ALERTING: post compliance posture summary to Slack
    if (capabilities.includes(IntegrationCapability.ALERTING)) {
      jobs.push(
        (async () => {
          try {
            const [criticalFindings, highFindings, mediumFindings, lowFindings, openRisks] =
              await Promise.all([
                (this.prisma as any).finding.count({ where: { tenantId, severity: 'CRITICAL', status: { in: ['OPEN', 'REOPENED'] } } }),
                (this.prisma as any).finding.count({ where: { tenantId, severity: 'HIGH', status: { in: ['OPEN', 'REOPENED'] } } }),
                (this.prisma as any).finding.count({ where: { tenantId, severity: 'MEDIUM', status: { in: ['OPEN', 'REOPENED'] } } }),
                (this.prisma as any).finding.count({ where: { tenantId, severity: 'LOW', status: { in: ['OPEN', 'REOPENED'] } } }),
                (this.prisma as any).risk.count({ where: { tenantId, status: 'OPEN' } }),
              ]);

            await this.slackConnector.sendComplianceUpdate(slackConfig, channel, {
              frameworkName: 'Secureline GRC',
              overallScore: 0,
              totalControls: 0,
              compliantControls: 0,
              nonCompliantControls: 0,
              notAssessedControls: 0,
              criticalFindings,
              highFindings,
              mediumFindings,
              lowFindings,
              reportDate: new Date().toISOString().slice(0, 10),
              dashboardUrl: String(config.dashboardUrl ?? 'https://app.secureline.io'),
            });

            summary.complianceUpdate = { criticalFindings, highFindings, openRisks, status: 'sent' };
          } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            errors.push(`Slack compliance update failed: ${msg}`);
            summary.complianceUpdate = { status: 'failed', error: msg };
          }
        })(),
      );
    }

    // INCIDENT_MANAGEMENT: post new critical findings to Slack (last hour only)
    if (capabilities.includes(IntegrationCapability.INCIDENT_MANAGEMENT)) {
      jobs.push(
        (async () => {
          const criticalFindings = await (this.prisma as any).finding.findMany({
            where: {
              tenantId,
              severity: 'CRITICAL',
              status: { in: ['OPEN', 'REOPENED'] },
              createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
            },
            take: 10,
            orderBy: { createdAt: 'desc' },
          });

          let posted = 0;
          for (const finding of criticalFindings) {
            try {
              await this.slackConnector.sendAlert(slackConfig, channel, {
                id: finding.id,
                title: finding.title,
                description: finding.description ?? '',
                severity: finding.severity as 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL',
                status: finding.status,
                detectedAt: finding.createdAt?.toISOString(),
              });
              posted++;
            } catch { /* non-fatal per-alert */ }
          }

          summary.alertPosts = { posted, total: criticalFindings.length };
        })(),
      );
    }

    await Promise.allSettled(jobs);
  }

  // ────────────────────────────────────────────────────────
  // Sync History
  // ────────────────────────────────────────────────────────

  async getSyncHistory(
    tenantId: string,
    integrationId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    await this.findOne(tenantId, integrationId); // verify access

    const { skip, limit = 20, orderBy } = query;

    const [data, total] = await Promise.all([
      (this.prisma as any).integrationSyncJob.findMany({
        where: { integrationId, tenantId },
        skip,
        take: limit,
        orderBy: orderBy ?? { startedAt: 'desc' },
      }),
      (this.prisma as any).integrationSyncJob.count({ where: { integrationId, tenantId } }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  // ────────────────────────────────────────────────────────
  // Findings (SonarQube/Jenkins CI findings ingested via webhook —
  // see IntegrationWebhooksController. Not asset/cloud-posture data.)
  // ────────────────────────────────────────────────────────

  async getFindings(
    tenantId: string,
    integrationId: string,
    filters: { severity?: string; source?: string; status?: string },
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    await this.findOne(tenantId, integrationId);

    const { skip, limit = 20, orderBy, search } = query;

    const where: Record<string, unknown> = { integrationId, tenantId };
    if (filters.severity) where.severity = filters.severity;
    if (filters.source) where.source = filters.source;
    if (filters.status) where.status = filters.status;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { externalId: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      (this.prisma as any).connectorFinding.findMany({
        where,
        skip,
        take: limit,
        orderBy: orderBy ?? { lastSeenAt: 'desc' },
      }),
      (this.prisma as any).connectorFinding.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  // ────────────────────────────────────────────────────────
  // Provider Registry
  // ────────────────────────────────────────────────────────

  getProviders(): ProviderInfo[] {
    return PROVIDER_REGISTRY;
  }
}
