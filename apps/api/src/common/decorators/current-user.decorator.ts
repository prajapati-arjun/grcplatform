import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface CurrentUserPayload {
  id: string;
  email: string;
  role: string;
  tenantId: string;
  activeTenantId: string;
  tenantIds: string[];
  firstName?: string;
  lastName?: string;
}

/**
 * Parameter decorator that extracts the authenticated user from the request.
 *
 * @example
 * async getProfile(@CurrentUser() user: CurrentUserPayload) { ... }
 * async getProfile(@CurrentUser('id') userId: string) { ... }
 */
export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as CurrentUserPayload;

    if (!user) return null;

    return data ? user[data] : user;
  },
);
