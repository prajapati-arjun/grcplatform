import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { VendorScorecardsService } from './vendor-scorecards.service';
import { CreateScorecardDto } from './dto/create-scorecard.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

@ApiTags('vendor-scorecards')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendors/:vendorId/scorecards', version: '1' })
export class VendorScorecardsController {
  constructor(
    private readonly scorecardsService: VendorScorecardsService,
  ) {}

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a manual vendor scorecard' })
  @ApiCreatedResponse({ description: 'Scorecard created' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  create(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Body() dto: CreateScorecardDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.scorecardsService.create(vendorId, tenantId, dto, user.id);
  }

  @Post('calculate')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Calculate scorecard from latest questionnaire and assessment data' })
  @ApiCreatedResponse({ description: 'Scorecard calculated and saved' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  calculate(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.scorecardsService.calculateScorecard(vendorId, tenantId, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'List scorecards for a vendor' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  findAll(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.scorecardsService.findAll(vendorId, tenantId, query);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get vendor score trend over time' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  getScoreHistory(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.scorecardsService.getScoreHistory(vendorId, tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get scorecard details' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.scorecardsService.findOne(id, vendorId, tenantId);
  }
}

/**
 * Separate controller for tenant-wide scorecard queries.
 */
@ApiTags('vendor-scorecards')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendor-scorecards', version: '1' })
export class VendorScorecardsGlobalController {
  constructor(
    private readonly scorecardsService: VendorScorecardsService,
  ) {}

  @Get('risk-matrix')
  @ApiOperation({ summary: 'Get all vendors plotted on a risk matrix' })
  getRiskMatrix(@CurrentTenant() tenantId: string) {
    return this.scorecardsService.getVendorRiskMatrix(tenantId);
  }
}
