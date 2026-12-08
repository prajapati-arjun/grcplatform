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
import { VendorQuestionnairesService } from './vendor-questionnaires.service';
import {
  CreateQuestionnaireDto,
  SubmitResponsesDto,
} from './dto/create-questionnaire.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

@ApiTags('vendor-questionnaires')
@ApiBearerAuth('access-token')
@Controller({ path: 'vendors/:vendorId/questionnaires', version: '1' })
export class VendorQuestionnairesController {
  constructor(
    private readonly questionnairesService: VendorQuestionnairesService,
  ) {}

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a questionnaire from a template' })
  @ApiCreatedResponse({ description: 'Questionnaire created with pre-loaded questions' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  create(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Body() dto: CreateQuestionnaireDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.questionnairesService.createFromTemplate(
      vendorId,
      tenantId,
      dto,
      user.id,
    );
  }

  @Get()
  @ApiOperation({ summary: 'List questionnaires for a vendor' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  findAll(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.questionnairesService.findAll(vendorId, tenantId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get questionnaire with questions and responses' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.questionnairesService.findOne(id, vendorId, tenantId);
  }

  @Post(':id/send')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Send questionnaire to vendor for completion' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  sendToVendor(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.questionnairesService.sendToVendor(id, vendorId, tenantId);
  }

  @Post(':id/submit')
  @ApiOperation({ summary: 'Submit vendor responses to the questionnaire' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  submitResponses(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: SubmitResponsesDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.questionnairesService.submitResponses(
      id,
      vendorId,
      tenantId,
      dto,
      user.id,
    );
  }

  @Get(':id/score')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Score a submitted questionnaire' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  scoreQuestionnaire(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.questionnairesService.scoreQuestionnaire(id, vendorId, tenantId);
  }

  @Get(':id/report')
  @ApiOperation({ summary: 'Get questionnaire summary report with scores' })
  @ApiParam({ name: 'vendorId', type: String, format: 'uuid' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getReport(
    @Param('vendorId', ParseUuidPipe) vendorId: string,
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.questionnairesService.getQuestionnaireReport(
      id,
      vendorId,
      tenantId,
    );
  }
}
