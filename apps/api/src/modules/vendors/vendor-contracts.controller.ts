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
  ApiQuery,
} from '@nestjs/swagger';
import { VendorContractsService } from './vendor-contracts.service';
import {
  CreateContractDto,
  UpdateContractDto,
  RenewContractDto,
} from './dto/create-contract.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

@ApiTags('vendor-contracts')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendors/:vendorId/contracts', version: '1' })
export class VendorContractsController {
  constructor(private readonly contractsService: VendorContractsService) {}

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a new vendor contract' })
  @ApiCreatedResponse({ description: 'Contract created' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  create(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Body() dto: CreateContractDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.contractsService.create(vendorId, tenantId, dto, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'List contracts for a vendor' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  findAll(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.contractsService.findAll(vendorId, tenantId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get contract details' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.contractsService.findOne(id, vendorId, tenantId);
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update a contract' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateContractDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.contractsService.update(id, vendorId, tenantId, dto);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a contract' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  async remove(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.contractsService.softDelete(id, vendorId, tenantId);
  }

  @Post(':id/renew')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Renew a contract with a new end date' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  renew(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: RenewContractDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.contractsService.renewContract(id, vendorId, tenantId, dto);
  }
}

/**
 * Separate controller for tenant-wide contract queries (not nested under a specific vendor).
 */
@ApiTags('vendor-contracts')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendor-contracts', version: '1' })
export class VendorContractsGlobalController {
  constructor(private readonly contractsService: VendorContractsService) {}

  @Get('expiring')
  @ApiOperation({ summary: 'Get contracts expiring within N days across all vendors' })
  @ApiQuery({ name: 'days', type: Number, example: 90, description: 'Number of days to look ahead' })
  @ApiPaginated(Object)
  getExpiringContracts(
    @Query('days') days: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    const parsedDays = parseInt(days, 10) || 90;
    return this.contractsService.getExpiringContracts(tenantId, parsedDays, query);
  }
}
