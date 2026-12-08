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
  ApiOkResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { ExceptionsService } from './exceptions.service';
import { CreateExceptionDto } from './dto/create-exception.dto';
import { UpdateExceptionDto } from './dto/update-exception.dto';
import { ApproveExceptionDto } from './dto/approve-exception.dto';
import { RejectExceptionDto } from './dto/reject-exception.dto';
import { RenewExceptionDto } from './dto/renew-exception.dto';
import { ArchiveExceptionDto } from './dto/archive-exception.dto';
import { CloseExceptionDto } from './dto/close-exception.dto';
import { RevokeExceptionDto } from './dto/revoke-exception.dto';
import { BulkUpdateExceptionsDto } from './dto/bulk-update-exceptions.dto';
import { ExceptionQueryDto } from './dto/exception-query.dto';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';

// WRITER_ROLES: users who can create/update exception requests
// FIX: added CONTROL_OWNER — control owners frequently need to request exceptions
// against their own controls
const APPROVER_ROLES = [UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.SUPER_ADMIN, UserRole.GRC_ADMIN];
const WRITER_ROLES   = [UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.GRC_ADMIN, UserRole.COMPLIANCE_MANAGER, UserRole.CONTROL_OWNER];
const ADMIN_ROLES    = [UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.GRC_ADMIN];

@ApiTags('exceptions')
@ApiBearerAuth('access-token')
@Controller({ path: 'exceptions', version: '1' })
export class ExceptionsController {
  constructor(private readonly exceptionsService: ExceptionsService) {}

  // ── GET /exceptions/metrics  (must be BEFORE :id) ─────────
  @Get('metrics')
  @ApiOperation({ summary: 'Exception dashboard metrics' })
  @ApiOkResponse({ description: 'Aggregated exception metrics including counts by status, type, and risk level' })
  getMetrics(@CurrentTenant() tenantId: string) {
    return this.exceptionsService.getMetrics(tenantId);
  }

  // ── GET /exceptions ────────────────────────────────────────
  @Get()
  @ApiOperation({ summary: 'List exceptions with filters and pagination' })
  findAll(@Query() query: ExceptionQueryDto, @CurrentTenant() tenantId: string) {
    return this.exceptionsService.findAll(tenantId, query);
  }

  // ── POST /exceptions ───────────────────────────────────────
  @Post()
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Create a new exception request' })
  @ApiCreatedResponse({ description: 'Exception created in DRAFT status' })
  create(
    @Body() dto: CreateExceptionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.create(tenantId, dto, user.id);
  }

  // ── PATCH /exceptions/bulk  (must be BEFORE :id) ──────────
  @Patch('bulk')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Bulk update status/department/priority for multiple exceptions' })
  bulkUpdate(
    @Body() dto: BulkUpdateExceptionsDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.bulkUpdate(tenantId, dto, user.id);
  }

  // ── GET /exceptions/:id ────────────────────────────────────
  @Get(':id')
  @ApiOperation({ summary: 'Get exception details' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  findOne(@Param('id', ParseUuidPipe) id: string, @CurrentTenant() tenantId: string) {
    return this.exceptionsService.findOne(id, tenantId);
  }

  // ── PATCH /exceptions/:id ──────────────────────────────────
  @Patch(':id')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Update exception fields (blocked for approved/active/closed/revoked)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateExceptionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.update(id, tenantId, dto, user.id);
  }

  // ── DELETE /exceptions/:id ─────────────────────────────────
  @Delete(':id')
  @Roles(...WRITER_ROLES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a draft/submitted/rejected exception' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ): Promise<void> {
    await this.exceptionsService.softDelete(id, tenantId);
  }

  // ── POST /exceptions/:id/submit ────────────────────────────
  @Post(':id/submit')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Submit a draft exception for review (requestor only)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  submit(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.submit(id, tenantId, user.id);
  }

  // ── POST /exceptions/:id/withdraw ─────────────────────────
  @Post(':id/withdraw')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Withdraw a submitted/under-review exception back to DRAFT (requestor only)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  withdraw(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.withdraw(id, tenantId, user.id);
  }

  // ── POST /exceptions/:id/approve ───────────────────────────
  @Post(':id/approve')
  @Roles(...APPROVER_ROLES)
  @ApiOperation({ summary: 'Approve an exception request (non-self-approval enforced)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  approve(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: ApproveExceptionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.approve(id, tenantId, user.id, dto);
  }

  // ── POST /exceptions/:id/reject ────────────────────────────
  @Post(':id/reject')
  @Roles(...APPROVER_ROLES)
  @ApiOperation({ summary: 'Reject an exception request with mandatory reason' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  reject(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: RejectExceptionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.reject(id, tenantId, user.id, dto);
  }

  // ── POST /exceptions/:id/close ─────────────────────────────
  @Post(':id/close')
  @Roles(...APPROVER_ROLES)
  @ApiOperation({ summary: 'Close an approved/active exception (risk addressed or policy updated)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  close(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CloseExceptionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.close(id, tenantId, dto, user.id);
  }

  // ── POST /exceptions/:id/revoke ────────────────────────────
  @Post(':id/revoke')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Revoke an approved/active exception (mandatory reason required)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  revoke(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: RevokeExceptionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.revoke(id, tenantId, dto, user.id);
  }

  // ── POST /exceptions/:id/archive ───────────────────────────
  @Post(':id/archive')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Archive an exception (preserves audit trail)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  archive(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: ArchiveExceptionDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.exceptionsService.archive(id, tenantId, dto);
  }

  // ── POST /exceptions/:id/restore ───────────────────────────
  @Post(':id/restore')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Restore an archived exception to its previous status' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  restore(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.exceptionsService.restore(id, tenantId);
  }

  // ── POST /exceptions/:id/duplicate ─────────────────────────
  @Post(':id/duplicate')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Duplicate an exception as a new DRAFT for the current user' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  duplicate(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.duplicate(id, tenantId, user.id);
  }

  // ── POST /exceptions/:id/renew ─────────────────────────────
  @Post(':id/renew')
  @Roles(...WRITER_ROLES)
  @ApiOperation({ summary: 'Request renewal of an approved, active, or expired exception' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  renew(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: RenewExceptionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.exceptionsService.renew(id, tenantId, dto, user.id);
  }
}
