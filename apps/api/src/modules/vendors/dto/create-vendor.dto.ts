import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsEmail,
  IsUrl,
  MaxLength,
  IsUUID,
} from 'class-validator';
import { Transform } from 'class-transformer';

export enum VendorTier {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

export enum VendorStatus {
  ACTIVE = 'ACTIVE',
  UNDER_REVIEW = 'UNDER_REVIEW',
  SUSPENDED = 'SUSPENDED',
  OFFBOARDED = 'OFFBOARDED',
}

export class CreateVendorDto {
  @ApiProperty({ example: 'Acme Cloud Services' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'contact@acmecloudservices.com' })
  @IsOptional()
  @IsEmail()
  @Transform(({ value }: { value: string }) => value?.toLowerCase().trim())
  contactEmail?: string;

  @ApiPropertyOptional({ example: 'https://acmecloudservices.com' })
  @IsOptional()
  @IsUrl()
  website?: string;

  @ApiPropertyOptional({ enum: VendorTier, description: 'Risk tier based on data access / criticality' })
  @IsOptional()
  @IsEnum(VendorTier)
  tier?: VendorTier;

  @ApiPropertyOptional({ enum: VendorStatus, default: VendorStatus.ACTIVE })
  @IsOptional()
  @IsEnum(VendorStatus)
  status?: VendorStatus = VendorStatus.ACTIVE;

  @ApiPropertyOptional({ description: 'Primary contact / owner user ID' })
  @IsOptional()
  @IsUUID('4')
  ownerId?: string;

  @ApiPropertyOptional({ example: 'Cloud infrastructure provider' })
  @IsOptional()
  @IsString()
  serviceDescription?: string;
}
