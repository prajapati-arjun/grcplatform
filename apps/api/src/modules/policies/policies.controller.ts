import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query,
  ParseUUIDPipe, HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation,
  ApiQuery, ApiTags, ApiProperty,
} from '@nestjs/swagger';
import {
  IsArray, IsDateString, IsIn, IsNotEmpty, IsOptional, IsString,
  MaxLength, MinLength, IsInt, Min, Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/guards/roles.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PoliciesService } from './policies.service';

// Valid lifecycle statuses for a policy (ISO 27001 / GRC-aligned)
export const POLICY_STATUSES = [
  'Draft',
  'Under Review',
  'Pending Approval',
  'Approved',
  'Published',
  'Active',
  'Archived',
  'Expired',
  'Retired',
] as const;

export type PolicyStatus = (typeof POLICY_STATUSES)[number];

export const RECURRENCE_VALUES = [
  'Annually',
  'Semi-Annually',
  'Quarterly',
  'Monthly',
] as const;

export type PolicyRecurrence = (typeof RECURRENCE_VALUES)[number];

export class CreatePolicyDto {
  @ApiProperty({ example: 'Acceptable Use Policy', minLength: 3, maxLength: 255 })
  @IsString()
  @IsNotEmpty({ message: 'Policy title is required' })
  @MinLength(3, { message: 'Title must be at least 3 characters' })
  @MaxLength(255, { message: 'Title must not exceed 255 characters' })
  title!: string;

  @ApiProperty({ required: false, maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ required: false, description: 'Markdown body of the policy document' })
  @IsOptional()
  @IsString()
  content?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiProperty({ required: false, enum: POLICY_STATUSES, default: 'Draft' })
  @IsOptional()
  @IsIn(POLICY_STATUSES, { message: `status must be one of: ${POLICY_STATUSES.join(', ')}` })
  status?: PolicyStatus;

  @ApiProperty({ required: false, example: 'IT' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  department?: string;

  @ApiProperty({ required: false, enum: ['Low', 'Medium', 'High', 'N/A'] })
  @IsOptional()
  @IsIn(['Low', 'Medium', 'High', 'N/A'])
  effortEstimate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  assigneeName?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  frameworks?: string[];

  @ApiProperty({ required: false, enum: RECURRENCE_VALUES })
  @IsOptional()
  @IsIn(RECURRENCE_VALUES, { message: `recurrence must be one of: ${RECURRENCE_VALUES.join(', ')}` })
  recurrence?: PolicyRecurrence;

  @ApiProperty({ required: false, example: '2025-01-01' })
  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @ApiProperty({ required: false, example: '2026-01-01' })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @ApiProperty({ required: false, example: '2025-07-01' })
  @IsOptional()
  @IsDateString()
  reviewDate?: string;
}

export class UpdatePolicyDto {
  @ApiProperty({ required: false, minLength: 3, maxLength: 255 })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Title cannot be empty when provided' })
  @MinLength(3)
  @MaxLength(255)
  title?: string;

  @ApiProperty({ required: false, maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  content?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiProperty({ required: false, enum: POLICY_STATUSES })
  @IsOptional()
  @IsIn(POLICY_STATUSES, { message: `status must be one of: ${POLICY_STATUSES.join(', ')}` })
  status?: PolicyStatus;

  @ApiProperty({ required: false, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  department?: string;

  @ApiProperty({ required: false, enum: ['Low', 'Medium', 'High', 'N/A'] })
  @IsOptional()
  @IsIn(['Low', 'Medium', 'High', 'N/A'])
  effortEstimate?: string;

  @ApiProperty({ required: false, maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  assigneeName?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  frameworks?: string[];

  @ApiProperty({ required: false, enum: RECURRENCE_VALUES })
  @IsOptional()
  @IsIn(RECURRENCE_VALUES, { message: `recurrence must be one of: ${RECURRENCE_VALUES.join(', ')}` })
  recurrence?: PolicyRecurrence;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  reviewDate?: string;
}

export class PolicyQueryDto {
  @ApiProperty({ required: false, default: 25, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number = 25;

  @ApiProperty({ required: false, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number = 0;

  @ApiProperty({ required: false, maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  search?: string;

  @ApiProperty({ required: false, enum: POLICY_STATUSES })
  @IsOptional()
  @IsIn(POLICY_STATUSES)
  status?: PolicyStatus;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  assigneeName?: string;

  @ApiProperty({ required: false, enum: ['updatedAt', 'createdAt', 'name'], default: 'updatedAt' })
  @IsOptional()
  @IsIn(['updatedAt', 'createdAt', 'name'])
  sortBy?: 'updatedAt' | 'createdAt' | 'name';

  @ApiProperty({ required: false, enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDir?: 'asc' | 'desc';
}

@ApiTags('policies')
@ApiBearerAuth('access-token')
@UseGuards(RolesGuard)
@Controller({ path: 'policies', version: '1' })
export class PoliciesController {
  constructor(private readonly policiesService: PoliciesService) {}

  @Get()
  @ApiOperation({ summary: 'List tenant policies with pagination, search, and filtering' })
  @ApiOkResponse({ description: 'Paginated policy list' })
  findAll(
    @CurrentTenant() tenantId: string,
    @Query() query: PolicyQueryDto,
  ) {
    return this.policiesService.findAll(tenantId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a policy' })
  @ApiCreatedResponse({ description: 'Policy created' })
  @Roles(UserRole.GRC_ADMIN, UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER)
  create(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreatePolicyDto,
  ) {
    return this.policiesService.create(tenantId, user.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get policy by id' })
  @ApiOkResponse({ description: 'Policy detail' })
  findOne(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.policiesService.findOne(tenantId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update policy (enforces valid state transitions)' })
  @ApiOkResponse({ description: 'Updated policy' })
  @Roles(UserRole.GRC_ADMIN, UserRole.TENANT_ADMIN, UserRole.COMPLIANCE_MANAGER)
  update(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePolicyDto,
  ) {
    return this.policiesService.update(tenantId, id, user.id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a policy' })
  @ApiOkResponse({ description: 'Delete result' })
  @Roles(UserRole.GRC_ADMIN, UserRole.TENANT_ADMIN)
  remove(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.policiesService.remove(tenantId, id, user.id);
  }
}
