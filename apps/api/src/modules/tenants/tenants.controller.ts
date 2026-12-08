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
  ApiNotFoundResponse,
  ApiConflictResponse,
} from '@nestjs/swagger';
import { TenantsService } from './tenants.service';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

@ApiTags('tenants')
@ApiBearerAuth('access-token')
@Controller({ path: 'tenants', version: '1' })
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get()
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.TENANT_ADMIN,
    UserRole.GRC_ADMIN,
    UserRole.COMPLIANCE_MANAGER,
  )
  @ApiOperation({
    summary: 'List tenants (Super Admin sees all; other admins see their own)',
  })
  @ApiPaginated(Object)
  findAll(
    @Query() query: PaginationQueryDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    // Super Admin sees everything; tenant-scoped admins see only their
    // home tenant so the Administration → Tenants grid still renders
    // something meaningful for non-platform-owners.
    if (user.role === UserRole.SUPER_ADMIN) {
      return this.tenantsService.findAll(query);
    }
    return this.tenantsService.findAllForUser(user.id, query);
  }

  @Get('current')
  @ApiOperation({ summary: 'Get the tenant for the current caller' })
  @ApiOkResponse({ description: 'Current tenant details' })
  getCurrent(@CurrentTenant() tenantId: string) {
    return this.tenantsService.getCurrent(tenantId);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a new tenant (Super Admin only)' })
  @ApiCreatedResponse({ description: 'Tenant created successfully' })
  @ApiConflictResponse({ description: 'Tenant with this slug already exists' })
  create(@Body() dto: CreateTenantDto) {
    return this.tenantsService.create(dto);
  }

  @Get(':id')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.TENANT_ADMIN,
    UserRole.GRC_ADMIN,
    UserRole.COMPLIANCE_MANAGER,
  )
  @ApiOperation({ summary: 'Get tenant by ID' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Tenant details' })
  @ApiNotFoundResponse({ description: 'Tenant not found' })
  findOne(@Param('id', ParseUuidPipe) id: string) {
    return this.tenantsService.findOne(id);
  }

  @Patch(':id')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.TENANT_ADMIN,
    UserRole.GRC_ADMIN,
  )
  @ApiOperation({ summary: 'Update tenant details' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNotFoundResponse({ description: 'Tenant not found' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateTenantDto,
  ) {
    return this.tenantsService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a tenant (Super Admin only)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<void> {
    await this.tenantsService.softDelete(id, user.id);
  }
}
