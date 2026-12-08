import {
  Controller,
  Post,
  Get,
  Body,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  AuthService,
  LoginResponseEnvelope,
  LoginEnvelope,
  SwitchTenantResponseEnvelope,
} from './auth.service';
import { LoginDto } from './dto/login.dto';
import { AuthResponseDto, RefreshTokenDto, SwitchTenantDto } from './dto/auth-response.dto';
import { IsNotEmpty, IsString, MaxLength, MinLength, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';

/**
 * Body of POST /auth/mfa/login. Step 2 of the 2-step MFA login flow:
 * the mfaToken was issued by /auth/login when the user has MFA
 * enabled, and the code is a 6-digit TOTP from the authenticator app
 * or a recovery code in the format XXXX-XXXX-XXXX.
 */
class MfaLoginDto {
  @ApiProperty({ description: 'Short-lived MFA challenge token from /auth/login' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  mfaToken!: string;

  @ApiProperty({
    description: '6-digit TOTP code or XXXX-XXXX-XXXX recovery code',
    example: '123456',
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

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate with email and password',
    description:
      'Returns a token pair on success. If the user has MFA enabled, ' +
      'returns { mfaRequired: true, mfaToken } instead — the client ' +
      'must POST /auth/mfa/login with the mfaToken + a TOTP/recovery ' +
      'code to receive the real tokens.',
  })
  @ApiOkResponse({ type: AuthResponseDto, description: 'Login successful (or MFA challenge issued)' })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  async login(@Body() dto: LoginDto): Promise<LoginEnvelope> {
    return this.authService.login(dto);
  }

  @Public()
  @Post('mfa/login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Complete 2-step MFA login (mfaToken + TOTP/recovery code)',
    description:
      'Step 2 of the MFA-protected login. Pass back the mfaToken from ' +
      "/auth/login's MFA-challenge response, plus a 6-digit TOTP code " +
      'from the authenticator app or one of the user\'s recovery codes ' +
      '(format XXXX-XXXX-XXXX). Recovery codes are single-use.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({ description: 'Bad mfaToken or wrong code' })
  async mfaLogin(@Body() dto: MfaLoginDto): Promise<LoginResponseEnvelope> {
    return this.authService.loginWithMfa(dto.mfaToken, dto.code);
  }

  @Get('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Get current authenticated user profile' })
  @ApiOkResponse({ description: 'User profile returned' })
  async getProfile(@CurrentUser() user: CurrentUserPayload): Promise<unknown> {
    return this.authService.getProfile(user.id);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange refresh token for new access token' })
  @ApiOkResponse({ type: AuthResponseDto })
  async refresh(@Body() dto: RefreshTokenDto): Promise<LoginResponseEnvelope> {
    return this.authService.refreshTokens(dto);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Invalidate refresh token and log out' })
  async logout(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: RefreshTokenDto,
  ): Promise<void> {
    await this.authService.logout(user.id, dto.refreshToken);
  }

  @Post('switch-tenant')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Switch active tenant context and receive new tokens' })
  @ApiOkResponse({ type: AuthResponseDto })
  async switchTenant(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: SwitchTenantDto,
  ): Promise<SwitchTenantResponseEnvelope> {
    return this.authService.switchTenant(user.id, dto);
  }
}
