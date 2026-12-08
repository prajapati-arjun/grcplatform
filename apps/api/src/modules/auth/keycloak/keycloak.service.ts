import {
  Injectable,
  Logger,
  OnModuleInit,
  Inject,
  UnauthorizedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'crypto';
import Redis from 'ioredis';
import { PrismaService } from '../../../database/prisma.service';
import { REDIS_CLIENT } from '../../redis/redis.module';
import { KeycloakConfig } from './keycloak.config';

/** Represents a JSON Web Key from Keycloak JWKS endpoint */
interface JwksKey {
  kid: string;
  kty: string;
  alg: string;
  use: string;
  n: string;
  e: string;
  x5c?: string[];
}

/** Keycloak token response from the token endpoint */
interface KeycloakTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
  token_type: string;
  id_token?: string;
  scope: string;
}

/** Keycloak user info from the userinfo endpoint */
export interface KeycloakUserInfo {
  sub: string;
  email: string;
  email_verified: boolean;
  preferred_username: string;
  given_name?: string;
  family_name?: string;
  name?: string;
  realm_access?: { roles: string[] };
  resource_access?: Record<string, { roles: string[] }>;
}

/** Decoded Keycloak JWT payload */
export interface KeycloakJwtPayload {
  sub: string;
  iss: string;
  aud: string | string[];
  exp: number;
  iat: number;
  email?: string;
  email_verified?: boolean;
  preferred_username?: string;
  given_name?: string;
  family_name?: string;
  realm_access?: { roles: string[] };
  resource_access?: Record<string, { roles: string[] }>;
  azp?: string;
  typ?: string;
}

@Injectable()
export class KeycloakService implements OnModuleInit {
  private readonly logger = new Logger(KeycloakService.name);
  private config: KeycloakConfig;

