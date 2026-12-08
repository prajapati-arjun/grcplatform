/**
 * Unit tests — TenantContextInterceptor (B2 regression).
 *
 * These tests lock in the structural properties of the fix:
 *
 *   1. The interceptor MUST NOT reach for `prisma.setTenantContext(...)`
 *      on a bare, pooled connection. Doing so is the root-cause of the
 *      cross-request tenant leak described in the audit.
 *   2. The interceptor MUST bind the resolved tenant id to the
 *      `AsyncLocalStorage` carrier for the lifetime of `next.handle()`.
 *   3. The interceptor MUST NOT override an already-set tenant id with
 *      an attacker-controlled `X-Tenant-Id` header when a JWT has
 *      already pinned one.
 *
 * Before the fix, these tests fail because the old interceptor calls
 * `prisma.setTenantContext`/`clearTenantContext` on a shared pool
 * connection and does not populate AsyncLocalStorage.
 */

import { of, lastValueFrom } from 'rxjs';
import { TenantContextInterceptor } from './tenant-context.interceptor';
import {
  getCurrentTenantId,
  tenantContextStore,
} from '../context/tenant-context.store';

type MockPrisma = {
  setTenantContext: jest.Mock;
  clearTenantContext: jest.Mock;
  withTenantContext: jest.Mock;
  withTenantTransaction: jest.Mock;
};

function makePrismaMock(): MockPrisma {
  return {
    setTenantContext: jest.fn().mockResolvedValue(undefined),
    clearTenantContext: jest.fn().mockResolvedValue(undefined),
    withTenantContext: jest.fn(),
    withTenantTransaction: jest.fn(),
  };
}

function makeContext(request: Record<string, unknown>): any {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
    }),
  };
}

describe('TenantContextInterceptor — pool-safety (B2)', () => {
  let interceptor: TenantContextInterceptor;
  let prisma: MockPrisma;

  beforeEach(() => {
    prisma = makePrismaMock();
    // The new interceptor does not depend on PrismaService, but we
    // construct it defensively to catch any accidental reintroduction
    // of the old DI signature.
    interceptor = new (TenantContextInterceptor as unknown as new (
      p?: MockPrisma,
    ) => TenantContextInterceptor)(prisma);
  });

  it('does NOT call prisma.setTenantContext on the bare connection', async () => {
    const tenantId = '00000000-0000-0000-0000-000000000001';
    const request: Record<string, unknown> = {
      user: { activeTenantId: tenantId },
      headers: {},
    };

    await lastValueFrom(
      interceptor.intercept(makeContext(request), {
        handle: () => of('ok'),
      } as any),
    );

    expect(prisma.setTenantContext).not.toHaveBeenCalled();
    expect(prisma.clearTenantContext).not.toHaveBeenCalled();
    expect(prisma.withTenantContext).not.toHaveBeenCalled();
  });

  it('binds the resolved tenant id to the AsyncLocalStorage during next.handle()', async () => {
    const tenantId = '11111111-1111-1111-1111-111111111111';
    const request: Record<string, unknown> = {
      user: { activeTenantId: tenantId },
      headers: {},
    };

    let observedDuringHandle: string | undefined;
    const observed$ = interceptor.intercept(makeContext(request), {
      handle: () => {
        observedDuringHandle = getCurrentTenantId();
        return of('ok');
      },
    } as any);

    await lastValueFrom(observed$);

    expect(observedDuringHandle).toBe(tenantId);
    // After the request chain completes, the ALS scope has ended — the
    // tenant id must not be visible outside it.
    expect(tenantContextStore.getStore()).toBeUndefined();
  });

  it('prefers JWT-derived tenant over X-Tenant-Id header', async () => {
    const jwtTenant = '22222222-2222-2222-2222-222222222222';
    const attackerTenant = '33333333-3333-3333-3333-333333333333';
    const request: Record<string, unknown> = {
      user: { activeTenantId: jwtTenant },
      headers: { 'x-tenant-id': attackerTenant },
    };

    let observedDuringHandle: string | undefined;
    await lastValueFrom(
      interceptor.intercept(makeContext(request), {
        handle: () => {
          observedDuringHandle = getCurrentTenantId();
          return of('ok');
        },
      } as any),
    );

    expect(observedDuringHandle).toBe(jwtTenant);
    expect(observedDuringHandle).not.toBe(attackerTenant);
  });

  it('proceeds without binding when no tenant id can be resolved', async () => {
    const request: Record<string, unknown> = {
      user: undefined,
      headers: {},
    };

    let observedDuringHandle: string | undefined = 'sentinel';
    await lastValueFrom(
      interceptor.intercept(makeContext(request), {
        handle: () => {
          observedDuringHandle = getCurrentTenantId();
          return of('ok');
        },
      } as any),
    );

    expect(observedDuringHandle).toBeUndefined();
    expect(prisma.setTenantContext).not.toHaveBeenCalled();
  });

  it('does not leak tenant context between sequential requests on the same event loop', async () => {
    const tenantA = '44444444-4444-4444-4444-444444444444';
    const tenantB = '55555555-5555-5555-5555-555555555555';

    const seenInA: Array<string | undefined> = [];
    const seenInB: Array<string | undefined> = [];

    await lastValueFrom(
      interceptor.intercept(
        makeContext({ user: { activeTenantId: tenantA }, headers: {} }),
        {
          handle: () => {
            seenInA.push(getCurrentTenantId());
            return of('A');
          },
        } as any,
      ),
    );

    // Between requests there is no tenant context bound.
    expect(getCurrentTenantId()).toBeUndefined();

    await lastValueFrom(
      interceptor.intercept(
        makeContext({ user: { activeTenantId: tenantB }, headers: {} }),
        {
          handle: () => {
            seenInB.push(getCurrentTenantId());
            return of('B');
          },
        } as any,
      ),
    );

    expect(seenInA).toEqual([tenantA]);
    expect(seenInB).toEqual([tenantB]);
  });
});
