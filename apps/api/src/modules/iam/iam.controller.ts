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
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { IamService } from './iam.service';
import {
  CreateDepartmentDto,
  UpdateDepartmentDto,
  UpdateUserProfileDto,
  ChangeUserStatusDto,
  AssignRoleDto,
  BulkUserActionDto,
  UpdatePasswordPolicyDto,
  CreateApprovalRequestDto,
  DecideApprovalRequestDto,
  CreateAccessReviewDto,
  DecideAccessReviewItemDto,
  CreateDelegationDto,
  UpdateDelegationDto,
  UserDirectoryQueryDto,
} from './dto/iam.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';

const ADMIN_ROLES = [UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN, UserRole.GRC_ADMIN];

@ApiTags('iam')
@ApiBearerAuth('access-token')
@Controller({ path: 'iam', version: '1' })
export class IamController {
  constructor(private readonly iam: IamService) {}

  // ── Dashboard ────────────────────────────────────────────────────

  @Get('dashboard')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'IAM dashboard KPIs' })
  getDashboard(@CurrentTenant() tenantId: string) {
    return this.iam.getDashboardStats(tenantId);
  }

  // ── User Directory ───────────────────────────────────────────────

  @Get('users')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'IAM user directory with extended profile data' })
  listUsers(
    @Query() query: UserDirectoryQueryDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.findUsers(tenantId, query);
  }

  @Get('users/:id/profile')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Get extended user profile' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getUserProfile(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.getUserProfile(id, tenantId);
  }

  @Patch('users/:id/profile')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Update user profile (org info, auth settings, etc.)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  updateUserProfile(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateUserProfileDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.updateUserProfile(id, tenantId, dto);
  }

  @Patch('users/:id/status')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Change IAM status (activate, suspend, lock, offboard, archive)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  changeStatus(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: ChangeUserStatusDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.iam.changeUserStatus(id, tenantId, dto, actor.id);
  }

  @Patch('users/:id/role')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Assign role to user' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  assignRole(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: AssignRoleDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.iam.assignRole(id, tenantId, dto, actor.id);
  }

  @Post('users/bulk-action')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Bulk change user IAM status' })
  bulkAction(
    @Body() dto: BulkUserActionDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.iam.bulkChangeStatus(tenantId, dto, actor.id);
  }

  // ── Sessions ─────────────────────────────────────────────────────

  @Get('users/:id/sessions')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'List active sessions for a user' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getUserSessions(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.getUserSessions(id, tenantId);
  }

  @Delete('users/:id/sessions/:sessionId')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a specific session' })
  revokeSession(
    @Param('id', ParseUuidPipe) id: string,
    @Param('sessionId', ParseUuidPipe) sessionId: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.revokeSession(sessionId, id, tenantId);
  }

  @Delete('users/:id/sessions')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Revoke all sessions for a user (force logout)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  revokeAllSessions(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.revokeAllSessions(id, tenantId);
  }

  @Get('users/:id/login-history')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Get login history for a user' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getLoginHistory(
    @Param('id', ParseUuidPipe) id: string,
    @Query('limit') limit?: string,
  ) {
    return this.iam.getLoginHistory(id, limit ? parseInt(limit, 10) : 20);
  }

  // ── Departments ──────────────────────────────────────────────────

  @Get('departments')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'List all departments' })
  getDepartments(@CurrentTenant() tenantId: string) {
    return this.iam.getDepartments(tenantId);
  }

  @Post('departments')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Create a department' })
  createDepartment(
    @Body() dto: CreateDepartmentDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.createDepartment(tenantId, dto);
  }

  @Patch('departments/:id')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Update a department' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  updateDepartment(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.updateDepartment(tenantId, id, dto);
  }

  @Delete('departments/:id')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a department' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  deleteDepartment(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.deleteDepartment(tenantId, id);
  }

  // ── Password Policy ──────────────────────────────────────────────

  @Get('password-policy')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Get tenant password policy' })
  getPasswordPolicy(@CurrentTenant() tenantId: string) {
    return this.iam.getPasswordPolicy(tenantId);
  }

  @Patch('password-policy')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Update tenant password policy' })
  updatePasswordPolicy(
    @Body() dto: UpdatePasswordPolicyDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.upsertPasswordPolicy(tenantId, dto);
  }

  // ── Approval Requests ────────────────────────────────────────────

  @Get('approvals')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'List approval requests' })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'skip', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  listApprovals(
    @Query('status') status: string,
    @Query('type') type: string,
    @Query('skip') skip: string,
    @Query('limit') limit: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.listApprovalRequests(tenantId, {
      status,
      type,
      skip: skip ? parseInt(skip, 10) : 0,
      limit: limit ? parseInt(limit, 10) : 25,
    });
  }

  @Post('approvals')
  @ApiOperation({ summary: 'Submit an approval request' })
  createApproval(
    @Body() dto: CreateApprovalRequestDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.iam.createApprovalRequest(tenantId, actor.id, dto);
  }

  @Patch('approvals/:id/decide')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Approve or reject an approval request' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  decideApproval(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: DecideApprovalRequestDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.iam.decideApprovalRequest(tenantId, id, actor.id, dto);
  }

  // ── Access Reviews ───────────────────────────────────────────────

  @Get('access-reviews')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'List access reviews' })
  @ApiQuery({ name: 'status', required: false })
  listAccessReviews(
    @Query('status') status: string,
    @Query('skip') skip: string,
    @Query('limit') limit: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.listAccessReviews(tenantId, {
      status,
      skip: skip ? parseInt(skip, 10) : 0,
      limit: limit ? parseInt(limit, 10) : 25,
    });
  }

  @Post('access-reviews')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Create an access review campaign' })
  createAccessReview(
    @Body() dto: CreateAccessReviewDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.iam.createAccessReview(tenantId, actor.id, dto);
  }

  @Get('access-reviews/:id/items')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Get items within an access review' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  getReviewItems(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.getAccessReviewItems(id, tenantId);
  }

  @Patch('access-reviews/:id/items/:itemId')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Certify or revoke a specific access review item' })
  decideReviewItem(
    @Param('id', ParseUuidPipe) id: string,
    @Param('itemId', ParseUuidPipe) itemId: string,
    @Body() dto: DecideAccessReviewItemDto,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.decideAccessReviewItem(id, itemId, tenantId, dto);
  }

  @Post('access-reviews/:id/close')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'Close/complete an access review' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  closeAccessReview(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.closeAccessReview(id, tenantId);
  }

  // ── Delegations ──────────────────────────────────────────────────

  @Get('delegations')
  @Roles(...ADMIN_ROLES)
  @ApiOperation({ summary: 'List delegations' })
  @ApiQuery({ name: 'userId', required: false })
  listDelegations(
    @Query('userId') userId: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.iam.listDelegations(tenantId, userId || undefined);
  }

  @Post('delegations')
  @ApiOperation({ summary: 'Create a delegation' })
  createDelegation(
    @Body() dto: CreateDelegationDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.iam.createDelegation(tenantId, actor.id, dto);
  }

  @Patch('delegations/:id')
  @ApiOperation({ summary: 'Update a delegation' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  updateDelegation(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateDelegationDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.iam.updateDelegation(tenantId, id, actor.id, dto);
  }

  @Delete('delegations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a delegation' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  revokeDelegation(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.iam.revokeDelegation(tenantId, id, actor.id);
  }
}
