/**
 * SECURITY (B3): Known-placeholder / default secret strings that MUST
 * never be used in any environment — production, staging, or dev. If an
 * operator leaves one of these in `.env`, boot must fail so the mistake
 * is caught before traffic is served.
 *
 * Keep this list in sync with `.env.example` — every example value in
 * that file should either (a) appear here, or (b) be clearly marked as
 * a placeholder and rejected by length/entropy checks below.
 */
const PLACEHOLDER_SECRETS: ReadonlySet<string> = new Set([
  // Literals that were hardcoded as fallbacks before B3:
  'change-me-in-production',
  'change-refresh-me-in-production',
  'change-session-secret-in-production',
  // Common example values shipped in .env.example:
  'your-super-secret-jwt-key-minimum-32-chars',
  'your-super-secret-refresh-key-minimum-32-chars',
  'your-session-secret-minimum-32-characters',
  'replace-me-with-openssl-rand-base64-48-output',
  // Trivial defaults:
  'changeme',
  'secret',
  'password',
]);

const MIN_SECRET_LENGTH = 32;

/**
 * SECURITY (B3): Returns the env var value, or throws at boot time
 * if it is missing, shorter than {@link MIN_SECRET_LENGTH}, or matches
 * any known placeholder from {@link PLACEHOLDER_SECRETS}.
 *
 * The Joi validation schema in `./validation.ts` already enforces
 * required + min(32) for these keys, but this helper is the belt to
 * Joi's braces:
 *
 *   - If a future code path bootstraps config without Joi (e.g. a
 *     stand-alone CLI script, a test fixture, a migration runner) the
 *     fallback path used to silently yield a known-weak literal. That
 *     literal is now gone — an unconfigured secret hard-errors.
 *   - Static-analysis tooling (gitleaks, trufflehog) flags literal
 *     "change-me-in-production" strings as leaked secrets. Removing
 *     them eliminates the false positive AND the real risk of one of
 *     them ever reaching a deployed binary.
 */
function requireSecret(
  name: string,
  value: string | undefined,
): string {
  if (!value || value.trim().length === 0) {
    throw new Error(
      `[config] Required secret ${name} is not set. Generate one with ` +
        `\`openssl rand -base64 48\` and export it before starting the API.`,
    );
  }
  // Check placeholder before length so a short known-placeholder gets the
  // more precise error message ("placeholder") rather than tripping over
  // the length check first.
  if (PLACEHOLDER_SECRETS.has(value)) {
    throw new Error(
      `[config] Secret ${name} is set to a known placeholder value. ` +
        `Rotate it immediately — this literal never belongs in any ` +
        `running environment.`,
    );
  }
  if (value.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `[config] Secret ${name} is only ${value.length} characters — ` +
        `minimum is ${MIN_SECRET_LENGTH}. Rotate it with a longer value.`,
    );
  }
  return value;
}

export interface AppConfig {
  app: {
    nodeEnv: string;
    port: number;
    corsOrigins: string;
    apiVersion: string;
    rateLimit: number;
    name: string;
    apiBaseUrl: string;
  };
  database: {
    url: string;
    directUrl?: string;
    poolMin: number;
    poolMax: number;
  };
  redis: {
    host: string;
    port: number;
    password?: string;
    db: number;
    tls: boolean;
    keyPrefix: string;
  };
  jwt: {
    secret: string;
    expiresIn: string;
    refreshSecret: string;
    refreshExpiresIn: string;
    /** Must match the web edge-middleware's expected `aud` claim. */
    audience: string;
    /** Must match the web edge-middleware's expected `iss` claim. */
    issuer: string;
  };
  aws: {
    region: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    s3BucketName: string;
    s3PresignedUrlExpiry: number;
    useInstanceProfile: boolean;
    /** Custom endpoint for S3-compatible services (MinIO, etc). Empty for real AWS. */
    s3Endpoint?: string;
    /** Required for MinIO-style buckets; ignored by real AWS. */
    s3ForcePathStyle: boolean;
    /** Browser-facing endpoint used when signing URLs (may differ from internal). */
    s3PublicEndpoint?: string;
  };
  bull: {
    redisHost: string;
    redisPort: number;
    redisPassword?: string;
  };
  logging: {
    level: string;
    prettyPrint: boolean;
  };
  security: {
    bcryptRounds: number;
    sessionSecret: string;
  };
}

