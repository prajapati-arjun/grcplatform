import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  MaxLength,
} from 'class-validator';

/**
 * `TestType` MUST match Prisma's `TestType` enum value-for-value —
 * mismatched values cause Prisma to reject the insert at runtime.
 * Prior versions of this DTO used `DESIGN_EFFECTIVENESS`, which was
 * not in the DB enum (`DESIGN, OPERATING_EFFECTIVENESS, WALKTHROUGH,
 * SUBSTANTIVE`), so any attempt to record a design-effectiveness test
 * crashed with "invalid enum value".
 */
export enum TestType {
  DESIGN = 'DESIGN',
  OPERATING_EFFECTIVENESS = 'OPERATING_EFFECTIVENESS',
  WALKTHROUGH = 'WALKTHROUGH',
  SUBSTANTIVE = 'SUBSTANTIVE',
}

/**
 * `TestResult` represents the free-form outcome string stored on
 * `ControlTest.result`. Kept as an application-level enum so the UI
 * can render badges predictably, but not a DB enum — the DB column is
 * a String that accepts any value, which keeps us flexible for
 * custom result codes defined per-tenant later.
 */
export enum TestResult {
  PASS = 'PASS',
  FAIL = 'FAIL',
  NOT_APPLICABLE = 'NOT_APPLICABLE',
  INCONCLUSIVE = 'INCONCLUSIVE',
}

/**
 * `ControlTestStatus` mirrors the DB enum of the same name. A test's
 * lifecycle state is separate from its pass/fail `result`: a test can
 * be `IN_PROGRESS` with no result yet, or `PASSED` with a result of
 * `PASS`, etc.
 */
export enum ControlTestStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  PASSED = 'PASSED',
  FAILED = 'FAILED',
  INCONCLUSIVE = 'INCONCLUSIVE',
  CANCELLED = 'CANCELLED',
}

export class CreateControlTestDto {
  @ApiProperty({ example: 'Q1 2026 Access Review Test' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional({
    description:
      'Step-by-step procedure the tester followed. Defaults to the ' +
      "control's procedure/objective when omitted so single-step tests " +
      "don't require boilerplate.",
  })
  @IsOptional()
  @IsString()
  procedure?: string;

  @ApiPropertyOptional({ enum: TestType, default: TestType.DESIGN })
  @IsOptional()
  @IsEnum(TestType)
  testType?: TestType;

  @ApiPropertyOptional({
    description: 'How often this test runs — free-form string (MONTHLY, QUARTERLY, ...)',
  })
  @IsOptional()
  @IsString()
  frequency?: string;

  @ApiPropertyOptional({ enum: ControlTestStatus, default: ControlTestStatus.PLANNED })
  @IsOptional()
  @IsEnum(ControlTestStatus)
  status?: ControlTestStatus;

  @ApiProperty({ enum: TestResult })
  @IsEnum(TestResult)
  result: TestResult;

  @ApiPropertyOptional({ description: 'Detailed test notes or findings' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ example: '2026-03-15' })
  @IsOptional()
  @IsDateString()
  testedAt?: string;

  @ApiPropertyOptional({
    description:
      'Next scheduled test date. Rolled up onto the parent ' +
      'Control.next_test_due_at so the dashboard calendar stays in sync.',
  })
  @IsOptional()
  @IsDateString()
  nextTestDate?: string;
}
