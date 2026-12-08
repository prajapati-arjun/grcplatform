/**
 * Prisma RLS Extension (Prisma 5+ Client Extensions)
 *
 * This extension wraps every Prisma query in an interactive transaction
 * that first calls `SET LOCAL 'app.current_tenant_id' = '<tenantId>'`
 * to activate PostgreSQL Row-Level Security policies.
 *
 * Using `SET LOCAL` ensures the tenant context is scoped to the
 * transaction and automatically reset when the transaction completes.
 *
 * Usage:
 *   import { withRLS } from './prisma-rls.extension';
 *   const prisma = new PrismaClient();
 *   const tenantPrisma = prisma.$extends(withRLS(() => tenantId));
 */

import { Prisma, PrismaClient } from '@prisma/client';
import { Logger } from '@nestjs/common';

const logger = new Logger('PrismaRLSExtension');

/**
 * UUID v4 format validation regex.
 */
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tables that are exempt from RLS tenant filtering.
 */
const GLOBAL_MODELS = new Set([
  'Tenant',
  'User',
  'Requirement',
  'EvidenceVersion',
  'VendorResponse',
]);

/**
 * Creates a Prisma client extension that injects tenant context
 * into every database query via PostgreSQL session variables.
 *
 * This approach uses `$allOperations` to intercept all model queries,
 * wrapping each in an interactive transaction that sets the tenant ID
 * before executing the original query.
 *
 * @param getTenantId - A function returning the current tenant UUID string.
 *                      Typically reads from AsyncLocalStorage or request context.
 * @returns A Prisma client extension
 *
 * @example
 * ```typescript
 * // In a NestJS service or provider
 * const tenantPrisma = basePrisma.$extends(
 *   withRLS(() => cls.get('tenantId'))
 * );
 * ```
 */
export function withRLS(getTenantId: () => string | null | undefined) {
  return Prisma.defineExtension((client) => {
    return client.$extends({
      query: {
        $allModels: {
          async $allOperations({ model, operation, args, query }) {
            const tenantId = getTenantId();

            // Skip for global models
            if (model && GLOBAL_MODELS.has(model)) {
              return query(args);
            }

            // If no tenant context, let RLS block access (fail-closed)
            if (!tenantId) {
              logger.warn(
                `No tenant context for ${model}.${operation} — RLS will restrict access`,
              );
              return query(args);
            }

            // Validate UUID format
            if (!UUID_REGEX.test(tenantId)) {
              throw new Error(`Invalid tenant ID format: ${tenantId}`);
            }

            // Use $transaction to ensure SET LOCAL is scoped correctly.
            // SET LOCAL only persists for the duration of the transaction.
            const prismaClient = client as unknown as PrismaClient;

            return prismaClient.$transaction(async (tx) => {
              // Set tenant context for this transaction
              await tx.$executeRaw`SELECT set_current_tenant(${tenantId}::uuid)`;

              // Execute the original query within the same transaction
              // We need to re-execute against the transaction client
              return (tx as any)[uncapitalize(model!)][operation](args);
            });
          },
        },
      },
    });
  });
}

/**
 * Creates a tenant-scoped Prisma client for use within a request.
 *
 * This is a convenience wrapper that creates an extended Prisma client
 * already configured with the tenant context.
 *
 * @param prisma - The base Prisma client instance
 * @param tenantId - The tenant UUID to scope queries to
 * @returns An extended Prisma client with RLS tenant context
 *
 * @example
 * ```typescript
 * // In a NestJS interceptor or middleware
 * const scopedPrisma = createTenantClient(prisma, request.tenantId);
 * ```
 */
export function createTenantClient(prisma: PrismaClient, tenantId: string) {
  if (!UUID_REGEX.test(tenantId)) {
    throw new Error(`Invalid tenant ID format: ${tenantId}`);
  }

  return prisma.$extends(withRLS(() => tenantId));
}

/**
 * Executes a callback with tenant context set directly via $executeRaw.
 *
 * Use this for one-off operations or raw queries where the extension
 * approach is not applicable. Wraps everything in an interactive
 * transaction so SET LOCAL is properly scoped.
 *
 * @param prisma - The Prisma client instance
 * @param tenantId - The tenant UUID
 * @param callback - The function to execute within tenant context
 * @returns The result of the callback
 *
 * @example
 * ```typescript
 * const results = await withTenantContext(prisma, tenantId, async (tx) => {
 *   return tx.control.findMany();
 * });
 * ```
 */
export async function withTenantContext<T>(
  prisma: PrismaClient,
  tenantId: string,
  callback: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!UUID_REGEX.test(tenantId)) {
    throw new Error(`Invalid tenant ID format: ${tenantId}`);
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_current_tenant(${tenantId}::uuid)`;
    return callback(tx);
  });
}

/**
 * Utility: uncapitalize a string (Model -> model).
 * Used to map Prisma model names to their client accessors.
 */
function uncapitalize(str: string): string {
  return str.charAt(0).toLowerCase() + str.slice(1);
}
