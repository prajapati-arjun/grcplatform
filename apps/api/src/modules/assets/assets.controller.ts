import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  Res,
  Header,
  Req,
} from '@nestjs/common';
import type { Response, Request } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiParam,
  ApiOkResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import {
  IsOptional,
  IsEnum,
  IsBoolean,
  IsString,
  IsArray,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { AssetsService, AuditLogContext } from './assets.service';
import { CreateAssetDto, AssetType, AssetStatus, AssetRelationshipType } from './dto/create-asset.dto';
import { UpdateAssetDto } from './dto/update-asset.dto';
import {
  BulkDeleteAssetsDto,
  BulkArchiveAssetsDto,
  BulkUpdateAssetsDto,
} from './dto/bulk-asset.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';

// ── Filter query DTO ──────────────────────────────────────────────────────────

class AssetFilterQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AssetType })
  @IsOptional()
  @IsEnum(AssetType)
  assetType?: AssetType;

  @ApiPropertyOptional({ enum: AssetStatus })
  @IsOptional()
  @IsEnum(AssetStatus)
  assetStatus?: AssetStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional()
  @IsOptional()
  ownerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  isIgnored?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  isCriticalData?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  environment?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  classification?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  declare search?: string;
}

// ── Helper: build audit log context from request ──────────────────────────────

function buildAuditCtx(user: CurrentUserPayload, req?: Request): AuditLogContext {
  return {
    actorId: user.id,
    actorEmail: user.email ?? '',
    ipAddress: req?.ip,
  };
}

@ApiTags('assets')
@ApiBearerAuth('access-token')
@Controller({ path: 'assets', version: '1' })
export class AssetsController {
  constructor(private readonly assetsService: AssetsService) {}

  // ── Read-only ─────────────────────────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'List assets with filters, search, and pagination' })
  @ApiOkResponse({ description: 'Paginated asset list' })
  findAll(
    @Query() query: AssetFilterQuery,
    @CurrentTenant() tenantId: string,
  ) {
    const {
      assetType, assetStatus, source, ownerId, isIgnored, isCriticalData,
      environment, classification, includeArchived, search, ...paginationQuery
    } = query;
    return this.assetsService.findAll(tenantId, paginationQuery as PaginationQueryDto, {
      assetType, assetStatus, source, ownerId, isIgnored, isCriticalData,
      environment, classification, includeArchived, search,
    });
  }

  @Get('metrics')
  @ApiOperation({ summary: 'Get asset register dashboard metrics' })
  @ApiOkResponse({ description: 'Aggregated asset metrics' })
  getMetrics(@CurrentTenant() tenantId: string) {
    return this.assetsService.getMetrics(tenantId);
  }

  @Get('sources')
  @ApiOperation({ summary: 'Get distinct source values (for filter dropdown)' })
  getSources(@CurrentTenant() tenantId: string) {
    return this.assetsService.getSources(tenantId);
  }

