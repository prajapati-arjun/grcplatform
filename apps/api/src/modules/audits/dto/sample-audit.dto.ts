/**
 * CreateSampleDto — payload for POST /v1/audits/:id/samples.
 *
 * Why two enums instead of one?
 * ─────────────────────────────
 *   - `method` describes HOW to draw (random / judgmental / stratified)
 *   - `populationType` describes WHAT to draw from (controls / evidence
 *     / users / findings)
 *
 * Splitting them keeps the semantics orthogonal: a stratified draw of
 * findings is a different beast from a stratified draw of evidence
 * even though both use the same algorithm.
 *
 * Why optional `seed`?
 * ────────────────────
 * If omitted, the service computes a deterministic seed from the
 * audit id (SHA-256 of `audit_id`, first 8 hex chars). Same audit +
 * same population => reproducible draw without the caller having to
 * remember the seed. Caller can override for re-runs against an old
 * snapshot.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export enum SamplingMethod {
  RANDOM = 'random', // deterministic (seeded)
  JUDGMENTAL = 'judgmental',
  STRATIFIED = 'stratified',
}

export enum SamplingPopulationType {
  CONTROLS = 'controls',
  EVIDENCE = 'evidence',
  USERS = 'users',
  FINDINGS = 'findings',
}

export interface SamplingStrata {
  /** Field on the population row used to bucket items. */
  field: string;
  /** Per-bucket sample size, e.g. `{ HIGH: 5, MEDIUM: 3 }`. */
  sizes: Record<string, number>;
}

export class CreateSampleDto {
  @ApiProperty({ enum: SamplingMethod })
  @IsEnum(SamplingMethod)
  method!: SamplingMethod;

  @ApiProperty({ enum: SamplingPopulationType })
  @IsEnum(SamplingPopulationType)
  populationType!: SamplingPopulationType;

  @ApiProperty({ example: 10, description: 'Number of items to draw' })
  @IsInt()
  @Min(1)
  @Max(10000)
  sampleSize!: number;

  @ApiPropertyOptional({
    description:
      'Deterministic seed for reproducibility. Default = SHA-256(audit_id).',
    example: 'a3f9c8e2',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  seed?: string;

  @ApiPropertyOptional({
    description: 'For STRATIFIED: bucket field + per-bucket sizes.',
    example: { field: 'severity', sizes: { HIGH: 5, MEDIUM: 3 } },
  })
  @IsOptional()
  @IsObject()
  strata?: SamplingStrata;

  @ApiPropertyOptional({
    description: 'Free-text notes (e.g. why this method).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
