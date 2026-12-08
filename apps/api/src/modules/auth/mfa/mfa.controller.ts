/**
 * MFA controller — TOTP enrollment + management.
 *
 * Login flow integration lives on the main AuthController:
 *   - POST /auth/login         → returns either tokens or { mfaRequired: true, mfaToken }
 *   - POST /auth/mfa/login     → trades mfaToken + code for tokens
 *
 * Endpoints here are the user-side enrollment + lifecycle:
 *   - POST   /auth/mfa/setup                  start enrollment (returns secret + QR + recovery)
 *   - POST   /auth/mfa/verify                 confirm first TOTP, activate
 *   - POST   /auth/mfa/disable                turn off (requires fresh TOTP)
 *   - POST   /auth/mfa/recovery-codes/regen   issue a new batch (requires fresh TOTP)
 *   - GET    /auth/mfa/status                 enabled / not, codes remaining
 *
 * All endpoints require the JWT — anonymous callers can't touch MFA
 * state. The /login & /mfa/login pair (in AuthController) are the
 * only MFA-related routes that accept anonymous (or partial-auth)
 * traffic.
 */

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { MfaService } from './mfa.service';
import {
  MfaCodeDto,
  MfaSetupResponseDto,
  MfaStatusResponseDto,
} from './dto/mfa-verify.dto';

@ApiTags('auth')
@ApiBearerAuth('access-token')
@Controller({ path: 'auth/mfa', version: '1' })
export class MfaController {
  constructor(private readonly mfa: MfaService) {}

  @Get('status')
  @ApiOperation({ summary: 'Get the caller user\'s MFA status' })
  @ApiOkResponse({ type: MfaStatusResponseDto })
  status(@CurrentUser() user: CurrentUserPayload): Promise<MfaStatusResponseDto> {
    return this.mfa.status(user.id);
  }

  @Post('setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Begin MFA enrollment',
    description:
      'Generates a fresh TOTP secret + 10 single-use recovery codes. ' +
      'Returns the secret + QR + plaintext recovery codes ONCE — the ' +
      'response cannot be re-fetched. The user is NOT yet protected ' +
      'by MFA; they must POST /verify with a code from their app to ' +
      'complete enrollment.',
  })
  @ApiOkResponse({ type: MfaSetupResponseDto })
  setup(@CurrentUser() user: CurrentUserPayload): Promise<MfaSetupResponseDto> {
    return this.mfa.setup(user.id);
  }

  @Post('verify')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Confirm first TOTP code and activate MFA',
    description:
      'After /setup, the user enters the first code their app shows. ' +
      'On success, mfa_enabled_at is set and subsequent logins demand ' +
      'a code. On failure (bad code), MFA stays inactive — call /verify ' +
      'again with the next 30-second window code.',
  })
  async verify(
    @CurrentUser() user: CurrentUserPayload,
    @Body() body: MfaCodeDto,
  ): Promise<void> {
    await this.mfa.verifyAndActivate(user.id, body.code);
  }

  @Post('disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Turn MFA off (requires a fresh TOTP code)',
    description:
      'Proves possession of the second factor before disabling — stops ' +
      'a session-stealer from turning MFA off on a compromised account.',
  })
  async disable(
    @CurrentUser() user: CurrentUserPayload,
    @Body() body: MfaCodeDto,
  ): Promise<void> {
    await this.mfa.disable(user.id, body.code);
  }

  @Post('recovery-codes/regen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Issue a fresh batch of recovery codes',
    description:
      'Old codes are invalidated. Returns 10 new plaintext codes ONCE.',
  })
  @ApiOkResponse({ schema: { properties: { recoveryCodes: { type: 'array', items: { type: 'string' } } } } })
  async regen(
    @CurrentUser() user: CurrentUserPayload,
    @Body() body: MfaCodeDto,
  ): Promise<{ recoveryCodes: string[] }> {
    return this.mfa.regenerateRecoveryCodes(user.id, body.code);
  }
}
