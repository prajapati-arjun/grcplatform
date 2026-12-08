export interface JwtPayload {
  /** User ID */
  sub: string;
  /** User email */
  email: string;
  /** User role in the current tenant */
  role: string;
  /** Primary tenant ID */
  tenantId: string;
  /** Currently active tenant (may differ after tenant switch) */
  activeTenantId: string;
  /** All tenant IDs the user belongs to */
  tenantIds: string[];
  /** User's first name */
  firstName?: string;
  /** User's last name */
  lastName?: string;
  /** Keycloak subject ID (present for SSO-authenticated users) */
  keycloakSub?: string;
  /** Authentication source: 'local' | 'keycloak' */
  authSource?: 'local' | 'keycloak';
  /** Token type: 'access' | 'refresh' */
  type: 'access' | 'refresh';
  /** Issued at (unix timestamp) */
  iat?: number;
  /** Expiry (unix timestamp) */
  exp?: number;
}

export interface RefreshTokenPayload {
  sub: string;
  email: string;
  tenantId: string;
  type: 'refresh';
  iat?: number;
  exp?: number;
}
