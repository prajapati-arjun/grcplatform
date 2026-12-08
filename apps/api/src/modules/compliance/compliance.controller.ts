import {
  Controller,
  Get,
  Post,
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
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { ComplianceService } from './compliance.service';
import { ComplianceScoringService } from './compliance-scoring.service';
import { FrameworksService } from '../frameworks/frameworks.service';
import { CreateAssessmentDto } from './dto/create-assessment.dto';
import {
  ComplianceQueryDto,
  GapAnalysisQueryDto,
  ComplianceTrendQueryDto,
} from './dto/compliance-query.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';

@ApiTags('compliance')
@ApiBearerAuth('access-token')
@Controller({ path: 'compliance', version: '1' })
export class ComplianceController {
  constructor(
    private readonly complianceService: ComplianceService,
    private readonly scoringService: ComplianceScoringService,
    private readonly frameworksService: FrameworksService,
  ) {}

  // ── Compliance Metrics Dashboard ──────────────────────────────

  @Get('metrics')
  @ApiOperation({
    summary:
      'Aggregate compliance metrics for the tenant dashboard: total frameworks, ' +
      'requirements by compliance status, open gaps, missing evidence.',
  })
  @ApiOkResponse({ description: 'Compliance metrics returned' })
  getMetrics(@CurrentTenant() tenantId: string) {
    return this.complianceService.getComplianceMetrics(tenantId);
  }

  // ── Frameworks (compliance view) ──────────────────────────────

  @Get('frameworks')
  @ApiOperation({
    summary:
      'List frameworks adopted by this tenant. Alias of GET /frameworks/my ' +
      'kept here because the compliance dashboard treats frameworks as ' +
      'a first-class compliance resource.',
  })
  listFrameworks(
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.frameworksService.findMyFrameworks(tenantId, query);
  }

  @Get('frameworks/:frameworkId/trend')
  @ApiOperation({
    summary: 'Monthly compliance trend for a single framework.',
  })
  @ApiParam({ name: 'frameworkId', type: String, format: 'uuid' })
  getFrameworkTrend(
    @Param('frameworkId', ParseUuidPipe) frameworkId: string,
    @Query() query: ComplianceTrendQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.complianceService.getComplianceTrend(
      tenantId,
      frameworkId,
      query.months ?? 12,
    );
  }

  // ── Compliance Posture ────────────────────────────────────────

  @Get('posture')
  @ApiOperation({ summary: 'Get overall compliance posture across all adopted frameworks' })
  @ApiOkResponse({ description: 'Compliance posture returned' })
  getPosture(@CurrentTenant() tenantId: string) {
    return this.complianceService.getCompliancePosture(tenantId);
  }

  @Get('frameworks/:frameworkId')
  @ApiOperation({ summary: 'Get detailed compliance view for a single framework' })
  @ApiParam({ name: 'frameworkId', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Framework compliance detail returned' })
  getFrameworkDetail(
    @Param('frameworkId', ParseUuidPipe) frameworkId: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.complianceService.getFrameworkDetail(tenantId, frameworkId);
  }

  // ── Gap Analysis ──────────────────────────────────────────────

  @Get('gap-analysis')
  @ApiOperation({ summary: 'Get gap analysis across adopted frameworks (optional frameworkId filter)' })
  @ApiOkResponse({ description: 'Gap analysis returned' })
  getGapAnalysis(
    @Query() query: GapAnalysisQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.complianceService.getGapAnalysis(tenantId, query);
  }

  // ── Assessments ───────────────────────────────────────────────

  @Post('assessments')
  @Roles(UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a new compliance assessment snapshot' })
  @ApiCreatedResponse({ description: 'Assessment created' })
  createAssessment(
    @Body() dto: CreateAssessmentDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.complianceService.createAssessment(tenantId, dto, user.id);
  }

  @Get('assessments')
  @ApiOperation({ summary: 'List past compliance assessments with pagination' })
  @ApiOkResponse({ description: 'Assessment list returned' })
  listAssessments(
    @Query() query: ComplianceQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.complianceService.listAssessments(tenantId, query);
  }

  @Get('assessments/:id')
  @ApiOperation({ summary: 'Get a single compliance assessment' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Assessment returned' })
  getAssessment(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.complianceService.getAssessment(tenantId, id);
  }

  @Delete('assessments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Delete a compliance assessment' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse({ description: 'Assessment deleted' })
  async deleteAssessment(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    await this.complianceService.deleteAssessment(tenantId, id);
  }

  @Get('assessments/:id1/compare/:id2')
  @ApiOperation({ summary: 'Compare two compliance assessments (same framework)' })
  @ApiParam({ name: 'id1', description: 'First assessment ID', type: String, format: 'uuid' })
  @ApiParam({ name: 'id2', description: 'Second assessment ID', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Assessment comparison returned' })
  compareAssessments(
    @Param('id1', ParseUuidPipe) id1: string,
    @Param('id2', ParseUuidPipe) id2: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.complianceService.getAssessmentComparison(tenantId, id1, id2);
  }

  // ── Trend ─────────────────────────────────────────────────────

  @Get('trend')
  @ApiOperation({ summary: 'Get compliance trend over time (monthly)' })
  @ApiOkResponse({ description: 'Compliance trend returned' })
  getComplianceTrend(
    @Query() query: ComplianceTrendQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.complianceService.getComplianceTrend(
      tenantId,
      query.frameworkId,
      query.months ?? 12,
    );
  }

  // ── Scoring ───────────────────────────────────────────────────

  @Get('score-summary')
  @ApiOperation({
    summary:
      'Per-tenant compliance score summary across all active frameworks. ' +
      'Cached for 5 min per (tenant, framework). Returns the overall ' +
      'equally-weighted average and the per-framework breakdown.',
  })
  @ApiOkResponse({ description: 'Score summary returned' })
  getScoreSummary(@CurrentTenant() tenantId: string) {
    return this.scoringService.computeSummary(tenantId);
  }

  @Get('frameworks/:id/score')
  @ApiOperation({
    summary:
      'Compliance readiness score for a single framework. Combines ' +
      'requirement coverage (60%) and evidence freshness (40%) into a ' +
      '0–100 integer. Cached for 5 min per (tenant, framework).',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Framework score returned' })
  getFrameworkScore(
    @Param('id', ParseUuidPipe) frameworkId: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.scoringService.computeForFramework(tenantId, frameworkId);
  }
}
