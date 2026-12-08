/**
 * Unit tests — UsersService.
 *
 * History
 * ───────
 * PHASE 3 (2026-04-23) un-parked the READ paths (findAll/findOne)
 * so the Administration → Users page had real data. PHASE 4 (later
 * in the same April window) un-parked the WRITE paths — create,
 * update, softDelete — so admins could provision users locally
 * pending Keycloak federation. The original spec asserted that
 * those three threw NotImplementedException; that's no longer the
 * contract, and this file was rewritten on 2026-05-20 to match
 * reality.
 *
 * What is still parked (and asserted here):
 *   - invite()           — outbound email flow blocked on SES (A17)
 *   - getNotifications() — needs the activity-log → notification
 *                          inbox mapping, owned by another team
 *   - updatePreferences()— needs the user-pref column to land
 *
 * Happy-path coverage for the un-parked create/update/softDelete
 * lives at the e2e layer (`test/integration/users.e2e-spec.ts`).
 * Keeping this unit spec focused on the still-parked contract.
 */

import { NotImplementedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../database/prisma.service';
import { UsersService } from './users.service';

function buildService() {
  const prisma = {} as PrismaService;
  const config = { get: jest.fn() } as unknown as ConfigService;
  return { service: new UsersService(prisma, config) };
}

describe('UsersService — still-parked methods', () => {
  it('invite() throws NotImplementedException (parked on SES — see A17)', async () => {
    const { service } = buildService();
    await expect(
      service.invite({ email: 'x@y.z', role: 'READ_ONLY' } as never, 'tenant-id', 'inviter-id'),
    ).rejects.toBeInstanceOf(NotImplementedException);
  });

  it('getNotifications() throws NotImplementedException', async () => {
    const { service } = buildService();
    await expect(
      service.getNotifications('user-id', {} as never),
    ).rejects.toBeInstanceOf(NotImplementedException);
  });

  it('updatePreferences() throws NotImplementedException', async () => {
    const { service } = buildService();
    await expect(
      service.updatePreferences('user-id', { theme: 'dark' }),
    ).rejects.toBeInstanceOf(NotImplementedException);
  });
});

describe('UsersService — surface contract', () => {
  it('exposes the un-parked methods (create / update / softDelete) on the prototype', () => {
    const proto = UsersService.prototype as unknown as Record<string, unknown>;
    expect(typeof proto.create).toBe('function');
    expect(typeof proto.update).toBe('function');
    expect(typeof proto.softDelete).toBe('function');
  });

  it('exposes the read methods (findAll / findOne) on the prototype', () => {
    const proto = UsersService.prototype as unknown as Record<string, unknown>;
    expect(typeof proto.findAll).toBe('function');
    expect(typeof proto.findOne).toBe('function');
  });
});
