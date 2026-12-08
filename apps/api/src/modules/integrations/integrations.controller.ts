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
  ApiBearerAuth,
  ApiOperation,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiParam,
  ApiQuery,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { IsOptional, IsEnum, IsString } from 'class-validator';
import { IntegrationsService } from './integrations.service';
import { CreateIntegrationDto, IntegrationProvider, IntegrationStatus } from './dto/create-integration.dto';
import { UpdateIntegrationDto } from './dto/update-integration.dto';
import { StoreCredentialsDto } from './dto/store-credentials.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

// ─────────────────────────────────────────────────────────────────────────────
// Query param DTOs
// ─────────────────────────────────────────────────────────────────────────────

class IntegrationsFilterQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: IntegrationProvider })
  @IsOptional()
  @IsEnum(IntegrationProvider)
  provider?: IntegrationProvider;

  @ApiPropertyOptional({ enum: IntegrationStatus })
  @IsOptional()
  @IsEnum(IntegrationStatus)
  status?: IntegrationStatus;
}

class FindingsFilterQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filter by severity (CRITICAL, HIGH, MEDIUM, LOW, INFORMATIONAL)' })
  @IsOptional()
  @IsString()
  severity?: string;

  @ApiPropertyOptional({ description: 'Filter by source (SONARQUBE, TRIVY_CI, GITLEAKS_CI)' })
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional({ description: 'Filter by status (ACTIVE, RESOLVED)' })
  @IsOptional()
  @IsString()
  status?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Controller
// ─────────────────────────────────────────────────────────────────────────────

@ApiTags('Integrations')
@ApiBearerAuth('access-token')
@Controller({ path: 'integrations', version: '1' })
export class IntegrationsController {
  constructor(private readonly integrationsService: IntegrationsService) {}

  // ──────────────────────────────────────────────────────────
  // Provider metadata (public-ish — any authenticated user)
  // ──────────────────────────────────────────────────────────

  @Get('providers')
  @ApiOperation({
    summary: 'List available integration providers with their capabilities and config schema',
  })
  @ApiOkResponse({ description: 'Provider registry returned' })
  getProviders() {
    return this.integrationsService.getProviders();
  }

  // ──────────────────────────────────────────────────────────
  // Integration CRUD
  // ──────────────────────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'List all integrations for the current tenant' })
  @ApiPaginated(Object)
  findAll(
    @Query() query: IntegrationsFilterQuery,
    @CurrentTenant() tenantId: string,
  ) {
    const { provider, status, ...paginationQuery } = query;
    return this.integrationsService.findAll(tenantId, paginationQuery as PaginationQueryDto, { provider, status });
  }

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a new integration for the tenant' })
  @ApiCreatedResponse({ description: 'Integration record created (status: PENDING_CREDENTIALS)' })
  create(
    @Body() dto: CreateIntegrationDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.integrationsService.create(tenantId, dto, user.id);
  }

  @Get(':id/credentials')
  @ApiOperation({
    summary: 'List credential metadata for an integration (no secrets)',
    description: 'Returns label, type, and timestamps only — never secret values.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Credential summaries (0 or 1 row)' })
  listCredentials(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.integrationsService.listCredentialSummaries(tenantId, id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get integration details including last sync jobs and asset/finding counts' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Integration details' })
  findOne(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.integrationsService.findOne(tenantId, id);
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update integration configuration or schedule' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateIntegrationDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.integrationsService.update(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete an integration (data is retained)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse({ description: 'Integration deleted' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.integrationsService.remove(tenantId, id);
  }

  // ──────────────────────────────────────────────────────────
  // Credentials
  // ──────────────────────────────────────────────────────────

  @Post(':id/credentials')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Store encrypted credentials for this integration',
    description:
      'Credentials are encrypted with AES-256-GCM before being persisted. ' +
      'The plaintext is never stored or logged. After storing credentials, call /test-connection to verify.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Credentials encrypted and stored' })
  @HttpCode(HttpStatus.CREATED)
  storeCredentials(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: StoreCredentialsDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.integrationsService.storeCredentials(tenantId, id, dto);
  }

  // ──────────────────────────────────────────────────────────
  // Connection & Sync
  // ──────────────────────────────────────────────────────────

  @Post(':id/test-connection')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Test connectivity to the cloud/database provider',
    description: 'For AWS: calls STS GetCallerIdentity. For OCI: lists compartments. For Oracle DB: executes SELECT 1 FROM DUAL.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Connection test result' })
  testConnection(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.integrationsService.testConnection(tenantId, id);
  }

  @Post(':id/sync')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Trigger a manual sync for this integration',
    description:
      'Creates a SyncJob record and immediately begins evidence collection / findings sync ' +
      "based on the integration's enabledCapabilities. Returns the job ID.",
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  triggerSync(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.integrationsService.triggerSync(tenantId, id, user.id);
  }

  @Get(':id/sync-history')
  @ApiOperation({ summary: 'Get paginated sync job history for this integration' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  getSyncHistory(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.integrationsService.getSyncHistory(tenantId, id, query);
  }

  // ──────────────────────────────────────────────────────────
  // Findings (SonarQube/Jenkins CI findings ingested via webhook)
  // ──────────────────────────────────────────────────────────

  @Get(':id/findings')
  @ApiOperation({ summary: 'List CI findings ingested for this integration (SonarQube/Jenkins webhooks)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiQuery({ name: 'severity', required: false, type: String })
  @ApiQuery({ name: 'source', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiPaginated(Object)
  getFindings(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: FindingsFilterQuery,
    @CurrentTenant() tenantId: string,
  ) {
    const { severity, source, status, ...paginationQuery } = query;
    return this.integrationsService.getFindings(tenantId, id, { severity, source, status }, paginationQuery as PaginationQueryDto);
  }
}
