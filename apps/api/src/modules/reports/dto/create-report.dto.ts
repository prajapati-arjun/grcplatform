import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsDateString,
  IsArray,
  ValidateNested,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * These enums mirror the Prisma `report_type`, `report_format`, and
 * `report_status` enums verbatim. Keep in sync when schema changes.
 */
export enum ReportType {
  COMPLIANCE_POSTURE = 'COMPLIANCE_POSTURE',
  RISK_REGISTER = 'RISK_REGISTER',
  AUDIT_SUMMARY = 'AUDIT_SUMMARY',
  EVIDENCE_STATUS = 'EVIDENCE_STATUS',
  VENDOR_RISK = 'VENDOR_RISK',
  EXECUTIVE_DASHBOARD = 'EXECUTIVE_DASHBOARD',
}

export enum ReportFormat {
  PDF = 'PDF',
  XLSX = 'XLSX',
  CSV = 'CSV',
}

export enum ReportStatus {
  GENERATING = 'GENERATING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export class ReportParametersDto {
  @ApiPropertyOptional({ description: 'Start date for the report period' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date for the report period' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({
    description: 'Filter by specific framework IDs',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  frameworkIds?: string[];

  @ApiPropertyOptional({
    description: 'Filter by specific risk IDs',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  riskIds?: string[];

  @ApiPropertyOptional({
    description: 'Filter by specific audit IDs',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  auditIds?: string[];

  @ApiPropertyOptional({
    description: 'Filter by specific vendor IDs',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  vendorIds?: string[];

  @ApiPropertyOptional({ description: 'Include detailed breakdowns' })
  @IsOptional()
  @IsBoolean()
  includeDetails?: boolean;
}

export class CreateReportDto {
  @ApiProperty({
    description: 'Type of report to generate',
    enum: ReportType,
    example: ReportType.COMPLIANCE_POSTURE,
  })
  @IsEnum(ReportType)
  type: ReportType;

  @ApiProperty({
    description: 'Output format',
    enum: ReportFormat,
    example: ReportFormat.PDF,
  })
  @IsEnum(ReportFormat)
  format: ReportFormat;

  @ApiPropertyOptional({ description: 'Custom report title (name)' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({
    description: 'Report generation parameters',
    type: ReportParametersDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ReportParametersDto)
  parameters?: ReportParametersDto;
}
