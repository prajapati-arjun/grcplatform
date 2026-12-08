import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { ExceptionType, ExceptionRiskLevel, ExceptionPriority } from './create-exception.dto';

export class ExceptionQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Comma-separated status values, e.g. APPROVED,ACTIVE' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ enum: ExceptionType })
  @IsOptional()
  @IsEnum(ExceptionType)
  exceptionType?: ExceptionType;

  @ApiPropertyOptional({ enum: ExceptionRiskLevel })
  @IsOptional()
  @IsEnum(ExceptionRiskLevel)
  riskLevel?: ExceptionRiskLevel;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  requestedById?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  controlId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ enum: ExceptionPriority })
  @IsOptional()
  @IsEnum(ExceptionPriority)
  priority?: ExceptionPriority;

  @ApiPropertyOptional({ description: 'Include soft-deleted exceptions', default: false })
  @IsOptional()
  includeDeleted?: boolean;
}