  /** In-memory JWKS cache for fallback when Redis is unavailable */
  private jwksMemoryCache: Map<string, { pem: string; cachedAt: number }> = new Map();

  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    this.config = this.configService.get<KeycloakConfig>('keycloak')!;
  }

  async onModuleInit(): Promise<void> {
    if (!this.config.enabled) {
      this.logger.log('Keycloak SSO is disabled — skipping initialization');
      return;
    }

    // Pre-fetch JWKS keys on startup for faster first request
    try {
      await this.fetchAndCacheJwks();
      this.logger.log(
        `Keycloak SSO initialized — realm=${this.config.realm}, url=${this.config.url}`,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to pre-fetch Keycloak JWKS keys — SSO validation may be delayed: ${(error as Error).message}`,
      );
    }
  }

  /** Whether Keycloak SSO is enabled */
  get isEnabled(): boolean {
    return this.config.enabled;
  }

  // ---------------------------------------------------------------------------
  // OAuth2 Authorization Code Flow
  // ---------------------------------------------------------------------------

  /**
   * Build the Keycloak authorization URL for the OAuth2 Authorization Code flow.
   * The `state` parameter provides CSRF protection.
   */
  getAuthorizationUrl(redirectUri: string, state: string): string {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
    });

    return `${this.getRealmUrl()}/protocol/openid-connect/auth?${params.toString()}`;
  }

  /**
   * Exchange an authorization code for Keycloak tokens.
   */
  async exchangeCode(code: string, redirectUri: string): Promise<KeycloakTokenResponse> {
    const tokenUrl = `${this.getRealmUrl()}/protocol/openid-connect/token`;

    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      code,
      redirect_uri: redirectUri,
    });

    const response = await this.fetchWithTimeout(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      this.logger.error(`Keycloak token exchange failed: ${response.status} — ${errorBody}`);
      throw new UnauthorizedException('Failed to exchange authorization code');
    }

    return response.json() as Promise<KeycloakTokenResponse>;
  }

  /**
   * Refresh Keycloak tokens using a refresh token.
   */
  async refreshToken(refreshToken: string): Promise<KeycloakTokenResponse> {
    const tokenUrl = `${this.getRealmUrl()}/protocol/openid-connect/token`;

    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      refresh_token: refreshToken,
    });

    const response = await this.fetchWithTimeout(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      this.logger.error(`Keycloak token refresh failed: ${response.status} — ${errorBody}`);
      throw new UnauthorizedException('Failed to refresh Keycloak token');
    }

    return response.json() as Promise<KeycloakTokenResponse>;
  }

  /**
   * Get user profile from Keycloak userinfo endpoint.
   */
  async getUserInfo(accessToken: string): Promise<KeycloakUserInfo> {
    const userInfoUrl = `${this.getRealmUrl()}/protocol/openid-connect/userinfo`;

    const response = await this.fetchWithTimeout(userInfoUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      throw new UnauthorizedException('Failed to fetch user info from Keycloak');
    }

    return response.json() as Promise<KeycloakUserInfo>;
  }

  /**
   * Validate a Keycloak JWT access token against JWKS public keys.
   * Returns the decoded payload if valid, throws otherwise.
   */
  async validateToken(token: string): Promise<KeycloakJwtPayload> {
    // Decode header without verification to get the key ID
    const headerB64 = token.split('.')[0];
    if (!headerB64) {
      throw new UnauthorizedException('Malformed token');
    }

    let header: { kid?: string; alg?: string };
    try {
      header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedException('Malformed token header');
    }

    const kid = header.kid;
    if (!kid) {
      throw new UnauthorizedException('Token missing key ID (kid)');
    }

    // Get the PEM for this key ID
    let pem = await this.getPublicKeyPem(kid);

    // If key not found, force-refresh JWKS (key rotation scenario)
    if (!pem) {
      this.logger.log(`JWKS key ${kid} not in cache — force-refreshing`);
      await this.fetchAndCacheJwks();
      pem = await this.getPublicKeyPem(kid);
    }

    if (!pem) {
      throw new UnauthorizedException('Unable to verify token — signing key not found');
    }

    try {
      const payload = this.jwtService.verify<KeycloakJwtPayload>(token, {
        secret: pem,
        algorithms: ['RS256'],
        issuer: `${this.config.url}/realms/${this.config.realm}`,
        clockTolerance: this.config.clockSkewSeconds,
      });

      return payload;
    } catch (error) {
      const message = (error as Error).message;
      this.logger.debug(`Keycloak token validation failed: ${message}`);
      throw new UnauthorizedException('Invalid Keycloak token');
    }
  }

  /**
   * End the Keycloak session (logout) using the refresh token.
   */
  async logout(refreshToken: string): Promise<void> {
    const logoutUrl = `${this.getRealmUrl()}/protocol/openid-connect/logout`;

    const body = new URLSearchParams({
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      refresh_token: refreshToken,
    });

    try {
      const response = await this.fetchWithTimeout(logoutUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      if (!response.ok) {
        this.logger.warn(`Keycloak logout returned ${response.status}`);
      }
    } catch (error) {
      // Logout failures are non-critical — log and continue
      this.logger.warn(`Keycloak logout failed: ${(error as Error).message}`);
    }
  }

  // ---------------------------------------------------------------------------
  // JIT (Just-In-Time) User Provisioning
  // ---------------------------------------------------------------------------

  /**
   * Create or update a local user from a Keycloak profile.
   * Called on every SSO login to keep local data in sync.
   */
  async syncUserFromKeycloak(
    keycloakUser: KeycloakUserInfo | KeycloakJwtPayload,
    tenantId: string,
  ): Promise<{
    user: any;
    isNewUser: boolean;
  }> {
    const email = (keycloakUser.email ?? '').toLowerCase().trim();
    if (!email) {
      throw new UnauthorizedException('Keycloak user has no email — cannot provision');
    }

    const keycloakSub = keycloakUser.sub;
    const firstName =
      'given_name' in keycloakUser ? keycloakUser.given_name : undefined;
    const lastName =
      'family_name' in keycloakUser ? keycloakUser.family_name : undefined;

    // Map Keycloak realm roles to local GRC roles
    const keycloakRoles =
      keycloakUser.realm_access?.roles ?? [];
    const localRole = this.mapKeycloakRoleToLocal(keycloakRoles);

    // Try to find existing user by keycloakId or email
    let existingUser = await (this.prisma as any).user.findFirst({
      where: {
        OR: [
          { keycloakId: keycloakSub },
          { email },
        ],
      },
    });

    let isNewUser = false;

    if (existingUser) {
      // Update existing user with latest Keycloak data
      existingUser = await (this.prisma as any).user.update({
        where: { id: existingUser.id },
        data: {
          keycloakId: keycloakSub,
          firstName: firstName ?? existingUser.firstName,
          lastName: lastName ?? existingUser.lastName,
          emailVerified: true,
          lastLoginAt: new Date(),
          ...(localRole !== 'READ_ONLY' ? { role: localRole } : {}),
        },
      });
    } else {
      // Create new user via JIT provisioning
      isNewUser = true;
      existingUser = await (this.prisma as any).user.create({
        data: {
          email,
          keycloakId: keycloakSub,
          firstName: firstName ?? 'SSO',
          lastName: lastName ?? 'User',
          role: localRole,
          tenantId,
          isActive: true,
          emailVerified: true,
          // SSO users don't have a local password
          passwordHash: '',
          lastLoginAt: new Date(),
        },
      });

      // Create tenant membership
      await (this.prisma as any).tenantMember.create({
        data: {
          userId: existingUser.id,
          tenantId,
          role: localRole,
          isActive: true,
        },
      });

      this.logger.log(
        `JIT provisioned new user ${email} (keycloak=${keycloakSub}) in tenant ${tenantId}`,
      );
    }

    return { user: existingUser, isNewUser };
  }

  // ---------------------------------------------------------------------------
  // JWKS Key Management
  // ---------------------------------------------------------------------------

  /**
   * Fetch JWKS from Keycloak and cache in both Redis and memory.
   */
  private async fetchAndCacheJwks(): Promise<void> {
    const jwksUrl = `${this.getRealmUrl()}/protocol/openid-connect/certs`;

    const response = await this.fetchWithTimeout(jwksUrl, { method: 'GET' });
    if (!response.ok) {
      throw new Error(`JWKS fetch failed: ${response.status}`);
    }

    const jwks = (await response.json()) as { keys: JwksKey[] };
    const ttl = this.config.jwksCacheTtlSeconds;
    const now = Date.now();

    for (const key of jwks.keys) {
      if (key.kty !== 'RSA' || key.use !== 'sig') continue;

      const pem = this.rsaJwkToPem(key);
      const cacheKey = `keycloak:jwks:${this.config.realm}:${key.kid}`;

      // Store in Redis with TTL
      try {
        await this.redis.setex(cacheKey, ttl, pem);
      } catch (error) {
        this.logger.debug(`Redis cache write failed for JWKS key: ${(error as Error).message}`);
      }

      // Store in memory as fallback
      this.jwksMemoryCache.set(key.kid, { pem, cachedAt: now });
    }

    // Clean stale memory cache entries
    const staleThreshold = now - ttl * 1000;
    for (const [kid, entry] of this.jwksMemoryCache) {
      if (entry.cachedAt < staleThreshold) {
        this.jwksMemoryCache.delete(kid);
      }
    }

    this.logger.debug(`Cached ${jwks.keys.length} JWKS keys (TTL=${ttl}s)`);
  }

  /**
   * Get a cached PEM public key by key ID. Checks Redis first, then memory.
   */
  private async getPublicKeyPem(kid: string): Promise<string | null> {
    const cacheKey = `keycloak:jwks:${this.config.realm}:${kid}`;

    // Try Redis first
    try {
      const cached = await this.redis.get(cacheKey);
      if (cached) return cached;
    } catch {
      // Redis unavailable — fall through to memory
    }

    // Try in-memory cache
    const memEntry = this.jwksMemoryCache.get(kid);
    if (memEntry) {
      const age = Date.now() - memEntry.cachedAt;
      if (age < this.config.jwksCacheTtlSeconds * 1000) {
        return memEntry.pem;
      }
      // Expired
      this.jwksMemoryCache.delete(kid);
    }

    return null;
  }

  /**
   * Convert an RSA JWK to PEM format for JWT verification.
   */
  private rsaJwkToPem(jwk: JwksKey): string {
    // If x5c certificate chain is present, use the first cert
    if (jwk.x5c && jwk.x5c.length > 0) {
      const certBody = jwk.x5c[0]
        .match(/.{1,64}/g)!
        .join('\n');
      return `-----BEGIN CERTIFICATE-----\n${certBody}\n-----END CERTIFICATE-----`;
    }

    // Build PEM from modulus (n) and exponent (e) using Node.js crypto
    const keyObject = crypto.createPublicKey({
      key: {
        kty: 'RSA',
        n: jwk.n,
        e: jwk.e,
      } as any,
      format: 'jwk' as any,
    });

    return keyObject.export({ type: 'spki', format: 'pem' }) as string;
  }

  // ---------------------------------------------------------------------------
  // Role Mapping
  // ---------------------------------------------------------------------------

  /**
   * Map Keycloak realm roles to local GRC platform roles.
   * Priority order: SUPER_ADMIN > ORG_ADMIN > AUDITOR > COMPLIANCE_MANAGER > CONTROL_OWNER > READ_ONLY
   */
  private mapKeycloakRoleToLocal(keycloakRoles: string[]): string {
    const roleSet = new Set(keycloakRoles.map((r) => r.toUpperCase()));

    if (roleSet.has('SUPER_ADMIN') || roleSet.has('ADMIN')) return 'SUPER_ADMIN';
    if (roleSet.has('ORG_ADMIN')) return 'ORG_ADMIN';
    if (roleSet.has('AUDITOR')) return 'AUDITOR';
    if (roleSet.has('COMPLIANCE_MANAGER')) return 'COMPLIANCE_MANAGER';
    if (roleSet.has('CONTROL_OWNER')) return 'CONTROL_OWNER';

    return 'READ_ONLY';
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private getRealmUrl(): string {
    return `${this.config.url}/realms/${this.config.realm}`;
  }

  /**
   * fetch() wrapper with a 10-second timeout and error handling.
   */
  private async fetchWithTimeout(
    url: string,
    options: RequestInit,
    timeoutMs = 10_000,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      return response;
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        throw new ServiceUnavailableException(
          `Keycloak request timed out after ${timeoutMs}ms: ${url}`,
        );
      }
      throw new ServiceUnavailableException(
        `Keycloak request failed: ${(error as Error).message}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
