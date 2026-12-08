import {
  IsString, IsNotEmpty, IsOptional, IsUUID, IsEnum,
  IsInt, IsNumber, IsDateString, Min, Max, IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PlanType, SamplingMethod, TestFrequency } from './create-test-plan.dto';

// ── Execution Status ──────────────────────────────────────────
export enum TestRunStatus {
  PLANNED = 'PLANNED',
  ASSIGNED = 'ASSIGNED',
  IN_PROGRESS = 'IN_PROGRESS',
  PENDING_REVIEW = 'PENDING_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CLOSED = 'CLOSED',
  CANCELLED = 'CANCELLED',
}

// ── Test Result ───────────────────────────────────────────────
export enum TestResult {
  PASS = 'PASS',
  FAIL = 'FAIL',
  PARTIALLY_EFFECTIVE = 'PARTIALLY_EFFECTIVE',
  INEFFECTIVE = 'INEFFECTIVE',
  NOT_APPLICABLE = 'NOT_APPLICABLE',
  DEFERRED = 'DEFERRED',
}

// ── Effectiveness ratings ─────────────────────────────────────
export enum DesignEffectiveness {
  EFFECTIVE = 'EFFECTIVE',
  PARTIALLY_EFFECTIVE = 'PARTIALLY_EFFECTIVE',
  INEFFECTIVE = 'INEFFECTIVE',
  NOT_ASSESSED = 'NOT_ASSESSED',
}

export enum OperationalEffectiveness {
  EFFECTIVE = 'EFFECTIVE',
  PARTIALLY_EFFECTIVE = 'PARTIALLY_EFFECTIVE',
  INEFFECTIVE = 'INEFFECTIVE',
  NOT_ASSESSED = 'NOT_ASSESSED',
}

export enum OverallScore {
  EXCELLENT = 'EXCELLENT',
  GOOD = 'GOOD',
  FAIR = 'FAIR',
  POOR = 'POOR',
  FAILED = 'FAILED',
  NOT_ASSESSED = 'NOT_ASSESSED',
}

// ── Status transitions ────────────────────────────────────────
export const EXECUTION_STATUS_TRANSITIONS: Record<TestRunStatus, TestRunStatus[]> = {
  [TestRunStatus.PLANNED]:        [TestRunStatus.ASSIGNED, TestRunStatus.IN_PROGRESS, TestRunStatus.CANCELLED],
  [TestRunStatus.ASSIGNED]:       [TestRunStatus.IN_PROGRESS, TestRunStatus.CANCELLED],
  [TestRunStatus.IN_PROGRESS]:    [TestRunStatus.PENDING_REVIEW, TestRunStatus.CANCELLED],
  [TestRunStatus.PENDING_REVIEW]: [TestRunStatus.APPROVED, TestRunStatus.REJECTED],
  [TestRunStatus.APPROVED]:       [TestRunStatus.CLOSED],
  [TestRunStatus.REJECTED]:       [TestRunStatus.IN_PROGRESS, TestRunStatus.CANCELLED],
  [TestRunStatus.CLOSED]:         [],
  [TestRunStatus.CANCELLED]:      [],
};

// ── DTO ───────────────────────────────────────────────────────
export class CreateTestExecutionDto {
  @ApiPropertyOptional({ description: 'Link to an existing test plan (optional)' })
  @IsOptional()
  @IsUUID()
  planId?: string;

  @ApiProperty()
  @IsUUID()
  controlId!: string;

  @ApiProperty({ enum: PlanType })
  @IsEnum(PlanType)
  planType!: PlanType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  testerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  reviewerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  approverId?: string;

  @ApiPropertyOptional({ enum: TestRunStatus })
  @IsOptional()
  @IsEnum(TestRunStatus)
  status?: TestRunStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  plannedStart?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  plannedEnd?: string;

  // Sampling
  @ApiPropertyOptional({ enum: SamplingMethod })
  @IsOptional()
  @IsEnum(SamplingMethod)
  samplingMethod?: SamplingMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  populationSize?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  sampleSize?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  samplingNotes?: string;

  // Cross-module references
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  businessUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  frameworkId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  vendorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  assetId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notesForReviewer?: string;
}
