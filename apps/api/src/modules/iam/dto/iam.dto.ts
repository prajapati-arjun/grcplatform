import {
  IsString,
  IsEmail,
  IsOptional,
  IsBoolean,
  IsInt,
  IsEnum,
  IsUUID,
  IsDateString,
  Min,
  Max,
  Length,
  IsArray,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

// ─── Enums mirroring Prisma ──────────────────────────────────────────────────

export enum IamUserStatus {
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  LOCKED = 'LOCKED',
  DISABLED = 'DISABLED',
  OFFBOARDED = 'OFFBOARDED',
  ARCHIVED = 'ARCHIVED',
}

export enum AccountType {
  STANDARD = 'STANDARD',
  PRIVILEGED = 'PRIVILEGED',
  SERVICE = 'SERVICE',
  EXTERNAL = 'EXTERNAL',
  CONTRACTOR = 'CONTRACTOR',
}

export enum AuthMethod {
  LOCAL = 'LOCAL',
  SSO = 'SSO',
  LDAP = 'LDAP',
  SAML = 'SAML',
  OIDC = 'OIDC',
  OAUTH2 = 'OAUTH2',
}

export enum ApprovalRequestType {
  USER_CREATION = 'USER_CREATION',
  ROLE_CHANGE = 'ROLE_CHANGE',
  PERMISSION_REQUEST = 'PERMISSION_REQUEST',
  TEMPORARY_ACCESS = 'TEMPORARY_ACCESS',
  PRIVILEGED_ACCESS = 'PRIVILEGED_ACCESS',
  USER_DEACTIVATION = 'USER_DEACTIVATION',
  USER_REACTIVATION = 'USER_REACTIVATION',
  ACCESS_EXTENSION = 'ACCESS_EXTENSION',
}

export enum ApprovalRequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  ESCALATED = 'ESCALATED',
  EXPIRED = 'EXPIRED',
}

export enum AccessReviewCycle {
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  SEMI_ANNUAL = 'SEMI_ANNUAL',
  ANNUAL = 'ANNUAL',
  AD_HOC = 'AD_HOC',
}

export enum AccessReviewStatus {
  OPEN = 'OPEN',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  OVERDUE = 'OVERDUE',
}

export enum AccessReviewDecision {
  PENDING = 'PENDING',
  CERTIFIED = 'CERTIFIED',
  REVOKED = 'REVOKED',
  ESCALATED = 'ESCALATED',
  MODIFIED = 'MODIFIED',
}

// ─── Department DTOs ─────────────────────────────────────────────────────────

export class CreateDepartmentDto {
  @ApiProperty()
  @IsString()
  @Length(1, 200)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 50)
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  headUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  costCenter?: string;
}

export class UpdateDepartmentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  headUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  costCenter?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ─── UserProfile DTOs ────────────────────────────────────────────────────────

export class UpdateUserProfileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  mobile?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  employeeNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  designation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  division?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  costCenter?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  managerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  officeLocation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  region?: string;

  @ApiPropertyOptional({ enum: AccountType })
  @IsOptional()
  @IsEnum(AccountType)
  accountType?: AccountType;

  @ApiPropertyOptional({ enum: AuthMethod })
  @IsOptional()
  @IsEnum(AuthMethod)
  authMethod?: AuthMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  identityProvider?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(86400)
  sessionTimeout?: number;
}

// ─── User Lifecycle DTOs ─────────────────────────────────────────────────────

export class ChangeUserStatusDto {
  @ApiProperty({ enum: IamUserStatus })
  @IsEnum(IamUserStatus)
  status: IamUserStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class AssignRoleDto {
  @ApiProperty()
  @IsUUID()
  roleId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class BulkUserActionDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsUUID('4', { each: true })
  userIds: string[];

  @ApiProperty({ enum: IamUserStatus })
  @IsEnum(IamUserStatus)
  action: IamUserStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

// ─── Password Policy DTOs ────────────────────────────────────────────────────

export class UpdatePasswordPolicyDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(6)
  @Max(128)
  minLength?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireUppercase?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireLowercase?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireNumbers?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireSymbols?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  maxAgeDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(24)
  historyCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(20)
  lockoutThreshold?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  lockoutDurationMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  mfaRequired?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(1440)
  sessionTimeoutMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  maxConcurrentSessions?: number;
}

// ─── Approval Request DTOs ───────────────────────────────────────────────────

export class CreateApprovalRequestDto {
  @ApiProperty({ enum: ApprovalRequestType })
  @IsEnum(ApprovalRequestType)
  type: ApprovalRequestType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  targetUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  payload?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  priority?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class DecideApprovalRequestDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED', 'ESCALATED'] })
  @IsEnum(['APPROVED', 'REJECTED', 'ESCALATED'])
  decision: 'APPROVED' | 'REJECTED' | 'ESCALATED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  decisionNote?: string;
}

// ─── Access Review DTOs ──────────────────────────────────────────────────────

export class CreateAccessReviewDto {
  @ApiProperty()
  @IsString()
  @Length(1, 200)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: AccessReviewCycle })
  @IsEnum(AccessReviewCycle)
  cycle: AccessReviewCycle;

  @ApiProperty()
  @IsUUID()
  reviewerId: string;

  @ApiProperty()
  @IsDateString()
  dueDate: string;

  @ApiPropertyOptional({ type: [String], description: 'User IDs to include; omit for all users' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  userIds?: string[];
}

export class DecideAccessReviewItemDto {
  @ApiProperty({ enum: AccessReviewDecision })
  @IsEnum(AccessReviewDecision)
  decision: AccessReviewDecision;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

// ─── Delegation DTOs ─────────────────────────────────────────────────────────

export class CreateDelegationDto {
  @ApiProperty()
  @IsUUID()
  delegateId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scope?: string;

  @ApiProperty()
  @IsDateString()
  startsAt: string;

  @ApiProperty()
  @IsDateString()
  endsAt: string;
}

export class UpdateDelegationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ─── Query DTOs ──────────────────────────────────────────────────────────────

export class UserDirectoryQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: IamUserStatus })
  @IsOptional()
  @IsEnum(IamUserStatus)
  status?: IamUserStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc';
}
