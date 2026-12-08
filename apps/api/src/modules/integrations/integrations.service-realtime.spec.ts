/**
 * Unit tests — IntegrationsService.setRealtimeScan (T8).
 *
 * What this verifies
 * ──────────────────
 *   1. Enable on AWS → integration.update is called with
 *      realtimeScanEnabled=true and lastRealtimeScanAt is NOT touched
 *      (nullable — the cron starts the scan loop on its first eligible
 *      tick).
 *
 *   2. Enable on AZURE / GCP works — these are also eligible providers.
 *
 *   3. Enable on OCI throws UnprocessableEntityException with
 *      code='realtime_not_supported_for_provider'. Customers can wire
 *      OCI integrations, but the realtime cadence is v1.5-eligible
 *      AWS/Azure/GCP only.
 *
 *   4. Enable on ORACLE_DB throws the same exception.
 *
 *   5. Disable always works regardless of provider, and resets
 *      lastRealtimeScanAt to null so re-enabling later starts cleanly.
 *
 *   6. Cross-tenant safety: findOne is called with the current tenant
 *      id, so a caller from tenant A cannot toggle realtime on a
 *      tenant-B integration.
 *
 * The Prisma surface is mocked — these tests don't hit the DB.
 */

import { UnprocessableEntityException } from '@nestjs/common';
import { IntegrationsService } from './integrations.service';

const TENANT_A = '11111111-1111-1111-1111-111111111111';
const INT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';

function buildService(opts: {
  findOneResult: { id: string; provider: string; tenantId: string } | null;
}): {
  service: IntegrationsService;
  prismaUpdate: jest.Mock;
  findOneSpy: jest.SpyInstance;
} {
  const prismaUpdate = jest.fn().mockImplementation(({ data }) =>
    Promise.resolve({ id: INT_ID, ...data }),
  );

  const prisma = {
    integration: {
      update: prismaUpdate,
    },
  };

  // The constructor takes a long list of dependencies — we only need
  // `prisma` for setRealtimeScan, so we cast through `any` and rely on
  // findOne being mocked at the prototype level.
  const service = new (IntegrationsService as any)(
    prisma,                       // prisma
    {} as any,                    // vault
    {} as any, {} as any, {} as any, {} as any, {} as any, // connectors
    {} as any, {} as any, {} as any, {} as any,
    {} as any,                    // queue
  );

  const findOneSpy = jest
    .spyOn(IntegrationsService.prototype, 'findOne')
    .mockResolvedValue(opts.findOneResult as any);

  return { service, prismaUpdate, findOneSpy };
}

describe('IntegrationsService.setRealtimeScan', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('enables realtime scan on AWS integration', async () => {
    const { service, prismaUpdate, findOneSpy } = buildService({
      findOneResult: { id: INT_ID, provider: 'AWS', tenantId: TENANT_A },
    });

    const result = await service.setRealtimeScan(TENANT_A, INT_ID, true);

    expect(findOneSpy).toHaveBeenCalledWith(TENANT_A, INT_ID);
    expect(prismaUpdate).toHaveBeenCalledWith({
      where: { id: INT_ID },
      data: { realtimeScanEnabled: true },
    });
    expect(result.realtimeScanEnabled).toBe(true);
  });

  it('enables realtime scan on AZURE integration', async () => {
    const { service, prismaUpdate } = buildService({
      findOneResult: { id: INT_ID, provider: 'AZURE', tenantId: TENANT_A },
    });

    await service.setRealtimeScan(TENANT_A, INT_ID, true);

    expect(prismaUpdate).toHaveBeenCalledWith({
      where: { id: INT_ID },
      data: { realtimeScanEnabled: true },
    });
  });

  it('enables realtime scan on GCP integration', async () => {
    const { service, prismaUpdate } = buildService({
      findOneResult: { id: INT_ID, provider: 'GCP', tenantId: TENANT_A },
    });

    await service.setRealtimeScan(TENANT_A, INT_ID, true);

    expect(prismaUpdate).toHaveBeenCalledWith({
      where: { id: INT_ID },
      data: { realtimeScanEnabled: true },
    });
  });

  it('rejects enable on OCI with code realtime_not_supported_for_provider (422)', async () => {
    const { service, prismaUpdate } = buildService({
      findOneResult: { id: INT_ID, provider: 'OCI', tenantId: TENANT_A },
    });

    await expect(
      service.setRealtimeScan(TENANT_A, INT_ID, true),
    ).rejects.toThrow(UnprocessableEntityException);

    try {
      await service.setRealtimeScan(TENANT_A, INT_ID, true);
    } catch (err: any) {
      const response = err.getResponse();
      expect(response.statusCode).toBe(422);
      expect(response.code).toBe('realtime_not_supported_for_provider');
    }

    expect(prismaUpdate).not.toHaveBeenCalled();
  });

  it('rejects enable on ORACLE_DB', async () => {
    const { service } = buildService({
      findOneResult: { id: INT_ID, provider: 'ORACLE_DB', tenantId: TENANT_A },
    });

    await expect(
      service.setRealtimeScan(TENANT_A, INT_ID, true),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('disables realtime scan on any provider including OCI (idempotent off-switch)', async () => {
    const { service, prismaUpdate } = buildService({
      findOneResult: { id: INT_ID, provider: 'OCI', tenantId: TENANT_A },
    });

    await service.setRealtimeScan(TENANT_A, INT_ID, false);

    expect(prismaUpdate).toHaveBeenCalledWith({
      where: { id: INT_ID },
      data: { realtimeScanEnabled: false, lastRealtimeScanAt: null },
    });
  });

  it('disable resets lastRealtimeScanAt so re-enable starts cleanly', async () => {
    const { service, prismaUpdate } = buildService({
      findOneResult: { id: INT_ID, provider: 'AWS', tenantId: TENANT_A },
    });

    await service.setRealtimeScan(TENANT_A, INT_ID, false);

    const data = prismaUpdate.mock.calls[0][0].data;
    expect(data.lastRealtimeScanAt).toBeNull();
  });
});
