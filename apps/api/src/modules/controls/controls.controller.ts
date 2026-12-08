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
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiParam,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { ControlsService } from './controls.service';
import { CreateControlDto, ControlStatus, AutomationLevel, ControlCategory } from './dto/create-control.dto';
import { UpdateControlDto } from './dto/update-control.dto';
import { MapRequirementsDto } from './dto/map-requirements.dto';
import { MapRisksDto } from './dto/map-risks.dto';
import { BulkUpdateControlDto } from './dto/bulk-update-control.dto';
import { CreateControlTestDto } from './dto/create-control-test.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';
import { IsOptional, IsEnum, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

class ControlsFilterQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ControlStatus })
  @IsOptional()
  @IsEnum(ControlStatus)
  status?: ControlStatus;

  @ApiPropertyOptional({ enum: ControlCategory })
  @IsOptional()
  @IsEnum(ControlCategory)
  category?: ControlCategory;

  @ApiPropertyOptional({ description: 'Filter by owner user ID' })
  @IsOptional()
  ownerId?: string;

  @ApiPropertyOptional({ enum: AutomationLevel })
  @IsOptional()
  @IsEnum(AutomationLevel)
  automationLevel?: AutomationLevel;

  @ApiPropertyOptional({ description: 'Filter controls mapped to a requirement ID' })
  @IsOptional()
  requirementId?: string;

  @ApiPropertyOptional({ description: 'Filter by department (stored in metadata)' })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ description: 'Filter by comma-separated tags' })
  @IsOptional()
  @IsString()
  tags?: string;
}

@ApiTags('controls')
@ApiBearerAuth('access-token')
@Controller({ path: 'controls', version: '1' })
export class ControlsController {
  constructor(private readonly controlsService: ControlsService) {}

  // ── List ──────────────────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'List controls with optional filters and pagination' })
  @ApiPaginated(Object)
  findAll(
    @Query() query: ControlsFilterQuery,
    @CurrentTenant() tenantId: string,
  ) {
    return this.controlsService.findAll(tenantId, query, {
      status: query.status,
      category: query.category,
      ownerId: query.ownerId,
      automationLevel: query.automationLevel,
      requirementId: query.requirementId,
    });
  }

  // ── Create ────────────────────────────────────────────────────

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a new control' })
  @ApiCreatedResponse({ description: 'Control created' })
  create(
    @Body() dto: CreateControlDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.controlsService.create(tenantId, dto, user.id);
  }

  // ── Bulk update ───────────────────────────────────────────────

  @Patch('bulk')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Bulk-update a set of controls with the same field values' })
  @ApiOkResponse({ description: 'Number of controls updated' })
  bulkUpdate(
    @Body() dto: BulkUpdateControlDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.controlsService.bulkUpdate(tenantId, dto.ids, dto.data, user.id);
  }

  // ── Get one ───────────────────────────────────────────────────

  @Get(':id')
  @ApiOperation({ summary: 'Get control details by ID' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.controlsService.findOne(id, tenantId);
  }

  // ── Update ────────────────────────────────────────────────────

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.CONTROL_OWNER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update control fields' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateControlDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.controlsService.update(id, tenantId, dto, user.id);
  }

  // ── Delete ────────────────────────────────────────────────────

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a control' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse({ description: 'Control soft-deleted' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<void> {
    await this.controlsService.softDelete(id, tenantId, user.id);
  }

  // ── Archive ───────────────────────────────────────────────────

  @Post(':id/archive')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Archive (soft-retire) a control, preserving history' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Control archived' })
  archive(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.controlsService.archive(id, tenantId, user.id);
  }

  // ── Restore ───────────────────────────────────────────────────

  @Post(':id/restore')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Restore an archived control to its previous status' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Control restored' })
  restore(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.controlsService.restore(id, tenantId, user.id);
  }

  // ── Framework requirement mapping ─────────────────────────────

  @Post(':id/map-requirements')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Map framework requirements to this control (idempotent)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  mapRequirements(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: MapRequirementsDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.controlsService.mapRequirements(id, tenantId, dto, user.id);
  }

  // ── Risk mapping ──────────────────────────────────────────────

  @Get(':id/risks')
  @ApiOperation({ summary: 'List risks linked to this control' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'List of linked risks' })
  getRisks(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.controlsService.getRisks(id, tenantId);
  }

  @Post(':id/risks')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Link risks to this control (idempotent)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  mapRisks(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: MapRisksDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.controlsService.mapRisks(id, tenantId, dto.riskIds, user.id);
  }

  @Delete(':id/risks/:riskId')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unlink a risk from this control' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'riskId', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async unmapRisk(
    @Param('id', ParseUuidPipe) id: string,
    @Param('riskId', ParseUuidPipe) riskId: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.controlsService.unmapRisk(id, tenantId, riskId);
  }

  // ── Evidence ──────────────────────────────────────────────────

  @Get(':id/evidence')
  @ApiOperation({ summary: 'List evidence attached to this control' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  getEvidence(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.controlsService.getEvidence(id, tenantId, query);
  }

  // ── Tests ─────────────────────────────────────────────────────

  @Post(':id/tests')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.CONTROL_OWNER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Record a control test result' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Test recorded' })
  createTest(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CreateControlTestDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.controlsService.createTest(id, tenantId, dto, user.id);
  }

  @Get(':id/tests')
  @ApiOperation({ summary: 'Get test history for a control' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  getTests(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.controlsService.getTests(id, tenantId, query);
  }
}
