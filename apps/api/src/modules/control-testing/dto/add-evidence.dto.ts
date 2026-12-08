import { IsString, IsNotEmpty, IsOptional, IsEnum, IsInt, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum EvidenceType {
  DOCUMENT = 'DOCUMENT',
  SCREENSHOT = 'SCREENSHOT',
  SYSTEM_LOG = 'SYSTEM_LOG',
  REPORT = 'REPORT',
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
  API_RESPONSE = 'API_RESPONSE',
  OTHER = 'OTHER',
}

export class AddTestEvidenceDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @ApiProperty({ description: 'MIME type, e.g. application/pdf' })
  @IsString()
  @IsNotEmpty()
  fileType!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  fileSizeBytes!: number;

  @ApiProperty({ description: 'Object-store / S3 key' })
  @IsString()
  @IsNotEmpty()
  storageKey!: string;

  @ApiProperty({ enum: EvidenceType })
  @IsEnum(EvidenceType)
  evidenceType!: EvidenceType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
