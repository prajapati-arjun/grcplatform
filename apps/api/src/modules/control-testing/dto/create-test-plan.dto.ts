import {
  IsString, IsNotEmpty, IsOptional, IsUUID, IsEnum,
  IsInt, IsNumber, IsArray, IsDateString, Min, Max,
  ValidateNested, IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

// ── Plan Type ─────────────────────────────────────────────────
export enum PlanType {
  DESIGN_EFFECTIVENESS = 'DESIGN_EFFECTIVENESS',
  OPERATIONAL_EFFECTIVENESS = 'OPERATIONAL_EFFECTIVENESS',
  COMPLIANCE = 'COMPLIANCE',
  TECHNICAL = 'TECHNICAL',
  SECURITY = 'SECURITY',
  CONFIGURATION_REVIEW = 'CONFIGURATION_REVIEW',
  WALKTHROUGH = 'WALKTHROUGH',
  OBSERVATION = 'OBSERVATION',
  INSPECTION = 'INSPECTION',
  INQUIRY = 'INQUIRY',
  RE_PERFORMANCE = 'RE_PERFORMANCE',
  AUTOMATED_VALIDATION = 'AUTOMATED_VALIDATION',
  CONTINUOUS_MONITORING = 'CONTINUOUS_MONITORING',
}

// ── Test Frequency ────────────────────────────────────────────
export enum TestFrequency {
  ONE_TIME = 'ONE_TIME',
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  BIWEEKLY = 'BIWEEKLY',
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  SEMI_ANNUAL = 'SEMI_ANNUAL',
  ANNUAL = 'ANNUAL',
  CUSTOM = 'CUSTOM',
}

// ── Sampling Method ───────────────────────────────────────────
export enum SamplingMethod {
  RANDOM = 'RANDOM',
  STATISTICAL = 'STATISTICAL',
  JUDGMENT = 'JUDGMENT',
  RISK_BASED = 'RISK_BASED',
  FULL_POPULATION = 'FULL_POPULATION',
}

// ── Plan Status ───────────────────────────────────────────────
export enum TestPlanStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
}

// ── Status transitions ────────────────────────────────────────
export const TEST_PLAN_STATUS_TRANSITIONS: Record<TestPlanStatus, TestPlanStatus[]> = {
  [TestPlanStatus.DRAFT]: [TestPlanStatus.ACTIVE, TestPlanStatus.ARCHIVED],
  [TestPlanStatus.ACTIVE]: [TestPlanStatus.ARCHIVED, TestPlanStatus.DRAFT],
  [TestPlanStatus.ARCHIVED]: [],
};

// ── Procedure step DTO ────────────────────────────────────────
export class TestStepDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  order!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expectedResult?: string;
}

// ── Main DTO ──────────────────────────────────────────────────
export class CreateTestPlanDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty()
  @IsUUID()
  controlId!: string;

  @ApiProperty({ enum: PlanType })
  @IsEnum(PlanType)
  planType!: PlanType;

  @ApiProperty({ enum: TestFrequency })
  @IsEnum(TestFrequency)
  frequency!: TestFrequency;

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

  // Scheduling
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  plannedStart?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  plannedEnd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  nextScheduled?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  slaDays?: number;

  // Test procedure
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  objective?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preconditions?: string;

  @ApiPropertyOptional({ type: [TestStepDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TestStepDto)
  steps?: TestStepDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expectedResult?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  passCriteria?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  failCriteria?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  acceptanceThreshold?: number;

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
  samplingNotes?: string;

  // Cross-module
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

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ enum: TestPlanStatus })
  @IsOptional()
  @IsEnum(TestPlanStatus)
  status?: TestPlanStatus;
}
