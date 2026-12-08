import {
  IsEnum, IsOptional, IsString, IsNumber, Min, Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  TestResult,
  DesignEffectiveness,
  OperationalEffectiveness,
  OverallScore,
} from './create-test-execution.dto';

export class SubmitTestExecutionDto {
  @ApiProperty({ enum: TestResult })
  @IsEnum(TestResult)
  result!: TestResult;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  observation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rootCause?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  recommendations?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  comments?: string;

  @ApiPropertyOptional({ enum: DesignEffectiveness })
  @IsOptional()
  @IsEnum(DesignEffectiveness)
  designEffectiveness?: DesignEffectiveness;

  @ApiPropertyOptional({ enum: OperationalEffectiveness })
  @IsOptional()
  @IsEnum(OperationalEffectiveness)
  operationalEffectiveness?: OperationalEffectiveness;

  @ApiPropertyOptional({ description: 'Override calculated effectiveness percentage 0-100' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  effectivenessPct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notesForReviewer?: string;
}
