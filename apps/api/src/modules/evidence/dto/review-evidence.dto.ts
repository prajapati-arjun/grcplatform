import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { EvidenceStatus } from './create-evidence.dto';

/**
 * Review decisions that a reviewer can submit. Mirrors the subset of
 * `ReviewStatus` that a human can transition to — PENDING / EXPIRED are
 * system-managed and excluded.
 */
export class ReviewEvidenceDto {
  @ApiProperty({ enum: [EvidenceStatus.APPROVED, EvidenceStatus.REJECTED] })
  @IsEnum([EvidenceStatus.APPROVED, EvidenceStatus.REJECTED] as const)
  decision: EvidenceStatus.APPROVED | EvidenceStatus.REJECTED;

  @ApiPropertyOptional({ description: 'Review notes / reason for rejection' })
  @IsOptional()
  @IsString()
  notes?: string;
}
