/**
 * Administration → Templates REST surface.
 *
 *   GET    /v1/templates              list (tenant-scoped)
 *   GET    /v1/templates/categories   category catalogue (static)
 *   POST   /v1/templates              create
 *   GET    /v1/templates/:id          detail
 *   PATCH  /v1/templates/:id          partial update
 *   DELETE /v1/templates/:id          soft delete
 *
 * Authorisation:
 *   Read: any authenticated user in the tenant.
 *   Write: TENANT_ADMIN, SUPER_ADMIN, COMPLIANCE_MANAGER (controls
 *   compliance team can author templates without needing full admin).
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { TemplatesService } from './templates.service';
import { CreateTemplateDto } from './dto/create-template.dto';
import { UpdateTemplateDto } from './dto/update-template.dto';
import {
  CloneToAuditRequestDto,
  CloneToEvidenceRequestDto,
  CloneToPolicyDto,
  CloneToVendorQuestionnaireDto,
} from './dto/clone-template.dto';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../common/decorators/current-user.decorator';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

class TemplatesFilterQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filter by category key' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ description: 'Filter by active flag' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value === 'true' : Boolean(value),
  )
  @IsBoolean()
  isActive?: boolean;
}

@ApiTags('templates')
@ApiBearerAuth('access-token')
@Controller({ path: 'templates', version: '1' })
export class TemplatesController {
  constructor(private readonly templatesService: TemplatesService) {}

  @Get('categories')
  @ApiOperation({ summary: 'List template category catalogue' })
  @ApiOkResponse({ description: 'Category catalogue (static)' })
  getCategories() {
    return this.templatesService.getCategories();
  }

  @Get()
  @ApiOperation({ summary: 'List templates for the current tenant' })
  @ApiOkResponse({ description: 'Paginated template list' })
  findAll(
    @Query() query: TemplatesFilterQuery,
    @CurrentTenant() tenantId: string,
  ) {
    return this.templatesService.findAll(tenantId, {
      page: query.page,
      limit: query.limit,
      search: query.search,
      category: query.category,
      isActive: query.isActive,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get template by id' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Template detail' })
  findOne(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.templatesService.findOne(tenantId, id);
  }

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Create a template' })
  @ApiCreatedResponse({ description: 'Template created' })
  create(
    @Body() dto: CreateTemplateDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.templatesService.create(tenantId, dto, user.id);
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Update a template' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Template updated' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateTemplateDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.templatesService.update(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a template' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse({ description: 'Template deleted' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.templatesService.remove(tenantId, id);
  }

  // ── Clone-into-X (LAUNCH_CHECKLIST A14) ───────────────────────────
  //
  // Four sibling endpoints that spawn a new entity using this template
  // as the starting shape. All require write-tier roles.

  @Post(':id/clone-as-policy')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Clone a template into a new policy template' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Policy template created' })
  cloneAsPolicy(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CloneToPolicyDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.templatesService.cloneToPolicy(tenantId, id, dto, user.id);
  }

  @Post(':id/clone-as-evidence-request')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR)
  @ApiOperation({
    summary: 'Clone a template into a new evidence request',
    description:
      'Creates an EvidenceRequest seeded with the template name + description. ' +
      'Caller supplies assignee + due date. Increments template.usage_count.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Evidence request created' })
  cloneAsEvidenceRequest(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CloneToEvidenceRequestDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.templatesService.cloneToEvidenceRequest(tenantId, id, dto, user.id);
  }

  @Post(':id/clone-as-audit-request')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR)
  @ApiOperation({
    summary: 'Clone a template into a new audit request',
    description:
      'Creates an AuditRequest tied to the supplied audit. Caller supplies ' +
      'audit + assignee. Increments template.usage_count.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Audit request created' })
  cloneAsAuditRequest(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CloneToAuditRequestDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.templatesService.cloneToAuditRequest(tenantId, id, dto, user.id);
  }

  @Post(':id/clone-as-vendor-questionnaire')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({
    summary: 'Clone a template into a vendor questionnaire',
    description:
      'Creates a VendorQuestionnaire in DRAFT status. If the template ' +
      'content carries a `questions` array, those rows are also created.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Vendor questionnaire created' })
  cloneAsVendorQuestionnaire(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CloneToVendorQuestionnaireDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.templatesService.cloneToVendorQuestionnaire(tenantId, id, dto, user.id);
  }
}
