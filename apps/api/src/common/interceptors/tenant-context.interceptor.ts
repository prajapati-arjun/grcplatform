import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tenantContextStore } from '../context/tenant-context.store';

/**
 * Binds the resolved tenant id to an AsyncLocalStorage for the lifetime
 * of the request.
 *
 * SECURITY (B2):
 *
 * The previous implementation called `prisma.setTenantContext(id)` on the
 * bare `PrismaService` before `next.handle()` and `prisma.clearTenantContext()`
 * afterwards. That pattern is broken in two ways:
 *
 *   1. `set_current_tenant` uses `set_config(..., true)` — it only sticks
 *      inside a transaction. Running it on a bare connection either
 *      no-ops or leaks the setting onto the pooled connection.
 *   2. The handler's Prisma calls are not guaranteed to reuse the same
 *      pooled connection where the variable was set. RLS would then
 *      fail-closed at best, and at worst a subsequent request borrowing
 *      the still-tainted connection would inherit this tenant id.
 *
 * The fix moves request-scoped tenant binding off the connection pool
 * entirely. We carry the tenant id in `tenantContextStore` (an
 * `AsyncLocalStorage`). Database call sites that need it must use
 * `PrismaService.withTenantTransaction(id, tx => ...)`, which opens a
 * real `$transaction` and issues `SELECT set_current_tenant(${id})` on
 * the transaction client — guaranteeing both connection affinity and
 * auto-cleanup at transaction end.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TenantContextInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as
      | { tenantId?: string; activeTenantId?: string }
      | undefined;

    // Resolve tenant ID from request context in priority order:
    //   1. already-set request.tenantId (e.g. populated upstream by auth)
    //   2. JWT-derived active tenant for the authenticated user
    //   3. JWT-derived home tenant
    //   4. explicit X-Tenant-Id header (only honored when no auth context
    //      has already pinned one — the header cannot override a JWT)
    const tenantId =
      request.tenantId ??
      user?.activeTenantId ??
      user?.tenantId ??
      (request.headers?.['x-tenant-id'] as string | undefined);

    if (!tenantId) {
      // No tenant context — proceed without binding (public endpoints,
      // health checks, auth callbacks, etc.). Any downstream DB call
      // that requires a tenant will fail-closed via RLS.
      return next.handle();
    }

    // Mirror the resolved id onto the request for legacy consumers
    // (controllers that read `req.tenantId` directly).
    request.tenantId = tenantId;

    // Run the rest of the request chain inside the AsyncLocalStorage
    // scope. No database connection is touched here — the tenant id is
    // only bound to the current async context. The actual `SET LOCAL`
    // happens lazily, on a per-transaction basis, when a caller reaches
    // for `prisma.withTenantTransaction(...)`.
    return new Observable((subscriber) => {
      tenantContextStore.run({ tenantId }, () => {
        next.handle().subscribe({
          next: (value) => subscriber.next(value),
          error: (err) => subscriber.error(err),
          complete: () => subscriber.complete(),
        });
      });
    });
  }
}
