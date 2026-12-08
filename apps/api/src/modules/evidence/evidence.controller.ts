import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { EvidenceService } from './evidence.service';
import {
  RequestUploadUrlDto,
  CompleteUploadDto,
} from './dto/create-evidence.dto';
import { ReviewEvidenceDto } from './dto/review-evidence.dto';
import { LinkEvidenceDto } from './dto/link-evidence.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { DenyAdminBypass } from '../../common/decorators/deny-admin-bypass.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

class EvidenceFilterQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Comma-separated status values, e.g. PENDING,APPROVED' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  controlId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  auditRequestId?: string;
}

@ApiTags('evidence')
@ApiBearerAuth('access-token')
@Controller({ path: 'evidence', version: '1' })
export class EvidenceController {
  constructor(private readonly evidenceService: EvidenceService) {}

  @Get()
  @ApiOperation({ summary: 'List evidence with filters' })
  @ApiPaginated(Object)
  findAll(@Query() query: EvidenceFilterQuery, @CurrentTenant() tenantId: string) {
    const { status, controlId, auditRequestId, ...paginationQuery } = query;
    return this.evidenceService.findAll(tenantId, paginationQuery as PaginationQueryDto, {
      status,
      controlId,
      auditRequestId,
    });
  }

  @Post('upload-url')
  @ApiOperation({ summary: 'Get a presigned S3 URL for direct file upload' })
  @ApiCreatedResponse({ description: 'Presigned upload URL generated' })
  requestUploadUrl(
    @Body() dto: RequestUploadUrlDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.evidenceService.requestUploadUrl(tenantId, dto, user.id);
  }

  @Post('complete-upload')
  @ApiOperation({ summary: 'Confirm upload and create evidence record' })
  @ApiCreatedResponse({ description: 'Evidence record created' })
  completeUpload(
    @Body() dto: CompleteUploadDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.evidenceService.completeUpload(tenantId, dto, user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get evidence details' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(@Param('id', ParseUuidPipe) id: string, @CurrentTenant() tenantId: string) {
    return this.evidenceService.findOne(id, tenantId);
  }

  @Post(':id/review')
  @Roles(
    UserRole.GRC_ADMIN,
    UserRole.TENANT_ADMIN,
    UserRole.COMPLIANCE_MANAGER,
    UserRole.AUDITOR,
    UserRole.SUPER_ADMIN,
  )
  @DenyAdminBypass()
  @ApiOperation({
    summary: 'Approve or reject evidence',
    description:
      'Segregation of duties enforced: reviewer cannot be the uploader. ' +
      'Even GRC_ADMIN must satisfy the explicit role check — no tenant-admin shortcut.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  review(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: ReviewEvidenceDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.evidenceService.review(id, tenantId, dto, user.id);
  }

  @Post(':id/link')
  @ApiOperation({ summary: 'Link evidence to an entity (control, requirement, audit request, etc.)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  link(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: LinkEvidenceDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.evidenceService.link(id, tenantId, dto, user.id);
  }

  @Get(':id/versions')
  @ApiOperation({ summary: 'Get evidence version history' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getVersions(@Param('id', ParseUuidPipe) id: string, @CurrentTenant() tenantId: string) {
    return this.evidenceService.getVersions(id, tenantId);
  }

  @Get(':id/download-url')
  @ApiOperation({ summary: 'Get a temporary signed download URL' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getDownloadUrl(@Param('id', ParseUuidPipe) id: string, @CurrentTenant() tenantId: string) {
    return this.evidenceService.generateDownloadUrl(id, tenantId);
  }
}
