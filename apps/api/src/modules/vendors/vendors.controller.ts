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
} from '@nestjs/swagger';
import { VendorsService, UpdateVendorDto } from './vendors.service';
import { CreateVendorDto } from './dto/create-vendor.dto';
import { CreateVendorAssessmentDto } from './dto/create-assessment.dto';
import { TransitionVendorDto, CreateVendorFullDto } from './dto/vendor-tprm.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

@ApiTags('vendors')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendors', version: '1' })
export class VendorsController {
  constructor(private readonly vendorsService: VendorsService) {}

  @Get()
  @ApiOperation({ summary: 'List vendors' })
  @ApiPaginated(Object)
  findAll(@Query() query: PaginationQueryDto, @CurrentTenant() tenantId: string) {
    return this.vendorsService.findAll(tenantId, query);
  }

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Add a new vendor' })
  @ApiCreatedResponse({ description: 'Vendor created' })
  create(
    @Body() dto: CreateVendorFullDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.vendorsService.create(tenantId, dto as any, user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get vendor details' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(@Param('id', ParseUuidPipe) id: string, @CurrentTenant() tenantId: string) {
    return this.vendorsService.findOne(id, tenantId);
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update vendor' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateVendorDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.vendorsService.update(id, tenantId, dto);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove vendor' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.vendorsService.softDelete(id, tenantId);
  }

  @Post(':id/assessments')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a vendor risk assessment' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  createAssessment(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CreateVendorAssessmentDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.vendorsService.createAssessment(id, tenantId, dto, user.id);
  }

  @Get(':id/assessments')
  @ApiOperation({ summary: 'List vendor assessments' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  getAssessments(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.vendorsService.getAssessments(id, tenantId, query);
  }

  @Post(':id/transition')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Trigger vendor lifecycle transition' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  transition(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: TransitionVendorDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.vendorsService.transition(id, tenantId, dto, user.id);
  }

  @Get(':id/timeline')
  @ApiOperation({ summary: 'Get vendor lifecycle timeline' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getTimeline(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.vendorsService.getTimeline(id, tenantId);
  }

  @Get('dashboard/summary')
  @ApiOperation({ summary: 'Vendor module KPI summary for dashboard' })
  getDashboardSummary(@CurrentTenant() tenantId: string) {
    return this.vendorsService.getDashboardSummary(tenantId);
  }
}
