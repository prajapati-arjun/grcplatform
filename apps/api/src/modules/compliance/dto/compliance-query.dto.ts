import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID, IsDateString, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class ComplianceQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filter by framework ID', format: 'uuid' })
  @IsOptional()
  @IsUUID()
  frameworkId?: string;

  @ApiPropertyOptional({ description: 'Filter from date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional({ description: 'Filter to date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  dateTo?: string;
}

export class GapAnalysisQueryDto {
  @ApiPropertyOptional({ description: 'Filter by framework ID', format: 'uuid' })
  @IsOptional()
  @IsUUID()
  frameworkId?: string;
}

export class ComplianceTrendQueryDto {
  @ApiPropertyOptional({ description: 'Framework ID for trend data', format: 'uuid' })
  @IsOptional()
  @IsUUID()
  frameworkId?: string;

  @ApiPropertyOptional({ description: 'Number of months to look back', default: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  months?: number = 12;
}
