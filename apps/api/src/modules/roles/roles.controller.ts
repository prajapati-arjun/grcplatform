/**
 * Enterprise Role & Permission Management REST API
 *
 * Base: /api/v1/roles
 *
 * Endpoints:
 *   GET    /roles/permissions           Permission catalogue (static)
 *   GET    /roles/dashboard             KPI stats for admin UI
 *   GET    /roles/matrix                Permission matrix (all roles × all perms)
 *   GET    /roles/hierarchy             Role tree for inheritance view
 *   GET    /roles                       List roles (filterable, paginated)
 *   GET    /roles/:id                   Role detail
 *   GET    /roles/:id/users             Users assigned to role
 *   GET    /roles/:id/history           Immutable change log
 *   GET    /roles/compare               Compare two roles side-by-side
 *   POST   /roles                       Create custom role
 *   POST   /roles/:id/clone             Clone a role
 *   POST   /roles/:id/publish           Publish a draft role
 *   POST   /roles/:id/archive           Archive a role
 *   POST   /roles/:id/restore           Restore an archived role
 *   POST   /roles/:id/assign            Assign role to a single user
 *   POST   /roles/:id/bulk-assign       Assign role to multiple users
 *   PATCH  /roles/:id                   Update role metadata/permissions
 *   DELETE /roles/:id                   Delete custom role (only if 0 seats)
 *
 *   GET    /roles/sod                   List SoD rules
 *   POST   /roles/sod                   Create SoD rule
 *   PATCH  /roles/sod/:id               Update SoD rule
 *   DELETE /roles/sod/:id               Delete SoD rule
 *   GET    /roles/sod/violations        List open SoD violations
 *   PATCH  /roles/sod/violations/:id    Resolve SoD violation
 *   POST   /roles/sod/scan              Run SoD scan across all tenant users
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
  Request,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { RolesService } from './roles.service';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import {
  CreateSodRuleDto,
  UpdateSodRuleDto,
  ResolveSodViolationDto,
  AssignRoleToUserDto,
  BulkAssignRoleDto,
  RoleListQueryDto,
} from './dto/sod-rule.dto';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/guards/roles.guard';

@ApiTags('roles')
@ApiBearerAuth('access-token')
@Controller({ path: 'roles', version: '1' })
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  // ══════════════════════════════════════════════════════════════════════════════
  // STATIC / CATALOGUE
  // ══════════════════════════════════════════════════════════════════════════════

  @Get('permissions')
  @ApiOperation({ summary: 'List the canonical permission catalogue' })
  @ApiOkResponse({ description: 'Permission catalogue with groups and risk levels' })
  getPermissions() {
    return this.rolesService.getPermissionsCatalogue();
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // DASHBOARD & ANALYTICS
  // ══════════════════════════════════════════════════════════════════════════════

  @Get('dashboard')
  @ApiOperation({ summary: 'Role management KPI dashboard stats' })
  @ApiOkResponse({ description: 'KPI stats: role counts, seat totals, SoD violations, pending approvals' })
  getDashboard(@CurrentTenant() tenantId: string) {
    return this.rolesService.getDashboardStats(tenantId);
  }

  @Get('matrix')
  @ApiOperation({ summary: 'Permission matrix: all roles × all permissions' })
  @ApiOkResponse({ description: 'Matrix of role → permission grants for the permission matrix UI' })
  getPermissionMatrix(@CurrentTenant() tenantId: string) {
    return this.rolesService.getPermissionMatrix(tenantId);
  }

  @Get('hierarchy')
  @ApiOperation({ summary: 'Role hierarchy tree (for inheritance visualization)' })
  @ApiOkResponse({ description: 'Flat list of roles with parent_id; frontend renders as tree' })
  getRoleHierarchy(@CurrentTenant() tenantId: string) {
    return this.rolesService.getRoleHierarchy(tenantId);
  }

  @Get('compare')
  @ApiOperation({ summary: 'Compare permissions between two roles' })
  @ApiQuery({ name: 'roleA', type: String, required: true })
  @ApiQuery({ name: 'roleB', type: String, required: true })
  @ApiOkResponse({ description: 'Permission diff: shared, only-in-A, only-in-B, similarity score' })
  compareRoles(
    @CurrentTenant() tenantId: string,
    @Query('roleA') roleA: string,
    @Query('roleB') roleB: string,
  ) {
    return this.rolesService.compareRoles(tenantId, roleA, roleB);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // SOD RULES — must be registered BEFORE :id routes to avoid param collision
  // ══════════════════════════════════════════════════════════════════════════════

  @Get('sod')
  @ApiOperation({ summary: 'List all SoD rules for the tenant' })
  @ApiOkResponse({ description: 'SoD rules with violation counts' })
  getSodRules(@CurrentTenant() tenantId: string) {
    return this.rolesService.getSodRules(tenantId);
  }

  @Post('sod')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a new Separation of Duties rule' })
  @ApiCreatedResponse({ description: 'SoD rule created; violation scan runs immediately' })
  createSodRule(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
    @Body() dto: CreateSodRuleDto,
  ) {
    return this.rolesService.createSodRule(tenantId, dto, user?.id);
  }

  @Patch('sod/:id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update a SoD rule (name, severity, active flag)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  updateSodRule(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateSodRuleDto,
  ) {
    return this.rolesService.updateSodRule(tenantId, id, dto);
  }

  @Delete('sod/:id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a SoD rule' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse({ description: 'SoD rule deleted' })
  async deleteSodRule(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUuidPipe) id: string,
  ) {
    await this.rolesService.deleteSodRule(tenantId, id);
  }

  @Get('sod/violations')
  @ApiOperation({ summary: 'List all open SoD violations for the tenant' })
  @ApiOkResponse({ description: 'SoD violation records with user and rule details' })
  getSodViolations(@CurrentTenant() tenantId: string) {
    return this.rolesService.getSodViolations(tenantId);
  }

  @Patch('sod/violations/:id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Resolve a SoD violation (acknowledge / remediate / waive)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  resolveSodViolation(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: ResolveSodViolationDto,
  ) {
    return this.rolesService.resolveSodViolation(tenantId, id, dto, user?.id);
  }

  @Post('sod/scan')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Run an on-demand SoD violation scan across all tenant users' })
  @ApiOkResponse({ description: '{ scanned, violations } — counts from the scan run' })
  runSodScan(@CurrentTenant() tenantId: string) {
    return this.rolesService.runSodScan(tenantId);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // ROLE CRUD
  // ══════════════════════════════════════════════════════════════════════════════

  @Get()
  @ApiOperation({ summary: 'List system + tenant-scoped roles (filterable, paginated)' })
  @ApiOkResponse({ description: 'Role list with effective permissions and seat counts' })
  findAll(
    @CurrentTenant() tenantId: string,
    @Query() query: RoleListQueryDto,
  ) {
    return this.rolesService.findAll(tenantId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a role by ID with effective permissions' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Role detail including inherited permissions and child roles' })
  findOne(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.rolesService.findOne(tenantId, id);
  }

  @Get(':id/users')
  @ApiOperation({ summary: 'List users assigned to this role' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'User list with profile, status, and assignment metadata' })
  getRoleUsers(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.rolesService.getRoleUsers(tenantId, id);
  }

  @Get(':id/history')
  @ApiOperation({ summary: 'Immutable change log for a role' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Role change log entries (newest first, max 100)' })
  getHistory(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    return this.rolesService.getChangeHistory(tenantId, id);
  }

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a tenant-scoped custom role' })
  @ApiCreatedResponse({ description: 'Role created with effective permissions resolved' })
  create(
    @Body() dto: CreateRoleDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
    @Request() req: { ip: string },
  ) {
    return this.rolesService.create(tenantId, dto, user?.id, req?.ip);
  }

  @Post(':id/clone')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Clone a role (copy all permissions to a new role)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiCreatedResponse({ description: 'Cloned role' })
  clone(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
    @Body() overrides: Partial<CreateRoleDto>,
  ) {
    return this.rolesService.clone(tenantId, id, overrides, user?.id);
  }

  @Post(':id/publish')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Publish a draft role' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  publish(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.rolesService.publish(tenantId, id, user?.id);
  }

  @Post(':id/archive')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Archive a role (soft-delete; keeps audit history)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  archive(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.rolesService.archive(tenantId, id, user?.id);
  }

  @Post(':id/restore')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Restore an archived role to active status' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  restore(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.rolesService.restore(tenantId, id, user?.id);
  }

  @Post(':id/assign')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Assign role to a single user (with SoD conflict detection)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  assignRoleToUser(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
    @Body() dto: AssignRoleToUserDto,
  ) {
    return this.rolesService.assignRoleToUser(tenantId, id, dto, user?.id);
  }

  @Post(':id/bulk-assign')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Assign role to multiple users in bulk' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  bulkAssignRole(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
    @Body() dto: BulkAssignRoleDto,
  ) {
    return this.rolesService.bulkAssignRole(tenantId, id, dto, user?.id);
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update a tenant-scoped custom role' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Updated role with effective permissions' })
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
    @Request() req: { ip: string },
  ) {
    return this.rolesService.update(tenantId, id, dto, user?.id, req?.ip);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a custom role (only if no users are assigned)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse({ description: 'Role deleted' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { id: string },
  ) {
    await this.rolesService.remove(tenantId, id, user?.id);
  }
}
