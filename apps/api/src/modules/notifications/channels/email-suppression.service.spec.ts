import { NotFoundException } from '@nestjs/common';
import {
  EmailSuppressionService,
  SUPPRESSION_REASONS,
} from './email-suppression.service';

/**
 * Unit tests for EmailSuppressionService.
 *
 * The Prisma client is mocked at the `emailSuppression` model boundary
 * — we are testing the service's input normalisation (lower-casing),
 * its tenant scoping logic, and its idempotent upsert behaviour, not
 * Prisma itself.
 */
describe('EmailSuppressionService', () => {
  function buildHarness(
    overrides: Partial<{
      findUnique: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      upsert: jest.Mock;
      deleteMany: jest.Mock;
    }> = {},
  ) {
    const findUnique = overrides.findUnique ?? jest.fn().mockResolvedValue(null);
    const findMany = overrides.findMany ?? jest.fn().mockResolvedValue([]);
    const count = overrides.count ?? jest.fn().mockResolvedValue(0);
    const upsert =
      overrides.upsert ?? jest.fn().mockResolvedValue({ id: 'sup-1' });
    const deleteMany =
      overrides.deleteMany ?? jest.fn().mockResolvedValue({ count: 1 });

    const prisma = {
      emailSuppression: { findUnique, findMany, count, upsert, deleteMany },
    } as any;
    const service = new EmailSuppressionService(prisma);
    return { service, prisma, findUnique, findMany, count, upsert, deleteMany };
  }

  describe('isSuppressed', () => {
    it('returns true when a row exists, looking up case-insensitively', async () => {
      const findUnique = jest.fn().mockResolvedValue({ id: 'sup-1' });
      const { service } = buildHarness({ findUnique });

      const result = await service.isSuppressed('User@Example.COM');

      expect(result).toBe(true);
      expect(findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { email: 'user@example.com' },
        }),
      );
    });

    it('returns false when no row exists', async () => {
      const { service } = buildHarness();
      const result = await service.isSuppressed('clean@example.com');
      expect(result).toBe(false);
    });

    it('returns false for empty input without hitting Prisma', async () => {
      const { service, findUnique } = buildHarness();
      const result = await service.isSuppressed('');
      expect(result).toBe(false);
      expect(findUnique).not.toHaveBeenCalled();
    });
  });

  describe('addSuppression', () => {
    it('upserts with lower-cased email and preserves existing row on conflict', async () => {
      const upsert = jest.fn().mockResolvedValue({ id: 'sup-1' });
      const { service } = buildHarness({ upsert });

      await service.addSuppression(
        'Bounced@Example.COM',
        SUPPRESSION_REASONS.BOUNCE,
        null,
        { ses_message_id: 'msg-1', diagnostic_code: '5.1.1' },
      );

      expect(upsert).toHaveBeenCalledWith({
        where: { email: 'bounced@example.com' },
        create: expect.objectContaining({
          email: 'bounced@example.com',
          reason: 'bounce',
          tenant_id: null,
          details: expect.objectContaining({ ses_message_id: 'msg-1' }),
        }),
        update: {},
      });
    });

    it('writes manual_unsubscribe rows with tenantId scope', async () => {
      const upsert = jest.fn().mockResolvedValue({ id: 'sup-1' });
      const { service } = buildHarness({ upsert });

      await service.addSuppression(
        'opt-out@example.com',
        SUPPRESSION_REASONS.MANUAL_UNSUBSCRIBE,
        'tenant-A',
      );

      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            tenant_id: 'tenant-A',
            reason: 'manual_unsubscribe',
          }),
          update: {},
        }),
      );
    });

    it('swallows duplicate-constraint errors (idempotency)', async () => {
      const upsert = jest.fn().mockRejectedValue(new Error('unique_violation'));
      const { service } = buildHarness({ upsert });

      await expect(
        service.addSuppression('x@example.com', SUPPRESSION_REASONS.BOUNCE),
      ).resolves.toBeUndefined();
    });

    it('skips empty email without calling Prisma', async () => {
      const { service, upsert } = buildHarness();
      await service.addSuppression('', SUPPRESSION_REASONS.BOUNCE);
      expect(upsert).not.toHaveBeenCalled();
    });
  });

  describe('listForTenant', () => {
    it('only returns manual_unsubscribe rows for the tenant', async () => {
      const findMany = jest.fn().mockResolvedValue([
        {
          id: 'sup-1',
          tenant_id: 'tenant-A',
          email: 'a@example.com',
          reason: 'manual_unsubscribe',
          details: null,
          created_at: new Date(),
        },
      ]);
      const count = jest.fn().mockResolvedValue(1);
      const { service } = buildHarness({ findMany, count });

      const result = await service.listForTenant('tenant-A');

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenant_id: 'tenant-A', reason: 'manual_unsubscribe' },
        }),
      );
      expect(count).toHaveBeenCalledWith({
        where: { tenant_id: 'tenant-A', reason: 'manual_unsubscribe' },
      });
      expect(result.total).toBe(1);
      expect(result.data).toHaveLength(1);
    });

    it('honours pagination', async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const count = jest.fn().mockResolvedValue(0);
      const { service } = buildHarness({ findMany, count });

      await service.listForTenant('tenant-A', { page: 3, pageSize: 10 });

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 20, take: 10 }),
      );
    });
  });

  describe('removeSuppression — cross-tenant isolation', () => {
    it('only deletes manual_unsubscribe rows tagged with the calling tenant', async () => {
      const deleteMany = jest.fn().mockResolvedValue({ count: 1 });
      const { service } = buildHarness({ deleteMany });

      await service.removeSuppression('Opt-Out@Example.COM', 'tenant-A');

      expect(deleteMany).toHaveBeenCalledWith({
        where: {
          email: 'opt-out@example.com',
          tenant_id: 'tenant-A',
          reason: 'manual_unsubscribe',
        },
      });
    });

    it('throws NotFound when nothing matched (tenant cannot delete other tenants’ rows or bounces)', async () => {
      const deleteMany = jest.fn().mockResolvedValue({ count: 0 });
      const { service } = buildHarness({ deleteMany });

      await expect(
        service.removeSuppression('victim@example.com', 'tenant-B'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects empty tenantId (refuses to do an unscoped delete)', async () => {
      const deleteMany = jest.fn();
      const { service } = buildHarness({ deleteMany });

      await expect(
        service.removeSuppression('x@example.com', ''),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('cross-tenant safety end-to-end', () => {
    it('a bounce row written by tenant A blocks tenant B from sending (isSuppressed is global)', async () => {
      // The "bounce" row is global (tenant_id = null). Both tenants
      // should see it as suppressed.
      const findUnique = jest
        .fn()
        .mockResolvedValueOnce({ id: 'sup-1' })
        .mockResolvedValueOnce({ id: 'sup-1' });
      const { service } = buildHarness({ findUnique });

      const aSees = await service.isSuppressed('bounced@example.com');
      const bSees = await service.isSuppressed('bounced@example.com');

      expect(aSees).toBe(true);
      expect(bSees).toBe(true);
    });

    it('listForTenant for tenant B never returns tenant A’s manual_unsubscribe rows', async () => {
      // Validate the where clause shape — Prisma is responsible for
      // honouring it; we assert we asked correctly.
      const findMany = jest.fn().mockResolvedValue([]);
      const count = jest.fn().mockResolvedValue(0);
      const { service } = buildHarness({ findMany, count });

      await service.listForTenant('tenant-B');

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenant_id: 'tenant-B' }),
        }),
      );
      // And: never queries without the tenant_id filter.
      const where = findMany.mock.calls[0][0].where;
      expect(where.tenant_id).toBe('tenant-B');
    });
  });

  describe('getReason', () => {
    it('returns the reason of the existing row', async () => {
      const findUnique = jest.fn().mockResolvedValue({ reason: 'bounce' });
      const { service } = buildHarness({ findUnique });

      const reason = await service.getReason('Bounced@Example.com');
      expect(reason).toBe('bounce');
      expect(findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { email: 'bounced@example.com' } }),
      );
    });

    it('returns null when no row', async () => {
      const { service } = buildHarness();
      expect(await service.getReason('clean@example.com')).toBeNull();
    });
  });
});
