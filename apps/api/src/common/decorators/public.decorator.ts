import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marks a route as publicly accessible — bypasses JWT and tenant guards.
 *
 * @example
 * @Public()
 * @Post('auth/login')
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
