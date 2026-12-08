import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../guards/roles.guard';

export const ROLES_KEY = 'roles';

/**
 * Restrict a route to users with specific roles.
 *
 * @example
 * @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER)
 * @Get('sensitive-route')
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
