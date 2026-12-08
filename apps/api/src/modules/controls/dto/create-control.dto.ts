import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsOptional,
  IsEnum,
  IsUUID,
  IsArray,
  IsDateString,
  IsNumber,
  Min,
  Max,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * ControlStatus — MUST match the Prisma `ControlStatus` enum exactly.
 * If you need new states add them to schema.prisma first, then regenerate.
 */
export enum ControlStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  UNDER_REVIEW = 'UNDER_REVIEW',
  RETIRED = 'RETIRED',
}

export enum AutomationLevel {
  MANUAL = 'MANUAL',
  SEMI_AUTOMATED = 'SEMI_AUTOMATED',
  FULLY_AUTOMATED = 'FULLY_AUTOMATED',
}

/** Type of control — maps to how the control acts on risk. */
export enum ControlCategory {
  PREVENTIVE = 'PREVENTIVE',
  DETECTIVE = 'DETECTIVE',
  CORRECTIVE = 'CORRECTIVE',
  DETERRENT = 'DETERRENT',
  COMPENSATING = 'COMPENSATING',
}

/** Nature distinguishes human-operated from system-driven controls. */
export enum ControlNature {
  MANUAL = 'MANUAL',
  AUTOMATED = 'AUTOMATED',
  HYBRID = 'HYBRID',
}

export enum ControlFrequency {
  CONTINUOUS = 'CONTINUOUS',
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  BIWEEKLY = 'BIWEEKLY',
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  SEMI_ANNUAL = 'SEMI_ANNUAL',
  ANNUAL = 'ANNUAL',
  AD_HOC = 'AD_HOC',
}

export enum ControlPriority {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

export enum ControlCriticality {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

export enum RiskRating {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
  NEGLIGIBLE = 'NEGLIGIBLE',
}

export class CreateControlDto {
  @ApiProperty({ example: 'AC-01', description: 'Unique control code within the tenant' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @ApiProperty({ example: 'Access Control Policy', description: 'Control title' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional({ example: 'Ensure all access is controlled by least privilege...' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'What this control is designed to achieve' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  controlObjective?: string;

  @ApiPropertyOptional({ enum: ControlCategory })
  @IsOptional()
  @IsEnum(ControlCategory)
  category?: ControlCategory;

  @ApiPropertyOptional({
    enum: ControlNature,
    description: 'Nature of the control: Manual, Automated, or Hybrid',
  })
  @IsOptional()
  @IsEnum(ControlNature)
  controlNature?: ControlNature;

  @ApiPropertyOptional({ enum: AutomationLevel, default: AutomationLevel.MANUAL })
  @IsOptional()
  @IsEnum(AutomationLevel)
  automationLevel?: AutomationLevel = AutomationLevel.MANUAL;

  @ApiPropertyOptional({ enum: ControlStatus, default: ControlStatus.DRAFT })
  @IsOptional()
  @IsEnum(ControlStatus)
  status?: ControlStatus = ControlStatus.DRAFT;

  @ApiPropertyOptional({ enum: ControlFrequency })
  @IsOptional()
  @IsEnum(ControlFrequency)
  frequency?: ControlFrequency;

  @ApiPropertyOptional({ description: 'User ID of the control owner' })
  @IsOptional()
  @IsUUID('4')
  ownerId?: string;

  @ApiPropertyOptional({ description: 'User ID of the control approver / reviewer' })
  @IsOptional()
  @IsUUID('4')
  approverId?: string;

  // ── Organisational metadata ────────────────────────────────

  @ApiPropertyOptional({ example: 'Engineering' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  department?: string;

  @ApiPropertyOptional({ example: 'Product' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  businessUnit?: string;

  @ApiPropertyOptional({ example: 'Identity & Access Management' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  process?: string;

  // ── Risk / priority metadata ───────────────────────────────

  @ApiPropertyOptional({ enum: ControlPriority })
  @IsOptional()
  @IsEnum(ControlPriority)
  priority?: ControlPriority;

  @ApiPropertyOptional({ enum: ControlCriticality })
  @IsOptional()
  @IsEnum(ControlCriticality)
  criticality?: ControlCriticality;

  @ApiPropertyOptional({ enum: RiskRating })
  @IsOptional()
  @IsEnum(RiskRating)
  riskRating?: RiskRating;

  // ── Lifecycle dates ────────────────────────────────────────

  @ApiPropertyOptional({ example: '2024-01-15', description: 'When the control was put into effect' })
  @IsOptional()
  @IsDateString()
  implementationDate?: string;

  @ApiPropertyOptional({ example: '2025-06-15' })
  @IsOptional()
  @IsDateString()
  lastReviewDate?: string;

  @ApiPropertyOptional({ example: '2026-06-15' })
  @IsOptional()
  @IsDateString()
  nextReviewDate?: string;

  @ApiPropertyOptional({ example: '2027-01-01', description: 'Date after which the control is no longer valid' })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  // ── Tags ──────────────────────────────────────────────────

  @ApiPropertyOptional({
    type: [String],
    example: ['access', 'iam', 'mfa'],
    description: 'Free-form labels for search and grouping',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  // ── Framework mappings ─────────────────────────────────────

  @ApiPropertyOptional({ description: 'IDs of framework requirements this control maps to' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  requirementIds?: string[];
}
