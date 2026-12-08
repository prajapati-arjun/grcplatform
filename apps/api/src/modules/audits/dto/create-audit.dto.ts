import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsUUID,
  MaxLength,
  IsArray,
} from 'class-validator';

export enum AuditType {
  INTERNAL = 'INTERNAL',
  EXTERNAL = 'EXTERNAL',
  REGULATORY = 'REGULATORY',
  THIRD_PARTY = 'THIRD_PARTY',
  SELF_ASSESSMENT = 'SELF_ASSESSMENT',
}

export enum AuditStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  FIELDWORK = 'FIELDWORK',
  REVIEW = 'REVIEW',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export class CreateAuditDto {
  @ApiProperty({ example: 'Q1 2024 SOC 2 Audit' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: AuditType })
  @IsOptional()
  @IsEnum(AuditType)
  auditType?: AuditType;

  @ApiPropertyOptional({ enum: AuditStatus, default: AuditStatus.PLANNED })
  @IsOptional()
  @IsEnum(AuditStatus)
  status?: AuditStatus = AuditStatus.PLANNED;

  @ApiPropertyOptional({ example: '2024-01-01' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2024-03-31' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Lead auditor user ID' })
  @IsOptional()
  @IsUUID('4')
  leadAuditorId?: string;

  @ApiPropertyOptional({ description: 'Framework IDs covered by this audit' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  frameworkIds?: string[];
}
