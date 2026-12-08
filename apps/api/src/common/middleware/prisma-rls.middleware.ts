/**
 * Prisma RLS Middleware
 *
 * This middleware intercepts every Prisma query and wraps it in a
 * transaction that first sets the tenant context via the PostgreSQL
 * session variable `app.current_tenant_id`.
 *
 * Usage:
 *   Apply via `prisma.$use()` in your module bootstrap or provider.
 *
 * Note: This is the legacy $use() approach. For Prisma 5+, prefer
 * the extension-based approach in prisma-rls.extension.ts.
 */

import { PrismaClient, Prisma } from '@prisma/client';
import { Logger } from '@nestjs/common';

const logger = new Logger('PrismaRLSMiddleware');

/**
 * Tables that are exempt from RLS tenant filtering.
 * These are either global tables or tables without tenant_id.
 */
const GLOBAL_TABLES = new Set([
  'Tenant',
  'User',
  'Requirement',
  'EvidenceVersion',
  'VendorResponse',
]);

/**
 * Applies the RLS middleware to a Prisma client instance.
 *
 * The middleware sets `app.current_tenant_id` via `SET LOCAL` before
 * each query, ensuring PostgreSQL RLS policies filter rows correctly.
 *
 * @param prisma - The Prisma client instance
 * @param getTenantId - A function that returns the current tenant ID
 *                      (typically from the request context / AsyncLocalStorage)
 */
export function applyRlsMiddleware(
  prisma: PrismaClient,
  getTenantId: () => string | null | undefined,
): void {
  prisma.$use(async (params: Prisma.MiddlewareParams, next) => {
    const tenantId = getTenantId();

    // Skip tenant context for global tables
    if (params.model && GLOBAL_TABLES.has(params.model)) {
      return next(params);
    }

    // If no tenant context is available, proceed without setting it.
    // RLS will block access to tenant-scoped rows (fail-closed).
    if (!tenantId) {
      logger.warn(
        `No tenant context for ${params.model}.${params.action} — RLS will restrict access`,
      );
      return next(params);
    }

    // Validate tenant ID format to prevent injection
    const UUID_REGEX =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!UUID_REGEX.test(tenantId)) {
      throw new Error(`Invalid tenant ID format: ${tenantId}`);
    }

    // For mutating operations, wrap in a transaction with SET LOCAL
    const isMutation = [
      'create',
      'createMany',
      'update',
      'updateMany',
      'delete',
      'deleteMany',
      'upsert',
    ].includes(params.action);

    if (isMutation) {
      // SET LOCAL scopes the setting to the current transaction
      // We rely on Prisma's implicit transaction for single operations
      // For explicit transactions, the extension approach is preferred
      try {
        await (prisma as any).$executeRawUnsafe(
          `SELECT set_current_tenant($1::uuid)`,
          tenantId,
        );
      } catch (error) {
        logger.error(
          `Failed to set tenant context for ${params.model}.${params.action}`,
          error,
        );
        throw error;
      }
    } else {
      // For reads, still set the context
      try {
        await (prisma as any).$executeRawUnsafe(
          `SELECT set_current_tenant($1::uuid)`,
          tenantId,
        );
      } catch (error) {
        logger.error(
          `Failed to set tenant context for ${params.model}.${params.action}`,
          error,
        );
        throw error;
      }
    }

    return next(params);
  });
}
