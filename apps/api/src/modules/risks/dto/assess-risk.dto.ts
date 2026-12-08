import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, Min, Max, IsOptional, IsString, IsEnum } from 'class-validator';
import { Type } from 'class-transformer';
import { TreatmentStrategy } from './create-risk.dto';

export class AssessRiskDto {
  @ApiProperty({ example: 2, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  residualImpact: number;

  @ApiProperty({ example: 2, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  residualLikelihood: number;

  @ApiPropertyOptional({ enum: TreatmentStrategy })
  @IsOptional()
  @IsEnum(TreatmentStrategy)
  treatmentStrategy?: TreatmentStrategy;

  @ApiPropertyOptional({ description: 'Assessment notes / rationale' })
  @IsOptional()
  @IsString()
  notes?: string;
}
