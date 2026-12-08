import * as Joi from 'joi';

export const validationSchema = Joi.object({
  // Application
  NODE_ENV: Joi.string()
    .valid('development', 'staging', 'production', 'test')
    .default('development'),
  PORT: Joi.number().port().default(3001),
  APP_NAME: Joi.string().default('Secureline GRC API'),
  CORS_ORIGINS: Joi.string().default('http://localhost:3000'),
  API_VERSION: Joi.string().default('v1'),
  RATE_LIMIT_MAX: Joi.number().default(500),

  // Database
  DATABASE_URL: Joi.string().uri().required(),
  DIRECT_URL: Joi.string().uri().optional(),
  DB_POOL_MIN: Joi.number().min(1).default(2),
  DB_POOL_MAX: Joi.number().min(1).default(10),

  // Redis
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().port().default(6379),
  REDIS_PASSWORD: Joi.string().optional().allow(''),
  REDIS_DB: Joi.number().min(0).max(15).default(0),
  REDIS_TLS: Joi.boolean().default(false),
  REDIS_KEY_PREFIX: Joi.string().default('grc:'),

  // JWT
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),

  // AWS
  AWS_REGION: Joi.string().default('us-east-1'),
  AWS_ACCESS_KEY_ID: Joi.string().optional().allow(''),
  AWS_SECRET_ACCESS_KEY: Joi.string().optional().allow(''),
  AWS_S3_BUCKET: Joi.string().required(),
  AWS_S3_PRESIGNED_EXPIRY: Joi.number().default(3600),
  AWS_USE_INSTANCE_PROFILE: Joi.boolean().default(false),
  // MinIO / S3-compatible: override endpoint + path-style for local dev
  AWS_S3_ENDPOINT: Joi.string().uri().optional().allow(''),
  AWS_S3_FORCE_PATH_STYLE: Joi.boolean().default(false),
  // Public endpoint used when signing URLs for the browser (may differ from
  // internal S3 endpoint, e.g. localhost:9000 vs container hostname).
  AWS_S3_PUBLIC_ENDPOINT: Joi.string().uri().optional().allow(''),

  // Bull queues
  BULL_REDIS_HOST: Joi.string().optional(),
  BULL_REDIS_PORT: Joi.number().port().optional(),
  BULL_REDIS_PASSWORD: Joi.string().optional().allow(''),

  // Logging
  LOG_LEVEL: Joi.string()
    .valid('error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly')
    .default('info'),
  LOG_PRETTY_PRINT: Joi.boolean().default(false),

  // Security
  BCRYPT_ROUNDS: Joi.number().min(10).max(14).default(12),
  SESSION_SECRET: Joi.string().min(32).required(),

  // Keycloak SSO (all optional — SSO disabled by default)
  KEYCLOAK_ENABLED: Joi.string().valid('true', 'false').default('false'),
  KEYCLOAK_URL: Joi.string().uri().default('http://localhost:8080'),
  KEYCLOAK_REALM: Joi.string().default('grc'),
  KEYCLOAK_CLIENT_ID: Joi.string().default('grc-api'),
  KEYCLOAK_CLIENT_SECRET: Joi.string().allow('').default(''),
  KEYCLOAK_ADMIN_USER: Joi.string().default('admin'),
  KEYCLOAK_ADMIN_PASSWORD: Joi.string().default('admin'),
  KEYCLOAK_CLOCK_SKEW_SECONDS: Joi.number().integer().min(0).max(60).default(5),
  KEYCLOAK_JWKS_CACHE_TTL_SECONDS: Joi.number().integer().min(60).max(86400).default(3600),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:3000'),
  API_BASE_URL: Joi.string().uri().default('http://localhost:3001'),
});
