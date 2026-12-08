import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import {
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiTags,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Public } from '../../../common/decorators/public.decorator';
import { SignupService } from './signup.service';
import { SignupDto } from './dto/signup.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ResendVerificationDto } from './dto/resend-verification.dto';
import {
  SlugAvailabilityQueryDto,
  SlugAvailabilityResponse,
} from './dto/slug-availability.dto';
import { LoginResponseEnvelope } from '../auth.service';

/**
 * Public-facing signup + email-verify + slug-check endpoints.
 *
 * All three are `@Public()` — they MUST run without an Authorization
 * header, since the user is mid-onboarding and has no token yet.
 *
 * Rate-limiting for these endpoints is applied at the express-rate-limit
 * middleware in main.ts (per-IP, 500 req/h is the platform default).
 * The signup endpoint additionally relies on hCaptcha + the unique-email
 * constraint to keep abuse low.
 */
@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class SignupController {
  constructor(private readonly signupService: SignupService) {}

  @Public()
  @Post('signup')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Create a tenant + initial admin user (self-serve)',
    description:
      'Creates a Tenant in TRIAL status, a User in PENDING status, ' +
      'and a single-use email-verification token. The verification ' +
      'link is emailed asynchronously after the DB commit. Returns ' +
      '202 with { status, email } even when the email is already ' +
      'registered, to avoid email enumeration.',
  })
  @ApiOkResponse({ description: 'Verification email queued' })
  @ApiBadRequestResponse({ description: 'Validation failed or captcha rejected' })
  @ApiConflictResponse({ description: 'Slug is reserved or already in use' })
  @ApiTooManyRequestsResponse({ description: 'Rate-limited' })
  async signup(
    @Body() dto: SignupDto,
    @Req() req: Request,
  ): Promise<{ status: 'verification_email_sent'; email: string }> {
    // express-rate-limit sets req.ip honestly when `trust proxy` is on;
    // we forward it to hCaptcha so a single token can't be replayed.
    return this.signupService.signup(dto, req.ip);
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consume an email-verification token and auto-login',
    description:
      'On success, the user is flipped to ACTIVE and a normal ' +
      'access + refresh pair is returned — same envelope shape as ' +
      'POST /auth/login. The verification token is marked consumed ' +
      'and cannot be reused.',
  })
  @ApiCreatedResponse({ description: 'Account verified; auth tokens returned' })
  @ApiBadRequestResponse({ description: 'Token expired or malformed' })
  verifyEmail(@Body() dto: VerifyEmailDto): Promise<LoginResponseEnvelope> {
    return this.signupService.verifyEmail(dto);
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Re-issue an email-verification link for a PENDING user',
    description:
      'Always returns 202 with a success-shape envelope, even when ' +
      'the email is unknown or the account is already ACTIVE — this ' +
      'prevents email enumeration. Rate-limited at the middleware ' +
      'layer; existing unconsumed tokens for the user are invalidated.',
  })
  @ApiOkResponse({ description: 'Verification email queued (or silently skipped)' })
  async resendVerification(
    @Body() dto: ResendVerificationDto,
  ): Promise<{ status: 'verification_email_sent'; email: string }> {
    return this.signupService.resendVerification(dto.email);
  }

  @Public()
  @Get('slug-available')
  @ApiOperation({
    summary: 'Live check used by the signup form as the user types',
    description:
      'Returns { available: true } when the slug is well-formed, not ' +
      'reserved, and not yet taken. Otherwise returns { available: false, ' +
      'reason, message } where reason is one of: bad_format | reserved | ' +
      'taken. Cheap — DB lookup is one indexed query.',
  })
  @ApiOkResponse({ description: 'Availability verdict' })
  checkSlug(
    @Query() query: SlugAvailabilityQueryDto,
  ): Promise<SlugAvailabilityResponse> {
    return this.signupService.checkSlugAvailability(query.slug);
  }
}
