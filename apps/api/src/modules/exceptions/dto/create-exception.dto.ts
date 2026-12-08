import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsUUID,
  IsArray,
  MaxLength,
  MinLength,
  IsInt,
  Min,
  Max,
} from 'class-validator';

export enum ExceptionType {
  POLICY          = 'POLICY',
  CONTROL         = 'CONTROL',
  REGULATORY      = 'REGULATORY',
  TECHNICAL       = 'TECHNICAL',
  COMPLIANCE      = 'COMPLIANCE',
  RISK_ACCEPTANCE = 'RISK_ACCEPTANCE',
  AUDIT_FINDING   = 'AUDIT_FINDING',
  VENDOR          = 'VENDOR',
  TEMPORARY_WAIVER = 'TEMPORARY_WAIVER',
  SECURITY        = 'SECURITY',
  OPERATIONAL     = 'OPERATIONAL',
  CUSTOM          = 'CUSTOM',
}

export enum ExceptionStatus {
  DRAFT              = 'DRAFT',
  SUBMITTED          = 'SUBMITTED',
  REQUESTED          = 'REQUESTED',
  UNDER_REVIEW       = 'UNDER_REVIEW',
  PENDING_APPROVAL   = 'PENDING_APPROVAL',
  APPROVED           = 'APPROVED',
  REJECTED           = 'REJECTED',
  ACTIVE             = 'ACTIVE',
  EXPIRED            = 'EXPIRED',
  RENEWAL_REQUESTED  = 'RENEWAL_REQUESTED',
  RENEWED            = 'RENEWED',
  CLOSED             = 'CLOSED',
  REVOKED            = 'REVOKED',
  ARCHIVED           = 'ARCHIVED',
}

export enum ExceptionRiskLevel {
  LOW      = 'LOW',
  MEDIUM   = 'MEDIUM',
  HIGH     = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum ExceptionPriority {
  LOW      = 'LOW',
  MEDIUM   = 'MEDIUM',
  HIGH     = 'HIGH',
  CRITICAL = 'CRITICAL',
}

/** Valid forward state transitions from any given status. */
export const EXCEPTION_STATUS_TRANSITIONS: Record<ExceptionStatus, ExceptionStatus[]> = {
  [ExceptionStatus.DRAFT]:             [ExceptionStatus.SUBMITTED, ExceptionStatus.ARCHIVED],
  [ExceptionStatus.SUBMITTED]:         [ExceptionStatus.UNDER_REVIEW, ExceptionStatus.REJECTED, ExceptionStatus.ARCHIVED],
  [ExceptionStatus.REQUESTED]:         [ExceptionStatus.UNDER_REVIEW, ExceptionStatus.REJECTED, ExceptionStatus.ARCHIVED],
  [ExceptionStatus.UNDER_REVIEW]:      [ExceptionStatus.PENDING_APPROVAL, ExceptionStatus.REJECTED, ExceptionStatus.ARCHIVED],
  [ExceptionStatus.PENDING_APPROVAL]:  [ExceptionStatus.APPROVED, ExceptionStatus.REJECTED],
  [ExceptionStatus.APPROVED]:          [ExceptionStatus.ACTIVE, ExceptionStatus.EXPIRED, ExceptionStatus.RENEWAL_REQUESTED, ExceptionStatus.REVOKED, ExceptionStatus.CLOSED],
  [ExceptionStatus.ACTIVE]:            [ExceptionStatus.EXPIRED, ExceptionStatus.RENEWAL_REQUESTED, ExceptionStatus.REVOKED, ExceptionStatus.CLOSED],
  [ExceptionStatus.REJECTED]:          [ExceptionStatus.SUBMITTED, ExceptionStatus.ARCHIVED],
  [ExceptionStatus.EXPIRED]:           [ExceptionStatus.RENEWAL_REQUESTED, ExceptionStatus.CLOSED, ExceptionStatus.ARCHIVED],
  [ExceptionStatus.RENEWAL_REQUESTED]: [ExceptionStatus.RENEWED, ExceptionStatus.REJECTED],
  [ExceptionStatus.RENEWED]:           [ExceptionStatus.ACTIVE, ExceptionStatus.EXPIRED, ExceptionStatus.RENEWAL_REQUESTED],
  [ExceptionStatus.CLOSED]:            [],
  [ExceptionStatus.REVOKED]:           [],
  [ExceptionStatus.ARCHIVED]:          [ExceptionStatus.DRAFT],
};

export class CreateExceptionDto {
  @ApiProperty({ example: 'Temporary exception for legacy authentication system' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional({ example: 'Legacy system requires password-based auth until migration completes Q4.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ description: 'Business justification for the exception request' })
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  justification: string;

  @ApiProperty({ enum: ExceptionType })
  @IsEnum(ExceptionType)
  exceptionType: ExceptionType;

  @ApiPropertyOptional({ description: 'Sub-category for grouping (e.g. "Authentication", "Network")' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ description: 'Compensating controls that mitigate the risk while the exception is active' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  compensatingControls?: string;

  @ApiPropertyOptional({ description: 'Residual risk description once compensating controls are applied' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  riskImpact?: string;

  @ApiPropertyOptional({ enum: ExceptionRiskLevel })
  @IsOptional()
  @IsEnum(ExceptionRiskLevel)
  riskLevel?: ExceptionRiskLevel;

  @ApiPropertyOptional({ enum: ExceptionPriority })
  @IsOptional()
  @IsEnum(ExceptionPriority)
  priority?: ExceptionPriority;

  @ApiProperty({ example: '2027-03-31', description: 'Exception expiry / valid-until date (ISO 8601)' })
  @IsDateString()
  expiresAt: string;

  @ApiPropertyOptional({ example: '2026-01-01', description: 'Exception valid-from date; defaults to now' })
  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @ApiPropertyOptional({ example: '2027-01-01', description: 'Scheduled renewal date' })
  @IsOptional()
  @IsDateString()
  renewalDate?: string;

  @ApiPropertyOptional({ description: 'Control this exception applies to' })
  @IsOptional()
  @IsUUID('4')
  controlId?: string;

  @ApiPropertyOptional({ description: 'Compliance requirement this exception applies to' })
  @IsOptional()
  @IsUUID('4')
  requirementId?: string;

  @ApiPropertyOptional({ description: 'Risk record linked to this exception' })
  @IsOptional()
  @IsUUID('4')
  riskId?: string;

  @ApiPropertyOptional({ description: 'Policy document linked to this exception' })
  @IsOptional()
  @IsUUID('4')
  policyId?: string;

  @ApiPropertyOptional({ description: 'Vendor linked to this exception' })
  @IsOptional()
  @IsUUID('4')
  vendorId?: string;

  @ApiPropertyOptional({ description: 'Asset (server, application, database, etc.) linked to this exception' })
  @IsOptional()
  @IsUUID('4')
  assetId?: string;

  @ApiPropertyOptional({ description: 'Reviewer responsible for evaluating this exception' })
  @IsOptional()
  @IsUUID('4')
  reviewerId?: string;

  @ApiPropertyOptional({ description: 'Business owner accountable for the risk' })
  @IsOptional()
  @IsUUID('4')
  businessOwnerId?: string;

  @ApiPropertyOptional({ example: 'Engineering' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  department?: string;

  @ApiPropertyOptional({ example: 'Platform' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  businessUnit?: string;

  @ApiPropertyOptional({ type: [String], example: ['legacy', 'authentication'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ description: 'Risk likelihood score 1-5' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  likelihood?: number;

  @ApiPropertyOptional({ description: 'Risk impact score 1-5' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  impact?: number;
}
