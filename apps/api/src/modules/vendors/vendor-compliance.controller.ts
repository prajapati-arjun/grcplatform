import { Controller, Get, Put, Body, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { VendorComplianceService } from './vendor-compliance.service';
import { UpsertVendorComplianceMappingDto, VendorComplianceFramework } from './dto/vendor-tprm.dto';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';

@ApiTags('vendors')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendors/:vendorId/compliance', version: '1' })
export class VendorComplianceController {
  constructor(private readonly service: VendorComplianceService) {}

  @Get()
  @ApiOperation({ summary: 'List vendor compliance mappings' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  findAll(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.service.findAll(vendorId, tenantId);
  }

  @Put(':framework')
  @ApiOperation({ summary: 'Upsert vendor compliance framework mapping' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'framework', enum: VendorComplianceFramework })
  upsert(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('framework') framework: VendorComplianceFramework,
    @Body() dto: UpsertVendorComplianceMappingDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.service.upsert(vendorId, tenantId, framework, dto, user.id);
  }
}
