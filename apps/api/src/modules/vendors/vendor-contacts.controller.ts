import {
  Controller, Get, Post, Patch, Delete, Body, Param,
  HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { VendorContactsService } from './vendor-contacts.service';
import { CreateVendorContactDto, UpdateVendorContactDto } from './dto/vendor-tprm.dto';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';

@ApiTags('vendors')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendors/:vendorId/contacts', version: '1' })
export class VendorContactsController {
  constructor(private readonly service: VendorContactsService) {}

  @Get()
  @ApiOperation({ summary: 'List vendor contacts' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  findAll(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.service.findAll(vendorId, tenantId);
  }

  @Post()
  @ApiOperation({ summary: 'Add vendor contact' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  create(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Body() dto: CreateVendorContactDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.service.create(vendorId, tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update vendor contact' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateVendorContactDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.service.update(id, vendorId, tenantId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove vendor contact' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  async remove(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.service.remove(id, vendorId, tenantId);
  }
}
