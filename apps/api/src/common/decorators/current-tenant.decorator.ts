import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/**
 * Parameter decorator that extracts the active tenant ID from the request.
 * Resolves from (in order): request.tenantId, user.activeTenantId, user.tenantId
 *
 * @example
 * async listControls(@CurrentTenant() tenantId: string) { ... }
 */
export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    return (
      request.tenantId ??
      request.user?.activeTenantId ??
      request.user?.tenantId ??
      ''
    );
  },
);
