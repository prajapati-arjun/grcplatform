import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  IsObject,
  IsArray,
  IsNotEmpty,
} from 'class-validator';

/**
 * Supported integration providers for the GRC platform.
 */
export enum IntegrationProvider {
  AWS = 'AWS',
  OCI = 'OCI',
  ORACLE_DB = 'ORACLE_DB',
  AZURE = 'AZURE',
  GCP = 'GCP',
  SERVICENOW = 'SERVICENOW',
  SLACK = 'SLACK',
  JIRA = 'JIRA',
  PAGERDUTY = 'PAGERDUTY',
  SONARQUBE = 'SONARQUBE',
  JENKINS = 'JENKINS',
}

/**
 * Activation state of an integration.
 */
export enum IntegrationStatus {
  CONNECTED = 'CONNECTED',
  DISCONNECTED = 'DISCONNECTED',
  ERROR = 'ERROR',
  SYNCING = 'SYNCING',
  PENDING_SETUP = 'PENDING_SETUP',
}

/**
 * Named capabilities that can be enabled per integration.
 */
export enum IntegrationCapability {
  FINDINGS_SYNC = 'FINDINGS_SYNC',
  EVIDENCE_COLLECTION = 'EVIDENCE_COLLECTION',
  AUDIT_LOGS = 'AUDIT_LOGS',
  ALERTING = 'ALERTING',
  TICKETING = 'TICKETING',
  INCIDENT_MANAGEMENT = 'INCIDENT_MANAGEMENT',
  CHANGE_MANAGEMENT = 'CHANGE_MANAGEMENT',
}

export class CreateIntegrationDto {
  @ApiProperty({
    enum: IntegrationProvider,
    example: IntegrationProvider.AWS,
    description: 'The cloud or security provider to integrate with',
  })
  @IsEnum(IntegrationProvider)
  provider: IntegrationProvider;

  @ApiProperty({
    example: 'Production AWS Account',
    description: 'Human-readable name for this integration',
    minLength: 3,
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({
    example: 'Primary production AWS account in us-east-1',
    description: 'Optional longer description',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({
    description:
      'Provider-specific configuration (e.g., region, accountId, tenancyOcid). Never put secrets here — use the credentials endpoint.',
    example: {
      region: 'us-east-1',
      accountId: '123456789012',
      enabledServices: ['securityhub', 'guardduty', 'config'],
    },
  })
  @IsObject()
  config: Record<string, unknown>;

  @ApiPropertyOptional({
    enum: IntegrationCapability,
    isArray: true,
    example: [IntegrationCapability.FINDINGS_SYNC, IntegrationCapability.EVIDENCE_COLLECTION],
    description: 'Subset of capabilities to enable for this integration',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  enabledCapabilities?: string[];
}
