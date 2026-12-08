import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsUUID } from 'class-validator';

export class TokensDto {
  @ApiProperty({ description: 'JWT access token (short-lived)' })
  accessToken: string;

  @ApiProperty({ description: 'JWT refresh token (long-lived)' })
  refreshToken: string;

  @ApiProperty({ example: 900, description: 'Access token expiry in seconds' })
  expiresIn: number;

  @ApiProperty({ example: 'Bearer', description: 'Token type' })
  tokenType: string = 'Bearer';
}

export class AuthUserDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'user@company.com' })
  email: string;

  @ApiProperty({ example: 'John' })
  firstName: string;

  @ApiProperty({ example: 'Doe' })
  lastName: string;

  @ApiProperty({ example: 'COMPLIANCE_MANAGER' })
  role: string;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  tenantId: string;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  activeTenantId: string;

  @ApiProperty({ type: [String] })
  tenantIds: string[];

  @ApiPropertyOptional()
  avatarUrl?: string;

  @ApiPropertyOptional()
  preferences?: Record<string, unknown>;

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z' })
  lastLoginAt?: string;
}

export class AuthResponseDto {
  @ApiProperty({ type: TokensDto })
  tokens: TokensDto;

  @ApiProperty({ type: AuthUserDto })
  user: AuthUserDto;
}

export class RefreshTokenDto {
  @ApiProperty({ description: 'Valid refresh token' })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}

export class SwitchTenantDto {
  @ApiProperty({ description: 'Target tenant ID to switch to' })
  @IsUUID('4')
  tenantId: string;
}
