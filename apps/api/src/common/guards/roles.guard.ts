import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { DENY_ADMIN_BYPASS_KEY } from '../decorators/deny-admin-bypass.decorator';

/**
 * Role identifiers used throughout controllers. These MUST match the `code`
 * column on the seeded `Role` rows — the dev-auth and Keycloak strategies
 * stamp the JWT with `Role.code` verbatim, so any drift between this enum
 * and the DB produces silent 403s.
 *
 * Legacy aliases (`TENANT_ADMIN`, `COMPLIANCE_MANAGER`, `READ_ONLY`) are
 * kept for backwards compat with controllers that haven't been updated yet —
 * they're normalised to their canonical equivalents inside the guard.
 */
export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  GRC_ADMIN = 'GRC_ADMIN',
  AUDITOR = 'AUDITOR',
  CONTROL_OWNER = 'CONTROL_OWNER',
  EXECUTIVE_VIEWER = 'EXECUTIVE_VIEWER',
  // Legacy aliases retained so existing @Roles(...) decorators keep compiling.
  // They are mapped to canonical codes in ROLE_ALIASES below.
  TENANT_ADMIN = 'TENANT_ADMIN',
  COMPLIANCE_MANAGER = 'COMPLIANCE_MANAGER',
  READ_ONLY = 'READ_ONLY',
}

/**
 * Maps legacy role labels onto the canonical codes emitted by the seed.
 * `GRC_ADMIN` satisfies every alias that used to mean "tenant admin"; the
 * permissions payload on a GRC_ADMIN user covers all of them.
 */
const ROLE_ALIASES: Record<string, string[]> = {
  TENANT_ADMIN: ['GRC_ADMIN'],
  COMPLIANCE_MANAGER: ['GRC_ADMIN'],
  READ_ONLY: ['EXECUTIVE_VIEWER'],
};

/**
 * Returns true if the user's actual role satisfies the required role —
 * either directly or via the alias table.
 */
function roleMatches(userRole: string, requiredRole: string): boolean {
  if (userRole === requiredRole) return true;
  const aliases = ROLE_ALIASES[requiredRole];
  return aliases ? aliases.includes(userRole) : false;
}

@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Skip if route is public
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No specific roles required — any authenticated user is allowed
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as { id: string; role: UserRole; email: string } | undefined;

    if (!user) {
      throw new ForbiddenException('User context not found');
    }

    // SUPER_ADMIN bypasses all role checks. This is a platform-level
    // escape hatch; every SUPER_ADMIN action is logged in the activity trail.
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    // GRC_ADMIN normally bypasses as a tenant-level admin, BUT routes marked
    // @DenyAdminBypass() (sensitive operations requiring explicit capability
    // or segregation of duties) force GRC_ADMIN through the standard
    // @Roles() check like any other user.
    const denyAdminBypass = this.reflector.getAllAndOverride<boolean>(
      DENY_ADMIN_BYPASS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (user.role === UserRole.GRC_ADMIN && !denyAdminBypass) {
      return true;
    }

    const hasRole = requiredRoles.some((r) => roleMatches(user.role, r));

    if (!hasRole) {
      this.logger.warn(
        `Access denied for user ${user.id} (role: ${user.role}). Required: ${requiredRoles.join(', ')}`,
      );
      throw new ForbiddenException(
        `Insufficient permissions. Required role(s): ${requiredRoles.join(', ')}`,
      );
    }

    return true;
  }
}
