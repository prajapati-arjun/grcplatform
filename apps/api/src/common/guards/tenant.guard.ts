import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

export interface RequestWithTenant extends Request {
  user: {
    id: string;
    email: string;
    role: string;
    tenantId: string;
    activeTenantId: string;
    tenantIds: string[];
  };
  tenantId: string;
}

@Injectable()
export class TenantGuard implements CanActivate {
  private readonly logger = new Logger(TenantGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<RequestWithTenant>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User context not found');
    }

    // Extract tenant from JWT claims or X-Tenant-Id header
    const tenantIdFromHeader = (request as any).headers?.['x-tenant-id'] as string | undefined;
    const tenantId = tenantIdFromHeader ?? user.activeTenantId ?? user.tenantId;

    if (!tenantId) {
      throw new ForbiddenException('Tenant context is required');
    }

    // Validate user has access to the requested tenant
    const allowedTenants = user.tenantIds ?? [user.tenantId];
    if (!allowedTenants.includes(tenantId)) {
      this.logger.warn(
        `User ${user.id} attempted to access tenant ${tenantId} — not in allowed list`,
      );
      throw new ForbiddenException('Access to this tenant is not permitted');
    }

    // Attach resolved tenantId to request for downstream use
    request.tenantId = tenantId;

    return true;
  }
}
