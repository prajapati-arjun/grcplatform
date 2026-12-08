import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export type SamplingMethod = 'RANDOM' | 'JUDGMENTAL' | 'STRATIFIED';
export type SampleEntityType =
  | 'CONTROL'
  | 'EVIDENCE'
  | 'USER'
  | 'TRANSACTION'
  | 'CUSTOM';

export class GenerateSampleDto {
  @ApiProperty({ enum: ['CONTROL', 'EVIDENCE', 'USER', 'TRANSACTION', 'CUSTOM'] })
  @IsString()
  @IsIn(['CONTROL', 'EVIDENCE', 'USER', 'TRANSACTION', 'CUSTOM'])
  entityType!: SampleEntityType;

  @ApiPropertyOptional({ enum: ['RANDOM', 'JUDGMENTAL', 'STRATIFIED'], default: 'RANDOM' })
  @IsOptional()
  @IsString()
  @IsIn(['RANDOM', 'JUDGMENTAL', 'STRATIFIED'])
  method?: SamplingMethod = 'RANDOM';

  @ApiProperty({ example: 100, description: 'Total population size to draw from' })
  @IsInt()
  @Min(1)
  populationSize!: number;

  @ApiProperty({ example: 10, description: 'Number of items to draw (≤ populationSize)' })
  @IsInt()
  @Min(1)
  sampleSize!: number;

  @ApiPropertyOptional({
    description:
      'Deterministic seed for reproducibility. Same (population, seed) ⇒ same draw. Auto-generated if omitted.',
    example: 'a3f9c8e2',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  seed?: string;

  @ApiPropertyOptional({
    description:
      'For JUDGMENTAL method: explicit list of entity ids the auditor selected.',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  judgmentalIds?: string[];

  @ApiPropertyOptional({
    description: 'Optional audit-request id this sample is attached to',
    format: 'uuid',
  })
  @IsOptional()
  @IsString()
  requestId?: string;

  @ApiPropertyOptional({ description: 'Free-text notes (e.g. why this method)' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    description:
      'Filter applied when building the population from the entity table. Currently honours `limit`.',
    example: { limit: 5000 },
  })
  @IsOptional()
  @IsObject()
  populationFilter?: { limit?: number };
}
