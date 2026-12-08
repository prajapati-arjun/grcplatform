import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

/**
 * Body of POST /v1/auth/verify-email. The token is the raw value
 * emailed to the user — the service hashes it (SHA-256) and looks
 * up the matching VerificationToken row.
 *
 * Tokens are 32 random bytes encoded as URL-safe base64 (43 chars,
 * no padding). We allow a generous range to absorb future changes.
 */
export class VerifyEmailDto {
  @ApiProperty({
    description: 'Single-use verification token from the signup email link.',
    minLength: 32,
    maxLength: 256,
  })
  @IsString()
  @Length(32, 256, { message: 'token has an unexpected length' })
  token!: string;
}
