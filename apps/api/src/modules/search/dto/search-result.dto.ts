import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EntityType } from '../indices/index-mappings';

export class SearchResultItem {
  @ApiProperty({ description: 'Entity type', example: 'controls' })
  entityType: EntityType;

  @ApiProperty({ description: 'Entity ID (UUID)', example: 'a1b2c3d4-...' })
  entityId: string;

  @ApiProperty({ description: 'Display title / name', example: 'Password Policy Control' })
  title: string;

  @ApiPropertyOptional({ description: 'Short description excerpt' })
  description?: string;

  @ApiProperty({ description: 'Relevance score from OpenSearch', example: 12.5 })
  score: number;

  @ApiProperty({
    description: 'Front-end route path to navigate to this entity',
    example: '/controls/a1b2c3d4-...',
  })
  url: string;

  @ApiPropertyOptional({ description: 'Status of the entity', example: 'ACTIVE' })
  status?: string;

  @ApiPropertyOptional({
    description: 'Highlighted search matches (HTML fragments)',
    type: Object,
  })
  highlights?: Record<string, string[]>;
}

export class SearchResultMeta {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 42 })
  total: number;

  @ApiProperty({ example: 3 })
  totalPages: number;

  @ApiProperty({ example: true })
  hasNextPage: boolean;

  @ApiProperty({ example: false })
  hasPreviousPage: boolean;

  @ApiProperty({ description: 'Query time in milliseconds', example: 15 })
  took: number;
}

export class SearchResultDto {
  @ApiProperty({ type: [SearchResultItem] })
  data: SearchResultItem[];

  @ApiProperty({ type: SearchResultMeta })
  meta: SearchResultMeta;
}

export class SearchHealthDto {
  @ApiProperty({ example: true })
  available: boolean;

  @ApiProperty({ example: 'green', enum: ['green', 'yellow', 'red', 'unavailable'] })
  clusterStatus: string;

  @ApiPropertyOptional({ example: 'grc-local' })
  clusterName?: string;

  @ApiPropertyOptional({ example: 7 })
  indexCount?: number;
}
