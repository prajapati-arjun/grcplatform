import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KeycloakConfig } from './keycloak.config';

/** GRC platform roles that must exist in Keycloak realms */
const GRC_ROLES = [
  'SUPER_ADMIN',
  'ORG_ADMIN',
  'AUDITOR',
  'COMPLIANCE_MANAGER',
  'CONTROL_OWNER',
  'READ_ONLY',
] as const;

interface KeycloakAdminTokenResponse {
  access_token: string;
  expires_in: number;
  token_type: string;
}

interface KeycloakRealmRole {
  id: string;
  name: string;
  description?: string;
}

@Injectable()
export class KeycloakAdminService {
  private readonly logger = new Logger(KeycloakAdminService.name);
  private readonly config: KeycloakConfig;

  /** Cached admin access token */
  private adminToken: string | null = null;
  private adminTokenExpiresAt = 0;

  constructor(private readonly configService: ConfigService) {
    this.config = this.configService.get<KeycloakConfig>('keycloak')!;
  }

  // ---------------------------------------------------------------------------
  // Admin Token Management
  // ---------------------------------------------------------------------------

  /**
   * Obtain an admin access token from the Keycloak master realm.
   * Caches the token until 60 seconds before expiry.
   */
  private async getAdminToken(): Promise<string> {
    if (this.adminToken && Date.now() < this.adminTokenExpiresAt) {
      return this.adminToken;
    }

    const tokenUrl = `${this.config.url}/realms/master/protocol/openid-connect/token`;

    const body = new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: this.config.adminUser,
      password: this.config.adminPassword,
    });

    const response = await this.fetchWithTimeout(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      const errorText = await response.text();
      this.logger.error(`Keycloak admin auth failed: ${response.status} — ${errorText}`);
      throw new ServiceUnavailableException('Failed to authenticate with Keycloak admin API');
    }

    const data = (await response.json()) as KeycloakAdminTokenResponse;
    this.adminToken = data.access_token;
    // Expire 60 seconds early to avoid race conditions
    this.adminTokenExpiresAt = Date.now() + (data.expires_in - 60) * 1000;

    return this.adminToken;
  }

  // ---------------------------------------------------------------------------
  // User Management
  // ---------------------------------------------------------------------------

  /**
   * Create a user in the specified Keycloak realm.
   */
  async createUser(
    userData: {
      email: string;
      firstName?: string;
      lastName?: string;
      enabled?: boolean;
      emailVerified?: boolean;
      temporaryPassword?: string;
    },
    realm?: string,
  ): Promise<string> {
    const targetRealm = realm || this.config.realm;
    const token = await this.getAdminToken();
    const url = `${this.config.url}/admin/realms/${targetRealm}/users`;

    const keycloakUser: Record<string, unknown> = {
      email: userData.email,
      username: userData.email,
      firstName: userData.firstName ?? '',
      lastName: userData.lastName ?? '',
      enabled: userData.enabled ?? true,
      emailVerified: userData.emailVerified ?? false,
    };

    if (userData.temporaryPassword) {
      keycloakUser.credentials = [
        {
          type: 'password',
          value: userData.temporaryPassword,
          temporary: true,
        },
      ];
    }

    const response = await this.fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(keycloakUser),
    });

    if (response.status === 409) {
      this.logger.warn(`User ${userData.email} already exists in Keycloak realm ${targetRealm}`);
      // Return existing user ID
      return this.getUserIdByEmail(userData.email, targetRealm);
    }

    if (!response.ok) {
      const errorText = await response.text();
      this.logger.error(`Failed to create Keycloak user: ${response.status} — ${errorText}`);
      throw new ServiceUnavailableException('Failed to create user in Keycloak');
    }

    // Extract user ID from Location header
    const locationHeader = response.headers.get('Location');
    const userId = locationHeader?.split('/').pop() || '';

    this.logger.log(`Created Keycloak user ${userData.email} (id=${userId}) in realm ${targetRealm}`);
    return userId;
  }

  /**
   * Look up a Keycloak user by email and return their ID.
   */
  private async getUserIdByEmail(email: string, realm: string): Promise<string> {
    const token = await this.getAdminToken();
    const url = `${this.config.url}/admin/realms/${realm}/users?email=${encodeURIComponent(email)}&exact=true`;

    const response = await this.fetchWithTimeout(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      throw new ServiceUnavailableException('Failed to query Keycloak users');
    }

    const users = (await response.json()) as { id: string }[];
    if (users.length === 0) {
      throw new ServiceUnavailableException(`User ${email} not found in Keycloak`);
    }

    return users[0].id;
  }

  // ---------------------------------------------------------------------------
  // Role Management
  // ---------------------------------------------------------------------------

  /**
   * Assign a realm-level role to a Keycloak user.
   */
  async assignRole(
    keycloakUserId: string,
    roleName: string,
    realm?: string,
  ): Promise<void> {
    const targetRealm = realm || this.config.realm;
    const token = await this.getAdminToken();

    // First, get the role representation by name
    const role = await this.getRealmRoleByName(roleName, targetRealm);
    if (!role) {
      this.logger.warn(`Role ${roleName} not found in realm ${targetRealm} — creating it`);
      await this.createRealmRole(roleName, targetRealm);
      const newRole = await this.getRealmRoleByName(roleName, targetRealm);
      if (!newRole) {
        throw new ServiceUnavailableException(`Failed to create role ${roleName}`);
      }
      await this.assignRoleMapping(keycloakUserId, newRole, targetRealm, token);
      return;
    }

    await this.assignRoleMapping(keycloakUserId, role, targetRealm, token);
  }

  private async assignRoleMapping(
    userId: string,
    role: KeycloakRealmRole,
    realm: string,
    token: string,
  ): Promise<void> {
    const url = `${this.config.url}/admin/realms/${realm}/users/${userId}/role-mappings/realm`;

    const response = await this.fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([{ id: role.id, name: role.name }]),
    });

    if (!response.ok && response.status !== 409) {
      const errorText = await response.text();
      this.logger.error(`Failed to assign role ${role.name}: ${response.status} — ${errorText}`);
      throw new ServiceUnavailableException('Failed to assign Keycloak role');
    }

    this.logger.log(`Assigned role ${role.name} to Keycloak user ${userId} in realm ${realm}`);
  }

  private async getRealmRoleByName(
    roleName: string,
    realm: string,
  ): Promise<KeycloakRealmRole | null> {
    const token = await this.getAdminToken();
    const url = `${this.config.url}/admin/realms/${realm}/roles/${encodeURIComponent(roleName)}`;

    const response = await this.fetchWithTimeout(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    if (response.status === 404) return null;
    if (!response.ok) {
      throw new ServiceUnavailableException('Failed to query Keycloak roles');
    }

    return response.json() as Promise<KeycloakRealmRole>;
  }

  private async createRealmRole(roleName: string, realm: string): Promise<void> {
    const token = await this.getAdminToken();
    const url = `${this.config.url}/admin/realms/${realm}/roles`;

    const response = await this.fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: roleName,
        description: `GRC platform role: ${roleName}`,
      }),
    });

    if (!response.ok && response.status !== 409) {
      const errorText = await response.text();
      this.logger.error(`Failed to create role ${roleName}: ${response.status} — ${errorText}`);
      throw new ServiceUnavailableException('Failed to create Keycloak role');
    }
  }

  // ---------------------------------------------------------------------------
  // Realm Management (Multi-Tenant)
  // ---------------------------------------------------------------------------

  /**
   * Create a new Keycloak realm for a tenant.
   * Each GRC tenant gets its own realm for isolation.
   */
  async createRealm(tenantSlug: string): Promise<void> {
    const token = await this.getAdminToken();
    const realmName = `grc-${tenantSlug}`;
    const url = `${this.config.url}/admin/realms`;

    const realmConfig = {
      realm: realmName,
      enabled: true,
      displayName: `GRC — ${tenantSlug}`,
      registrationAllowed: false,
      resetPasswordAllowed: true,
      loginWithEmailAllowed: true,
      duplicateEmailsAllowed: false,
      sslRequired: process.env.NODE_ENV === 'production' ? 'all' : 'none',
      // Token settings
      accessTokenLifespan: 900, // 15 minutes
      ssoSessionIdleTimeout: 1800, // 30 minutes
      ssoSessionMaxLifespan: 36000, // 10 hours
      // Brute force protection
      bruteForceProtected: true,
      permanentLockout: false,
      maxFailureWaitSeconds: 900,
      failureFactor: 5,
      waitIncrementSeconds: 60,
    };

    const response = await this.fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(realmConfig),
    });

    if (response.status === 409) {
      this.logger.log(`Realm ${realmName} already exists`);
      return;
    }

    if (!response.ok) {
      const errorText = await response.text();
      this.logger.error(`Failed to create realm ${realmName}: ${response.status} — ${errorText}`);
      throw new ServiceUnavailableException('Failed to create Keycloak realm');
    }

    this.logger.log(`Created Keycloak realm: ${realmName}`);

    // Create a confidential client in the new realm for the GRC API
    await this.createRealmClient(realmName, token);

    // Ensure all GRC roles exist in the new realm
    await this.syncRoles(realmName);
  }

  /**
   * Create the GRC API client in a realm.
   */
  private async createRealmClient(realm: string, token: string): Promise<void> {
    const url = `${this.config.url}/admin/realms/${realm}/clients`;

    const clientConfig = {
      clientId: this.config.clientId,
      name: 'GRC Platform API',
      enabled: true,
      protocol: 'openid-connect',
      publicClient: false,
      clientAuthenticatorType: 'client-secret',
      secret: this.config.clientSecret,
      standardFlowEnabled: true,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: true,
      redirectUris: ['*'], // Should be restricted in production
      webOrigins: [this.config.frontendUrl],
      attributes: {
        'pkce.code.challenge.method': 'S256',
      },
    };

    const response = await this.fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(clientConfig),
    });

    if (response.status === 409) {
      this.logger.log(`Client ${this.config.clientId} already exists in realm ${realm}`);
      return;
    }

    if (!response.ok) {
      this.logger.error(`Failed to create client in realm ${realm}: ${response.status}`);
    } else {
      this.logger.log(`Created client ${this.config.clientId} in realm ${realm}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Role Synchronization
  // ---------------------------------------------------------------------------

  /**
   * Ensure all GRC platform roles exist in the specified Keycloak realm.
   * Idempotent — safe to call multiple times.
   */
  async syncRoles(realm?: string): Promise<void> {
    const targetRealm = realm || this.config.realm;

    this.logger.log(`Syncing GRC roles to Keycloak realm: ${targetRealm}`);

    const results = await Promise.allSettled(
      GRC_ROLES.map((role) => this.createRealmRole(role, targetRealm)),
    );

    const failures = results.filter((r) => r.status === 'rejected');
    if (failures.length > 0) {
      this.logger.warn(
        `${failures.length}/${GRC_ROLES.length} role sync operations failed for realm ${targetRealm}`,
      );
    } else {
      this.logger.log(`All ${GRC_ROLES.length} GRC roles synced to realm ${targetRealm}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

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
          `Keycloak Admin API request timed out: ${url}`,
        );
      }
      throw new ServiceUnavailableException(
        `Keycloak Admin API request failed: ${(error as Error).message}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
