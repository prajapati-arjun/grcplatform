import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty } from 'class-validator';
import { Public } from '../../../common/decorators/public.decorator';
import { DevAuthService, DevLoginResponse } from './dev-auth.service';

/**
 * Request body for POST /auth/dev/login.
 * No password — the endpoint is a dev-only identity bridge, not a
 * credential validator. See DevAuthModule header for context.
 */
export class DevLoginDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

@ApiTags('auth')
@Controller({ path: 'auth/dev', version: '1' })
export class DevAuthController {
  constructor(private readonly devAuthService: DevAuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dev-only passwordless login (non-production)',
    description:
      'Mints a JWT for an existing seeded user by email. Returns 404 if ' +
      'the user does not exist. Physically absent in production builds — ' +
      'DevAuthModule.register() emits an empty shell when NODE_ENV=production.',
  })
  @ApiResponse({ status: 200, description: 'Login successful' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({ status: 403, description: 'Endpoint disabled in production' })
  async login(@Body() dto: DevLoginDto): Promise<DevLoginResponse> {
    return this.devAuthService.loginByEmail(dto.email);
  }
}
