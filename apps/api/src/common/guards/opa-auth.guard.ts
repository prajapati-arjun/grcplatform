import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { OPA_RESOURCE_KEY, OPA_ACTION_KEY } from '../decorators/opa-policy.decorator';
import { OpaClientService, OpaInput } from '../services/opa-client.service';
import { UserRole } from './roles.guard';

// ────────────────────────────────────────────────────────────────
// HTTP method → OPA action mapping
// ────────────────────────────────────────────────────────────────

const HTTP_METHOD_ACTION_MAP: Record<string, string> = {
  GET: 'read',
  HEAD: 'read',
  OPTIONS: 'read',
  POST: 'write',
  PUT: 'write',
  PATCH: 'write',
  DELETE: 'delete',
};

// ────────────────────────────────────────────────────────────────
// Guard
// ────────────────────────────────────────────────────────────────

@Injectable()
export class OpaAuthGuard implements CanActivate {
  private readonly logger = new Logger(OpaAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly opaClient: OpaClientService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // ── 1. Skip public routes ──────────────────────────────────
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    // ── 2. Extract user from request ───────────────────────────
    const request = context.switchToHttp().getRequest();
    const user = request.user as
      | {
          id: string;
          email: string;
          role: string;
          tenantId: string;
          activeTenantId?: string;
        }
      | undefined;

    if (!user) {
      throw new ForbiddenException('User context not found');
    }

    // ── 3. Resolve resource type from decorator metadata ───────
    const resourceType = this.reflector.getAllAndOverride<string | undefined>(
      OPA_RESOURCE_KEY,
      [context.getHandler(), context.getClass()],
    );

    // If no @OpaResource decorator is present, this guard has
    // nothing to evaluate — defer to other guards (e.g. RolesGuard).
    if (!resourceType) {
      return true;
    }

    // ── 4. Resolve action ──────────────────────────────────────
    const actionOverride = this.reflector.getAllAndOverride<string | undefined>(
      OPA_ACTION_KEY,
      [context.getHandler(), context.getClass()],
    );

    const httpMethod = request.method?.toUpperCase() ?? 'GET';
    const action = actionOverride ?? HTTP_METHOD_ACTION_MAP[httpMethod] ?? 'read';

    // ── 5. Build OPA input ─────────────────────────────────────
    const tenantId = request.tenantId ?? user.activeTenantId ?? user.tenantId;
    const resourceId = request.params?.id as string | undefined;

    const opaInput: OpaInput = {
      user: {
        id: user.id,
        tenant_id: tenantId,
        role: user.role,
        email: user.email,
      },
      resource: {
        tenant_id: tenantId,
        type: resourceType,
        ...(resourceId && { id: resourceId }),
      },
      action,
    };

    // ── 6. Evaluate via OPA ────────────────────────────────────
    const result = await this.opaClient.evaluate('grc/authz', opaInput);

    // ── 7. Fallback: if OPA is unavailable, use local role check
    if (result === null) {
      this.logger.warn(
        `OPA unavailable — falling back to local role check for user ${user.id}`,
      );
      return this.localRoleCheck(context, user.role as UserRole);
    }

    // ── 8. Enforce decision ────────────────────────────────────
    if (!result.allow) {
      const reason = result.violations?.length
        ? result.violations.join('; ')
        : result.reason ?? 'Policy denied access';

      this.logger.warn(
        `OPA denied access for user ${user.id} (role: ${user.role}) ` +
          `on ${action} ${resourceType}: ${reason}`,
      );

      throw new ForbiddenException(reason);
    }

    // Attach OPA decision metadata to request for audit logging
    request.opaDecision = {
      allow: result.allow,
      reason: result.reason,
      policy: 'grc/authz',
    };

    return true;
  }

  // ──────────────────────────────────────────────────────────────
  // Local fallback — mirrors the existing RolesGuard logic
  // ──────────────────────────────────────────────────────────────

  private localRoleCheck(context: ExecutionContext, userRole: UserRole): boolean {
    // SUPER_ADMIN always passes
    if (userRole === UserRole.SUPER_ADMIN) {
      return true;
    }

    // Check @Roles() metadata if present
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No role restriction → allow
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const hasRole = requiredRoles.includes(userRole);

    if (!hasRole) {
      this.logger.warn(
        `Local role fallback denied: user role "${userRole}" not in [${requiredRoles.join(', ')}]`,
      );
      throw new ForbiddenException(
        `Insufficient permissions. Required role(s): ${requiredRoles.join(', ')}`,
      );
    }

    return true;
  }
}
