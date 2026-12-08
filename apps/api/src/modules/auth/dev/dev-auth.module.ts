/**
 * DevAuthModule — scoped, production-disabled dev login bridge.
 *
 * Why this exists
 * ───────────────
 * `AuthService.login()` is parked at 501 until Keycloak federation
 * lands (see `auth.service.ts` header). That block is deliberate —
 * Secureline does not own passwords. But while we wire the web app
 * to the real API in local dev, we still need an end-to-end login
 * flow that mints a real JWT against a seeded user row.
 *
 * DevAuthModule carves out exactly that surface:
 *
 *   POST /api/v1/auth/dev/login   { "email": "admin@acme.test" }
 *     → 200 AuthResponseDto { tokens, user }
 *
 * It does NOT accept a password, does NOT check credentials, and
 * does NOT work in production — the `register()` factory returns an
 * empty-shell module whenever `NODE_ENV === 'production'`, so the
 * controller and service are physically absent from prod routing.
 * An additional runtime guard inside the service is defense-in-depth
 * in case someone misconfigures an env variable.
 *
 * When Keycloak lands (B4), this whole module disappears — the web
 * app moves to `POST /auth/sso/callback` and dev login retires.
 */
import { Module, DynamicModule, Logger } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { PrismaModule } from '../../../database/prisma.module';
import { DevAuthController } from './dev-auth.controller';
import { DevAuthService } from './dev-auth.service';

/**
 * Single source of truth for "is /auth/dev/login disallowed in this env?"
 *
 * Default production posture stays hostile — NODE_ENV=production with no
 * override keeps the endpoint physically absent. The escape hatch is
 * `ALLOW_DEV_AUTH_IN_PROD=true`, intended for staging / demo-prod
 * deployments that run production builds but still need the seeded
 * passwordless bridge until Keycloak (B4) lands. Setting this flag on a
 * real production environment is a deliberate operator choice and will
 * emit a loud warning on every boot so it is never forgotten about.
 */
export function isDevAuthGated(): boolean {
  const inProd = process.env.NODE_ENV === 'production';
  const override = process.env.ALLOW_DEV_AUTH_IN_PROD === 'true';
  return inProd && !override;
}

@Module({})
export class DevAuthModule {
  private static readonly logger = new Logger('DevAuthModule');

  static register(): DynamicModule {
    if (isDevAuthGated()) {
      DevAuthModule.logger.warn(
        'DevAuthModule is DISABLED — /auth/dev/login is not mounted (production without ALLOW_DEV_AUTH_IN_PROD)',
      );
      return {
        module: DevAuthModule,
        imports: [],
        controllers: [],
        providers: [],
        exports: [],
      };
    }

    if (process.env.NODE_ENV === 'production') {
      DevAuthModule.logger.warn(
        'DevAuthModule is ENABLED in PRODUCTION via ALLOW_DEV_AUTH_IN_PROD — passwordless login bridge is LIVE. Disable before real user rollout.',
      );
    } else {
      DevAuthModule.logger.log(
        'DevAuthModule is ENABLED — /auth/dev/login is mounted (non-production only)',
      );
    }

    return {
      module: DevAuthModule,
      imports: [
        PrismaModule,
        ConfigModule,
        JwtModule.registerAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (configService: ConfigService) => ({
            secret: configService.getOrThrow<string>('jwt.secret'),
            signOptions: {
              expiresIn: configService.get<string>('jwt.expiresIn', '15m'),
              algorithm: 'HS256',
            },
          }),
        }),
      ],
      controllers: [DevAuthController],
      providers: [DevAuthService],
      exports: [],
    };
  }
}
