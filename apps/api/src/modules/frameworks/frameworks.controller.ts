import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  Res,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiParam,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { FrameworksService } from './frameworks.service';
import { ImportFrameworkDto } from './dto/import-framework.dto';
import { CreateCustomFrameworkDto } from './dto/create-framework.dto';
import { AddRequirementDto, UpdateRequirementDto } from './dto/add-requirement.dto';
import { AddAuditDto } from './dto/add-audit.dto';
import { ManageEntitiesDto } from './dto/manage-entities.dto';
import { SetFrameworkStatusDto } from './dto/set-framework-status.dto';
import { MyFrameworksQueryDto } from './dto/my-frameworks-query.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

@ApiTags('frameworks')
@ApiBearerAuth('access-token')
@Controller({ path: 'frameworks', version: '1' })
export class FrameworksController {
  constructor(private readonly frameworksService: FrameworksService) {}

  // ── My Frameworks ─────────────────────────────────────────────

  @Get('my')
  @ApiOperation({ summary: 'List frameworks adopted by this tenant' })
  @ApiQuery({ name: 'status', required: false, enum: ['active', 'inactive', 'all'] })
  @ApiPaginated(Object)
  findMyFrameworks(
    @Query() query: MyFrameworksQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.frameworksService.findMyFrameworks(tenantId, query);
  }

  // ── Frameworks Library ────────────────────────────────────────

  @Get('library')
  @ApiOperation({ summary: 'List available global frameworks (library)' })
  @ApiQuery({ name: 'search', required: false, description: 'Search by name or description' })
  @ApiQuery({ name: 'category', required: false, description: 'Filter by category' })
  @ApiPaginated(Object)
  findLibrary(
    @Query() query: PaginationQueryDto & { search?: string; category?: string },
    @CurrentTenant() tenantId: string,
  ) {
    return this.frameworksService.findLibrary(tenantId, query);
  }

  // ── Adopt a library framework ─────────────────────────────────

