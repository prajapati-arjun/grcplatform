// ============================================================
// Secureline GRC Platform — Integration Types
// ============================================================

export type IntegrationProvider = 'aws' | 'oracle_cloud' | 'oracle_db' | 'azure' | 'gcp';

export type IntegrationStatus = 'connected' | 'syncing' | 'error' | 'pending_setup' | 'disconnected';

export type IntegrationCapability =
  | 'evidence_collection'
  | 'control_monitoring';

export type SyncJobStatus = 'completed' | 'running' | 'failed' | 'cancelled';

export type ConnectorFindingStatus = 'open' | 'resolved' | 'suppressed' | 'linked';

export type ConnectorFindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

// ── Integration ──────────────────────────────────────────────

export interface Integration {
  id: string;
  tenantId: string;
  name: string;
  externalId?: string;
  iamRoleTrustTemplate?: string | null;
  provider: IntegrationProvider;
  status: IntegrationStatus;
  capabilities: IntegrationCapability[];
  config: IntegrationConfig;
  findingCount: number;
  lastSyncAt?: string;
  lastSyncStatus?: SyncJobStatus;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export type IntegrationConfig =
  | AwsIntegrationConfig
  | AzureIntegrationConfig
  | GcpIntegrationConfig
  | OracleCloudIntegrationConfig
  | OracleDbIntegrationConfig;

export interface AwsIntegrationConfig {
  provider: 'aws';
  accountName: string;
  accountId: string;
  region: string;
  assumeRoleArn?: string;
  externalId?: string;
  authMethod: 'assume_role' | 'access_key';
}

export interface OracleCloudIntegrationConfig {
  provider: 'oracle_cloud';
  accountName: string;
  tenancyOcid: string;
  region: string;
  compartmentOcid: string;
}

export interface AzureIntegrationConfig {
  provider: 'azure';
  tenantId: string;
  subscriptionId: string;
}

export interface GcpIntegrationConfig {
  provider: 'gcp';
  projectId: string;
}

export interface OracleDbIntegrationConfig {
  provider: 'oracle_db';
  connectionName: string;
  host: string;
  port: number;
  serviceName: string;
  useTls: boolean;
}

// ── Credential Store ─────────────────────────────────────────

export interface IntegrationCredential {
  id: string;
  integrationId: string;
  type: CredentialType;
  label: string;
  keyVersion: number;
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type CredentialType =
  | 'aws_assume_role'
  | 'aws_access_key'
  | 'azure_service_principal'
  | 'gcp_service_account'
  | 'oracle_cloud_api_key'
  | 'oracle_db_password';

// ── Connector Findings ───────────────────────────────────────

export interface ConnectorFinding {
  id: string;
  integrationId: string;
  externalId: string;
  title: string;
  description?: string;
  severity: ConnectorFindingSeverity;
  source: string;
  category: string;
  status: ConnectorFindingStatus;
  linkedGrcFindingId?: string;
  linkedGrcFindingCode?: string;
  region?: string;
  affectedResource?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  metadata: Record<string, unknown>;
}

// ── Sync History ─────────────────────────────────────────────

export interface SyncJob {
  id: string;
  integrationId: string;
  type: 'full' | 'incremental' | 'manual';
  status: SyncJobStatus;
  startedAt: string;
  completedAt?: string;
  durationSeconds?: number;
  triggeredBy: 'schedule' | 'manual' | 'system';
  triggeredByUser?: string;
  itemsDiscovered: number;
  itemsSynced: number;
  itemsFailed: number;
  errorLog?: string;
}

// ── Query Params ─────────────────────────────────────────────

export interface IntegrationFilters {
  provider?: IntegrationProvider;
  status?: IntegrationStatus;
  search?: string;
}

export interface ConnectorFindingFilters {
  severity?: ConnectorFindingSeverity;
  source?: string;
  status?: ConnectorFindingStatus;
  search?: string;
}

// ── Mutations ────────────────────────────────────────────────

export interface CreateIntegrationPayload {
  name: string;
  provider: IntegrationProvider;
  capabilities: IntegrationCapability[];
  config: Omit<IntegrationConfig, 'provider'>;
}

export interface UpdateIntegrationPayload {
  name?: string;
  capabilities?: IntegrationCapability[];
  config?: Partial<Omit<IntegrationConfig, 'provider'>>;
}

export interface StoreCredentialsPayload {
  type: CredentialType;
  label: string;
  // AWS Assume Role
  roleArn?: string;
  externalId?: string;
  // AWS Access Key
  accessKeyId?: string;
  secretAccessKey?: string;
  /** Required when accessKeyId is a temporary STS key (prefix ASIA). */
  sessionToken?: string;
  // Azure service principal
  tenantId?: string;
  clientId?: string;
  clientSecret?: string;
  subscriptionId?: string;
  // GCP service account
  projectId?: string;
  serviceAccountKey?: Record<string, unknown>;
  // Oracle Cloud API Key
  userOcid?: string;
  fingerprint?: string;
  privateKey?: string;
  // Oracle DB
  username?: string;
  password?: string;
  walletFile?: File;
}

export interface TestConnectionResult {
  success: boolean;
  message: string;
  accountId?: string;
  accountName?: string;
  region?: string;
  details?: Record<string, string>;
}

