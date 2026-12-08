import { Module, DynamicModule, Logger } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { MfaModule } from './mfa/mfa.module';
import { SignupService } from './signup/signup.service';
import { SignupController } from './signup/signup.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  keycloakConfig,
  KeycloakService,
  KeycloakStrategy,
  KeycloakController,
  KeycloakAdminService,
} from './keycloak';

@Module({})
export class AuthModule {
  private static readonly logger = new Logger('AuthModule');

  /**
   * Registers the Auth module with conditional Keycloak SSO support.
   * When KEYCLOAK_ENABLED=true, Keycloak controllers/providers are included.
   * Otherwise, only local JWT auth is available.
   */
  static register(): DynamicModule {
    const isKeycloakEnabled = process.env.KEYCLOAK_ENABLED === 'true';

    const baseImports = [
      ConfigModule.forFeature(keycloakConfig),
      PassportModule.register({ defaultStrategy: 'jwt' }),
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
      // MFA module brings in MfaService (TOTP enrollment + verify) so
      // AuthService's 2-step login can call mfa.verifyForLogin().
      MfaModule,
      // NotificationsModule exports EmailChannelService so SignupService
      // can send the verification email through the same SES/SMTP/log
      // transport stack that powers in-app notifications.
      NotificationsModule,
    ];

    const baseControllers = [AuthController, SignupController];
    const baseProviders = [
      AuthService,
      JwtStrategy,
      SignupService,
    ];
    const baseExports = [AuthService, JwtModule, PassportModule];

    if (isKeycloakEnabled) {
      AuthModule.logger.log('Keycloak SSO is ENABLED — registering SSO controllers and providers');

      return {
        module: AuthModule,
        imports: baseImports,
        controllers: [...baseControllers, KeycloakController],
        providers: [
          ...baseProviders,
          KeycloakService,
          KeycloakStrategy,
          KeycloakAdminService,
        ],
        exports: [...baseExports, KeycloakService, KeycloakAdminService],
      };
    }

    AuthModule.logger.log('Keycloak SSO is DISABLED — local JWT auth only');

    return {
      module: AuthModule,
      imports: baseImports,
      controllers: baseControllers,
      providers: baseProviders,
      exports: baseExports,
    };
  }
}
