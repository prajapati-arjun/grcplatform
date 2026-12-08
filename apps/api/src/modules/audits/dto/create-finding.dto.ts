import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export enum FindingSeverity {
  INFORMATIONAL = 'INFORMATIONAL',
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum FindingStatus {
  OPEN = 'OPEN',
  IN_REMEDIATION = 'IN_REMEDIATION',
  RESOLVED = 'RESOLVED',
  ACCEPTED = 'ACCEPTED',
  CLOSED = 'CLOSED',
  REOPENED = 'REOPENED',
}

export class CreateFindingDto {
  @ApiProperty({ example: 'Missing MFA on admin accounts' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: FindingSeverity })
  @IsEnum(FindingSeverity)
  severity: FindingSeverity;

  @ApiPropertyOptional({ enum: FindingStatus, default: FindingStatus.OPEN })
  @IsOptional()
  @IsEnum(FindingStatus)
  status?: FindingStatus = FindingStatus.OPEN;

  @ApiPropertyOptional({ description: 'Recommended remediation steps' })
  @IsOptional()
  @IsString()
  recommendation?: string;

  @ApiPropertyOptional({ description: 'Target remediation date' })
  @IsOptional()
  @IsDateString()
  targetRemediationDate?: string;

  @ApiPropertyOptional({ description: 'Control ID related to this finding' })
  @IsOptional()
  @IsUUID('4')
  controlId?: string;

  @ApiPropertyOptional({ description: 'Requirement ID related to this finding' })
  @IsOptional()
  @IsUUID('4')
  requirementId?: string;
}
