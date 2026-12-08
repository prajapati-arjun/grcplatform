/**
 * Tenant-context AsyncLocalStorage carrier.
 *
 * SECURITY — B2 fix.
 *
 * Before B2, `TenantContextInterceptor` called `prisma.setTenantContext(id)`
 * on a bare pooled connection at the start of each request and
 * `clearTenantContext()` at the end. The handler's subsequent Prisma calls
 * were NOT guaranteed to land on the same pool connection, so:
 *
 *   1. RLS could silently fail-closed (tenant var not present on the
 *      connection that actually ran the query).
 *   2. If `clearTenantContext` was skipped (exception paths, process
 *      crashes, background work), a later request borrowing the same
 *      pooled connection would inherit the previous tenant's session
 *      variable — a cross-tenant data leak.
 *
 * The new shape:
 *
 *   - The interceptor stores `{ tenantId }` in this AsyncLocalStorage
 *     for the lifetime of the request's async chain. Nothing is written
 *     to any database connection outside a transaction.
 *   - Callers that touch the database read `getCurrentTenantId()` and
 *     use `PrismaService.withTenantTransaction(id, fn)`, which opens a
 *     real `$transaction` and runs `SELECT set_current_tenant(${id})`
 *     on the transaction client. Because `set_current_tenant` uses
 *     `set_config(..., true)` (`is_local = true`), the setting is
 *     auto-cleared when the transaction commits or rolls back —
 *     there is no way for it to survive onto a pooled connection.
 *
 * This file deliberately carries only the tenant id, not a Prisma
 * client, so it can be imported from anywhere without risking a
 * circular dependency on the database layer.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

export interface TenantContext {
  readonly tenantId: string;
}

/**
 * Process-wide AsyncLocalStorage for the current request's tenant context.
 *
 * Populated by `TenantContextInterceptor` and read by consumers that
 * need to scope database work to the current tenant.
 */
export const tenantContextStore = new AsyncLocalStorage<TenantContext>();

/**
 * Returns the tenant id bound to the current async execution, or
 * `undefined` if the caller is outside a tenant-scoped request
 * (public endpoints, health checks, background bootstrap, etc.).
 */
export function getCurrentTenantId(): string | undefined {
  return tenantContextStore.getStore()?.tenantId;
}
