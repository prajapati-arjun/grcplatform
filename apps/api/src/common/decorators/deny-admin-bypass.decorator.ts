import { SetMetadata } from '@nestjs/common';

/**
 * Opt a specific route OUT of the GRC_ADMIN shortcut in RolesGuard.
 *
 * By default `GRC_ADMIN` bypasses every `@Roles()` check, which is convenient
 * for tenant-scoped administration but unsafe for endpoints that demand
 * segregation of duties (approving exceptions you requested, signing off on
 * findings you opened, deleting evidence you uploaded).
 *
 * Decorating a handler or controller with `@DenyAdminBypass()` forces
 * GRC_ADMIN through the explicit `@Roles()` list like every other user.
 * SUPER_ADMIN still bypasses — that bypass is platform-level, not
 * tenant-level, and every SUPER_ADMIN action is logged.
 *
 * @example
 *   @Post(':id/approve')
 *   @Roles(UserRole.AUDITOR)
 *   @DenyAdminBypass()
 *   approve(@Param('id') id: string) { ... }
 */
export const DENY_ADMIN_BYPASS_KEY = 'denyAdminBypass';
export const DenyAdminBypass = () => SetMetadata(DENY_ADMIN_BYPASS_KEY, true);
