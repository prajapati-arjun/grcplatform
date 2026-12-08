import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsUUID,
  IsArray,
  IsDateString,
  IsNumber,
  Min,
  ArrayMaxSize,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';

export enum AssetType {
  COMPUTE_INSTANCE    = 'COMPUTE_INSTANCE',
  CONTAINER_PLATFORM  = 'CONTAINER_PLATFORM',
  STORAGE_DATABASE    = 'STORAGE_DATABASE',
  VIRTUAL_NETWORK     = 'VIRTUAL_NETWORK',
  SERVERLESS_FUNCTION = 'SERVERLESS_FUNCTION',
  MONITORING_LOGGING  = 'MONITORING_LOGGING',
  KEY_MANAGEMENT      = 'KEY_MANAGEMENT',
  MOBILE_DEVICE       = 'MOBILE_DEVICE',
  IDENTITY_USER       = 'IDENTITY_USER',
  IDENTITY_ROLE       = 'IDENTITY_ROLE',
  IDENTITY_GROUP      = 'IDENTITY_GROUP',
  CODE_REPO           = 'CODE_REPO',
}

export enum AssetStatus {
  DRAFT                = 'DRAFT',
  ACTIVE               = 'ACTIVE',
  IN_SERVICE           = 'IN_SERVICE',
  MAINTENANCE          = 'MAINTENANCE',
  SUSPENDED            = 'SUSPENDED',
  DECOMMISSION_PLANNED = 'DECOMMISSION_PLANNED',
  RETIRED              = 'RETIRED',
  ARCHIVED             = 'ARCHIVED',
}

export enum AssetClassification {
  PUBLIC           = 'PUBLIC',
  INTERNAL         = 'INTERNAL',
  CONFIDENTIAL     = 'CONFIDENTIAL',
  RESTRICTED       = 'RESTRICTED',
  HIGHLY_RESTRICTED = 'HIGHLY_RESTRICTED',
}

