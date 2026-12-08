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
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiParam,
  ApiOkResponse,
} from '@nestjs/swagger';
import { IsOptional, IsEnum, IsBoolean, IsArray, IsString } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { RisksService } from './risks.service';
import { RiskScoringService } from './risk-scoring.service';
import { CreateRiskDto, RiskStatus, RiskCategory, RiskPriority } from './dto/create-risk.dto';
import { UpdateRiskDto } from './dto/update-risk.dto';
import { LinkControlsDto } from './dto/link-controls.dto';
import { AssessRiskDto } from './dto/assess-risk.dto';
import { ArchiveRiskDto } from './dto/archive-risk.dto';
import { DuplicateRiskDto } from './dto/duplicate-risk.dto';
import {
  BulkUpdateRisksDto,
  BulkArchiveRisksDto,
  UnlinkControlsDto,
} from './dto/bulk-update-risks.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

class RisksFilterQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: RiskStatus })
  @IsOptional()
  @IsEnum(RiskStatus)
  status?: RiskStatus;

  @ApiPropertyOptional({ enum: RiskCategory })
  @IsOptional()
  @IsEnum(RiskCategory)
  category?: RiskCategory;

  @ApiPropertyOptional()
  @IsOptional()
  ownerId?: string;

  @ApiPropertyOptional({ enum: RiskPriority })
  @IsOptional()
  @IsEnum(RiskPriority)
  priority?: RiskPriority;

  @ApiPropertyOptional({ description: 'Filter by reviewer user ID' })
  @IsOptional()
  reviewerId?: string;

  @ApiPropertyOptional({ description: 'Include archived risks in results', default: false })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({ description: 'Filter by tags (comma-separated)', type: [String] })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.split(',').filter(Boolean) : value))
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

@ApiTags('risks')
@ApiBearerAuth('access-token')
@Controller({ path: 'risks', version: '1' })
export class RisksController {
  constructor(
    private readonly risksService: RisksService,
    private readonly riskScoringService: RiskScoringService,
  ) {}

  // ─── Read-only ────────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'List risks with filters and pagination' })
  @ApiPaginated(Object)
  findAll(
    @Query() query: RisksFilterQuery,
    @CurrentTenant() tenantId: string,
  ) {
    const { status, category, ownerId, priority, reviewerId, includeArchived, tags, ...paginationQuery } = query;
    return this.risksService.findAll(
      tenantId,
      paginationQuery as PaginationQueryDto,
      { status, category, ownerId, priority, reviewerId, includeArchived, tags },
    );
  }

  @Get('metrics')
  @ApiOperation({ summary: 'Get risk register dashboard metrics' })
  @ApiOkResponse({ description: 'Aggregated risk metrics for the tenant' })
  getMetrics(@CurrentTenant() tenantId: string) {
    return this.risksService.getMetrics(tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get risk details by ID' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.risksService.findOne(id, tenantId);
  }

  // ─── Mutations ────────────────────────────────────────────

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a new risk' })
  @ApiCreatedResponse({ description: 'Risk created' })
  create(
    @Body() dto: CreateRiskDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.risksService.create(tenantId, dto, user.id);
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update risk (lifecycle-aware)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateRiskDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.risksService.update(id, tenantId, dto, user.id);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a risk (sets deleted_at)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<void> {
    await this.risksService.softDelete(id, tenantId, user.id);
  }

  // ─── Lifecycle ────────────────────────────────────────────

  @Post(':id/archive')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Archive a risk (preserves data, excludes from active register)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  archive(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: ArchiveRiskDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.risksService.archive(id, tenantId, user.id, dto);
  }

  @Post(':id/restore')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Restore an archived risk back to its previous status' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  restore(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.risksService.restore(id, tenantId, user.id);
  }

  @Post(':id/duplicate')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Duplicate a risk with a new code; copy starts in DRAFT' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Duplicated risk created' })
  @HttpCode(HttpStatus.CREATED)
  duplicate(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: DuplicateRiskDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.risksService.duplicate(id, tenantId, user.id, dto);
  }

  // ─── Control Mapping ─────────────────────────────────────

  @Post(':id/link-controls')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Link mitigating controls to a risk (idempotent upsert)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  linkControls(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: LinkControlsDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.risksService.linkControls(id, tenantId, dto);
  }

  @Delete(':id/link-controls')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Unlink controls from a risk' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  unlinkControls(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UnlinkControlsDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.risksService.unlinkControls(id, tenantId, dto);
  }

  // ─── Assessment ───────────────────────────────────────────

  @Post(':id/assess')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Submit a risk assessment with residual scores' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  assess(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: AssessRiskDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.risksService.assess(id, tenantId, dto, user.id);
  }

  // ─── Scoring Recompute ────────────────────────────────────

  @Post(':id/recompute')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Recompute residual risk score for a single risk' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  recompute(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.riskScoringService.recomputeAndPersist(tenantId, id);
  }

  @Post('recompute-all')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Recompute residual risk for every active risk in the tenant' })
  recomputeAll(@CurrentTenant() tenantId: string) {
    return this.riskScoringService.recomputeAllForTenant(tenantId);
  }

  // ─── Bulk Operations ─────────────────────────────────────

  @Patch('bulk')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Bulk update a set of risks (status, priority, owner, reviewer)' })
  bulkUpdate(
    @Body() dto: BulkUpdateRisksDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.risksService.bulkUpdate(tenantId, dto, user.id);
  }

  @Post('bulk-archive')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Bulk archive a set of risks' })
  bulkArchive(
    @Body() dto: BulkArchiveRisksDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.risksService.bulkArchive(tenantId, dto, user.id);
  }
}
