import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import {
  IsString,
  IsOptional,
  IsArray,
  IsEnum,
  IsInt,
  Min,
  Max,
  MinLength,
  IsDateString,
  IsIn,
} from 'class-validator';
import { EntityType, ALL_ENTITY_TYPES } from '../indices/index-mappings';

export enum SearchSortBy {
  RELEVANCE = 'relevance',
  DATE = 'date',
  NAME = 'name',
}

export class SearchQueryDto {
  @ApiProperty({
    description: 'Search query string',
    example: 'password policy',
    minLength: 1,
  })
  @IsString()
  @MinLength(1)
  q: string;

  @ApiPropertyOptional({
    description: 'Entity types to search (omit for all)',
    enum: ALL_ENTITY_TYPES,
    isArray: true,
    example: ['controls', 'risks'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @IsEnum(
    {
      controls: 'controls',
      risks: 'risks',
      findings: 'findings',
      evidence: 'evidence',
      audits: 'audits',
      vendors: 'vendors',
      frameworks: 'frameworks',
    },
    { each: true },
  )
  @Transform(({ value }) => (Array.isArray(value) ? value : value ? [value] : undefined))
  type?: EntityType[];

  @ApiPropertyOptional({
    description: 'Filter by severity levels',
    isArray: true,
    example: ['HIGH', 'CRITICAL'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : value ? [value] : undefined))
  severity?: string[];

  @ApiPropertyOptional({
    description: 'Filter by statuses',
    isArray: true,
    example: ['ACTIVE', 'OPEN'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : value ? [value] : undefined))
  status?: string[];

  @ApiPropertyOptional({
    description: 'Filter results from this date (ISO 8601)',
    example: '2025-01-01',
  })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional({
    description: 'Filter results to this date (ISO 8601)',
    example: '2026-12-31',
  })
  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @ApiPropertyOptional({
    description: 'Page number (1-based)',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Results per page',
    default: 20,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    description: 'Sort results by',
    enum: SearchSortBy,
    default: SearchSortBy.RELEVANCE,
  })
  @IsOptional()
  @IsIn([SearchSortBy.RELEVANCE, SearchSortBy.DATE, SearchSortBy.NAME])
  sort?: SearchSortBy = SearchSortBy.RELEVANCE;
}
