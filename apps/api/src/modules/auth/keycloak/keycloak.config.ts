import { registerAs } from '@nestjs/config';
import * as Joi from 'joi';

export interface KeycloakConfig {
  /** Base URL of Keycloak server (e.g. http://localhost:8080) */
  url: string;
  /** Keycloak realm name */
  realm: string;
  /** OIDC client ID registered in Keycloak */
  clientId: string;
  /** OIDC client secret (confidential client) */
  clientSecret: string;
  /** Master toggle — when false, all SSO endpoints return 404 */
  enabled: boolean;
  /** Admin username for Keycloak Admin REST API */
  adminUser: string;
  /** Admin password for Keycloak Admin REST API */
  adminPassword: string;
  /** Clock skew tolerance in seconds for JWT validation */
  clockSkewSeconds: number;
  /** TTL in seconds for cached JWKS keys */
  jwksCacheTtlSeconds: number;
  /** Frontend URL to redirect after SSO callback */
  frontendUrl: string;
}

export const keycloakConfig = registerAs('keycloak', (): KeycloakConfig => ({
  url: process.env.KEYCLOAK_URL || 'http://localhost:8080',
  realm: process.env.KEYCLOAK_REALM || 'grc',
  clientId: process.env.KEYCLOAK_CLIENT_ID || 'grc-api',
  clientSecret: process.env.KEYCLOAK_CLIENT_SECRET || '',
  enabled: process.env.KEYCLOAK_ENABLED === 'true',
  adminUser: process.env.KEYCLOAK_ADMIN_USER || 'admin',
  adminPassword: process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin',
  clockSkewSeconds: parseInt(process.env.KEYCLOAK_CLOCK_SKEW_SECONDS || '5', 10),
  jwksCacheTtlSeconds: parseInt(process.env.KEYCLOAK_JWKS_CACHE_TTL_SECONDS || '3600', 10),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
}));

/**
 * Joi validation schema for Keycloak environment variables.
 * Import and merge into the root config validation schema.
 */
export const keycloakValidationSchema = Joi.object({
  KEYCLOAK_URL: Joi.string().uri().default('http://localhost:8080'),
  KEYCLOAK_REALM: Joi.string().default('grc'),
  KEYCLOAK_CLIENT_ID: Joi.string().default('grc-api'),
  KEYCLOAK_CLIENT_SECRET: Joi.string().allow('').default(''),
  KEYCLOAK_ENABLED: Joi.string().valid('true', 'false').default('false'),
  KEYCLOAK_ADMIN_USER: Joi.string().default('admin'),
  KEYCLOAK_ADMIN_PASSWORD: Joi.string().default('admin'),
  KEYCLOAK_CLOCK_SKEW_SECONDS: Joi.number().integer().min(0).max(60).default(5),
  KEYCLOAK_JWKS_CACHE_TTL_SECONDS: Joi.number().integer().min(60).max(86400).default(3600),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:3000'),
});
