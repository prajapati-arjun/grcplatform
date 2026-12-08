import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { VendorRiskService } from './vendor-risk.service';
import { CreateVendorRiskAssessmentDto } from './dto/vendor-tprm.dto';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';

@ApiTags('vendors')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendors/:vendorId/risk', version: '1' })
export class VendorRiskController {
  constructor(private readonly service: VendorRiskService) {}

  @Get()
  @ApiOperation({ summary: 'Get latest vendor risk assessment' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  getLatest(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.service.getLatest(vendorId, tenantId);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get vendor risk assessment history' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  getHistory(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.service.getHistory(vendorId, tenantId);
  }

  @Post()
  @ApiOperation({ summary: 'Create vendor risk assessment' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  create(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Body() dto: CreateVendorRiskAssessmentDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.service.create(vendorId, tenantId, dto, user.id);
  }
}
