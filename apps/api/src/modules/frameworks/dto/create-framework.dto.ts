import {
  IsString,
  IsOptional,
  IsArray,
  IsDateString,
  MaxLength,
  MinLength,
  IsEnum,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum FrameworkCategory {
  INFORMATION_SECURITY = 'INFORMATION_SECURITY',
  PRIVACY = 'PRIVACY',
  BUSINESS_CONTINUITY = 'BUSINESS_CONTINUITY',
  RISK_MANAGEMENT = 'RISK_MANAGEMENT',
  QUALITY = 'QUALITY',
  FINANCIAL = 'FINANCIAL',
  REGULATORY = 'REGULATORY',
  CYBERSECURITY = 'CYBERSECURITY',
  CUSTOM = 'CUSTOM',
}

export class CreateCustomFrameworkDto {
  @ApiProperty({ description: 'Framework name', maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ description: 'Short name / abbreviation', maxLength: 50 })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  shortName?: string;

  @ApiPropertyOptional({ description: 'Version string (e.g. 1.0, 2022)', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  version?: string;

  @ApiPropertyOptional({ description: 'Full description' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: FrameworkCategory, description: 'Framework category' })
  @IsOptional()
  @IsEnum(FrameworkCategory)
  category?: FrameworkCategory;

  @ApiPropertyOptional({ description: 'Publishing body (e.g. ISO, NIST, AICPA)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  publisher?: string;

  @ApiPropertyOptional({ description: 'Industry vertical this framework targets' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  industry?: string;

  @ApiPropertyOptional({ description: 'Jurisdiction (e.g. EU, US, India)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  jurisdiction?: string;

  @ApiPropertyOptional({ description: 'Country of applicability' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional({ description: 'Date the framework becomes effective (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @ApiPropertyOptional({ description: 'Date the framework expires (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @ApiPropertyOptional({ description: 'Scheduled review date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  reviewDate?: string;

  @ApiPropertyOptional({ description: 'Framework owner / contact' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  owner?: string;

  @ApiPropertyOptional({ description: 'Tags for categorisation', type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ description: 'Entity scope labels', default: ['Organization Wide'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  entities?: string[];
}
