import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  INestApplication,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
        { emit: 'stdout', level: 'info' },
      ],
      errorFormat: 'colorless',
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log('Database connection established');

      // Log slow queries in development
      if (process.env.NODE_ENV !== 'production') {
        // @ts-expect-error Prisma event typing
        this.$on('query', (event: { query: string; duration: number }) => {
          if (event.duration > 1000) {
            this.logger.warn(`Slow query (${event.duration}ms): ${event.query}`);
          }
        });
      }

      // @ts-expect-error Prisma event typing
      this.$on('error', (event: { message: string; target: string }) => {
        this.logger.error(`Prisma error: ${event.message}`, { target: event.target });
      });
    } catch (error) {
      this.logger.error('Failed to connect to database', error);
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Database connection closed');
  }

  /**
   * Enable graceful shutdown hooks for NestJS applications.
   * Call this in main.ts before app.listen().
   */
  enableShutdownHooks(app: INestApplication): void {
    process.on('beforeExit', () => {
      void app.close();
    });
  }

  /**
   * Sets the tenant context for Row-Level Security (RLS) in PostgreSQL.
   *
   * SECURITY (B1): Uses the parameterized `set_current_tenant(uuid)` helper
   * installed by migration 20260320000001_add_rls_policies. The `::uuid`
   * cast rejects any value that is not a well-formed UUID, blocking
   * SQL-injection payloads at the database boundary. Never replace this
   * with `$executeRawUnsafe`.
   *
   * @deprecated SECURITY (B2): Calling this on the bare `PrismaService`
   * runs `set_current_tenant` on a pooled connection. Because the helper
   * uses `set_config(..., true)` (`is_local = true`), the setting is
   * scoped to the current transaction — which does not exist when called
   * this way, so the setting either does nothing or leaks onto the
   * connection and can bleed into the next request that borrows it.
   *
   * Use {@link withTenantTransaction} instead for every request-scoped
   * database operation. This method is retained only for backwards
   * compatibility and for use inside an explicit `$transaction` caller
   * that passes its own transaction client — not the bare service.
   *
   * @param tenantId - The UUID of the current tenant
   */
  async setTenantContext(tenantId: string): Promise<void> {
    await this.$executeRaw`SELECT set_current_tenant(${tenantId}::uuid)`;
  }

  /**
   * Clears the tenant context.
   *
   * SECURITY (B1): Uses `set_config` with an empty string (no parameter
   * interpolation). The literal SQL contains no user-controlled values.
   *
   * @deprecated SECURITY (B2): Like {@link setTenantContext}, running
   * this on a bare pooled connection is a no-op at best and a leak at
   * worst. Prefer {@link withTenantTransaction}, where PostgreSQL auto-
   * clears the `SET LOCAL` at transaction end.
   */
  async clearTenantContext(): Promise<void> {
    await this.$executeRaw`SELECT set_config('app.current_tenant_id', '', false)`;
  }

  /**
   * @deprecated SECURITY (B2): Wraps {@link setTenantContext} /
   * {@link clearTenantContext} around a callback on the bare service,
   * inheriting the pool-connection leak described above. Use
   * {@link withTenantTransaction} instead.
   */
  async withTenantContext<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
    await this.setTenantContext(tenantId);
    try {
      return await fn();
    } finally {
      await this.clearTenantContext();
    }
  }

  /**
   * Runs `fn` inside a `$transaction` that has the tenant context set via
   * `set_current_tenant(uuid)` on the same connection as the callback's
   * queries.
   *
   * SECURITY (B2): This is the only API that reliably binds tenant
   * context to the handler's database work.
   *
   *   - The `$transaction` checks out a single pooled connection and
   *     returns a `TransactionClient` (`tx`). Every query issued against
   *     `tx` runs on that same connection.
   *   - `set_current_tenant` uses `set_config(..., true)` — PostgreSQL's
   *     `SET LOCAL` — so the session variable is scoped to this
   *     transaction. When it commits or rolls back, the setting is
   *     automatically cleared by the database. There is no window in
   *     which another request can inherit our tenant id.
   *   - The UUID cast rejects malformed input at the database boundary.
   *
   * Always prefer this helper over {@link setTenantContext} /
   * {@link clearTenantContext} for request-scoped work.
   *
   * @example
   * ```ts
   * await prisma.withTenantTransaction(tenantId, async (tx) => {
   *   return tx.control.findMany();
   * });
   * ```
   */
  async withTenantTransaction<T>(
    tenantId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_current_tenant(${tenantId}::uuid)`;
      return fn(tx);
    });
  }

  /**
   * Health check — returns true if database is reachable.
   */
  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
