/**
 * Unit tests — ActivityLogService.exportRange (LAUNCH_CHECKLIST A20).
 *
 * Focused on:
 *   • shape of the returned buffer (CSV: starts with the header line;
 *     XLSX: starts with the ZIP magic bytes "PK")
 *   • header set + width math
 *   • truncation flag fires when row count exceeds the 50k cap
 *   • CSV escaping of values containing commas, quotes, and newlines
 */
import { ActivityLogService } from './activity-log.service';

function buildRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    tenant_id: 't-1',
    actor_id: 'u-1',
    actor_email: 'ada@acme.io',
    action: 'CREATE',
    entity_type: 'controls',
    entity_id: '00000000-0000-0000-0000-000000000111',
    entity_name: 'AC-001',
    before: null,
    after: { name: 'New value' },
    metadata: { source: 'web' },
    ip_address: '10.0.0.5',
    user_agent: 'Mozilla/5.0',
    request_id: 'req-1',
    timestamp: new Date('2026-05-19T10:00:00Z'),
    actor: { id: 'u-1', email: 'ada@acme.io', first_name: 'Ada', last_name: 'Lovelace' },
    ...overrides,
  };
}

function buildPrismaMock(rowCount: number) {
  const rows = Array.from({ length: rowCount }, (_, i) =>
    buildRow({
      id: `row-${i}`,
      entity_name: `AC-${String(i).padStart(3, '0')}`,
    }),
  );
  return {
    activityLog: {
      findMany: jest.fn().mockResolvedValue(rows),
      count: jest.fn(),
      create: jest.fn(),
    },
    user: { findUnique: jest.fn() },
  } as unknown as ConstructorParameters<typeof ActivityLogService>[0];
}

describe('ActivityLogService.exportRange — CSV', () => {
  it('returns a CSV buffer with the correct header line', async () => {
    const svc = new ActivityLogService(buildPrismaMock(2) as any);
    const result = await svc.exportRange('t-1', {}, 'csv');

    expect(result.mimeType).toBe('text/csv; charset=utf-8');
    expect(result.filename).toMatch(/^activity-log-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.csv$/);
    expect(result.rowCount).toBe(2);
    expect(result.truncated).toBe(false);

    const text = result.buffer.toString('utf-8');
    const lines = text.split('\r\n');
    expect(lines[0]).toContain('"Timestamp (UTC)"');
    expect(lines[0]).toContain('"Entity ID"');
    expect(lines).toHaveLength(3); // header + 2 data rows
  });

  it('quotes every cell and escapes embedded quotes', async () => {
    const prisma = {
      activityLog: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            buildRow({
              entity_name: 'name with "double-quotes", commas, and \nnewlines',
              metadata: { note: 'value "with" quotes' },
            }),
          ]),
      },
      user: { findUnique: jest.fn() },
    };
    const svc = new ActivityLogService(prisma as any);
    const result = await svc.exportRange('t-1', {}, 'csv');
    const text = result.buffer.toString('utf-8');
    // The escape rule is: replace " with "" inside double-quoted fields.
    expect(text).toContain('"name with ""double-quotes"", commas, and \nnewlines"');
    expect(text).toContain('"{""note"":""value \\""with\\"" quotes""}"');
  });

  it('flags truncation when more rows exist than the cap', async () => {
    // Mock returns 50001 rows — the service should slice to 50000 and
    // set truncated=true. Counting 50k row objects is cheap because we
    // mock findMany directly.
    const big = Array.from({ length: 50_001 }, () => buildRow());
    const prisma = {
      activityLog: { findMany: jest.fn().mockResolvedValue(big) },
      user: { findUnique: jest.fn() },
    };
    const svc = new ActivityLogService(prisma as any);
    const result = await svc.exportRange('t-1', {}, 'csv');
    expect(result.rowCount).toBe(50_000);
    expect(result.truncated).toBe(true);
  });
});

describe('ActivityLogService.exportRange — XLSX', () => {
  it('returns an XLSX buffer starting with the ZIP magic bytes', async () => {
    const svc = new ActivityLogService(buildPrismaMock(3) as any);
    const result = await svc.exportRange('t-1', {}, 'xlsx');

    expect(result.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(result.filename).toMatch(/\.xlsx$/);
    expect(result.rowCount).toBe(3);

    // XLSX is a ZIP — first 2 bytes are "PK" (0x50 0x4B).
    expect(result.buffer.slice(0, 2).toString('utf-8')).toBe('PK');
  });
});

describe('ActivityLogService.exportRange — filters', () => {
  it('forwards filters into the prisma findMany where clause', async () => {
    const prisma = buildPrismaMock(0) as any;
    const svc = new ActivityLogService(prisma);
    await svc.exportRange(
      'tenant-x',
      {
        entityType: 'controls',
        actorId: 'user-9',
        dateFrom: '2026-01-01',
        dateTo: '2026-03-31',
      },
      'csv',
    );
    const call = prisma.activityLog.findMany.mock.calls[0][0];
    expect(call.where.tenant_id).toBe('tenant-x');
    expect(call.where.entity_type).toBe('controls');
    expect(call.where.actor_id).toBe('user-9');
    expect(call.where.timestamp.gte).toEqual(new Date('2026-01-01'));
    expect(call.where.timestamp.lte).toEqual(new Date('2026-03-31'));
  });
});
