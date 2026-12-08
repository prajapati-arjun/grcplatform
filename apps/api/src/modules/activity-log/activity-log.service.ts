/**
 * ActivityLogService — append-only audit trail.
 *
 * PHASE 2 (2026-04-23): Rewritten against the real Prisma schema.
 *
 * The previous implementation used `(this.prisma as any).activityLog`
 * with camelCase field identifiers (`tenantId`, `entityType`, `actorId`,
 * `createdAt`, …). The schema uses snake_case (`tenant_id`,
 * `entity_type`, `actor_id`, `timestamp`) so every call was raising
 * `PrismaClientValidationError` at runtime and producing a 500 on
 * `GET /api/v1/activity-log`.
 *
 * What this rewrite does:
 *   - uses the typed `this.prisma.activityLog` accessor;
 *   - translates filter + sort keys at the service boundary;
 *   - handles the NOT-NULL columns the schema requires but callers
 *     forget to pass (`actor_email`, `ip_address`, `user_agent`,
 *     `request_id`) by looking them up / defaulting safely;
 *   - serialises rows to the camelCase wire format the frontend expects.
 *
 * `append()` never throws — an audit write must not break the parent
 * request. Failures are logged and swallowed.
 */

import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import {
  PaginationQueryDto,
  PaginatedResponseDto,
} from '../../common/dto/pagination.dto';

export interface ActivityLogFilter {
  entityType?: string;
  entityId?: string;
  actorId?: string;
  action?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface AppendEntry {
  tenantId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  entityName?: string | null;
  actorEmail?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

const ACTIVITY_SORT_FIELD_MAP: Record<string, string> = {
  createdAt: 'timestamp',
  created_at: 'timestamp',
  entityType: 'entity_type',
  entityId: 'entity_id',
  actorId: 'actor_id',
};

function normalizeOrderBy(
  raw: Record<string, 'asc' | 'desc'> | undefined,
): Prisma.ActivityLogOrderByWithRelationInput {
  if (!raw) return { timestamp: 'desc' };
  const entries = Object.entries(raw).map(([k, v]) => [
    ACTIVITY_SORT_FIELD_MAP[k] ?? k,
    v,
  ]);
  return Object.fromEntries(
    entries,
  ) as Prisma.ActivityLogOrderByWithRelationInput;
}

// The row shape that comes back from the Prisma include below.
type ActivityLogRow = Prisma.ActivityLogGetPayload<{
  include: {
    actor: {
      select: {
        id: true;
        email: true;
        first_name: true;
        last_name: true;
      };
    };
  };
}>;

function serializeActivityLog(row: ActivityLogRow) {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityName: row.entity_name,
    before: row.before ?? null,
    after: row.after ?? null,
    metadata: row.metadata ?? null,
    ipAddress: row.ip_address,
    userAgent: row.user_agent,
    requestId: row.request_id,
    timestamp: row.timestamp,
    createdAt: row.timestamp, // UI convenience — many list views key off createdAt
    actor: row.actor
      ? {
          id: row.actor.id,
          email: row.actor.email,
          firstName: row.actor.first_name,
          lastName: row.actor.last_name,
        }
      : null,
  };
}

@Injectable()
export class ActivityLogService {
  private readonly logger = new Logger(ActivityLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    tenantId: string,
    query: PaginationQueryDto,
    filters: ActivityLogFilter,
  ): Promise<PaginatedResponseDto<unknown>> {
    const { skip, limit = 50, orderBy } = query;

    const where: Prisma.ActivityLogWhereInput = { tenant_id: tenantId };

    if (filters.entityType) where.entity_type = filters.entityType;
    if (filters.entityId) where.entity_id = filters.entityId;
    if (filters.actorId) where.actor_id = filters.actorId;
    if (filters.action) where.action = filters.action;

    if (filters.dateFrom || filters.dateTo) {
      const timestamp: Prisma.DateTimeFilter = {};
      if (filters.dateFrom) timestamp.gte = new Date(filters.dateFrom);
      if (filters.dateTo) timestamp.lte = new Date(filters.dateTo);
      where.timestamp = timestamp;
    }

    const [rows, total] = await Promise.all([
      this.prisma.activityLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: normalizeOrderBy(orderBy),
        include: {
          actor: {
            select: {
              id: true,
              email: true,
              first_name: true,
              last_name: true,
            },
          },
        },
      }),
      this.prisma.activityLog.count({ where }),
    ]);

