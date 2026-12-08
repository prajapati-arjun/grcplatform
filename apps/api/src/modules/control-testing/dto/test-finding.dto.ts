import {
  IsString, IsNotEmpty, IsOptional, IsUUID, IsEnum, IsDateString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PartialType } from '@nestjs/swagger';

export enum FindingSeverityDto {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
  INFORMATIONAL = 'INFORMATIONAL',
}

export enum FindingStatusDto {
  OPEN = 'OPEN',
  IN_REMEDIATION = 'IN_REMEDIATION',
  RESOLVED = 'RESOLVED',
  ACCEPTED = 'ACCEPTED',
  CLOSED = 'CLOSED',
}

export class CreateTestFindingDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: FindingSeverityDto })
  @IsEnum(FindingSeverityDto)
  severity!: FindingSeverityDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rootCause?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  recommendation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  ownerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

export class UpdateTestFindingDto extends PartialType(CreateTestFindingDto) {
  @ApiPropertyOptional({ enum: FindingStatusDto })
  @IsOptional()
  @IsEnum(FindingStatusDto)
  status?: FindingStatusDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  resolvedAt?: string;
}