export enum CIARating {
  LOW      = 'LOW',
  MEDIUM   = 'MEDIUM',
  HIGH     = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum AccountIdentityType {
  ASSIGN_EMPLOYEE      = 'ASSIGN_EMPLOYEE',
  NON_PERSONNEL        = 'NON_PERSONNEL',
  EXTERNAL_CONTRACTOR  = 'EXTERNAL_CONTRACTOR',
}

export enum AssetEnvironment {
  DEVELOPMENT = 'DEVELOPMENT',
  TEST        = 'TEST',
  PRODUCTION  = 'PRODUCTION',
  UAT         = 'UAT',
}

export enum AssetRelationshipType {
  PARENT_OF   = 'PARENT_OF',
  CHILD_OF    = 'CHILD_OF',
  DEPENDS_ON  = 'DEPENDS_ON',
  CONNECTED_TO = 'CONNECTED_TO',
  HOSTED_ON   = 'HOSTED_ON',
  PROTECTS    = 'PROTECTS',
  USES        = 'USES',
  MANAGED_BY  = 'MANAGED_BY',
}

/** Valid lifecycle transitions for the Asset status state machine. */
export const ASSET_STATUS_TRANSITIONS: Record<AssetStatus, AssetStatus[]> = {
  [AssetStatus.DRAFT]:                [AssetStatus.ACTIVE],
  [AssetStatus.ACTIVE]:               [AssetStatus.IN_SERVICE, AssetStatus.MAINTENANCE, AssetStatus.SUSPENDED, AssetStatus.DECOMMISSION_PLANNED, AssetStatus.ARCHIVED],
  [AssetStatus.IN_SERVICE]:           [AssetStatus.ACTIVE, AssetStatus.MAINTENANCE, AssetStatus.SUSPENDED, AssetStatus.DECOMMISSION_PLANNED, AssetStatus.ARCHIVED],
  [AssetStatus.MAINTENANCE]:          [AssetStatus.ACTIVE, AssetStatus.IN_SERVICE, AssetStatus.SUSPENDED, AssetStatus.ARCHIVED],
  [AssetStatus.SUSPENDED]:            [AssetStatus.ACTIVE, AssetStatus.IN_SERVICE, AssetStatus.DECOMMISSION_PLANNED, AssetStatus.ARCHIVED],
  [AssetStatus.DECOMMISSION_PLANNED]: [AssetStatus.RETIRED, AssetStatus.ARCHIVED],
  [AssetStatus.RETIRED]:              [AssetStatus.ARCHIVED],
  [AssetStatus.ARCHIVED]:             [AssetStatus.ACTIVE],
};

/** Map URL slug → AssetType enum for route-based filtering. */
export const ASSET_TYPE_SLUG_MAP: Record<string, AssetType> = {
  virtual_machines:     AssetType.COMPUTE_INSTANCE,
  containers:           AssetType.CONTAINER_PLATFORM,
  object_storage:       AssetType.STORAGE_DATABASE,
  virtual_networks:     AssetType.VIRTUAL_NETWORK,
  serverless_functions: AssetType.SERVERLESS_FUNCTION,
  monitoring_logging:   AssetType.MONITORING_LOGGING,
  key_management:       AssetType.KEY_MANAGEMENT,
  mobile_devices:       AssetType.MOBILE_DEVICE,
  users:                AssetType.IDENTITY_USER,
  roles:                AssetType.IDENTITY_ROLE,
  groups:               AssetType.IDENTITY_GROUP,
  version_control:      AssetType.CODE_REPO,
};

export class CreateAssetDto {
  @ApiProperty({ example: 'arn:aws:ec2:ap-south-1:123456789:instance/i-abc123', description: 'External resource identifier (ARN, repo ID, device serial, etc.)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  resourceId: string;

  @ApiProperty({ example: 'prod-web-server-01', description: 'Human-readable resource name' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  resourceName: string;

  @ApiProperty({ enum: AssetType, description: 'Asset category type' })
  @IsEnum(AssetType)
  assetType: AssetType;

  @ApiPropertyOptional({ enum: AssetStatus, default: AssetStatus.ACTIVE })
  @IsOptional()
  @IsEnum(AssetStatus)
  assetStatus?: AssetStatus = AssetStatus.ACTIVE;

  @ApiPropertyOptional({ example: 'AWS', description: 'Cloud provider or tool name' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  source?: string;

  @ApiPropertyOptional({ example: 'ap-south-1', description: 'Cloud region' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  region?: string;

  @ApiPropertyOptional({ description: 'Detailed description' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'https://github.com/org/repo', description: 'Hyperlink (Code Repo, SaaS URLs)' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  link?: string;

  @ApiPropertyOptional({ example: 'Device', description: 'Resource sub-type (e.g. for mobile devices)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  resourceType?: string;

  @ApiPropertyOptional({ example: 'YCM6D7N794', description: 'Serial number (mobile devices)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  serialNumber?: string;

  // ── Ownership ────────────────────────────────────────────────────────

  @ApiPropertyOptional({ description: 'Business owner user ID' })
  @IsOptional()
  @IsUUID('4')
  ownerId?: string;

  @ApiPropertyOptional({ description: 'Technical owner user ID' })
  @IsOptional()
  @IsUUID('4')
  technicalOwnerId?: string;

  @ApiPropertyOptional({ description: 'Custodian user ID (day-to-day responsibility)' })
  @IsOptional()
  @IsUUID('4')
  custodianId?: string;

  @ApiPropertyOptional({ description: 'Assigned employee user ID (when accountIdentityType is ASSIGN_EMPLOYEE)' })
  @IsOptional()
  @IsUUID('4')
  assignedEmployeeId?: string;

  @ApiPropertyOptional({ enum: AccountIdentityType, default: AccountIdentityType.EXTERNAL_CONTRACTOR })
  @IsOptional()
  @IsEnum(AccountIdentityType)
  accountIdentityType?: AccountIdentityType = AccountIdentityType.EXTERNAL_CONTRACTOR;

  @ApiPropertyOptional({ example: 'Engineering', description: 'Owning department' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  department?: string;

  @ApiPropertyOptional({ description: 'Business unit ID' })
  @IsOptional()
  @IsUUID('4')
  businessUnitId?: string;

  @ApiPropertyOptional({ example: 'CC-1042', description: 'Cost center code' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  costCenter?: string;

  @ApiPropertyOptional({ example: 'Project Horizon', description: 'Associated project name' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  projectName?: string;

  @ApiPropertyOptional({ example: 'Customer Portal', description: 'Business process this asset supports' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  businessProcess?: string;

  @ApiPropertyOptional({ example: 'Online Banking', description: 'Critical service supported' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  criticalService?: string;

  // ── Classification & CIA ────────────────────────────────────────────

  @ApiPropertyOptional({ enum: AssetClassification, default: AssetClassification.INTERNAL })
  @IsOptional()
  @IsEnum(AssetClassification)
  classification?: AssetClassification = AssetClassification.INTERNAL;

  @ApiPropertyOptional({ enum: AssetEnvironment })
  @IsOptional()
  @IsEnum(AssetEnvironment)
  environment?: AssetEnvironment;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  isCriticalData?: boolean = false;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  isMonitoringEnabled?: boolean = true;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  isIgnored?: boolean = false;

  @ApiPropertyOptional({ enum: CIARating })
  @IsOptional()
  @IsEnum(CIARating)
  confidentialityLevel?: CIARating;

  @ApiPropertyOptional({ enum: CIARating })
  @IsOptional()
  @IsEnum(CIARating)
  integrityLevel?: CIARating;

  @ApiPropertyOptional({ enum: CIARating })
  @IsOptional()
  @IsEnum(CIARating)
  availabilityLevel?: CIARating;

  // ── Vendor Information ─────────────────────────────────────────────

  @ApiPropertyOptional({ example: 'Microsoft', description: 'Primary vendor name' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  vendorName?: string;

  @ApiPropertyOptional({ example: 'Ingram Micro', description: 'Supplier name' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplierName?: string;

  @ApiPropertyOptional({ example: 'Accenture', description: 'Managed Service Provider name' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  mspName?: string;

  // ── Technical ───────────────────────────────────────────────────────

  @ApiPropertyOptional({ example: 'prod-web-01.internal' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  hostname?: string;

  @ApiPropertyOptional({ example: '10.0.0.42' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  ipAddress?: string;

  @ApiPropertyOptional({ example: '00:1A:2B:3C:4D:5E' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  macAddress?: string;

  @ApiPropertyOptional({ example: 'Amazon Linux 2' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  operatingSystem?: string;

  @ApiPropertyOptional({ example: '5.10.68' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  osVersion?: string;

  @ApiPropertyOptional({ example: 'PostgreSQL 14' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  databaseName?: string;

  @ApiPropertyOptional({ example: 'AWS', description: 'Cloud provider' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cloudProvider?: string;

  @ApiPropertyOptional({ example: 'DC-MUMBAI-01', description: 'Physical location / data center' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  // ── Risk Linkage ───────────────────────────────────────────────────

  @ApiPropertyOptional({ description: 'Primary linked risk ID (single FK for backward compat)' })
  @IsOptional()
  @IsUUID('4')
  riskId?: string;

  // ── Financial / Lifecycle ──────────────────────────────────────────

  @ApiPropertyOptional({ type: Number, example: 5000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  purchaseCost?: number;

  @ApiPropertyOptional({ type: Number, example: 1200 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  annualCost?: number;

  @ApiPropertyOptional({ type: Number, example: 800 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  licenseCost?: number;

  @ApiPropertyOptional({ example: '2027-01-01' })
  @IsOptional()
  @IsDateString()
  renewalDate?: string;

  @ApiPropertyOptional({ example: '2022-06-01' })
  @IsOptional()
  @IsDateString()
  acquisitionDate?: string;

  @ApiPropertyOptional({ example: '2022-07-01' })
  @IsOptional()
  @IsDateString()
  goLiveDate?: string;

  @ApiPropertyOptional({ example: '2026-06-01' })
  @IsOptional()
  @IsDateString()
  lastReviewDate?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  nextReviewDate?: string;

  @ApiPropertyOptional({ example: '2028-01-01' })
  @IsOptional()
  @IsDateString()
  retirementDate?: string;

  // ── Extensibility ──────────────────────────────────────────────────

  @ApiPropertyOptional({ type: [String], example: ['pci', 'gdpr'], description: 'Classification tags' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(30)
  tags?: string[];

  @ApiPropertyOptional({ description: 'Source-specific raw attributes (free-form JSON)' })
  @IsOptional()
  extraData?: Record<string, unknown>;
}
