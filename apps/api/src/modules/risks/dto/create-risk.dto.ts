import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsOptional,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsUUID,
  IsArray,
  IsDateString,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum RiskStatus {
  DRAFT = 'DRAFT',
  IDENTIFIED = 'IDENTIFIED',
  UNDER_ASSESSMENT = 'UNDER_ASSESSMENT',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  APPROVED = 'APPROVED',
  OPEN = 'OPEN',
  UNDER_TREATMENT = 'UNDER_TREATMENT',
  ACCEPTED = 'ACCEPTED',
  MITIGATED = 'MITIGATED',
  TRANSFERRED = 'TRANSFERRED',
  CLOSED = 'CLOSED',
  ARCHIVED = 'ARCHIVED',
}

export enum RiskCategory {
  STRATEGIC = 'STRATEGIC',
  OPERATIONAL = 'OPERATIONAL',
  FINANCIAL = 'FINANCIAL',
  COMPLIANCE = 'COMPLIANCE',
  TECHNOLOGY = 'TECHNOLOGY',
  CYBERSECURITY = 'CYBERSECURITY',
  REPUTATIONAL = 'REPUTATIONAL',
  LEGAL = 'LEGAL',
  THIRD_PARTY = 'THIRD_PARTY',
  IT = 'IT',
  PROJECT = 'PROJECT',
  ENVIRONMENTAL = 'ENVIRONMENTAL',
}

export enum TreatmentStrategy {
  MITIGATE = 'MITIGATE',
  ACCEPT = 'ACCEPT',
  TRANSFER = 'TRANSFER',
  AVOID = 'AVOID',
}

export enum RiskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

/** Allowed lifecycle transitions — enforced in RisksService. */
export const RISK_STATUS_TRANSITIONS: Record<RiskStatus, RiskStatus[]> = {
  [RiskStatus.DRAFT]: [RiskStatus.IDENTIFIED],
  [RiskStatus.IDENTIFIED]: [RiskStatus.UNDER_ASSESSMENT, RiskStatus.DRAFT],
  [RiskStatus.UNDER_ASSESSMENT]: [RiskStatus.PENDING_APPROVAL, RiskStatus.IDENTIFIED],
  [RiskStatus.PENDING_APPROVAL]: [RiskStatus.APPROVED, RiskStatus.UNDER_ASSESSMENT],
  [RiskStatus.APPROVED]: [RiskStatus.OPEN, RiskStatus.UNDER_TREATMENT],
  [RiskStatus.OPEN]: [RiskStatus.UNDER_TREATMENT, RiskStatus.ACCEPTED, RiskStatus.CLOSED, RiskStatus.ARCHIVED],
  [RiskStatus.UNDER_TREATMENT]: [RiskStatus.MITIGATED, RiskStatus.ACCEPTED, RiskStatus.OPEN],
  [RiskStatus.ACCEPTED]: [RiskStatus.OPEN, RiskStatus.CLOSED, RiskStatus.ARCHIVED],
  [RiskStatus.MITIGATED]: [RiskStatus.CLOSED, RiskStatus.OPEN, RiskStatus.ARCHIVED],
  [RiskStatus.TRANSFERRED]: [RiskStatus.CLOSED, RiskStatus.ARCHIVED],
  [RiskStatus.CLOSED]: [RiskStatus.ARCHIVED],
  [RiskStatus.ARCHIVED]: [RiskStatus.OPEN],
};

export class CreateRiskDto {
  @ApiProperty({ example: 'RSK-001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @ApiProperty({ example: 'Unauthorized data access via API' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional({ description: 'Detailed description of the risk' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Formal risk statement (cause → event → consequence)' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  riskStatement?: string;

  @ApiPropertyOptional({ description: 'Potential business impact if the risk materialises' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  businessImpact?: string;

  @ApiPropertyOptional({ enum: RiskCategory })
  @IsOptional()
  @IsEnum(RiskCategory)
  category?: RiskCategory;

  @ApiPropertyOptional({ description: 'Free-text subcategory within the main category' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  subcategory?: string;

  @ApiPropertyOptional({ description: 'Owning department' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  department?: string;

  @ApiPropertyOptional({ enum: RiskStatus, default: RiskStatus.OPEN })
  @IsOptional()
  @IsEnum(RiskStatus)
  status?: RiskStatus = RiskStatus.OPEN;

  @ApiPropertyOptional({ enum: RiskPriority, default: RiskPriority.MEDIUM })
  @IsOptional()
  @IsEnum(RiskPriority)
  priority?: RiskPriority;

  @ApiPropertyOptional({ type: [String], description: 'Classification tags', example: ['gdpr', 'pci'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(20)
  tags?: string[];

  @ApiProperty({
    example: 4,
    description: 'Inherent impact score (1 = negligible, 5 = catastrophic)',
    minimum: 1,
    maximum: 5,
  })
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  inherentImpact: number;

  @ApiProperty({
    example: 3,
    description: 'Inherent likelihood score (1 = rare, 5 = almost certain)',
    minimum: 1,
    maximum: 5,
  })
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  inherentLikelihood: number;

  @ApiPropertyOptional({ description: 'Residual impact after controls', minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  residualImpact?: number;

  @ApiPropertyOptional({ description: 'Residual likelihood after controls', minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  residualLikelihood?: number;

  @ApiPropertyOptional({ description: 'Desired target impact level', minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  targetImpact?: number;

  @ApiPropertyOptional({ description: 'Desired target likelihood level', minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  targetLikelihood?: number;

  @ApiPropertyOptional({ enum: TreatmentStrategy })
  @IsOptional()
  @IsEnum(TreatmentStrategy)
  treatmentStrategy?: TreatmentStrategy;

  @ApiPropertyOptional({ description: 'Risk owner user ID' })
  @IsOptional()
  @IsUUID('4')
  ownerId?: string;

  @ApiPropertyOptional({ description: 'Reviewer user ID' })
  @IsOptional()
  @IsUUID('4')
  reviewerId?: string;

  @ApiPropertyOptional({ description: 'Approver user ID' })
  @IsOptional()
  @IsUUID('4')
  approverId?: string;

  @ApiPropertyOptional({ description: 'Scheduled next review date (ISO 8601)', example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  reviewDate?: string;
}
