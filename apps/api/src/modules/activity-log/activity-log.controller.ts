import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiProduces,
} from '@nestjs/swagger';
import { IsOptional, IsString, IsDateString, IsIn } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ActivityLogService } from './activity-log.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

class ActivityLogFilterQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filter by entity type (e.g. controls, risks)' })
  @IsOptional()
  @IsString()
  entityType?: string;

  @ApiPropertyOptional({ description: 'Filter by entity ID' })
  @IsOptional()
  @IsString()
  entityId?: string;

  @ApiPropertyOptional({ description: 'Filter by actor (user ID)' })
  @IsOptional()
  @IsString()
  actorId?: string;

  @ApiPropertyOptional({ description: 'Filter by action (CREATE, UPDATE, DELETE)' })
  @IsOptional()
  @IsString()
  action?: string;

  @ApiPropertyOptional({ description: 'Start of date range (ISO 8601)', example: '2024-01-01' })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional({ description: 'End of date range (ISO 8601)', example: '2024-12-31' })
  @IsOptional()
  @IsDateString()
  dateTo?: string;
}

/**
 * Query shape for the export endpoint. Same filter surface as the
 * list endpoint, plus `format` (csv|xlsx). No pagination — exports
 * always pull the full filtered range up to the service-layer cap.
 */
class ActivityLogExportQuery {
  @ApiPropertyOptional({ enum: ['csv', 'xlsx'], description: 'Export format. Default csv.' })
  @IsOptional()
  @IsString()
  @IsIn(['csv', 'xlsx'])
  format?: 'csv' | 'xlsx';

  @ApiPropertyOptional() @IsOptional() @IsString() entityType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() entityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() actorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() action?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() dateFrom?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() dateTo?: string;
}

@ApiTags('activity-log')
@ApiBearerAuth('access-token')
@Controller({ path: 'activity-log', version: '1' })
export class ActivityLogController {
  constructor(private readonly activityLogService: ActivityLogService) {}

  @Get()
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Query the activity / audit trail',
    description: 'Read-only. Records are append-only and cannot be modified or deleted.',
  })
  @ApiPaginated(Object)
  findAll(
    @Query() query: ActivityLogFilterQuery,
    @CurrentTenant() tenantId: string,
  ) {
    const { entityType, entityId, actorId, action, dateFrom, dateTo, ...paginationQuery } = query;
    return this.activityLogService.findAll(tenantId, paginationQuery as PaginationQueryDto, {
      entityType,
      entityId,
      actorId,
      action,
      dateFrom,
      dateTo,
    });
  }

  /**
   * Bulk export — emits a CSV or XLSX file containing every activity
   * row that matches the filters. The compliance team uses this as
   * SOC 2 evidence; we cap at 50,000 rows server-side. When the cap is
   * hit, `X-Activity-Log-Truncated: true` is set on the response.
   *
   * Permission model matches the list endpoint — same data, just a
   * different serialisation. AUDITOR role is included because audit
   * fieldwork frequently needs to export a date range as a working
   * paper.
   */
  @Get('export')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Export the activity / audit trail as CSV or XLSX',
    description:
      'Same filter surface as GET /activity-log. Capped at 50,000 rows; ' +
      '`X-Activity-Log-Truncated: true` is set when the cap is hit. ' +
      'Compliance teams typically scope by date range + entityType.',
  })
  @ApiProduces(
    'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiOkResponse({ description: 'File download (CSV or XLSX)' })
  async exportRange(
    @Query() query: ActivityLogExportQuery,
    @CurrentTenant() tenantId: string,
    @Res() res: Response,
  ): Promise<void> {
    const { format = 'csv', entityType, entityId, actorId, action, dateFrom, dateTo } = query;
    const result = await this.activityLogService.exportRange(
      tenantId,
      { entityType, entityId, actorId, action, dateFrom, dateTo },
      format,
    );

    res.setHeader('Content-Type', result.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader('Content-Length', String(result.buffer.length));
    res.setHeader('X-Activity-Log-Row-Count', String(result.rowCount));
    if (result.truncated) {
      res.setHeader('X-Activity-Log-Truncated', 'true');
    }
    res.status(200).send(result.buffer);
  }
}
