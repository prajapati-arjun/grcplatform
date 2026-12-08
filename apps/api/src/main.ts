import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import compression from 'compression';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { WinstonModule } from 'nest-winston';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { buildAuthRateLimiters } from './common/middleware/auth-rate-limit';
import { winstonConfig } from './config/winston.config';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: WinstonModule.createLogger(winstonConfig),
  });

  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.port', 3001);
  const corsOrigins = configService.get<string>('app.corsOrigins', 'http://localhost:3000');
  const nodeEnv = configService.get<string>('app.nodeEnv', 'development');
  const apiVersion = configService.get<string>('app.apiVersion', 'v1');

  // Security
  app.use(
    helmet({
      contentSecurityPolicy: nodeEnv === 'production',
      crossOriginEmbedderPolicy: nodeEnv === 'production',
    }),
  );

  // Compression
  app.use(compression());

  // CORS
  app.enableCors({
    origin: corsOrigins.split(',').map((origin) => origin.trim()),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Tenant-Id'],
    credentials: true,
    maxAge: 86400,
  });

  // Trust the first proxy hop so that express-rate-limit (and the
  // activity-log interceptor) can read the real client IP from
  // X-Forwarded-For when running behind a reverse proxy / load-balancer.
  app.set('trust proxy', 1);

  // Rate limiting — global cap across every endpoint.
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: configService.get<number>('app.rateLimit', 500),
      message: { error: 'Too many requests, please try again later.' },
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // SECURITY (B5-scoped): Per-route rate caps on the surviving auth
  // endpoints. Tighter than the 500/15min global cap so a stolen
  // refresh token cannot keep a session alive at arbitrary rate and
  // logout cannot be weaponised as a cheap session-disruption
  // primitive. `/auth/login` is 501-parked by B6 so it intentionally
  // has no per-route limit here — the tighter cap moves back when
  // B4/Keycloak lights the endpoint up again.
  const authLimiters = buildAuthRateLimiters();
  app.use('/api/v1/auth/refresh', authLimiters.refresh);
  app.use('/api/v1/auth/logout', authLimiters.logout);

  // Request ID middleware
  app.use((req: any, res: any, next: any) => {
    new RequestIdMiddleware().use(req, res, next);
  });

  // Global API prefix
  app.setGlobalPrefix('api');

  // API Versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: apiVersion.replace('v', ''),
    prefix: 'v',
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
      disableErrorMessages: nodeEnv === 'production',
    }),
  );

  // Global exception filters (order matters — last registered runs first)
  app.useGlobalFilters(new HttpExceptionFilter(), new PrismaExceptionFilter());

  // Global interceptors
  app.useGlobalInterceptors(new TransformInterceptor());

  // Swagger / OpenAPI
  if (nodeEnv !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Secureline GRC API')
      .setDescription(
        'Governance, Risk & Compliance platform REST API.\n\n' +
          'All endpoints require a valid Bearer JWT unless marked as public.',
      )
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', in: 'header' },
        'access-token',
      )
      .addTag('auth', 'Authentication & session management')
      .addTag('tenants', 'Tenant administration')
      .addTag('users', 'User management')
      .addTag('controls', 'Control library & testing')
      .addTag('frameworks', 'Compliance frameworks & requirements')
      .addTag('risks', 'Risk register & assessment')
      .addTag('audits', 'Audit management')
      .addTag('evidence', 'Evidence collection & review')
      .addTag('exceptions', 'Control exception management')
      .addTag('vendors', 'Vendor / third-party risk')
      .addTag('dashboard', 'Dashboard & analytics')
      .addTag('notifications', 'In-app notifications')
      .addTag('activity-log', 'Audit trail & activity log')
      .addServer(`http://localhost:${port}`, 'Local development')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: 'none',
        filter: true,
        showRequestDuration: true,
      },
    });

    logger.log(`Swagger docs available at: http://localhost:${port}/api/docs`);
  }

  // Graceful shutdown
  app.enableShutdownHooks();

  await app.listen(port, '0.0.0.0');
  logger.log(`Application running on: http://localhost:${port}/api`);
  logger.log(`Environment: ${nodeEnv}`);
}

void bootstrap();