  @Post('library/:id/adopt')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Adopt a library framework for this tenant' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Framework adopted' })
  adoptFramework(
    @Param('id', ParseUuidPipe) frameworkId: string,
    @CurrentTenant() tenantId: string,
    @Body() body: { entities?: string[] },
  ) {
    return this.frameworksService.adoptFramework(frameworkId, tenantId, body.entities);
  }

  // ── Create custom framework ───────────────────────────────────

  @Post('custom')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN)
  @ApiOperation({ summary: 'Create a custom framework' })
  @ApiCreatedResponse({ description: 'Custom framework created' })
  createCustom(
    @Body() dto: CreateCustomFrameworkDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.frameworksService.createCustomFramework(dto, tenantId, user.id);
  }

  // ── Framework detail ──────────────────────────────────────────

  @Get(':id')
  @ApiOperation({ summary: 'Get framework detail' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getDetail(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.frameworksService.getFrameworkDetail(id, tenantId);
  }

  // ── Archive framework ─────────────────────────────────────────

  @Post(':id/archive')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN)
  @ApiOperation({ summary: 'Archive a custom framework' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Framework archived' })
  archiveFramework(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.frameworksService.archiveFramework(id, tenantId);
  }

  // ── Restore framework ─────────────────────────────────────────

  @Post(':id/restore')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN)
  @ApiOperation({ summary: 'Restore an archived custom framework' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Framework restored' })
  restoreFramework(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.frameworksService.restoreFramework(id, tenantId);
  }

  // ── Duplicate framework ───────────────────────────────────────

  @Post(':id/duplicate')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Duplicate a framework (creates a custom copy)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Framework duplicated' })
  duplicateFramework(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() body: { name?: string },
  ) {
    return this.frameworksService.duplicateFramework(id, tenantId, user.id, body.name);
  }

  // ── Enable / disable framework for tenant ────────────────────

  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Enable or disable an adopted framework for this tenant' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Framework status updated' })
  setStatus(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @Body() dto: SetFrameworkStatusDto,
  ) {
    return this.frameworksService.setFrameworkEnabled(id, tenantId, dto.isActive);
  }

  // ── Manage entities ───────────────────────────────────────────

  @Patch(':id/entities')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN)
  @ApiOperation({ summary: 'Update entity scope for this framework' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  manageEntities(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @Body() dto: ManageEntitiesDto,
  ) {
    return this.frameworksService.manageEntities(id, tenantId, dto);
  }

  // ── Requirements (grouped by domain) ─────────────────────────

  @Get(':id/requirements/grouped')
  @ApiOperation({ summary: 'Get requirements grouped by domain/category' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getRequirementsGrouped(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @Query() query: PaginationQueryDto & { search?: string; scope?: string },
  ) {
    return this.frameworksService.getRequirementsGrouped(id, tenantId, query);
  }

  // ── Export requirements as CSV ────────────────────────────────

  @Get(':id/requirements/export')
  @ApiOperation({ summary: 'Export all requirements as CSV' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  async exportRequirements(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @Res() res: Response,
  ) {
    const csv = await this.frameworksService.exportRequirementsCsv(id, tenantId);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="requirements-${id}.csv"`);
    res.send(csv);
  }

  // ── Export compliance report ──────────────────────────────────

  @Get(':id/compliance-report')
  @ApiOperation({ summary: 'Export framework compliance report as CSV' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  async exportComplianceReport(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @Res() res: Response,
  ) {
    const csv = await this.frameworksService.exportComplianceReport(id, tenantId);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="compliance-report-${id}.csv"`);
    res.send(csv);
  }

  @Post(':id/requirements')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Add a requirement to a custom framework' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Requirement added' })
  addRequirement(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @Body() dto: AddRequirementDto,
  ) {
    return this.frameworksService.addRequirement(id, tenantId, dto);
  }

  @Put(':id/requirements/:reqId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Update a requirement in a custom framework' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'reqId', type: String, format: 'uuid' })
  updateRequirement(
    @Param('id', ParseUuidPipe) id: string,
    @Param('reqId', ParseUuidPipe) reqId: string,
    @CurrentTenant() tenantId: string,
    @Body() dto: UpdateRequirementDto,
  ) {
    return this.frameworksService.updateRequirement(id, reqId, tenantId, dto);
  }

  @Delete(':id/requirements/:reqId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN)
  @ApiOperation({ summary: 'Delete a requirement from a custom framework' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'reqId', type: String, format: 'uuid' })
  @ApiNoContentResponse({ description: 'Requirement deleted' })
  async deleteRequirement(
    @Param('id', ParseUuidPipe) id: string,
    @Param('reqId', ParseUuidPipe) reqId: string,
    @CurrentTenant() tenantId: string,
  ) {
    await this.frameworksService.deleteRequirement(id, reqId, tenantId);
  }

  @Patch(':id/requirements/:reqId/scope')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Set requirement in/out of scope for tenant' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'reqId', type: String, format: 'uuid' })
  setRequirementScope(
    @Param('id', ParseUuidPipe) id: string,
    @Param('reqId', ParseUuidPipe) reqId: string,
    @CurrentTenant() tenantId: string,
    @Body() body: { isInScope: boolean },
  ) {
    return this.frameworksService.setRequirementScope(id, reqId, tenantId, body.isInScope);
  }

  // ── Audit logs ────────────────────────────────────────────────

  @Get(':id/audits')
  @ApiOperation({ summary: 'List audits for a framework' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getAudits(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.frameworksService.getAudits(id, tenantId);
  }

  @Post(':id/audits')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Add an audit for a framework' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Audit created' })
  addAudit(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: AddAuditDto,
  ) {
    return this.frameworksService.addAudit(id, tenantId, dto, user.id);
  }

  // ── Legacy endpoints ──────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'List available compliance frameworks' })
  @ApiPaginated(Object)
  findAll(
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.frameworksService.findAll(tenantId, query);
  }

  @Get(':id/requirements')
  @ApiOperation({ summary: 'Get framework requirements tree' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  getRequirements(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.frameworksService.getRequirements(id, query);
  }

  @Post('import')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Import a framework pack with requirements' })
  @ApiCreatedResponse({ description: 'Framework imported successfully' })
  import(
    @Body() dto: ImportFrameworkDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.frameworksService.importFramework(dto, tenantId, user.id);
  }
}
