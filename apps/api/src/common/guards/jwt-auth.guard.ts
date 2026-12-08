import {
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { Observable } from 'rxjs';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/**
 * JWT Authentication Guard that supports BOTH local JWT and Keycloak SSO tokens.
 *
 * Strategy:
 * 1. Routes marked @Public() bypass authentication entirely.
 * 2. Determines which Passport strategies to try based on whether Keycloak is enabled.
 * 3. Tries the local 'jwt' strategy first (HS256, fast).
 * 4. If Keycloak is enabled and local verification fails, falls back to
 *    the 'keycloak' strategy which validates against Keycloak's JWKS (RS256).
 * 5. Returns the most descriptive error if all strategies fail.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger(JwtAuthGuard.name);
  private readonly keycloakEnabled: boolean;

  constructor(private readonly reflector: Reflector) {
    super();
    this.keycloakEnabled = process.env.KEYCLOAK_ENABLED === 'true';
  }

  /**
   * Override getAuthenticateOptions to dynamically choose strategies.
   * When Keycloak is enabled, try both 'jwt' and 'keycloak' strategies.
   */
  getAuthenticateOptions(): { strategies: string[] } | undefined {
    if (this.keycloakEnabled) {
      return { strategies: ['jwt', 'keycloak'] };
    }
    return undefined; // Default to the strategy specified in AuthGuard('jwt')
  }

  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
    // Allow routes marked with @Public() to bypass JWT authentication
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    // When Keycloak is enabled, use multi-strategy guard
    if (this.keycloakEnabled) {
      return this.activateWithMultiStrategy(context);
    }

    return super.canActivate(context);
  }

  /**
   * Try local JWT first, then fall back to Keycloak strategy.
   */
  private async activateWithMultiStrategy(context: ExecutionContext): Promise<boolean> {
    // Try local JWT strategy first (fast path)
    try {
      const result = await super.canActivate(context);
      if (result) return true;
    } catch {
      // Local JWT failed — try Keycloak next
    }

    // Fall back to Keycloak strategy
    try {
      const keycloakGuard = new (AuthGuard('keycloak') as any)();
      const result = await keycloakGuard.canActivate(context);
      if (result) {
        // Extract user from request set by the Keycloak strategy
        return true;
      }
    } catch (error) {
      this.logger.debug(`Both JWT and Keycloak authentication failed`);
    }

    throw new UnauthorizedException('Invalid or missing access token');
  }

  handleRequest<TUser = any>(err: Error, user: TUser, info: any): TUser {
    if (err || !user) {
      const message =
        info?.name === 'TokenExpiredError'
          ? 'Access token has expired'
          : info?.message ?? 'Invalid or missing access token';

      throw err ?? new UnauthorizedException(message);
    }
    return user;
  }
}
