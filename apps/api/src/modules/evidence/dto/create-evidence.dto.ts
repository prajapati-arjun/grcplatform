import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsUUID,
  MaxLength,
  IsNumber,
  Min,
  IsDateString,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Prisma-aligned review lifecycle for EvidenceItem. Maps 1:1 to the
 * `ReviewStatus` DB enum. `PENDING_UPLOAD` / `UPLOADED` / `UNDER_REVIEW` are
 * virtual statuses derived client-side — the DB only persists the four below.
 */
export enum EvidenceStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
}

/**
 * Classification buckets mirror the `Classification` DB enum.
 */
export enum EvidenceClassification {
  PUBLIC = 'PUBLIC',
  INTERNAL = 'INTERNAL',
  CONFIDENTIAL = 'CONFIDENTIAL',
  RESTRICTED = 'RESTRICTED',
}

/**
 * Source of the evidence artifact. Mirrors `SourceType` DB enum.
 */
export enum EvidenceSourceType {
  MANUAL_UPLOAD = 'MANUAL_UPLOAD',
  API_INTEGRATION = 'API_INTEGRATION',
  AUTOMATED_SCAN = 'AUTOMATED_SCAN',
  EMAIL = 'EMAIL',
  SFTP = 'SFTP',
}

export class RequestUploadUrlDto {
  @ApiProperty({ example: 'access-control-policy.pdf' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName: string;

  @ApiProperty({ example: 'application/pdf' })
  @IsString()
  @IsNotEmpty()
  contentType: string;

  @ApiPropertyOptional({ example: 1048576, description: 'File size in bytes' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Type(() => Number)
  fileSize?: number;

  @ApiPropertyOptional({ description: 'Control this evidence will be associated with' })
  @IsOptional()
  @IsUUID('4')
  controlId?: string;

  @ApiPropertyOptional({ description: 'Audit request this evidence fulfills' })
  @IsOptional()
  @IsUUID('4')
  auditRequestId?: string;
}

export class CompleteUploadDto {
  @ApiProperty({ description: 'S3 object key returned from upload URL request' })
  @IsString()
  @IsNotEmpty()
  s3Key: string;

  @ApiProperty({ example: 'Access Control Policy Q1 2024' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    example: 'application/pdf',
    description: 'MIME type of the uploaded file',
  })
  @IsString()
  @IsNotEmpty()
  contentType: string;

  @ApiProperty({ example: 1048576, description: 'File size in bytes' })
  @IsNumber()
  @Min(1)
  @Type(() => Number)
  fileSize: number;

  @ApiProperty({
    description:
      'REQUIRED. SHA-256 hex digest of the uploaded file (64 lowercase hex chars). ' +
      'Must be computed client-side before calling this endpoint — it is the ' +
      'chain-of-custody anchor for audit-grade evidence. MD5/ETag fallbacks ' +
      'are no longer accepted.',
    example: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-f0-9]{64}$/, {
    message: 'hashSha256 must be a 64-character lowercase hex SHA-256 digest.',
  })
  hashSha256!: string;

  @ApiPropertyOptional({ enum: EvidenceClassification })
  @IsOptional()
  @IsEnum(EvidenceClassification)
  classification?: EvidenceClassification;

  @ApiPropertyOptional({ example: '2024-03-31', description: 'Evidence expiry date' })
  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @ApiPropertyOptional({ description: 'Control ID to associate with' })
  @IsOptional()
  @IsUUID('4')
  controlId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  auditRequestId?: string;
}
