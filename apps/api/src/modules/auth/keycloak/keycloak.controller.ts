import {
  Controller,
  Get,
  Post,
  Query,
  Res,
  Req,
  Body,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiQuery,
  ApiBearerAuth,
  ApiExcludeEndpoint,
} from '@nestjs/swagger';
import { Request, Response } from 'express';
import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import Redis from 'ioredis';
import { Public } from '../../../common/decorators/public.decorator';
import { CurrentUser, CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../database/prisma.service';
import { REDIS_CLIENT } from '../../redis/redis.module';
import { KeycloakService } from './keycloak.service';
import { KeycloakConfig } from './keycloak.config';
import { AuthService } from '../auth.service';

@ApiTags('auth/sso')
@Controller({ path: 'auth/sso', version: '1' })
export class KeycloakController {
  private readonly logger = new Logger(KeycloakController.name);
  private readonly config: KeycloakConfig;

  constructor(
    private readonly keycloakService: KeycloakService,
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    this.config = this.configService.get<KeycloakConfig>('keycloak')!;
  }

  /**
   * GET /auth/sso/login
   * Redirects the user to the Keycloak login page.
   * Generates a cryptographic state parameter for CSRF protection.
   */
  @Public()
  @Get('login')
  @ApiOperation({ summary: 'Redirect to Keycloak SSO login page' })
  @ApiQuery({ name: 'tenant_id', required: false, description: 'Tenant context for SSO' })
  @ApiQuery({ name: 'redirect_uri', required: false, description: 'Custom redirect URI after login' })
  async ssoLogin(
    @Res() res: Response,
    @Query('tenant_id') tenantId?: string,
    @Query('redirect_uri') customRedirectUri?: string,
  ): Promise<void> {
    this.ensureEnabled();

    // Generate a cryptographically secure state token for CSRF protection
    const stateData = {
      nonce: crypto.randomBytes(16).toString('hex'),
      tenantId: tenantId || '',
      timestamp: Date.now(),
    };

    const state = Buffer.from(JSON.stringify(stateData)).toString('base64url');

    // The callback URL that Keycloak will redirect to
    const callbackUri = this.getCallbackUri(customRedirectUri);

    const authorizationUrl = this.keycloakService.getAuthorizationUrl(callbackUri, state);

    // Set state in a short-lived, httpOnly cookie for CSRF verification
    res.cookie('sso_state', state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 5 * 60 * 1000, // 5 minutes
      path: '/',
    });

    res.redirect(authorizationUrl);
  }

  /**
   * GET /auth/sso/callback
   * Handles the OAuth2 callback from Keycloak.
   * Exchanges the authorization code for tokens, provisions the user, and
   * redirects to the frontend with local JWT tokens.
   */
  @Public()
  @Get('callback')
  @ApiExcludeEndpoint() // Hide from Swagger — browser-only flow
  async ssoCallback(
    @Req() req: Request,
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
    @Query('error_description') errorDescription?: string,
  ): Promise<void> {
    this.ensureEnabled();

    // Handle Keycloak error responses
    if (error) {
      this.logger.warn(`Keycloak returned error: ${error} — ${errorDescription}`);
      res.redirect(
        `${this.config.frontendUrl}/auth/error?error=${encodeURIComponent(error)}&message=${encodeURIComponent(errorDescription || 'SSO authentication failed')}`,
      );
      return;
    }

    if (!code || !state) {
      throw new BadRequestException('Missing authorization code or state parameter');
    }

    // Verify CSRF state parameter
    const cookieState = (req.cookies as Record<string, string>)?.sso_state;
    if (!cookieState || cookieState !== state) {
      this.logger.warn('SSO callback state mismatch — possible CSRF attack');
      throw new BadRequestException('Invalid state parameter — please retry login');
    }

    // Clear the state cookie
    res.clearCookie('sso_state', { path: '/' });

    // Decode state to get tenant context
    let stateData: { tenantId?: string; timestamp?: number };
    try {
      stateData = JSON.parse(Buffer.from(state, 'base64url').toString('utf8'));
    } catch {
      throw new BadRequestException('Malformed state parameter');
    }

    // Verify state hasn't expired (5 minute window)
    if (stateData.timestamp && Date.now() - stateData.timestamp > 5 * 60 * 1000) {
      throw new BadRequestException('SSO login session expired — please retry');
    }

    try {
      // Exchange authorization code for Keycloak tokens
      const callbackUri = this.getCallbackUri();
      const keycloakTokens = await this.keycloakService.exchangeCode(code, callbackUri);

      // Get user info from the access token
      const userInfo = await this.keycloakService.getUserInfo(keycloakTokens.access_token);

      // Determine tenant — from state, or fallback to default
      const tenantId = stateData.tenantId || await this.resolveDefaultTenantId();

      // JIT provisioning: create or update local user from Keycloak profile
      const { user } = await this.keycloakService.syncUserFromKeycloak(userInfo, tenantId);

      // Get all tenant memberships
      const memberships = await (this.prisma as any).tenantMember.findMany({
        where: { userId: user.id, isActive: true },
        select: { tenantId: true, role: true },
      });
      const tenantIds = memberships.map((m: { tenantId: string }) => m.tenantId);

      // Generate local JWT tokens so the frontend can use the existing auth flow
      const localTokens = await this.generateLocalTokens(user, tenantId, tenantIds);

      // Store the Keycloak refresh token in Redis for later SSO logout
      await this.storeKeycloakRefreshToken(user.id, keycloakTokens.refresh_token);

      // Redirect to frontend with tokens
      const frontendCallbackUrl = new URL('/auth/sso/callback', this.config.frontendUrl);
      frontendCallbackUrl.searchParams.set('access_token', localTokens.accessToken);
      frontendCallbackUrl.searchParams.set('refresh_token', localTokens.refreshToken);
      frontendCallbackUrl.searchParams.set('expires_in', localTokens.expiresIn.toString());

      res.redirect(frontendCallbackUrl.toString());
    } catch (err) {
      this.logger.error(`SSO callback processing failed: ${(err as Error).message}`, (err as Error).stack);
      res.redirect(
        `${this.config.frontendUrl}/auth/error?error=sso_failed&message=${encodeURIComponent('SSO authentication failed — please try again')}`,
      );
    }
  }

  /**
   * POST /auth/sso/logout
   * Log out from both the local session and Keycloak.
   */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Logout from Keycloak SSO and local session' })
  async ssoLogout(
    @CurrentUser() user: CurrentUserPayload,
    @Body() body: { refreshToken?: string },
  ): Promise<void> {
    this.ensureEnabled();

    // Revoke local refresh token
    if (body.refreshToken) {
      await this.authService.logout(user.id, body.refreshToken);
    }

    // End Keycloak session if we have a stored Keycloak refresh token
    const kcRefreshToken = await this.getKeycloakRefreshToken(user.id);
    if (kcRefreshToken) {
      await this.keycloakService.logout(kcRefreshToken);
      await this.clearKeycloakRefreshToken(user.id);
    }

    this.logger.log(`SSO user ${user.id} logged out`);
  }

  /**
   * GET /auth/sso/status
   * Check whether SSO is enabled and return configuration for the frontend.
   */
  @Public()
  @Get('status')
  @ApiOperation({ summary: 'Check if SSO is enabled and get configuration' })
  @ApiOkResponse({
    description: 'SSO status',
    schema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean' },
        provider: { type: 'string', example: 'keycloak' },
        loginUrl: { type: 'string', nullable: true },
      },
    },
  })
  async ssoStatus(
    @Query('tenant_id') tenantId?: string,
  ): Promise<{ enabled: boolean; provider: string; loginUrl: string | null }> {
    const enabled = this.keycloakService.isEnabled;

    return {
      enabled,
      provider: enabled ? 'keycloak' : 'none',
      loginUrl: enabled
        ? `/api/v1/auth/sso/login${tenantId ? `?tenant_id=${tenantId}` : ''}`
        : null,
    };
  }

  // ---------------------------------------------------------------------------
  // Private Helpers
  // ---------------------------------------------------------------------------

  private ensureEnabled(): void {
    if (!this.keycloakService.isEnabled) {
      throw new ServiceUnavailableException('SSO is not enabled for this installation');
    }
  }

  private getCallbackUri(customUri?: string): string {
    if (customUri) return customUri;
    const apiBaseUrl = this.configService.get<string>('app.apiBaseUrl', 'http://localhost:3001');
    return `${apiBaseUrl}/api/v1/auth/sso/callback`;
  }

  private async resolveDefaultTenantId(): Promise<string> {
    const tenant = await (this.prisma as any).tenant.findFirst({
      where: { isActive: true },
      select: { id: true },
    });
    return tenant?.id || '';
  }

  private async generateLocalTokens(
    user: any,
    activeTenantId: string,
    tenantIds: string[],
  ): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
    const accessPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
      activeTenantId,
      tenantIds,
      firstName: user.firstName,
      lastName: user.lastName,
      type: 'access' as const,
    };

    const refreshPayload = {
      sub: user.id,
      email: user.email,
      tenantId: activeTenantId,
      type: 'refresh' as const,
    };

    const expiresIn = this.configService.get<string>('jwt.expiresIn', '15m');
    const refreshExpiresIn = this.configService.get<string>('jwt.refreshExpiresIn', '7d');

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.configService.getOrThrow<string>('jwt.secret'),
        expiresIn,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.configService.getOrThrow<string>('jwt.refreshSecret'),
        expiresIn: refreshExpiresIn,
      }),
    ]);

    return {
      accessToken,
      refreshToken,
      expiresIn: this.parseDurationToSeconds(expiresIn),
    };
  }

  private parseDurationToSeconds(duration: string): number {
    const match = duration.match(/^(\d+)(s|m|h|d)$/);
    if (!match) return 900;
    const value = parseInt(match[1], 10);
    const unit = match[2];
    const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    return value * (multipliers[unit] ?? 1);
  }

  private async storeKeycloakRefreshToken(userId: string, refreshToken: string): Promise<void> {
    try {
      await this.redis.setex(`keycloak:refresh:${userId}`, 86400, refreshToken);
    } catch {
      this.logger.debug('Failed to store Keycloak refresh token in Redis');
    }
  }

  private async getKeycloakRefreshToken(userId: string): Promise<string | null> {
    try {
      return await this.redis.get(`keycloak:refresh:${userId}`);
    } catch {
      return null;
    }
  }

  private async clearKeycloakRefreshToken(userId: string): Promise<void> {
    try {
      await this.redis.del(`keycloak:refresh:${userId}`);
    } catch {
      // Non-critical
    }
  }
}
