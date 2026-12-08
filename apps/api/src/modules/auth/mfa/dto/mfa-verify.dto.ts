import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class MfaCodeDto {
  /**
   * Either a 6-digit TOTP code (e.g. "123456") OR a recovery code in
   * the format XXXX-XXXX-XXXX (e.g. "A2B4-C8D1-E9F3"). The service
   * tries TOTP first then falls back to bcrypt-comparing recovery
   * codes — see MfaService.verifyForLogin.
   *
   * The min/max bounds are loose on purpose: dashes inside recovery
   * codes are stripped server-side before comparison.
   */
  @ApiProperty({
    example: '123456',
    description: '6-digit TOTP code or recovery code (XXXX-XXXX-XXXX)',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'code must contain only letters, digits, and dashes',
  })
  code!: string;
}

export class MfaSetupResponseDto {
  @ApiProperty({ example: 'JBSWY3DPEHPK3PXP', description: 'base32 secret (shown once for manual entry)' })
  secret!: string;

  @ApiProperty({ example: 'data:image/png;base64,iVBORw...', description: 'QR code as data URL' })
  qrCodeDataUrl!: string;

  @ApiProperty({
    example: 'otpauth://totp/Secureline%20GRC:user@example.com?secret=...&issuer=Secureline%20GRC',
    description: 'Raw otpauth URI for clients that prefer it over a QR scan',
  })
  otpauthUri!: string;

  @ApiProperty({
    type: [String],
    example: ['A2B4-C8D1-E9F3', 'X7Y2-Z3A4-B5C6'],
    description:
      '10 single-use recovery codes shown ONCE. Persisted only as bcrypt hashes; ' +
      'cannot be retrieved later. Tell the user to print or copy them now.',
  })
  recoveryCodes!: string[];
}

export class MfaStatusResponseDto {
  @ApiProperty({ example: true })
  enabled!: boolean;

  @ApiProperty({ example: '2026-04-27T18:00:00.000Z', nullable: true })
  enabledAt!: string | null;

  @ApiProperty({ example: 8, description: 'Number of unused recovery codes left' })
  recoveryCodesRemaining!: number;
}
