import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsNumber,
  IsObject,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';

export interface DimensionScore {
  score: number;
  weight: number;
  weightedScore: number;
  details?: string;
}

export interface ScorecardDimensions {
  security: DimensionScore;
  privacy: DimensionScore;
  compliance: DimensionScore;
  businessContinuity: DimensionScore;
}

export class CreateScorecardDto {
  @ApiPropertyOptional({ example: 85, description: 'Security dimension score (0-100)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  securityScore?: number;

  @ApiPropertyOptional({ example: 78, description: 'Privacy dimension score (0-100)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  privacyScore?: number;

  @ApiPropertyOptional({ example: 92, description: 'Compliance dimension score (0-100)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  complianceScore?: number;

  @ApiPropertyOptional({ example: 70, description: 'Business continuity dimension score (0-100)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  businessContinuityScore?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateScorecardDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  securityScore?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  privacyScore?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  complianceScore?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  businessContinuityScore?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
