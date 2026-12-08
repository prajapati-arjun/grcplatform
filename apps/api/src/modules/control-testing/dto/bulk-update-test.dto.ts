import { IsArray, IsUUID, IsNotEmpty, ValidateNested, IsOptional, IsEnum, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { TestPlanStatus } from './create-test-plan.dto';
import { TestRunStatus } from './create-test-execution.dto';

export class BulkUpdateTestPlanDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @IsUUID('all', { each: true })
  ids!: string[];

  @ApiPropertyOptional({ enum: TestPlanStatus })
  @IsOptional()
  @IsEnum(TestPlanStatus)
  status?: TestPlanStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  testerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reviewerId?: string;
}

export class BulkUpdateTestExecutionDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @IsUUID('all', { each: true })
  ids!: string[];

  @ApiPropertyOptional({ enum: TestRunStatus })
  @IsOptional()
  @IsEnum(TestRunStatus)
  status?: TestRunStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  testerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reviewerId?: string;
}
