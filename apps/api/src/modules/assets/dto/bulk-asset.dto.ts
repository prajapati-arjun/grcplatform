import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsUUID,
  ArrayNotEmpty,
  ArrayMaxSize,
  IsOptional,
  IsString,
  IsEnum,
  IsBoolean,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { AssetStatus, AccountIdentityType, AssetEnvironment, AssetClassification } from './create-asset.dto';

export class BulkDeleteAssetsDto {
  @ApiProperty({ type: [String], description: 'Asset IDs to soft-delete' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  ids: string[];
}

export class BulkArchiveAssetsDto {
  @ApiProperty({ type: [String], description: 'Asset IDs to archive' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  ids: string[];

  @ApiPropertyOptional({ description: 'Reason for archiving' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class BulkUpdateAssetsDto {
  @ApiProperty({ type: [String], description: 'Asset IDs to update' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  ids: string[];

  @ApiPropertyOptional({ enum: AssetStatus })
  @IsOptional()
  @IsEnum(AssetStatus)
  assetStatus?: AssetStatus;

  @ApiPropertyOptional({ description: 'New owner user ID' })
  @IsOptional()
  @IsUUID('4')
  ownerId?: string;

  @ApiPropertyOptional({ enum: AccountIdentityType })
  @IsOptional()
  @IsEnum(AccountIdentityType)
  accountIdentityType?: AccountIdentityType;

  @ApiPropertyOptional({ enum: AssetEnvironment })
  @IsOptional()
  @IsEnum(AssetEnvironment)
  environment?: AssetEnvironment;

  @ApiPropertyOptional({ enum: AssetClassification })
  @IsOptional()
  @IsEnum(AssetClassification)
  classification?: AssetClassification;

  @ApiPropertyOptional({ description: 'New technical owner user ID' })
  @IsOptional()
  @IsUUID('4')
  technicalOwnerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  isCriticalData?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  isIgnored?: boolean;
}

export interface BulkOperationResult {
  succeeded: number;
  failed: number;
  errors: string[];
}