export default (): AppConfig => ({
  app: {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: parseInt(process.env.PORT ?? '3001', 10),
    corsOrigins: process.env.CORS_ORIGINS ?? 'http://localhost:3000',
    apiVersion: process.env.API_VERSION ?? 'v1',
    rateLimit: parseInt(process.env.RATE_LIMIT_MAX ?? '500', 10),
    name: process.env.APP_NAME ?? 'Secureline GRC API',
    apiBaseUrl: process.env.API_BASE_URL ?? 'http://localhost:3001',
  },
  database: {
    url: process.env.DATABASE_URL ?? '',
    directUrl: process.env.DIRECT_URL,
    poolMin: parseInt(process.env.DB_POOL_MIN ?? '2', 10),
    poolMax: parseInt(process.env.DB_POOL_MAX ?? '10', 10),
  },
  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
    password: process.env.REDIS_PASSWORD,
    db: parseInt(process.env.REDIS_DB ?? '0', 10),
    tls: process.env.REDIS_TLS === 'true',
    keyPrefix: process.env.REDIS_KEY_PREFIX ?? 'grc:',
  },
  jwt: {
    // SECURITY (B3): no fallback — missing/weak secrets fail-fast at boot.
    secret: requireSecret('JWT_SECRET', process.env.JWT_SECRET),
    expiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
    refreshSecret: requireSecret(
      'JWT_REFRESH_SECRET',
      process.env.JWT_REFRESH_SECRET,
    ),
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
    // F3 contract: tokens minted here must validate at the web edge
    // middleware (`apps/web/src/middleware.ts`), which pins both the
    // issuer and audience. Defaults match the hardcoded issuer on the
    // web side and the canonical audience from edge-jwt.ts.
    audience: process.env.JWT_AUDIENCE ?? 'secureline-grc-web',
    issuer: process.env.JWT_ISSUER ?? 'secureline-grc',
  },
  aws: {
    region: process.env.AWS_REGION ?? 'us-east-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    s3BucketName: process.env.AWS_S3_BUCKET ?? 'grc-evidence',
    s3PresignedUrlExpiry: parseInt(process.env.AWS_S3_PRESIGNED_EXPIRY ?? '3600', 10),
    useInstanceProfile: process.env.AWS_USE_INSTANCE_PROFILE === 'true',
    s3Endpoint: process.env.AWS_S3_ENDPOINT || undefined,
    s3ForcePathStyle: process.env.AWS_S3_FORCE_PATH_STYLE === 'true',
    s3PublicEndpoint: process.env.AWS_S3_PUBLIC_ENDPOINT || undefined,
  },
  bull: {
    redisHost: process.env.BULL_REDIS_HOST ?? process.env.REDIS_HOST ?? 'localhost',
    redisPort: parseInt(process.env.BULL_REDIS_PORT ?? process.env.REDIS_PORT ?? '6379', 10),
    redisPassword: process.env.BULL_REDIS_PASSWORD ?? process.env.REDIS_PASSWORD,
  },
  logging: {
    level: process.env.LOG_LEVEL ?? 'info',
    prettyPrint: process.env.LOG_PRETTY_PRINT === 'true',
  },
  security: {
    bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS ?? '12', 10),
    // SECURITY (B3): no fallback — missing/weak secret fails-fast at boot.
    sessionSecret: requireSecret(
      'SESSION_SECRET',
      process.env.SESSION_SECRET,
    ),
  },
});
