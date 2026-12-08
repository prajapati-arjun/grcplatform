import {
  Controller, Get, Post, Patch, Delete, Body, Param, Query,
  HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { VendorCertificatesService } from './vendor-certificates.service';
import { CreateVendorCertificateDto, UpdateVendorCertificateDto } from './dto/vendor-tprm.dto';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

@ApiTags('vendors')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendors/:vendorId/certificates', version: '1' })
export class VendorCertificatesController {
  constructor(private readonly service: VendorCertificatesService) {}

  @Get()
  @ApiOperation({ summary: 'List vendor certificates' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  findAll(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.service.findAll(vendorId, tenantId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Add vendor certificate' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  create(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Body() dto: CreateVendorCertificateDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.service.create(vendorId, tenantId, dto, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update vendor certificate' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateVendorCertificateDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.service.update(id, vendorId, tenantId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove vendor certificate' })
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
