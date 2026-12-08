import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsString,
  Matches,
  MinLength,
  MaxLength,
  IsOptional,
} from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * Body of POST /v1/auth/signup. Self-serve tenant creation.
 *
 * Validation here is deliberately conservative — it should match
 * the rules enforced in the SignupService transaction (slug regex,
 * password strength, reserved-slug blocklist). The DTO is the first
 * line of defence; the service re-checks because (a) future callers
 * could bypass the pipe and (b) reserved-slug list is dynamic.
 */
export class SignupDto {
  @ApiProperty({ example: 'founder@acme.io' })
  @IsEmail({}, { message: 'Please provide a valid email address' })
  @Transform(({ value }: { value: string }) => value?.toLowerCase().trim())
  email!: string;

  @ApiProperty({
    example: 'P@ssw0rd!',
    description:
      'Min 10 chars. Must contain at least one letter and one number. Special characters are allowed and encouraged.',
  })
  @IsString()
  @MinLength(10, { message: 'Password must be at least 10 characters' })
  @MaxLength(200, { message: 'Password must not exceed 200 characters' })
  @Matches(/[A-Za-z]/, { message: 'Password must contain at least one letter' })
  @Matches(/[0-9]/, { message: 'Password must contain at least one digit' })
  password!: string;

  @ApiProperty({ example: 'Ada' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @Transform(({ value }: { value: string }) => value?.trim())
  firstName!: string;

  @ApiProperty({ example: 'Lovelace' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @Transform(({ value }: { value: string }) => value?.trim())
  lastName!: string;

  @ApiProperty({ example: 'Acme Corp' })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  @Transform(({ value }: { value: string }) => value?.trim())
  companyName!: string;

  @ApiProperty({
    example: 'acme-corp',
    description:
      'URL slug for the tenant. Lowercase letters, digits, and dashes; 3-40 chars; must not start or end with a dash.',
  })
  @IsString()
  @Matches(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, {
    message:
      'Slug must be 3-40 chars, lowercase letters/digits/dashes, and cannot start or end with a dash',
  })
  @Transform(({ value }: { value: string }) => value?.toLowerCase().trim())
  slug!: string;

  @ApiPropertyOptional({
    description:
      'Marketing source attribution (optional). Stored on tenant.settings.signupSource for funnel analytics.',
    example: 'producthunt',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  source?: string;
}
