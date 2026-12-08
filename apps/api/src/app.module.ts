import { Module, MiddlewareConsumer, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bull';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_FILTER, APP_INTERCEPTOR, APP_GUARD } from '@nestjs/core';
import configuration from './config/configuration';
import { validationSchema } from './config/validation';
import { PrismaModule } from './database/prisma.module';
import { RedisModule } from './modules/redis/redis.module';
import { AuthModule } from './modules/auth/auth.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';
import { RolesModule } from './modules/roles/roles.module';
import { ControlsModule } from './modules/controls/controls.module';
import { FrameworksModule } from './modules/frameworks/frameworks.module';
import { RisksModule } from './modules/risks/risks.module';
import { AuditsModule } from './modules/audits/audits.module';
import { FindingsModule } from './modules/findings/findings.module';
import { EvidenceModule } from './modules/evidence/evidence.module';
import { ExceptionsModule } from './modules/exceptions/exceptions.module';
import { VendorsModule } from './modules/vendors/vendors.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ActivityLogModule } from './modules/activity-log/activity-log.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { ComplianceModule } from './modules/compliance/compliance.module';
import { SearchModule } from './modules/search/search.module';
import { ReportsModule } from './modules/reports/reports.module';
import { HealthModule } from './modules/health/health.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { SettingsModule } from './modules/settings/settings.module';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { PoliciesModule } from './modules/policies/policies.module';
import { MyWorkModule } from './modules/my-work/my-work.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AssetsModule } from './modules/assets/assets.module';
import { ControlTestingModule } from './modules/control-testing/control-testing.module';
import { DevAuthModule } from './modules/auth/dev/dev-auth.module';
import { IamModule } from './modules/iam/iam.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { TenantContextInterceptor } from './common/interceptors/tenant-context.interceptor';
import { ActivityLogInterceptor } from './common/interceptors/activity-log.interceptor';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';

@Module({
  imports: [
    // Configuration — global so every module can inject ConfigService
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema,
      validationOptions: {
        allowUnknown: true,
        abortEarly: true,
      },
      expandVariables: true,
    }),

    // Core infrastructure
    PrismaModule,
    RedisModule,
    SearchModule,
    // Cron / scheduled tasks. Lives at app-module level so any feature
    // module can register `@Cron(...)` providers without re-importing.
    ScheduleModule.forRoot(),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        redis: {
          host: config.get<string>('redis.host', 'localhost'),
          port: config.get<number>('redis.port', 6379),
          password: config.get<string | undefined>('redis.password') || undefined,
          db: config.get<number>('redis.db', 0),
          tls: config.get<boolean>('redis.tls', false) ? {} : undefined,
        },
      }),
      inject: [ConfigService],
    }),

    // Feature modules
    AuthModule.register(),
    TenantsModule,
    UsersModule,
    RolesModule,
    ControlsModule,
    FrameworksModule,
    RisksModule,
    AuditsModule,
    FindingsModule,
    EvidenceModule,
    ExceptionsModule,
    VendorsModule,
    DashboardModule,
    NotificationsModule,
    ActivityLogModule,
    IntegrationsModule,
    ComplianceModule,
    ReportsModule,
    HealthModule,
    WorkflowsModule,
    TemplatesModule,
    SettingsModule,
    ApiKeysModule,
    PoliciesModule,
    MyWorkModule,
    AnalyticsModule,
    AssetsModule,
    ControlTestingModule,
    IamModule,
    // DevAuthModule is a scoped `register()` call — it self-disables
    // (returns a module with no controllers/providers) in production
    // so the dev-login endpoint is physically absent from prod
    // routing. See dev-auth.module.ts for the env gate.
    DevAuthModule.register(),
  ],
  providers: [
    // Global exception filters
    {
      provide: APP_FILTER,
      useClass: PrismaExceptionFilter,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },

    // Global guards — JWT auth first, then roles
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },

    // Global interceptors
    {
      provide: APP_INTERCEPTOR,
      useClass: TenantContextInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ActivityLogInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestIdMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
