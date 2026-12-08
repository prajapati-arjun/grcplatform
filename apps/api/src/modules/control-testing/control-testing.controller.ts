import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, HttpCode, HttpStatus,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiOkResponse, ApiCreatedResponse,
  ApiBearerAuth, ApiParam, ApiNoContentResponse,
} from '@nestjs/swagger';
import { ControlTestingService } from './control-testing.service';
import { CreateTestPlanDto } from './dto/create-test-plan.dto';
import { UpdateTestPlanDto } from './dto/update-test-plan.dto';
import { CreateTestExecutionDto } from './dto/create-test-execution.dto';
import { SubmitTestExecutionDto } from './dto/submit-test-execution.dto';
import {
  ApproveTestExecutionDto,
  RejectTestExecutionDto,
  CloseTestExecutionDto,
  CancelTestExecutionDto,
  RetestExecutionDto,
} from './dto/review-test-execution.dto';
import { CreateTestFindingDto, UpdateTestFindingDto } from './dto/test-finding.dto';
import { AddTestEvidenceDto } from './dto/add-evidence.dto';
import { TestPlanQueryDto } from './dto/test-plan-query.dto';
import { TestExecutionQueryDto } from './dto/test-execution-query.dto';
import { BulkUpdateTestPlanDto, BulkUpdateTestExecutionDto } from './dto/bulk-update-test.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator';

const WRITER_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN,
  UserRole.COMPLIANCE_MANAGER, UserRole.CONTROL_OWNER, UserRole.AUDITOR,
] as const;

const REVIEWER_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN,
  UserRole.COMPLIANCE_MANAGER, UserRole.AUDITOR,
] as const;

const ADMIN_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.GRC_ADMIN,
] as const;

@ApiTags('control-testing')
@ApiBearerAuth('access-token')
@Controller({ path: 'control-testing', version: '1' })
export class ControlTestingController {
  constructor(private readonly svc: ControlTestingService) {}

  // ── Dashboard Metrics ──────────────────────────────────────

  @Get('metrics')
  @ApiOperation({ summary: 'Control testing dashboard metrics' })
  @ApiOkResponse({ description: 'Aggregated metrics' })
  getMetrics(@CurrentTenant() tenantId: string) {
    return this.svc.getMetrics(tenantId);
  }

  // ══════════════════════════════════════════════════════════
  // TEST PLANS
  // ══════════════════════════════════════════════════════════

  @Get('plans')
  @ApiOperation({ summary: 'List test plans with optional filters' })
  @ApiPaginated(Object)
  findAllPlans(
    @Query() query: TestPlanQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.svc.findAllPlans(tenantId, query);
  }

  @Post('plans')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Create a new test plan' })
  @ApiCreatedResponse({ description: 'Plan created' })
  createPlan(
    @Body() dto: CreateTestPlanDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.createPlan(tenantId, dto, user.id);
  }

  @Patch('plans/bulk')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Bulk update test plans' })
  bulkUpdatePlans(
    @Body() dto: BulkUpdateTestPlanDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.bulkUpdatePlans(tenantId, dto, user.id);
  }

  @Get('plans/:id')
  @ApiOperation({ summary: 'Get test plan details' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOnePlan(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.svc.findOnePlan(id, tenantId);
  }

  @Patch('plans/:id')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Update a test plan' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  updatePlan(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateTestPlanDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.updatePlan(id, tenantId, dto, user.id);
  }

  @Delete('plans/:id')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a test plan' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async deletePlan(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<void> {
    await this.svc.deletePlan(id, tenantId, user.id);
  }

