import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { CreateReportDto } from './dto/create-report.dto';
import { ReportQueryDto } from './dto/report-query.dto';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';

@ApiTags('reports')
@ApiBearerAuth('access-token')
@Controller({ path: 'reports', version: '1' })
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post()
  @ApiOperation({
    summary: 'Generate a new report',
    description:
      'Triggers asynchronous report generation. Returns a report ID that can be polled for status.',
  })
  @ApiCreatedResponse({ description: 'Report generation initiated' })
  async generateReport(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateReportDto,
  ) {
    return this.reportsService.generateReport(tenantId, dto, user.id);
  }

  @Get()
  @ApiOperation({
    summary: 'List generated reports',
    description:
      'Returns a paginated list of reports for the current tenant with optional filters.',
  })
  @ApiOkResponse({ description: 'Paginated list of reports' })
  async listReports(
    @CurrentTenant() tenantId: string,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.listReports(tenantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get report metadata',
    description: 'Returns metadata for a single report including status and file info.',
  })
  @ApiParam({ name: 'id', description: 'Report UUID' })
  @ApiOkResponse({ description: 'Report metadata' })
  async getReport(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reportsService.getReport(tenantId, id);
  }

  @Get(':id/download')
  @ApiOperation({
    summary: 'Get report download URL',
    description:
      'Returns a pre-signed URL for downloading the generated report file. Report must be in COMPLETED status.',
  })
  @ApiParam({ name: 'id', description: 'Report UUID' })
  @ApiOkResponse({
    description: 'Download URL with expiration',
    schema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Pre-signed download URL' },
        expiresAt: { type: 'string', format: 'date-time' },
        contentType: { type: 'string' },
        fileName: { type: 'string' },
      },
    },
  })
  async downloadReport(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reportsService.getDownloadUrl(tenantId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete a report',
    description: 'Soft-deletes a report. The report will no longer appear in listings.',
  })
  @ApiParam({ name: 'id', description: 'Report UUID' })
  @ApiOkResponse({ description: 'Report deleted successfully' })
  async deleteReport(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reportsService.deleteReport(tenantId, id);
  }
}
