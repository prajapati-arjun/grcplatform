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
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { AuditsService } from './audits.service';
import { CreateAuditDto } from './dto/create-audit.dto';
import { UpdateAuditDto } from './dto/update-audit.dto';
import {
  CreateAuditRequestDto,
  UpdateAuditRequestDto,
} from './dto/create-audit-request.dto';
import { CreateFindingDto } from './dto/create-finding.dto';
import { CreateWalkthroughDto } from './dto/create-walkthrough.dto';
import { CreateSampleDto } from './dto/sample-audit.dto';
import { RetestFindingDto } from './dto/retest-finding.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

class AuditQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Comma-separated status values, e.g. PLANNED,IN_PROGRESS' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: 'Comma-separated audit type values' })
  @IsOptional()
  @IsString()
  auditType?: string;
}

@ApiTags('audits')
@ApiBearerAuth('access-token')
@Controller({ path: 'audits', version: '1' })
export class AuditsController {
  constructor(private readonly auditsService: AuditsService) {}

  @Get()
  @ApiOperation({ summary: 'List audits' })
  @ApiPaginated(Object)
  findAll(@Query() query: AuditQueryDto, @CurrentTenant() tenantId: string) {
    return this.auditsService.findAll(tenantId, query, {
      status: query.status,
      auditType: query.auditType,
    });
  }

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a new audit' })
  @ApiCreatedResponse({ description: 'Audit created' })
  create(
    @Body() dto: CreateAuditDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.auditsService.create(tenantId, dto, user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get audit details' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(@Param('id', ParseUuidPipe) id: string, @CurrentTenant() tenantId: string) {
    return this.auditsService.findOne(id, tenantId);
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update audit' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateAuditDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.auditsService.update(id, tenantId, dto);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete audit' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.auditsService.softDelete(id, tenantId);
  }

  // --- Audit Requests ---

  @Post(':id/requests')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create an audit request (evidence request)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  createRequest(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CreateAuditRequestDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.auditsService.createRequest(id, tenantId, dto, user.id);
  }

  @Get(':id/requests')
  @ApiOperation({ summary: 'List audit requests' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  getRequests(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.auditsService.getRequests(id, tenantId, query);
  }

  @Patch(':id/requests/:requestId')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update audit request status' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'requestId', type: String, format: 'uuid' })
  updateRequest(
    @Param('id', ParseUuidPipe) id: string,
    @Param('requestId', ParseUuidPipe) requestId: string,
    @Body() dto: UpdateAuditRequestDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.auditsService.updateRequest(id, requestId, tenantId, dto);
  }

  // --- Findings ---

  @Post(':id/findings')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create an audit finding' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  createFinding(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CreateFindingDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.auditsService.createFinding(id, tenantId, dto, user.id);
  }

  @Get(':id/findings')
  @ApiOperation({ summary: 'List audit findings' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  getFindings(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.auditsService.getFindings(id, tenantId, query);
  }

  // --- Walkthroughs ---

  @Post(':id/walkthroughs')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Record a control walkthrough for this audit' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  createWalkthrough(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CreateWalkthroughDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.auditsService.createWalkthrough(id, tenantId, dto, user.id);
  }

  // --- Samples ---

  @Post(':id/samples')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Generate a sample for audit fieldwork',
    description:
      'Draws a deterministic sample (RANDOM/JUDGMENTAL/STRATIFIED) from a tenant-scoped population. Same audit + same seed reproduces the same draw.',
  })
  @ApiCreatedResponse({ description: 'Sample created' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  createSample(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CreateSampleDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.auditsService.createSample(id, tenantId, dto, user.id);
  }

  @Get(':id/samples')
  @ApiOperation({ summary: 'List samples generated for this audit' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  listSamples(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.auditsService.listSamples(id, tenantId, query);
  }

  // --- Retests ---

  @Post(':id/findings/:findingId/retest')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Request a retest for a finding',
    description:
      'Opens a pending retest record and fires the `finding.retest_requested` workflow trigger.',
  })
  @ApiCreatedResponse({ description: 'Retest requested' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'findingId', type: String, format: 'uuid' })
  requestRetest(
    @Param('id', ParseUuidPipe) id: string,
    @Param('findingId', ParseUuidPipe) findingId: string,
    @Body() dto: RetestFindingDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.auditsService.requestRetest(id, findingId, tenantId, dto, user.id);
  }

  @Get(':id/findings/:findingId/retests')
  @ApiOperation({ summary: 'List retests for a finding' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'findingId', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  listRetests(
    @Param('id', ParseUuidPipe) id: string,
    @Param('findingId', ParseUuidPipe) findingId: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.auditsService.listRetests(id, findingId, tenantId, query);
  }
}
