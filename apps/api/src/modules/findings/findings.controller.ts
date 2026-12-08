import {
  Controller,
  Get,
  Post,
  Put,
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
  ApiParam,
  ApiCreatedResponse,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';
import {
  FindingsService,
  type CreateFindingPayload,
  type UpdateFindingPayload,
} from './findings.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

class FindingFiltersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Finding status filter' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: 'Severity level filter' })
  @IsOptional()
  @IsString()
  severity?: string;

  @ApiPropertyOptional({ description: 'Filter by owner user ID' })
  @IsOptional()
  @IsUUID('4')
  ownerId?: string;

  @ApiPropertyOptional({ description: 'Filter to a specific audit' })
  @IsOptional()
  @IsUUID('4')
  auditId?: string;

  @ApiPropertyOptional({ description: 'Filter to a specific control' })
  @IsOptional()
  @IsUUID('4')
  controlId?: string;
}

@ApiTags('findings')
@ApiBearerAuth('access-token')
@Controller({ path: 'findings', version: '1' })
export class FindingsController {
  constructor(private readonly findingsService: FindingsService) {}

  @Get()
  @ApiOperation({ summary: 'List findings (tenant-wide, across audits)' })
  @ApiPaginated(Object)
  findAll(
    @Query() query: FindingFiltersQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    // `query` is already a PaginationQueryDto subclass (has skip/orderBy
    // getters). Pass it through — the extra filter fields are harmless
    // when the service only reads pagination props off it.
    return this.findingsService.findAll(tenantId, query, {
      status: query.status,
      severity: query.severity,
      ownerId: query.ownerId,
      auditId: query.auditId,
      controlId: query.controlId,
    });
  }

  @Get('stats')
  @ApiOperation({ summary: 'Finding KPIs for dashboards' })
  stats(@CurrentTenant() tenantId: string) {
    return this.findingsService.stats(tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get finding details' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.findingsService.findOne(id, tenantId);
  }

  @Post()
  @Roles(
    UserRole.TENANT_ADMIN,
    UserRole.COMPLIANCE_MANAGER,
    UserRole.AUDITOR,
    UserRole.SUPER_ADMIN,
  )
  @ApiOperation({ summary: 'Create a finding' })
  @ApiCreatedResponse({ description: 'Finding created' })
  create(
    @Body() dto: CreateFindingPayload,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.findingsService.create(tenantId, dto, user.id);
  }

  @Put(':id')
  @Roles(
    UserRole.TENANT_ADMIN,
    UserRole.COMPLIANCE_MANAGER,
    UserRole.AUDITOR,
    UserRole.SUPER_ADMIN,
  )
  @ApiOperation({ summary: 'Update a finding' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateFindingPayload,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.findingsService.update(id, tenantId, dto, user.id);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a finding' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.findingsService.remove(id, tenantId);
  }
}