    return PaginatedResponseDto.of(
      rows.map(serializeActivityLog),
      total,
      query,
    );
  }

  /**
   * Append-only write. Never throws — failures are swallowed so the
   * caller's request flow is not disturbed by an audit write outage.
   *
   * Required-but-often-missing fields (actor_email, ip_address,
   * user_agent, request_id) are filled in with sensible defaults so a
   * caller that passes only {tenantId, actorId, action, entityType,
   * entityId} still produces a valid row.
   */
  async append(entry: AppendEntry): Promise<void> {
    try {
      // The schema requires actor_email. Look it up if the caller
      // didn't provide one. Don't let a missing lookup poison the
      // parent request — fall through with a synthetic marker instead.
      let actorEmail = entry.actorEmail ?? null;
      if (!actorEmail) {
        try {
          const user = await this.prisma.user.findUnique({
            where: { id: entry.actorId },
            select: { email: true },
          });
          actorEmail = user?.email ?? `unknown+${entry.actorId}@internal`;
        } catch {
          actorEmail = `unknown+${entry.actorId}@internal`;
        }
      }

      await this.prisma.activityLog.create({
        data: {
          tenant_id: entry.tenantId,
          actor_id: entry.actorId,
          actor_email: actorEmail,
          action: entry.action,
          entity_type: entry.entityType,
          entity_id: entry.entityId ?? '00000000-0000-0000-0000-000000000000',
          entity_name: entry.entityName ?? null,
          // Prisma rejects bare `null` on nullable JSON columns — use the
          // explicit `Prisma.DbNull` sentinel to write a SQL NULL.
          before:
            entry.before === undefined || entry.before === null
              ? Prisma.DbNull
              : (entry.before as Prisma.InputJsonValue),
          after:
            entry.after === undefined || entry.after === null
              ? Prisma.DbNull
              : (entry.after as Prisma.InputJsonValue),
          metadata: (entry.metadata ?? {}) as Prisma.InputJsonValue,
          ip_address: entry.ipAddress ?? '0.0.0.0',
          user_agent: entry.userAgent ?? 'unknown',
          request_id: entry.requestId ?? randomUUID(),
        },
      });
    } catch (error) {
      // Audit logging must never break the request flow. Log and move on.
      this.logger.error('Failed to append activity log entry', error as Error);
    }
  }

  /**
   * Bulk export — CSV or XLSX of activity-log rows matching the same
   * filters as `findAll()`. Capped at MAX_EXPORT_ROWS to prevent a
   * compliance team accidentally pulling a 20M-row table into the API
   * process memory. If the cap is hit, the response payload still
   * exports cleanly but the caller is signalled via `truncated=true`
   * on the returned metadata.
   *
   * Why no streaming yet:
   *   - SOC 2 evidence exports are typically <50k rows even for a
   *     multi-year retention window (one tenant, scoped to date range).
   *   - exceljs's streaming writer adds enough complexity that until
   *     we see the buffer-size become a real problem, batched is the
   *     simpler choice.
   *   - Switching to streaming is a service-layer change only — the
   *     controller boundary stays the same.
   */
  async exportRange(
    tenantId: string,
    filters: ActivityLogFilter,
    format: 'csv' | 'xlsx',
  ): Promise<{ buffer: Buffer; filename: string; mimeType: string; rowCount: number; truncated: boolean }> {
    const MAX_EXPORT_ROWS = 50_000;
    const where: Prisma.ActivityLogWhereInput = { tenant_id: tenantId };

    if (filters.entityType) where.entity_type = filters.entityType;
    if (filters.entityId) where.entity_id = filters.entityId;
    if (filters.actorId) where.actor_id = filters.actorId;
    if (filters.action) where.action = filters.action;
    if (filters.dateFrom || filters.dateTo) {
      const timestamp: Prisma.DateTimeFilter = {};
      if (filters.dateFrom) timestamp.gte = new Date(filters.dateFrom);
      if (filters.dateTo) timestamp.lte = new Date(filters.dateTo);
      where.timestamp = timestamp;
    }

    const rows = await this.prisma.activityLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: MAX_EXPORT_ROWS + 1,
      include: {
        actor: {
          select: {
            id: true,
            email: true,
            first_name: true,
            last_name: true,
          },
        },
      },
    });

    const truncated = rows.length > MAX_EXPORT_ROWS;
    const exportRows = truncated ? rows.slice(0, MAX_EXPORT_ROWS) : rows;

    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const baseName = `activity-log-${stamp}`;

    if (format === 'csv') {
      const buffer = this.buildCsv(exportRows);
      this.logger.log(
        `Activity log exported as CSV: tenant=${tenantId} rows=${exportRows.length}${truncated ? ' (TRUNCATED)' : ''}`,
      );
      return {
        buffer,
        filename: `${baseName}.csv`,
        mimeType: 'text/csv; charset=utf-8',
        rowCount: exportRows.length,
        truncated,
      };
    }

    const buffer = await this.buildXlsx(exportRows);
    this.logger.log(
      `Activity log exported as XLSX: tenant=${tenantId} rows=${exportRows.length}${truncated ? ' (TRUNCATED)' : ''}`,
    );
    return {
      buffer,
      filename: `${baseName}.xlsx`,
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      rowCount: exportRows.length,
      truncated,
    };
  }

  // ─── Export helpers ─────────────────────────────────────────────

  private static readonly EXPORT_COLUMNS: ReadonlyArray<{
    header: string;
    key: string;
    width: number;
  }> = [
    { header: 'Timestamp (UTC)', key: 'timestamp', width: 24 },
    { header: 'Action', key: 'action', width: 14 },
    { header: 'Entity Type', key: 'entity_type', width: 18 },
    { header: 'Entity ID', key: 'entity_id', width: 38 },
    { header: 'Entity Name', key: 'entity_name', width: 30 },
    { header: 'Actor Email', key: 'actor_email', width: 32 },
    { header: 'Actor ID', key: 'actor_id', width: 38 },
    { header: 'IP Address', key: 'ip_address', width: 18 },
    { header: 'Request ID', key: 'request_id', width: 38 },
    { header: 'Metadata (JSON)', key: 'metadata', width: 60 },
  ];

  /**
   * RFC 4180 CSV. We quote every field unconditionally so a stray
   * comma / newline / quote inside a metadata blob can't unbalance the
   * row. Excel imports this as a regular CSV without complaint.
   */
  private buildCsv(rows: ActivityLogRow[]): Buffer {
    const headerLine = ActivityLogService.EXPORT_COLUMNS.map((c) =>
      this.csvCell(c.header),
    ).join(',');

    const dataLines = rows.map((row) => {
      const flat = this.flattenRowForExport(row);
      return ActivityLogService.EXPORT_COLUMNS.map((c) =>
        this.csvCell(flat[c.key]),
      ).join(',');
    });

    // \r\n line ending per RFC 4180 — Excel on Windows complains about
    // bare \n in older versions.
    return Buffer.from([headerLine, ...dataLines].join('\r\n'), 'utf-8');
  }

  private csvCell(value: unknown): string {
    if (value === null || value === undefined) return '""';
    const s = typeof value === 'string' ? value : JSON.stringify(value);
    return `"${s.replace(/"/g, '""')}"`;
  }

  /**
   * exceljs is loaded lazily so the heavy module isn't pulled into the
   * bundle for environments that never run an export (most of them).
   */
  private async buildXlsx(rows: ActivityLogRow[]): Promise<Buffer> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ExcelJS = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Secureline GRC';
    wb.created = new Date();

    const ws = wb.addWorksheet('Activity Log');
    ws.columns = ActivityLogService.EXPORT_COLUMNS.map((c) => ({
      header: c.header,
      key: c.key,
      width: c.width,
    }));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFEEF2FF' },
    };

    for (const row of rows) {
      ws.addRow(this.flattenRowForExport(row));
    }

    // Freeze the header row so a 50k-row export is navigable.
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    const arrayBuffer = await wb.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer as ArrayBuffer);
  }

  private flattenRowForExport(row: ActivityLogRow): Record<string, string> {
    return {
      timestamp: row.timestamp.toISOString(),
      action: row.action,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      entity_name: row.entity_name ?? '',
      actor_email: row.actor_email,
      actor_id: row.actor_id,
      ip_address: row.ip_address,
      request_id: row.request_id,
      metadata:
        row.metadata && Object.keys(row.metadata as object).length > 0
          ? JSON.stringify(row.metadata)
          : '',
    };
  }

  async getEntityHistory(
    entityType: string,
    entityId: string,
    tenantId: string,
  ): Promise<unknown[]> {
    const rows = await this.prisma.activityLog.findMany({
      where: {
        tenant_id: tenantId,
        entity_type: entityType,
        entity_id: entityId,
      },
      orderBy: { timestamp: 'desc' },
      include: {
        actor: {
          select: {
            id: true,
            email: true,
            first_name: true,
            last_name: true,
          },
        },
      },
    });

    return rows.map(serializeActivityLog);
  }
}
