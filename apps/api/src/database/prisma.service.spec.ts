/**
 * Unit tests — PrismaService tenant-context safety.
 *
 * B1 regression test: the tenant-context setter MUST NEVER use
 * `$executeRawUnsafe` with string interpolation. All tenant values must flow
 * through Prisma's parameterized tagged-template `$executeRaw`, and the SQL
 * must go through the `set_current_tenant(uuid)` helper so Postgres rejects
 * non-UUID payloads at the database boundary.
 *
 * Before the fix (commit replacing `$executeRawUnsafe` → `$executeRaw`),
 * this suite fails because `setTenantContext` still calls the unsafe path.
 */

import { PrismaService } from './prisma.service';

describe('PrismaService — tenant-context safety (B1)', () => {
  let service: PrismaService;
  let executeRawSpy: jest.SpyInstance;
  let executeRawUnsafeSpy: jest.SpyInstance;

  beforeEach(() => {
    service = new PrismaService();
    // Prisma's $executeRaw/$executeRawUnsafe would otherwise try to connect
    // to the database. We stub them so we can inspect the call shape.
    executeRawSpy = jest
      .spyOn(service, '$executeRaw' as never)
      .mockResolvedValue(1 as never);
    executeRawUnsafeSpy = jest
      .spyOn(service, '$executeRawUnsafe' as never)
      .mockResolvedValue(1 as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('setTenantContext', () => {
    it('uses the parameterized $executeRaw tagged template, not $executeRawUnsafe', async () => {
      await service.setTenantContext('00000000-0000-0000-0000-000000000001');

      expect(executeRawUnsafeSpy).not.toHaveBeenCalled();
      expect(executeRawSpy).toHaveBeenCalledTimes(1);
    });

    it('routes the tenant id through the set_current_tenant(uuid) helper with a bound parameter', async () => {
      const tenantId = '11111111-1111-1111-1111-111111111111';
      await service.setTenantContext(tenantId);

      // $executeRaw tagged template: first arg is a TemplateStringsArray,
      // substituted values follow. Prisma binds values as query parameters,
      // it never interpolates them into the SQL string.
      const [strings, ...values] = executeRawSpy.mock.calls[0];
      const rawSql = (strings as TemplateStringsArray).raw.join('?');

      expect(rawSql).toContain('set_current_tenant');
      expect(rawSql).toContain('::uuid');
      expect(values).toEqual([tenantId]);
      // The raw SQL must NEVER contain the tenant id — it must be a bound param.
      expect(rawSql).not.toContain(tenantId);
    });

    it('does not interpolate a SQL-injection payload into the raw SQL', async () => {
      const injection = "'; DROP TABLE users; --";
      await service.setTenantContext(injection);

      expect(executeRawUnsafeSpy).not.toHaveBeenCalled();
      const [strings, ...values] = executeRawSpy.mock.calls[0];
      const rawSql = (strings as TemplateStringsArray).raw.join('?');

      // The payload must be bound as a parameter — ::uuid cast will reject it
      // at the DB. The raw SQL must not contain the payload.
      expect(rawSql).not.toContain('DROP TABLE');
      expect(rawSql).not.toContain(injection);
      expect(values).toEqual([injection]);
    });
  });

  describe('clearTenantContext', () => {
    it('uses $executeRaw with a static SQL literal (no interpolation, no unsafe path)', async () => {
      await service.clearTenantContext();

      expect(executeRawUnsafeSpy).not.toHaveBeenCalled();
      expect(executeRawSpy).toHaveBeenCalledTimes(1);

      const [strings, ...values] = executeRawSpy.mock.calls[0];
      const rawSql = (strings as TemplateStringsArray).raw.join('?');

      expect(rawSql).toContain("set_config('app.current_tenant_id'");
      // No substituted values — the SQL is a pure literal.
      expect(values).toEqual([]);
    });
  });

  describe('guardrail', () => {
    it('never invokes $executeRawUnsafe across the tenant-context API', async () => {
      await service.setTenantContext('22222222-2222-2222-2222-222222222222');
      await service.clearTenantContext();
      await service.setTenantContext('33333333-3333-3333-3333-333333333333');

      expect(executeRawUnsafeSpy).not.toHaveBeenCalled();
    });
  });
});

/**
 * Unit tests — withTenantTransaction (B2 regression).
 *
 * B2 locks in that request-scoped tenant binding happens inside a
 * real `$transaction`:
 *
 *   - `$transaction` pins a single pooled connection for the duration
 *     of the callback, guaranteeing that every query on `tx` runs on
 *     the same connection where tenant context was set.
 *   - The tenant id is bound via `SELECT set_current_tenant(${id}::uuid)`
 *     on the transaction client, NOT on the bare PrismaService. The
 *     helper's `set_config(..., true)` is a `SET LOCAL`, which
 *     PostgreSQL auto-clears when the transaction ends — eliminating
 *     the cross-request leak that existed before B2.
 *
 * Before the fix (when `withTenantContext` used bare set/clear on the
 * shared pool connection), these tests fail because `$transaction` is
 * never called.
 */
describe('PrismaService — withTenantTransaction (B2)', () => {
  let service: PrismaService;
  let transactionSpy: jest.SpyInstance;
  let setTenantContextSpy: jest.SpyInstance;

  beforeEach(() => {
    service = new PrismaService();
    setTenantContextSpy = jest
      .spyOn(service, 'setTenantContext')
      .mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('opens a $transaction rather than setting context on the bare client', async () => {
    const tenantId = '66666666-6666-6666-6666-666666666666';
    const txExecuteRaw = jest.fn().mockResolvedValue(1);
    const fakeTx = { $executeRaw: txExecuteRaw } as any;

    transactionSpy = jest
      .spyOn(service, '$transaction' as never)
      .mockImplementation(((cb: (tx: any) => Promise<unknown>) =>
        cb(fakeTx)) as never);

    const result = await service.withTenantTransaction(tenantId, async (tx) => {
      expect(tx).toBe(fakeTx);
      return 'handler-result';
    });

    expect(result).toBe('handler-result');
    expect(transactionSpy).toHaveBeenCalledTimes(1);
    // The bare setTenantContext must NEVER be called from
    // withTenantTransaction — that is the connection leak we are
    // protecting against.
    expect(setTenantContextSpy).not.toHaveBeenCalled();
  });

  it('binds the tenant id on the transaction client via set_current_tenant(uuid)', async () => {
    const tenantId = '77777777-7777-7777-7777-777777777777';
    const txExecuteRaw = jest.fn().mockResolvedValue(1);
    const fakeTx = { $executeRaw: txExecuteRaw } as any;

    transactionSpy = jest
      .spyOn(service, '$transaction' as never)
      .mockImplementation(((cb: (tx: any) => Promise<unknown>) =>
        cb(fakeTx)) as never);

    await service.withTenantTransaction(tenantId, async () => 'ok');

    expect(txExecuteRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = txExecuteRaw.mock.calls[0];
    const rawSql = (strings as TemplateStringsArray).raw.join('?');

    expect(rawSql).toContain('set_current_tenant');
    expect(rawSql).toContain('::uuid');
    // The tenant id must travel as a bound parameter — the literal SQL
    // must never contain the value.
    expect(rawSql).not.toContain(tenantId);
    expect(values).toEqual([tenantId]);
  });

  it('binds the tenant id BEFORE executing the callback', async () => {
    const tenantId = '88888888-8888-8888-8888-888888888888';
    const callOrder: string[] = [];
    const txExecuteRaw = jest.fn().mockImplementation(async () => {
      callOrder.push('set_current_tenant');
      return 1;
    });
    const fakeTx = { $executeRaw: txExecuteRaw } as any;

    transactionSpy = jest
      .spyOn(service, '$transaction' as never)
      .mockImplementation(((cb: (tx: any) => Promise<unknown>) =>
        cb(fakeTx)) as never);

    await service.withTenantTransaction(tenantId, async () => {
      callOrder.push('handler');
      return 'ok';
    });

    expect(callOrder).toEqual(['set_current_tenant', 'handler']);
  });

  it('propagates handler errors and relies on $transaction to roll back', async () => {
    const tenantId = '99999999-9999-9999-9999-999999999999';
    const txExecuteRaw = jest.fn().mockResolvedValue(1);
    const fakeTx = { $executeRaw: txExecuteRaw } as any;
    const boom = new Error('handler exploded');

    transactionSpy = jest
      .spyOn(service, '$transaction' as never)
      .mockImplementation((async (cb: (tx: any) => Promise<unknown>) => {
        // Mimic Prisma's behaviour: rethrow the handler error so the
        // transaction is rolled back and SET LOCAL is discarded.
        return cb(fakeTx);
      }) as never);

    await expect(
      service.withTenantTransaction(tenantId, async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);

    expect(transactionSpy).toHaveBeenCalledTimes(1);
    // No bare-connection writes happened.
    expect(setTenantContextSpy).not.toHaveBeenCalled();
  });
});
