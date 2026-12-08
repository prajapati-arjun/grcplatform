import { ApiProperty } from '@nestjs/swagger';
import { IsEmail } from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * Body of POST /v1/auth/resend-verification. The endpoint returns
 * a success-shape envelope regardless of whether the email exists, so
 * the caller never needs to differentiate — the only valid response
 * from the client's perspective is "we've tried to send it".
 */
export class ResendVerificationDto {
  @ApiProperty({
    example: 'founder@acme.io',
    description: 'Email of a PENDING user whose verification link to re-issue.',
  })
  @IsEmail({}, { message: 'Please provide a valid email address' })
  @Transform(({ value }: { value: string }) => value?.toLowerCase().trim())
  email!: string;
}