  @Post('plans/:id/archive')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Archive a test plan' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  archivePlan(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.archivePlan(id, tenantId, user.id);
  }

  @Post('plans/:id/restore')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Restore an archived test plan' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  restorePlan(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.restorePlan(id, tenantId, user.id);
  }

  @Post('plans/:id/execute')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Create a test execution from this plan' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Execution created' })
  executePlan(
    @Param('id', ParseUuidPipe) id: string,
    @Body() body: { testerId?: string; reviewerId?: string; plannedStart?: string; plannedEnd?: string },
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.executePlan(id, tenantId, user.id, body);
  }

  @Get('plans/:id/executions')
  @ApiOperation({ summary: 'List executions for a test plan' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  getPlanExecutions(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: TestExecutionQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.svc.findAllExecutions(tenantId, Object.assign(new TestExecutionQueryDto(), query, { planId: id }));
  }

  // ══════════════════════════════════════════════════════════
  // TEST EXECUTIONS
  // ══════════════════════════════════════════════════════════

  @Get('executions')
  @ApiOperation({ summary: 'List test executions with optional filters' })
  @ApiPaginated(Object)
  findAllExecutions(
    @Query() query: TestExecutionQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.svc.findAllExecutions(tenantId, query);
  }

  @Post('executions')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Create a standalone test execution' })
  @ApiCreatedResponse({ description: 'Execution created' })
  createExecution(
    @Body() dto: CreateTestExecutionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.createExecution(tenantId, dto, user.id);
  }

  @Patch('executions/bulk')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Bulk update test executions' })
  bulkUpdateExecutions(
    @Body() dto: BulkUpdateTestExecutionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    // Minimal bulk: status/tester/reviewer update only
    return { message: 'Bulk update not implemented in MVP' };
  }

  @Get('executions/:id')
  @ApiOperation({ summary: 'Get test execution details' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOneExecution(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.svc.findOneExecution(id, tenantId);
  }

  @Patch('executions/:id')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Update execution fields (tester, dates, sampling)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  updateExecution(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CreateTestExecutionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.updateExecution(id, tenantId, dto, user.id);
  }

  @Delete('executions/:id')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a test execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async deleteExecution(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<void> {
    await this.svc.deleteExecution(id, tenantId, user.id);
  }

  // ── Workflow transitions ───────────────────────────────────

  @Post('executions/:id/start')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Start a planned execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  startExecution(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.startExecution(id, tenantId, user.id);
  }

  @Post('executions/:id/submit')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Submit execution results for review' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  submitExecution(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: SubmitTestExecutionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.submitExecution(id, tenantId, dto, user.id);
  }

  @Post('executions/:id/approve')
  @Roles(...REVIEWER_ROLES)
  @ApiOperation({ summary: 'Approve a submitted execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  approveExecution(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: ApproveTestExecutionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.approveExecution(id, tenantId, dto, user.id);
  }

  @Post('executions/:id/reject')
  @Roles(...REVIEWER_ROLES)
  @ApiOperation({ summary: 'Reject and return an execution for revision' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  rejectExecution(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: RejectTestExecutionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.rejectExecution(id, tenantId, dto, user.id);
  }

  @Post('executions/:id/close')
  @Roles(...REVIEWER_ROLES)
  @ApiOperation({ summary: 'Close an approved execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  closeExecution(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CloseTestExecutionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.closeExecution(id, tenantId, dto, user.id);
  }

  @Post('executions/:id/cancel')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Cancel an in-progress execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  cancelExecution(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CancelTestExecutionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.cancelExecution(id, tenantId, dto, user.id);
  }

  @Post('executions/:id/retest')
  @Roles(...REVIEWER_ROLES)
  @ApiOperation({ summary: 'Schedule a retest for this execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Retest execution created' })
  createRetest(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: RetestExecutionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.createRetest(id, tenantId, dto, user.id);
  }

  // ── Evidence ──────────────────────────────────────────────

  @Get('executions/:id/evidence')
  @ApiOperation({ summary: 'List evidence for a test execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  listEvidence(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.svc.listEvidence(id, tenantId, query);
  }

  @Post('executions/:id/evidence')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Add evidence to a test execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Evidence added' })
  addEvidence(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: AddTestEvidenceDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.addEvidence(id, tenantId, dto, user.id);
  }

  @Delete('executions/:id/evidence/:evidenceId')
  @Roles(...WRITER_ROLES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove evidence from a test execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'evidenceId', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async deleteEvidence(
    @Param('id', ParseUuidPipe) id: string,
    @Param('evidenceId', ParseUuidPipe) evidenceId: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<void> {
    await this.svc.deleteEvidence(id, evidenceId, tenantId, user.id);
  }

  // ── Findings ──────────────────────────────────────────────

  @Get('executions/:id/findings')
  @ApiOperation({ summary: 'List findings for a test execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiPaginated(Object)
  listFindings(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.svc.listFindings(id, tenantId, query);
  }

  @Post('executions/:id/findings')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Create a finding for a test execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Finding created' })
  createFinding(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CreateTestFindingDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.createFinding(id, tenantId, dto, user.id);
  }

  @Patch('executions/:id/findings/:findingId')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Update a finding' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'findingId', type: String, format: 'uuid' })
  updateFinding(
    @Param('id', ParseUuidPipe) id: string,
    @Param('findingId', ParseUuidPipe) findingId: string,
    @Body() dto: UpdateTestFindingDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.svc.updateFinding(id, findingId, tenantId, dto, user.id);
  }

  // ── Review Log ────────────────────────────────────────────

  @Get('executions/:id/review-log')
  @ApiOperation({ summary: 'Get the full review audit trail for an execution' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getReviewLog(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.svc.getReviewLog(id, tenantId);
  }
}
