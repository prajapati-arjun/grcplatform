import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsObject,
  MaxLength,
  IsIn,
} from 'class-validator';

/**
 * Supported credential types aligned with CredentialVaultService.
 *
 * - assume_role  : AWS cross-account role assumption via STS
 * - access_key   : AWS static IAM access key / secret
 * - service_principal : Azure app registration credentials
 * - service_account   : GCP service account key credentials
 * - api_key      : OCI API key with PEM private key
 * - wallet       : Oracle DB with Oracle Wallet / mTLS
 * - basic        : Oracle DB with username + password + host
 */
export const SUPPORTED_CREDENTIAL_TYPES = [
  'assume_role',
  'access_key',
  'service_principal',
  'service_account',
  'api_key',
  'wallet',
  'basic',
] as const;

export type CredentialType = (typeof SUPPORTED_CREDENTIAL_TYPES)[number];

export class StoreCredentialsDto {
  @ApiProperty({
    example: 'prod-aws-role',
    description: 'Human-readable label for this credential set',
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @ApiProperty({
    example: 'assume_role',
    enum: SUPPORTED_CREDENTIAL_TYPES,
    description:
      'Discriminator for the credential payload shape. ' +
      'assume_role → { roleArn, externalId? }; ' +
      'access_key → { accessKeyId, secretAccessKey, sessionToken? }; sessionToken is required when accessKeyId starts with ASIA (temporary STS keys); ' +
      'service_principal → { tenantId, clientId, clientSecret, subscriptionId }; ' +
      'service_account → { projectId, serviceAccountKey }; ' +
      'api_key → { tenancyOcid, userOcid, fingerprint, privateKey, region }; ' +
      'wallet → { username, password, walletPath }; ' +
      'basic → { host, port, serviceName, username, password }',
  })
  @IsString()
  @IsNotEmpty()
  @IsIn(SUPPORTED_CREDENTIAL_TYPES)
  credentialType: CredentialType;

  @ApiProperty({
    description:
      'The actual credential payload. Shape varies by credentialType. ' +
      'This object is encrypted at rest via AES-256-GCM before being persisted. ' +
      'Never log or return this field in plaintext.',
    example: {
      roleArn: 'arn:aws:iam::123456789012:role/GRCPlatformRole',
      externalId: 'secureline-external-id',
    },
  })
  @IsObject()
  credentials: Record<string, unknown>;
}

// ─────────────────────────────────────────────────────────────
// Typed shapes for each credential type (used for runtime
// validation inside CredentialVaultService.validate()).
// ─────────────────────────────────────────────────────────────

export interface AssumeRoleCredentials {
  type: 'assume_role';
  roleArn: string;
  externalId?: string;
}

export interface AccessKeyCredentials {
  type: 'access_key';
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

export interface OciApiKeyCredentials {
  type: 'api_key';
  tenancyOcid: string;
  userOcid: string;
  fingerprint: string;
  privateKey: string; // PEM-encoded RSA private key
  region: string;
}

export interface AzureServicePrincipalCredentials {
  type: 'service_principal';
  tenantId: string;
  clientId: string;
  clientSecret: string;
  subscriptionId: string;
}

export interface GcpServiceAccountCredentials {
  type: 'service_account';
  projectId: string;
  serviceAccountKey: Record<string, unknown>;
}

export interface OracleWalletCredentials {
  type: 'wallet';
  username: string;
  password: string;
  walletPath: string;
  serviceName?: string;
  useTls?: boolean;
}

export interface OracleBasicCredentials {
  type: 'basic';
  host: string;
  port: number;
  serviceName: string;
  username: string;
  password: string;
  useTls?: boolean;
}

export type AnyConnectorCredentials =
  | AssumeRoleCredentials
  | AccessKeyCredentials
  | AzureServicePrincipalCredentials
  | GcpServiceAccountCredentials
  | OciApiKeyCredentials
  | OracleWalletCredentials
  | OracleBasicCredentials;

/**
 * Optional DTO for extra per-integration credential metadata stored in
 * the ApiPropertyOptional section (future key-rotation support).
 */
export class CredentialMetadataDto {
  @ApiPropertyOptional({ example: 'rotation v2', description: 'Free-text notes about this credential version' })
  notes?: string;
}
