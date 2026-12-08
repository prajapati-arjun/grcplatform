import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-custom';
import { Request } from 'express';
import { PrismaService } from '../../../database/prisma.service';
import { KeycloakService, KeycloakJwtPayload } from './keycloak.service';
import { JwtPayload } from '../interfaces/jwt-payload.interface';

/**
 * Passport strategy that validates Keycloak-issued JWT tokens.
 *
 * Registered as 'keycloak' strategy — the JwtAuthGuard falls back to this
 * when the default 'jwt' strategy fails (i.e., the token was not signed
 * by the local JWT secret).
 */
@Injectable()
export class KeycloakStrategy extends PassportStrategy(Strategy, 'keycloak') {
  private readonly logger = new Logger(KeycloakStrategy.name);

  constructor(
    private readonly keycloakService: KeycloakService,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  /**
   * Extract and validate a Bearer token as a Keycloak JWT.
   * On success, returns a JwtPayload-compatible object that is set as request.user.
   */
  async validate(req: Request): Promise<JwtPayload> {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or malformed authorization header');
    }

    const token = authHeader.slice(7);
    if (!token) {
      throw new UnauthorizedException('Empty bearer token');
    }

    // Validate against Keycloak JWKS
    let kcPayload: KeycloakJwtPayload;
    try {
      kcPayload = await this.keycloakService.validateToken(token);
    } catch (error) {
      throw new UnauthorizedException(
        `Keycloak token validation failed: ${(error as Error).message}`,
      );
    }

    // Ensure the token has an email claim
    if (!kcPayload.email) {
      throw new UnauthorizedException('Keycloak token missing email claim');
    }

    // Look up the local user by keycloakId or email
    const user = await (this.prisma as any).user.findFirst({
      where: {
        OR: [
          { keycloakId: kcPayload.sub },
          { email: kcPayload.email.toLowerCase().trim() },
        ],
        isActive: true,
        deletedAt: null,
      },
    });

    if (!user) {
      throw new UnauthorizedException(
        'No local user account found for this Keycloak identity — SSO login required first',
      );
    }

    // Fetch tenant memberships
    const memberships = await (this.prisma as any).tenantMember.findMany({
      where: { userId: user.id, isActive: true },
      select: { tenantId: true, role: true },
    });

    const tenantIds = memberships.map((m: { tenantId: string }) => m.tenantId);
    const activeTenantId = user.tenantId || tenantIds[0] || '';
    const activeMembership = memberships.find(
      (m: { tenantId: string }) => m.tenantId === activeTenantId,
    );

    // Build JwtPayload-compatible return value
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: activeMembership?.role ?? user.role,
      tenantId: user.tenantId,
      activeTenantId,
      tenantIds,
      firstName: user.firstName,
      lastName: user.lastName,
      type: 'access',
    };

    return payload;
  }
}