  @Get('export')
  @Header('Content-Type', 'text/csv')
  @ApiOperation({ summary: 'Export assets as CSV' })
  async exportCsv(
    @Query() query: AssetFilterQuery,
    @CurrentTenant() tenantId: string,
    @Res() res: Response,
  ) {
    const { assetType, assetStatus, source, ownerId, isIgnored, isCriticalData, environment, classification } = query;
    const csv = await this.assetsService.exportCsv(tenantId, {
      assetType, assetStatus, source, ownerId, isIgnored, isCriticalData, environment, classification,
    });
    const filename = `assets-${assetType ?? 'all'}-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single asset by ID' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.assetsService.findOne(id, tenantId);
  }

  // ── Mutations ─────────────────────────────────────────────────────────────

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new asset' })
  @ApiCreatedResponse({ description: 'Asset created' })
  create(
    @Body() dto: CreateAssetDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ) {
    return this.assetsService.create(tenantId, dto, user.id, buildAuditCtx(user, req));
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update an asset (lifecycle-aware)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateAssetDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ) {
    return this.assetsService.update(id, tenantId, dto, user.id, buildAuditCtx(user, req));
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete an asset (sets deleted_at)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ): Promise<void> {
    await this.assetsService.softDelete(id, tenantId, user.id, buildAuditCtx(user, req));
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  @Post(':id/archive')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Archive an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  archive(
    @Param('id', ParseUuidPipe) id: string,
    @Body() body: { reason?: string },
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ) {
    return this.assetsService.archive(id, tenantId, user.id, body.reason, buildAuditCtx(user, req));
  }

  @Post(':id/restore')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Restore an archived asset back to ACTIVE' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  restore(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ) {
    return this.assetsService.restore(id, tenantId, user.id, buildAuditCtx(user, req));
  }

  @Post(':id/clone')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Clone an asset (creates a DRAFT copy with a new resource_id)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Cloned asset' })
  clone(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ) {
    return this.assetsService.clone(id, tenantId, user.id, buildAuditCtx(user, req));
  }

  // ── Bulk Operations ──────────────────────────────────────────────────────

  @Patch('bulk')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Bulk update a set of assets' })
  bulkUpdate(
    @Body() dto: BulkUpdateAssetsDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.assetsService.bulkUpdate(tenantId, dto, user.id);
  }

  @Post('bulk-archive')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Bulk archive a set of assets' })
  bulkArchive(
    @Body() dto: BulkArchiveAssetsDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.assetsService.bulkArchive(tenantId, dto, user.id);
  }

  @Post('bulk-delete')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Bulk soft-delete assets (admin only)' })
  bulkDelete(
    @Body() dto: BulkDeleteAssetsDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.assetsService.bulkDelete(tenantId, dto, user.id);
  }

  @Post('bulk-import')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bulk import assets from parsed CSV/XLSX rows' })
  bulkImport(
    @Body() body: { rows: CreateAssetDto[] },
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.assetsService.bulkImport(tenantId, body.rows, user.id);
  }

  // ── Control Linkage ───────────────────────────────────────────────────────

  @Get(':id/controls')
  @ApiOperation({ summary: 'List controls linked to an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getLinkedControls(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.assetsService.getLinkedControls(id, tenantId);
  }

  @Post(':id/controls/:controlId')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Link a control to an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'controlId', type: String, format: 'uuid' })
  addControl(
    @Param('id', ParseUuidPipe) id: string,
    @Param('controlId', ParseUuidPipe) controlId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ) {
    return this.assetsService.addControl(id, controlId, tenantId, user.id, buildAuditCtx(user, req));
  }

  @Delete(':id/controls/:controlId')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unlink a control from an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'controlId', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async removeControl(
    @Param('id', ParseUuidPipe) id: string,
    @Param('controlId', ParseUuidPipe) controlId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ): Promise<void> {
    await this.assetsService.removeControl(id, controlId, tenantId, buildAuditCtx(user, req));
  }

  // ── Risk Linkage (many-to-many) ───────────────────────────────────────────

  @Get(':id/risks')
  @ApiOperation({ summary: 'List risks linked to an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getLinkedRisks(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.assetsService.getLinkedRisks(id, tenantId);
  }

  @Post(':id/risks/:riskId')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Link a risk to an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'riskId', type: String, format: 'uuid' })
  addRisk(
    @Param('id', ParseUuidPipe) id: string,
    @Param('riskId', ParseUuidPipe) riskId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ) {
    return this.assetsService.addRisk(id, riskId, tenantId, user.id, buildAuditCtx(user, req));
  }

  @Delete(':id/risks/:riskId')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unlink a risk from an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'riskId', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async removeRisk(
    @Param('id', ParseUuidPipe) id: string,
    @Param('riskId', ParseUuidPipe) riskId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ): Promise<void> {
    await this.assetsService.removeRisk(id, riskId, tenantId, buildAuditCtx(user, req));
  }

  // ── Policy Linkage (many-to-many) ─────────────────────────────────────────

  @Get(':id/policies')
  @ApiOperation({ summary: 'List policies linked to an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getLinkedPolicies(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.assetsService.getLinkedPolicies(id, tenantId);
  }

  @Post(':id/policies/:policyId')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Link a policy to an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'policyId', type: String, format: 'uuid' })
  addPolicy(
    @Param('id', ParseUuidPipe) id: string,
    @Param('policyId', ParseUuidPipe) policyId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ) {
    return this.assetsService.addPolicy(id, policyId, tenantId, user.id, buildAuditCtx(user, req));
  }

  @Delete(':id/policies/:policyId')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unlink a policy from an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'policyId', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async removePolicy(
    @Param('id', ParseUuidPipe) id: string,
    @Param('policyId', ParseUuidPipe) policyId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Req() req: Request,
  ): Promise<void> {
    await this.assetsService.removePolicy(id, policyId, tenantId, buildAuditCtx(user, req));
  }

  // ── Asset Relationships ───────────────────────────────────────────────────

  @Get(':id/relationships')
  @ApiOperation({ summary: 'Get all asset relationships (inbound and outbound)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getRelationships(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.assetsService.getRelationships(id, tenantId);
  }

  @Post(':id/relationships')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a relationship between two assets' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  addRelationship(
    @Param('id', ParseUuidPipe) id: string,
    @Body() body: { toAssetId: string; relationshipType: AssetRelationshipType; description?: string },
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.assetsService.addRelationship(id, tenantId, body, user.id);
  }

  @Delete(':id/relationships/:relationshipId')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove an asset relationship' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'relationshipId', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async removeRelationship(
    @Param('relationshipId', ParseUuidPipe) relationshipId: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.assetsService.removeRelationship(relationshipId, tenantId);
  }

  // ── Audit Log ─────────────────────────────────────────────────────────────

  @Get(':id/audit-log')
  @ApiOperation({ summary: 'Get immutable audit log for an asset' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getAuditLog(
    @Param('id', ParseUuidPipe) id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @CurrentTenant() tenantId: string = '',
  ) {
    return this.assetsService.getAuditLog(id, tenantId, {
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? Math.min(parseInt(limit, 10), 100) : 50,
    });
  }
}
