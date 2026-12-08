import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * Query DTO for GET /v1/auth/slug-available?slug=…
 *
 * Validation is intentionally loose at the DTO layer: we want the
 * service to be able to return a structured "why not" — `reserved`,
 * `taken`, `bad_format` — rather than reject malformed slugs at the
 * pipe and force the client to handle a generic 400.
 *
 * The service uses the same regex as SignupDto.slug for the final
 * verdict.
 */
export class SlugAvailabilityQueryDto {
  @ApiProperty({
    example: 'acme-corp',
    description:
      'Candidate tenant slug. Service returns { available, reason } so the UI can show a specific message.',
  })
  @IsString()
  @Matches(/^[A-Za-z0-9-]{1,60}$/, {
    message: 'slug contains illegal characters or is too long',
  })
  @Transform(({ value }: { value: string }) => value?.toLowerCase().trim())
  slug!: string;
}

export interface SlugAvailabilityResponse {
  available: boolean;
  /** Machine-readable reason when `available=false`. */
  reason?: 'reserved' | 'taken' | 'bad_format';
  /** Human-readable message for the UI to show inline. */
  message?: string;
}
