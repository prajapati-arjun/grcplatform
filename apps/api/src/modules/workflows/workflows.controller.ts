/**
 * Administration → Workflows REST surface.
 *
 *   GET    /v1/workflows                          list (tenant-scoped)
 *   GET    /v1/workflows/triggers                 trigger catalogue (static)
 *   POST   /v1/workflows                          create
 *   GET    /v1/workflows/:id                      detail
 *   PATCH  /v1/workflows/:id                      partial update
 *   DELETE /v1/workflows/:id                      soft delete
 *   POST   /v1/workflows/:id/run                  enqueue manual run (202)
 *   GET    /v1/workflows/:id/executions           paginated execution history
 *   GET    /v1/workflow-executions/:id            single execution detail
 *
 * Authorisation: write paths are restricted to TENANT_ADMIN +
 * SUPER_ADMIN (and GRC_ADMIN inherits via the bypass logic in
 * RolesGuard). Read paths are open to anyone authenticated within the
 * tenant — the workflows surface contains no PII or secrets.
 *
 * Run semantics: `POST /:id/run` returns 202 + executionId immediately;
 * the BullMQ-backed processor walks the step DAG asynchronously. The
 * caller polls `GET /workflow-executions/:id` to observe progress.
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { Transform } from 'class-transformer';
import { WorkflowsService } from './workflows.service';
import { WorkflowExecutionService } from './workflow-execution.service';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { UpdateWorkflowDto } from './dto/update-workflow.dto';
import { RunWorkflowDto } from './dto/run-workflow.dto';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../common/decorators/current-user.decorator';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

class WorkflowsFilterQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filter by trigger key' })
  @IsOptional()
  @IsString()
  trigger?: string;

  @ApiPropertyOptional({ description: 'Filter by active flag' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value === 'true' : Boolean(value),
  )
  @IsBoolean()
  isActive?: boolean;
}

@ApiTags('workflows')
@ApiBearerAuth('access-token')
@Controller({ path: 'workflows', version: '1' })
export class WorkflowsController {
  constructor(
    private readonly workflowsService: WorkflowsService,
    private readonly executionService: WorkflowExecutionService,
  ) {}

  @Get('triggers')
  @ApiOperation({ summary: 'List trigger catalogue (events workflows can listen to)' })
  @ApiOkResponse({ description: 'Trigger catalogue (static)' })
  getTriggers() {
    return this.workflowsService.getTriggers();
  }

  @Get()
  @ApiOperation({ summary: 'List workflows for the current tenant' })
  @ApiOkResponse({ description: 'Paginated workflow list' })
  findAll(
    @Query() query: WorkflowsFilterQuery,
    @CurrentTenant() tenantId: string,
  ) {
    return this.workflowsService.findAll(tenantId, {
      page: query.page,
      limit: query.limit,
      search: query.search,
      trigger: query.trigger,
      isActive: query.isActive,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get workflow by id' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Workflow detail' })
  findOne(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.workflowsService.findOne(tenantId, id);
  }

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Create a workflow' })
  @ApiCreatedResponse({ description: 'Workflow created' })
  create(
    @Body() dto: CreateWorkflowDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.workflowsService.create(tenantId, dto, user.id);
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Update a workflow' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Workflow updated' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateWorkflowDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.workflowsService.update(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a workflow' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse({ description: 'Workflow deleted' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.workflowsService.remove(tenantId, id);
  }

  @Post(':id/run')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({
    summary: 'Enqueue a workflow run',
    description:
      'Persists a WorkflowExecution row in `pending` state and enqueues a BullMQ job for the runner to walk the step DAG. Returns immediately with the executionId — poll GET /v1/workflow-executions/:id for progress.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Execution enqueued (202)' })
  async run(
    @Param('id', ParseUuidPipe) id: string,
    @Body() body: RunWorkflowDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.executionService.enqueue(
      tenantId,
      id,
      body.triggerType ?? 'manual',
      body.payload ?? {},
      user.id,
    );
  }

  @Get(':id/executions')
  @ApiOperation({ summary: 'Paginated execution history for a workflow' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Paginated WorkflowExecution list' })
  listExecutions(
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.executionService.listForWorkflow(tenantId, id, {
      page: query.page,
      limit: query.limit,
    });
  }
}

/**
 * Side controller for the single-execution endpoint. Mounted at
 * `/v1/workflow-executions/:id` rather than `/v1/workflows/:id/...`
 * because executions are referenced by id alone in the UI (a polling
 * path that doesn't need to know which workflow they belong to).
 */
@ApiTags('workflows')
@ApiBearerAuth('access-token')
@Controller({ path: 'workflow-executions', version: '1' })
export class WorkflowExecutionsController {
  constructor(private readonly executionService: WorkflowExecutionService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get a single workflow execution by id' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'WorkflowExecution row including stepsLog' })
  findOne(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.executionService.findExecution(tenantId, id);
  }
}
