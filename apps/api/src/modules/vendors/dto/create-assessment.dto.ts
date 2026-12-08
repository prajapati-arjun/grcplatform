import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsInt,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum AssessmentStatus {
  SCHEDULED = 'SCHEDULED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum AssessmentType {
  QUESTIONNAIRE = 'QUESTIONNAIRE',
  ON_SITE = 'ON_SITE',
  DOCUMENTATION_REVIEW = 'DOCUMENTATION_REVIEW',
  PENETRATION_TEST = 'PENETRATION_TEST',
  SOC_REPORT_REVIEW = 'SOC_REPORT_REVIEW',
}

export class CreateVendorAssessmentDto {
  @ApiProperty({ example: 'Annual Security Assessment 2024' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional({ enum: AssessmentType })
  @IsOptional()
  @IsEnum(AssessmentType)
  assessmentType?: AssessmentType;

  @ApiPropertyOptional({ enum: AssessmentStatus, default: AssessmentStatus.SCHEDULED })
  @IsOptional()
  @IsEnum(AssessmentStatus)
  status?: AssessmentStatus = AssessmentStatus.SCHEDULED;

  @ApiPropertyOptional({ example: '2024-01-15' })
  @IsOptional()
  @IsDateString()
  scheduledDate?: string;

  @ApiPropertyOptional({ example: '2024-01-20' })
  @IsOptional()
  @IsDateString()
  completedDate?: string;

  @ApiPropertyOptional({
    example: 85,
    description: 'Overall score (0-100)',
    minimum: 0,
    maximum: 100,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  score?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  findings?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
