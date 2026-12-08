import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsUUID,
  ArrayMinSize,
  IsOptional,
  IsEnum,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RiskStatus, RiskPriority } from './create-risk.dto';

export class BulkRiskPatchDto {
  @ApiPropertyOptional({ enum: RiskStatus })
  @IsOptional()
  @IsEnum(RiskStatus)
  status?: RiskStatus;

  @ApiPropertyOptional({ enum: RiskPriority })
  @IsOptional()
  @IsEnum(RiskPriority)
  priority?: RiskPriority;

  @ApiPropertyOptional({ description: 'New owner user ID' })
  @IsOptional()
  @IsUUID('4')
  ownerId?: string;

  @ApiPropertyOptional({ description: 'New reviewer user ID' })
  @IsOptional()
  @IsUUID('4')
  reviewerId?: string;
}

export class BulkUpdateRisksDto {
  @ApiProperty({ type: [String], description: 'Risk IDs to update' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  ids: string[];

  @ApiProperty({ description: 'Fields to apply to every selected risk' })
  @ValidateNested()
  @Type(() => BulkRiskPatchDto)
  patch: BulkRiskPatchDto;
}

export class BulkArchiveRisksDto {
  @ApiProperty({ type: [String], description: 'Risk IDs to archive' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  ids: string[];

  @ApiPropertyOptional({ description: 'Reason for archiving' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class UnlinkControlsDto {
  @ApiProperty({ type: [String], description: 'Control IDs to unlink from this risk' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  controlIds: string[];
}

export class DuplicateRiskDto {
  @ApiProperty({ example: 'RSK-002', description: 'Code for the new duplicated risk' })
  @IsString()
  @IsUUID()
  newCode?: string;

  @ApiPropertyOptional({ description: 'Override title for the copy' })
  @IsOptional()
  @IsString()
  title?: string;
}
